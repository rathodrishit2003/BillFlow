import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HookManager } from '../../core/hooks/hook-manager.service';
import { LidMappingStoreService } from '../../engine/identity/lid-mapping-store.service';
import { IncomingMessage } from '../../engine/interfaces/whatsapp-engine.interface';
import { MessageService } from '../message/message.service';
import { InvoiceService } from './invoice.service';
import { Session } from '../session/entities/session.entity';
import { LEGACY_INVOICE_OWNER } from './invoice.service';
import { MetaCloudService } from './meta-cloud.service';
import { AiBotService } from './ai-bot.service';
import { BusinessProfile, CustomBotKeywordRule } from './entities/business-profile.entity';

const MAX_MESSAGE_AGE_SECONDS = 300;
const SEEN_MESSAGE_CACHE_CAP = 2000;

@Injectable()
export class InvoiceAutomationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InvoiceAutomationService.name);
  private readonly hookIds: string[] = [];
  private readonly processedInboundIds = new Set<string>();

  constructor(
    private readonly hookManager: HookManager,
    private readonly invoiceService: InvoiceService,
    private readonly messageService: MessageService,
    private readonly metaCloudService: MetaCloudService,
    private readonly aiBotService: AiBotService,
    @InjectRepository(Session, 'data')
    private readonly sessionRepo: Repository<Session>,
    @Optional()
    private readonly lidMappingStore?: LidMappingStoreService,
  ) {}

  onModuleInit(): void {
    const receivedHookId = this.hookManager.register(
      'billflow-invoice',
      'message:received',
      async ctx => {
        const msg = ctx.data as IncomingMessage | undefined;
        if (ctx.sessionId && msg) {
          // Run asynchronously so we never block inbound message persistence
          void this.handleIncomingMessage(ctx.sessionId, msg).catch(err =>
            this.logger.warn(`Inbound automation error: ${err?.message || err}`),
          );
        }
        return { continue: true };
      },
      200,
    );

    const ackHookId = this.hookManager.register(
      'billflow-invoice',
      'message:ack',
      async ctx => {
        const data = ctx.data as { messageId?: string; status?: string } | undefined;
        if (data?.messageId && data?.status) {
          void this.invoiceService.handleMessageAck(data.messageId, data.status).catch(err =>
            this.logger.warn(`Ack tracking error: ${err?.message || err}`),
          );
        }
        return { continue: true };
      },
      200,
    );

    this.hookIds.push(receivedHookId, ackHookId);
    this.logger.log('BillFlow WhatsApp AI Bot & Ack Tracking hooks registered');
  }

  onModuleDestroy(): void {
    for (const id of this.hookIds) {
      this.hookManager.unregister(id);
    }
    this.hookIds.length = 0;
  }

  private rememberMessageId(id: string): boolean {
    if (!id) return false;
    if (this.processedInboundIds.has(id)) return false;
    this.processedInboundIds.add(id);
    if (this.processedInboundIds.size > SEEN_MESSAGE_CACHE_CAP) {
      const oldest = this.processedInboundIds.values().next().value;
      if (oldest) this.processedInboundIds.delete(oldest);
    }
    return true;
  }

  private async resolveDigitsFromJid(rawJid: string): Promise<string> {
    if (!rawJid) return '';
    if (rawJid.endsWith('@lid') && this.lidMappingStore?.findPhoneForLid) {
      try {
        const mapped = await this.lidMappingStore.findPhoneForLid(rawJid);
        if (mapped) return mapped.replace(/[^0-9]/g, '');
      } catch {
        /* ignore */
      }
    }
    const userPart = rawJid.split('@')[0]?.split(':')[0] || '';
    return userPart.replace(/[^0-9]/g, '');
  }

  private async resolveSenderDigits(msg: IncomingMessage): Promise<string> {
    if (msg.senderPhone) {
      return msg.senderPhone.replace(/[^0-9]/g, '');
    }
    return this.resolveDigitsFromJid(msg.author || msg.from || msg.chatId || '');
  }

  private async handleIncomingMessage(sessionId: string, msg: IncomingMessage): Promise<void> {
    if (msg.fromMe || msg.isGroup || msg.isStatusBroadcast || msg.kind !== 'individual') return;
    if (msg.timestamp && Math.floor(Date.now() / 1000) - msg.timestamp > MAX_MESSAGE_AGE_SECONDS) return;
    if (!this.rememberMessageId(msg.id)) return;

    const ownerApiKeyId = await this.ownerForSession(sessionId);
    const profile = await this.invoiceService.getProfile(ownerApiKeyId);
    const senderDigits = await this.resolveSenderDigits(msg);
    if (!senderDigits) return;

    const replyChatId = msg.chatId || msg.from;
    const rawBody = (msg.body || '').trim();
    const command = rawBody.toUpperCase();

    const { customer, invoices, openQuotations } = await this.invoiceService.findDocsForPhone(
      senderDigits,
      ownerApiKeyId,
    );

    // ── 1. Quotation Approval ("YES", "CONFIRM", "APPROVE", "OK", or "3") ──
    if (
      openQuotations.length > 0 &&
      /^(YES|CONFIRM|APPROVE|APPROVED|OK|HA|HAAN|3)$/i.test(command)
    ) {
      await this.handleQuotationApproval(sessionId, replyChatId, rawBody, openQuotations[0], ownerApiKeyId);
      return;
    }

    // ── 2. Payment Screenshot Detection (Inbound Image) ──────────────
    if (msg.type === 'image' && msg.media?.data) {
      const unpaidInvoice = invoices.find(inv => inv.status !== 'paid');
      if (unpaidInvoice) {
        await this.invoiceService.submitPaymentProof(
          unpaidInvoice.id,
          msg.media,
          rawBody || undefined,
          ownerApiKeyId,
        );
        await this.messageService.sendText(sessionId, {
          chatId: replyChatId,
          text:
            `📸 Thank you *${unpaidInvoice.customerName}*!\n` +
            `We received your payment screenshot for *Invoice #${unpaidInvoice.invoiceNumber}*.\n` +
            `Our team will verify it shortly and send your official *PAID* receipt. ✅`,
        });
        return;
      }
    }

    // Below commands require Self-Service Bot toggle enabled
    if (!profile.autoReplyBotEnabled) return;

    // ── 3. Self-Service Bill / Invoice / History Lookup ("1" or "BILL") ──
    if (/^(1|BILL|BILLS|INVOICE|INVOICES|HISTORY|MY BILL|DUE|BALANCE)$/i.test(command)) {
      await this.handleBillLookup(
        sessionId,
        replyChatId,
        senderDigits,
        rawBody,
        customer,
        invoices,
        profile,
        ownerApiKeyId,
      );
      return;
    }

    // ── 4. Self-Service Catalog / Help Menu ──────────────────────────────
    if (/^(HELP|MENU|CATALOG|PRODUCTS|PRICE|PRICES|RATE|RATES)$/i.test(command)) {
      await this.handleCatalogReply(sessionId, replyChatId, senderDigits, rawBody, profile, ownerApiKeyId);
      return;
    }

    // ── 4b. Shop Owner Custom Keywords ───────────────────────────────────
    const customRule = this.matchCustomKeyword(profile, rawBody);
    if (customRule) {
      if (customRule.action === 'confirm_quote') {
        if (openQuotations.length > 0) {
          await this.handleQuotationApproval(sessionId, replyChatId, rawBody, openQuotations[0], ownerApiKeyId);
        } else {
          await this.messageService.sendText(sessionId, {
            chatId: replyChatId,
            text: customRule.replyText?.trim() || 'ℹ️ No open quotation found for your number.',
          });
        }
        return;
      }
      if (customRule.action === 'bill_lookup') {
        await this.handleBillLookup(sessionId, replyChatId, senderDigits, rawBody, customer, invoices, profile, ownerApiKeyId);
        return;
      }
      if (customRule.action === 'catalog') {
        await this.handleCatalogReply(sessionId, replyChatId, senderDigits, rawBody, profile, ownerApiKeyId);
        return;
      }
      if (customRule.replyText?.trim()) {
        await this.messageService.sendText(sessionId, {
          chatId: replyChatId,
          text: customRule.replyText.trim(),
        });
        this.invoiceService.recordActivity(
          'bot',
          `Custom Word → "${customRule.keyword}"`,
          `Replied to +${senderDigits} for "${rawBody.slice(0, 50)}"`,
          'ok',
          ownerApiKeyId,
        );
        return;
      }
    }

    // ── 5. Conversational Per-Business AI Bot ────────────────────────────
    if (rawBody.length > 0) {
      const products = await this.invoiceService.getProducts(ownerApiKeyId);
      const aiRes = await this.aiBotService.generateReply({
        message: rawBody,
        senderKey: `${ownerApiKeyId}:${senderDigits}`,
        profile,
        products,
        customer,
        invoices,
        openQuotations,
      });

      if (aiRes.action === 'confirm_quote' && openQuotations.length > 0) {
        await this.handleQuotationApproval(sessionId, replyChatId, rawBody, openQuotations[0], ownerApiKeyId);
        return;
      }
      if (aiRes.action === 'bill_lookup') {
        await this.handleBillLookup(sessionId, replyChatId, senderDigits, rawBody, customer, invoices, profile, ownerApiKeyId);
        return;
      }
      if (aiRes.action === 'catalog') {
        await this.handleCatalogReply(sessionId, replyChatId, senderDigits, rawBody, profile, ownerApiKeyId);
        return;
      }
      if (aiRes.replyText) {
        await this.messageService.sendText(sessionId, {
          chatId: replyChatId,
          text: aiRes.replyText,
        });
        this.invoiceService.recordActivity(
          'bot',
          `AI Bot (${aiRes.providerUsed})`,
          `Replied to +${senderDigits}: "${rawBody.slice(0, 60)}"`,
          'ok',
          ownerApiKeyId,
        );
      }
    }
  }

  private async handleQuotationApproval(
    sessionId: string,
    replyChatId: string,
    triggerLabel: string,
    latestQuote: any,
    ownerApiKeyId: string,
  ): Promise<void> {
    const { invoice } = await this.invoiceService.convertQuotationToInvoice(latestQuote.id, false, ownerApiKeyId);
    await this.invoiceService.sendInvoiceWhatsApp(invoice.id, sessionId, replyChatId, ownerApiKeyId);
    this.invoiceService.recordActivity(
      'quotation',
      `Customer Approved ${latestQuote.invoiceNumber}`,
      `Selection "${triggerLabel}" auto-converted to ${invoice.invoiceNumber} and sent to ${invoice.customerName}`,
      'ok',
      ownerApiKeyId,
    );
  }

  private async handleBillLookup(
    sessionId: string,
    replyChatId: string,
    senderDigits: string,
    triggerLabel: string,
    customer: any,
    invoices: any[],
    profile: any,
    ownerApiKeyId: string,
  ): Promise<void> {
    if (invoices.length === 0) {
      await this.messageService.sendText(sessionId, {
        chatId: replyChatId,
        text:
          `Hello! No invoices were found under your number yet.\n` +
          `Reply *HELP* or *2* to view our products & pricing from *${profile.name || 'BillFlow'}*.`,
      });
      this.invoiceService.recordActivity(
        'bot',
        'Bot Reply (No Bills Found)',
        `Sender: +${senderDigits}`,
        'ok',
        ownerApiKeyId,
      );
      return;
    }

    const currency = profile.currency || 'Rs. ';
    const unpaid = invoices.filter(i => i.status !== 'paid');
    const pendingBalance = unpaid.reduce((sum, i) => sum + (Number(i.grandTotal) || 0), 0);
    const latest = invoices[0];

    const recentLines = invoices
      .slice(0, 5)
      .map(
        inv =>
          `• *#${inv.invoiceNumber}* (${inv.date}) — ${currency}${inv.grandTotal.toFixed(2)} [${inv.status === 'paid' ? 'PAID ✅' : 'UNPAID ⏳'}]`,
      )
      .join('\n');

    await this.messageService.sendText(sessionId, {
      chatId: replyChatId,
      text:
        `🧾 *Account Summary — ${customer?.name || latest.customerName}*\n` +
        `*${profile.name || 'BillFlow'}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${recentLines}\n\n` +
        `💰 *Total Pending Balance:* ${currency}${pendingBalance.toFixed(2)}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Attaching your latest invoice (*#${latest.invoiceNumber}*) below 👇`,
    });

    const ensured = await this.invoiceService.ensurePdf(latest.id, ownerApiKeyId);
    if (ensured.pdfPath) {
      const fs = await import('fs');
      if (fs.existsSync(ensured.pdfPath)) {
        const pdfBase64 = fs.readFileSync(ensured.pdfPath).toString('base64');
        await new Promise(r => setTimeout(r, 900));
        await this.messageService.sendDocument(sessionId, {
          chatId: replyChatId,
          base64: pdfBase64,
          mimetype: 'application/pdf',
          filename: `${ensured.invoiceNumber}.pdf`,
          caption: `🧾 Latest Invoice #${ensured.invoiceNumber}`,
        });
      }
    }

    this.invoiceService.recordActivity(
      'bot',
      `Self-Service Bot → ${latest.invoiceNumber}`,
      `Customer +${senderDigits} selected "${triggerLabel}"`,
      'ok',
      ownerApiKeyId,
    );
  }

  private async handleCatalogReply(
    sessionId: string,
    replyChatId: string,
    senderDigits: string,
    triggerLabel: string,
    profile: any,
    ownerApiKeyId: string,
  ): Promise<void> {
    const products = await this.invoiceService.getProducts(ownerApiKeyId);
    const currency = profile.currency || 'Rs. ';
    const productList =
      products.length > 0
        ? products
            .map((p, i) => `${i + 1}. *${p.name}* — ${currency}${Number(p.rate).toFixed(2)} / ${p.unit || 'pcs'}`)
            .join('\n')
        : '_No catalog items configured yet._';

    await this.messageService.sendText(sessionId, {
      chatId: replyChatId,
      text:
        `🛍️ *${profile.name || 'Our Business'} — Products & Services*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${productList}\n\n` +
        `📌 *Quick Commands:*\n` +
        `• Reply *1* or *BILL* for your latest invoice & balance\n` +
        `• Send a *Payment Screenshot* after paying an invoice for instant receipt verification!`,
    });

    this.invoiceService.recordActivity(
      'bot',
      'Self-Service Bot → Catalog Sent',
      `Customer +${senderDigits} selected "${triggerLabel}"`,
      'ok',
      ownerApiKeyId,
    );
  }

  private async handlePaymentGuideReply(
    sessionId: string,
    replyChatId: string,
    senderDigits: string,
    invoices: any[],
    profile: any,
    ownerApiKeyId: string,
  ): Promise<void> {
    const unpaid = invoices.find(i => i.status !== 'paid');
    const currency = profile.currency || 'Rs. ';
    const text = unpaid
      ? `📸 *How to Verify Payment for #${unpaid.invoiceNumber}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `1. Complete your UPI / Bank payment of *${currency}${unpaid.grandTotal.toFixed(2)}*\n` +
        `2. Send the *Payment Screenshot* (photo) right here in this chat\n` +
        `3. Once approved, we'll automatically send your official *PAID* receipt PDF! ✅`
      : `✅ All your current invoices with *${profile.name || 'BillFlow'}* are already paid! Reply *1* or *BILL* to view your history.`;

    await this.messageService.sendText(sessionId, { chatId: replyChatId, text });
    this.invoiceService.recordActivity(
      'bot',
      'Payment Guide Sent',
      `Customer +${senderDigits} tapped Payment Proof guide`,
      'ok',
      ownerApiKeyId,
    );
  }

  private async ownerForSession(sessionId: string): Promise<string> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    return session?.ownerApiKeyId || LEGACY_INVOICE_OWNER;
  }

  /**
   * Handles incoming Official Meta Cloud API webhooks:
   * - Delivery/read statuses -> live Sent/Delivered/Seen tracking
   * - Interactive list_reply / button_reply -> EPFO-style menu clicks
   * - Inbound image -> Payment screenshot capture
   * - Text keywords -> Quotation confirmation, BILL, HELP, 1, 2, 3
   */
  async handleMetaWebhookPayload(ownerKey: string, payload: any): Promise<{ ok: true }> {
    const entries = Array.isArray(payload?.entry) ? payload.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value;
        if (!value) continue;

        const phoneNumberId = value?.metadata?.phone_number_id;
        let profile = await this.invoiceService.findProfileByOwnerKey(ownerKey);
        if (!profile && phoneNumberId) {
          profile = await this.invoiceService.findProfileByMetaPhoneNumberId(phoneNumberId);
        }
        if (!profile) continue;

        const ownerApiKeyId = profile.ownerApiKeyId || LEGACY_INVOICE_OWNER;

        const statuses = Array.isArray(value?.statuses) ? value.statuses : [];
        for (const st of statuses) {
          if (st?.id && st?.status) {
            await this.invoiceService.handleMessageAck(st.id, st.status);
          }
        }

        const messages = Array.isArray(value?.messages) ? value.messages : [];
        for (const msg of messages) {
          if (!msg?.id || !msg?.from) continue;
          if (!this.rememberMessageId(`meta:${msg.id}`)) continue;
          if (!profile.metaPhoneNumberId || !profile.metaAccessToken) continue;

          const senderDigits = String(msg.from).replace(/[^0-9]/g, '');
          if (!senderDigits) continue;

          const { customer, invoices, openQuotations } = await this.invoiceService.findDocsForPhone(
            senderDigits,
            ownerApiKeyId,
          );

          const sendMetaText = (text: string) =>
            this.metaCloudService.sendText(profile!.metaPhoneNumberId!, profile!.metaAccessToken!, senderDigits, text);

          const sendMetaPdf = async (filePath: string, filename: string, caption: string) => {
            await this.metaCloudService.uploadAndSendDocument(
              profile!.metaPhoneNumberId!,
              profile!.metaAccessToken!,
              senderDigits,
              filePath,
              filename,
              caption,
            );
          };

          // 1. Interactive List / Reply Button Clicks (EPFO-style)
          if (msg.type === 'interactive') {
            const replyId =
              msg.interactive?.list_reply?.id ||
              msg.interactive?.button_reply?.id ||
              '';
            const replyTitle =
              msg.interactive?.list_reply?.title ||
              msg.interactive?.button_reply?.title ||
              replyId;

            if (replyId === 'confirm_quote') {
              if (openQuotations.length > 0) {
                const quote = openQuotations[0];
                const { invoice } = await this.invoiceService.convertQuotationToInvoice(quote.id, false, ownerApiKeyId);
                await this.invoiceService.sendInvoiceWhatsApp(invoice.id, undefined, senderDigits, ownerApiKeyId);
                this.invoiceService.recordActivity(
                  'quotation',
                  `Customer Approved ${quote.invoiceNumber}`,
                  `Meta menu click "${replyTitle}" converted to ${invoice.invoiceNumber}`,
                  'ok',
                  ownerApiKeyId,
                );
              } else {
                await sendMetaText('ℹ️ No pending quotation found for your number. Select *Latest Bill & Balance* to view invoices.');
              }
              continue;
            }

            if (replyId === 'payment_guide') {
              const unpaid = invoices.find(i => i.status !== 'paid');
              const currency = profile.currency || 'Rs. ';
              await sendMetaText(
                unpaid
                  ? `📸 *How to Verify Payment for #${unpaid.invoiceNumber}*\n━━━━━━━━━━━━━━━━━━━━\n1. Pay *${currency}${unpaid.grandTotal.toFixed(2)}* via UPI / Bank\n2. Send the *Payment Screenshot* here\n3. We will send your official *PAID* receipt PDF! ✅`
                  : `✅ All your invoices with *${profile.name || 'BillFlow'}* are paid!`,
              );
              continue;
            }

            if (!profile.autoReplyBotEnabled) continue;

            if (replyId === 'latest_bill') {
              await this.sendBillSummaryWithTransport(
                senderDigits,
                replyTitle,
                customer,
                invoices,
                profile,
                ownerApiKeyId,
                sendMetaText,
                sendMetaPdf,
              );
              continue;
            }

            if (replyId === 'price_list') {
              await this.sendCatalogWithTransport(senderDigits, replyTitle, profile, ownerApiKeyId, sendMetaText);
              continue;
            }
          }

          // 2. Payment Screenshot Image
          if (msg.type === 'image' && msg.image?.id) {
            const unpaid = invoices.find(inv => inv.status !== 'paid');
            if (unpaid) {
              const media = await this.metaCloudService.downloadMedia(profile.metaAccessToken, msg.image.id);
              if (media?.data) {
                await this.invoiceService.submitPaymentProof(
                  unpaid.id,
                  media,
                  msg.image?.caption || undefined,
                  ownerApiKeyId,
                );
                await sendMetaText(
                  `📸 Thank you *${unpaid.customerName}*!\nWe received your payment screenshot for *Invoice #${unpaid.invoiceNumber}*.\nOur team will verify it shortly and send your official *PAID* receipt. ✅`,
                );
              }
            }
            continue;
          }

          // 3. Text Commands ("YES", "BILL", "HELP", "1", "2", "3")
          if (msg.type === 'text' && msg.text?.body) {
            const rawBody = String(msg.text.body).trim();
            const command = rawBody.toUpperCase();

            if (openQuotations.length > 0 && /^(YES|CONFIRM|APPROVE|APPROVED|OK|HA|HAAN|3)$/i.test(command)) {
              const quote = openQuotations[0];
              const { invoice } = await this.invoiceService.convertQuotationToInvoice(quote.id, false, ownerApiKeyId);
              await this.invoiceService.sendInvoiceWhatsApp(invoice.id, undefined, senderDigits, ownerApiKeyId);
              this.invoiceService.recordActivity(
                'quotation',
                `Customer Approved ${quote.invoiceNumber}`,
                `Meta text "${rawBody}" converted to ${invoice.invoiceNumber}`,
                'ok',
                ownerApiKeyId,
              );
              continue;
            }

            if (!profile.autoReplyBotEnabled) continue;

            if (/^(1|BILL|BILLS|INVOICE|INVOICES|HISTORY|MY BILL|DUE|BALANCE)$/i.test(command)) {
              await this.sendBillSummaryWithTransport(
                senderDigits,
                rawBody,
                customer,
                invoices,
                profile,
                ownerApiKeyId,
                sendMetaText,
                sendMetaPdf,
              );
              continue;
            }

            if (/^(HELP|MENU|CATALOG|PRODUCTS|PRICE|PRICES|RATE|RATES)$/i.test(command)) {
              await this.sendCatalogWithTransport(senderDigits, rawBody, profile, ownerApiKeyId, sendMetaText);
              continue;
            }

            const customRule = this.matchCustomKeyword(profile, rawBody);
            if (customRule) {
              if (customRule.action === 'confirm_quote') {
                if (openQuotations.length > 0) {
                  const quote = openQuotations[0];
                  const { invoice } = await this.invoiceService.convertQuotationToInvoice(quote.id, false, ownerApiKeyId);
                  await this.invoiceService.sendInvoiceWhatsApp(invoice.id, undefined, senderDigits, ownerApiKeyId);
                } else {
                  await sendMetaText(customRule.replyText?.trim() || 'ℹ️ No open quotation found for your number.');
                }
                continue;
              }
              if (customRule.action === 'bill_lookup') {
                await this.sendBillSummaryWithTransport(senderDigits, rawBody, customer, invoices, profile, ownerApiKeyId, sendMetaText, sendMetaPdf);
                continue;
              }
              if (customRule.action === 'catalog') {
                await this.sendCatalogWithTransport(senderDigits, rawBody, profile, ownerApiKeyId, sendMetaText);
                continue;
              }
              if (customRule.replyText?.trim()) {
                await sendMetaText(customRule.replyText.trim());
                this.invoiceService.recordActivity(
                  'bot',
                  `Custom Word → "${customRule.keyword}"`,
                  `Meta reply to +${senderDigits}`,
                  'ok',
                  ownerApiKeyId,
                );
                continue;
              }
            }

            if (rawBody.length > 0) {
              const products = await this.invoiceService.getProducts(ownerApiKeyId);
              const aiRes = await this.aiBotService.generateReply({
                message: rawBody,
                senderKey: `${ownerApiKeyId}:${senderDigits}`,
                profile,
                products,
                customer,
                invoices,
                openQuotations,
              });

              if (aiRes.action === 'confirm_quote' && openQuotations.length > 0) {
                const quote = openQuotations[0];
                const { invoice } = await this.invoiceService.convertQuotationToInvoice(quote.id, false, ownerApiKeyId);
                await this.invoiceService.sendInvoiceWhatsApp(invoice.id, undefined, senderDigits, ownerApiKeyId);
                continue;
              }
              if (aiRes.action === 'bill_lookup') {
                await this.sendBillSummaryWithTransport(senderDigits, rawBody, customer, invoices, profile, ownerApiKeyId, sendMetaText, sendMetaPdf);
                continue;
              }
              if (aiRes.action === 'catalog') {
                await this.sendCatalogWithTransport(senderDigits, rawBody, profile, ownerApiKeyId, sendMetaText);
                continue;
              }
              if (aiRes.replyText) {
                await sendMetaText(aiRes.replyText);
                this.invoiceService.recordActivity(
                  'bot',
                  `AI Bot (${aiRes.providerUsed})`,
                  `Meta reply to +${senderDigits}: "${rawBody.slice(0, 60)}"`,
                  'ok',
                  ownerApiKeyId,
                );
              }
            }
          }
        }
      }
    }
    return { ok: true };
  }

  private async sendBillSummaryWithTransport(
    senderDigits: string,
    triggerLabel: string,
    customer: any,
    invoices: any[],
    profile: any,
    ownerApiKeyId: string,
    sendText: (text: string) => Promise<unknown>,
    sendPdf: (filePath: string, filename: string, caption: string) => Promise<unknown>,
  ): Promise<void> {
    if (invoices.length === 0) {
      await sendText(
        `Hello! No invoices were found under your number yet.\nReply *HELP* or *2* to view our products & pricing from *${profile.name || 'BillFlow'}*.`,
      );
      return;
    }
    const currency = profile.currency || 'Rs. ';
    const unpaid = invoices.filter(i => i.status !== 'paid');
    const pendingBalance = unpaid.reduce((sum, i) => sum + (Number(i.grandTotal) || 0), 0);
    const latest = invoices[0];
    const recentLines = invoices
      .slice(0, 5)
      .map(
        inv =>
          `• *#${inv.invoiceNumber}* (${inv.date}) — ${currency}${inv.grandTotal.toFixed(2)} [${inv.status === 'paid' ? 'PAID ✅' : 'UNPAID ⏳'}]`,
      )
      .join('\n');

    await sendText(
      `🧾 *Account Summary — ${customer?.name || latest.customerName}*\n` +
        `*${profile.name || 'BillFlow'}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${recentLines}\n\n` +
        `💰 *Total Pending Balance:* ${currency}${pendingBalance.toFixed(2)}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Attaching your latest invoice (*#${latest.invoiceNumber}*) below 👇`,
    );
    const ensured = await this.invoiceService.ensurePdf(latest.id, ownerApiKeyId);
    if (ensured.pdfPath) {
      await sendPdf(ensured.pdfPath, `${ensured.invoiceNumber}.pdf`, `🧾 Latest Invoice #${ensured.invoiceNumber}`);
    }
    this.invoiceService.recordActivity(
      'bot',
      `Self-Service Bot → ${latest.invoiceNumber}`,
      `Customer +${senderDigits} selected "${triggerLabel}"`,
      'ok',
      ownerApiKeyId,
    );
  }

  private async sendCatalogWithTransport(
    senderDigits: string,
    triggerLabel: string,
    profile: any,
    ownerApiKeyId: string,
    sendText: (text: string) => Promise<unknown>,
  ): Promise<void> {
    const products = await this.invoiceService.getProducts(ownerApiKeyId);
    const currency = profile.currency || 'Rs. ';
    const productList =
      products.length > 0
        ? products
            .map((p, i) => `${i + 1}. *${p.name}* — ${currency}${Number(p.rate).toFixed(2)} / ${p.unit || 'pcs'}`)
            .join('\n')
        : '_No catalog items configured yet._';

    await sendText(
      `🛍️ *${profile.name || 'Our Business'} — Products & Services*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${productList}\n\n` +
        `📌 *Quick Commands:*\n` +
        `• Reply *1* or *BILL* for your latest invoice & balance\n` +
        `• Send a *Payment Screenshot* after paying an invoice for instant receipt verification!`,
    );
    this.invoiceService.recordActivity(
      'bot',
      'Self-Service Bot → Catalog Sent',
      `Customer +${senderDigits} selected "${triggerLabel}"`,
      'ok',
      ownerApiKeyId,
    );
  }

  private matchCustomKeyword(profile: BusinessProfile, rawBody: string): CustomBotKeywordRule | null {
    const rules = Array.isArray(profile.customKeywords) ? profile.customKeywords : [];
    const upper = rawBody.trim().toUpperCase();
    if (!upper) return null;

    for (const rule of rules) {
      if (rule.enabled === false || !rule.keyword) continue;
      const triggers = rule.keyword
        .split(',')
        .map(k => k.trim().toUpperCase())
        .filter(Boolean);
      const matched = triggers.some(t => (rule.matchType === 'contains' ? upper.includes(t) : upper === t));
      if (matched) return rule;
    }
    return null;
  }

  async testAiBotReply(ownerApiKeyId: string, message: string) {
    const profile = await this.invoiceService.getProfile(ownerApiKeyId);
    const customRule = this.matchCustomKeyword(profile, message);
    if (customRule) {
      const actionPreview =
        customRule.action === 'custom_text'
          ? customRule.replyText || ''
          : customRule.replyText?.trim() || `[Triggers action: ${customRule.action} for "${customRule.keyword}"]`;
      return {
        replyText: actionPreview,
        action: customRule.action,
        providerUsed: `custom-keyword (${customRule.keyword})`,
      };
    }

    const products = await this.invoiceService.getProducts(ownerApiKeyId);
    return this.aiBotService.generateReply({
      message,
      senderKey: `${ownerApiKeyId}:dashboard-test`,
      profile,
      products,
      customer: null,
      invoices: [],
      openQuotations: [],
    });
  }
}
