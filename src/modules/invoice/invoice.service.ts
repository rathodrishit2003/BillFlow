import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { BusinessProfile } from './entities/business-profile.entity';
import { InvoiceCustomer } from './entities/customer.entity';
import { InvoiceProduct } from './entities/product.entity';
import { Invoice, InvoiceItem } from './entities/invoice.entity';
import { PdfGeneratorService } from './pdf-generator.service';
import { MetaCloudService } from './meta-cloud.service';
import { TROLK_PUMP_CATALOG } from './trolk-catalog.data';
import { MessageService } from '../message/message.service';
import { ContactService } from '../contact/contact.service';
import { Session, SessionStatus } from '../session/entities/session.entity';
import { redactSsrfError, withSafeFetch } from '../../common/security/ssrf-guard';
import {
  CreateInvoiceDto,
  PreviewPdfDto,
  UpdateProfileDto,
  CreateCustomerDto,
  CreateProductDto,
  IncomingOrderWebhookDto,
} from './dto/invoice.dto';

export const LEGACY_INVOICE_OWNER = 'legacy-admin';

export interface InvoiceActivityLog {
  id: string;
  timestamp: string;
  type: 'bot' | 'ack' | 'payment_proof' | 'incoming_webhook' | 'outgoing_webhook' | 'quotation';
  title: string;
  details: string;
  status: 'ok' | 'warn' | 'error';
  ownerApiKeyId?: string;
}

@Injectable()
export class InvoiceService {
  private readonly logger = new Logger(InvoiceService.name);
  private readonly activityLogs: InvoiceActivityLog[] = [];

  constructor(
    @InjectRepository(BusinessProfile, 'data')
    private readonly profileRepo: Repository<BusinessProfile>,
    @InjectRepository(InvoiceCustomer, 'data')
    private readonly customerRepo: Repository<InvoiceCustomer>,
    @InjectRepository(InvoiceProduct, 'data')
    private readonly productRepo: Repository<InvoiceProduct>,
    @InjectRepository(Invoice, 'data')
    private readonly invoiceRepo: Repository<Invoice>,
    @InjectRepository(Session, 'data')
    private readonly sessionRepo: Repository<Session>,
    private readonly pdfGenerator: PdfGeneratorService,
    private readonly metaCloudService: MetaCloudService,
    private readonly messageService: MessageService,
    private readonly contactService: ContactService,
  ) {}

  recordActivity(
    type: InvoiceActivityLog['type'],
    title: string,
    details: string,
    status: InvoiceActivityLog['status'] = 'ok',
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): void {
    this.activityLogs.unshift({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      type,
      title,
      details,
      status,
      ownerApiKeyId,
    });
    if (this.activityLogs.length > 40) {
      this.activityLogs.length = 40;
    }
  }

  getWebhookLogs(ownerApiKeyId = LEGACY_INVOICE_OWNER): InvoiceActivityLog[] {
    return this.activityLogs
      .filter(log => log.ownerApiKeyId === ownerApiKeyId)
      .map(({ ownerApiKeyId: _ownerApiKeyId, ...log }) => log);
  }

  // ── Profile ──────────────────────────────────────────────────
  async getProfile(ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<BusinessProfile> {
    let profile = await this.profileRepo.findOne({ where: { ownerApiKeyId } });
    if (!profile) {
      profile = this.profileRepo.create({
        ownerApiKeyId,
        name: 'My Business',
        currency: 'Rs. ',
        invoicePrefix: 'INV-',
        nextInvoiceNumber: 1001,
        nextQuotationNumber: 1001,
        terms: 'Payment is due within 7 days. Thank you for your business!',
        autoReplyBotEnabled: true,
        incomingWebhookSecret: `bf_wh_${crypto.randomBytes(12).toString('hex')}`,
        metaVerifyToken: `bf_meta_${crypto.randomBytes(10).toString('hex')}`,
        whatsappProvider: 'qr_session',
        notifyOwnerOnEvents: false,
      });
      profile = await this.profileRepo.save(profile);
    } else if (!profile.incomingWebhookSecret || !profile.metaVerifyToken) {
      if (!profile.incomingWebhookSecret) {
        profile.incomingWebhookSecret = `bf_wh_${crypto.randomBytes(12).toString('hex')}`;
      }
      if (!profile.metaVerifyToken) {
        profile.metaVerifyToken = `bf_meta_${crypto.randomBytes(10).toString('hex')}`;
      }
      profile = await this.profileRepo.save(profile);
    }
    return profile;
  }

  async findProfileByOwnerKey(ownerApiKeyId: string): Promise<BusinessProfile | null> {
    return this.profileRepo.findOne({ where: { ownerApiKeyId } });
  }

  async findProfileByMetaPhoneNumberId(phoneNumberId: string): Promise<BusinessProfile | null> {
    return this.profileRepo.findOne({ where: { metaPhoneNumberId: phoneNumberId } });
  }

  async updateProfile(dto: UpdateProfileDto, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<BusinessProfile> {
    const profile = await this.getProfile(ownerApiKeyId);
    Object.assign(profile, dto);
    return this.profileRepo.save(profile);
  }

  // ── Customers ────────────────────────────────────────────────
  async getCustomers(ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceCustomer[]> {
    return this.customerRepo.find({ where: { ownerApiKeyId }, order: { createdAt: 'DESC' } });
  }

  async createCustomer(dto: CreateCustomerDto, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceCustomer> {
    const cleanPhone = dto.phone.replace(/[^0-9]/g, '');
    const customer = this.customerRepo.create({
      ownerApiKeyId,
      name: dto.name,
      phone: cleanPhone,
      email: dto.email || null,
      address: dto.address || null,
      city: dto.city?.trim() || null,
      tags: dto.tags?.trim() || null,
      taxId: dto.taxId || null,
    });
    return this.customerRepo.save(customer);
  }

  async deleteCustomer(id: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<boolean> {
    await this.customerRepo.delete({ id, ownerApiKeyId });
    return true;
  }

  // ── Products ─────────────────────────────────────────────────
  async getProducts(ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceProduct[]> {
    return this.productRepo.find({ where: { ownerApiKeyId }, order: { createdAt: 'DESC' } });
  }

  async createProduct(dto: CreateProductDto, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<InvoiceProduct> {
    const onlyPumpRate = dto.onlyPumpRate !== undefined && dto.onlyPumpRate !== null ? Number(dto.onlyPumpRate) : null;
    const pumpSetRate = dto.pumpSetRate !== undefined && dto.pumpSetRate !== null ? Number(dto.pumpSetRate) : null;
    const baseRate = Number(dto.rate) || pumpSetRate || onlyPumpRate || 0;

    const product = this.productRepo.create({
      ownerApiKeyId,
      name: dto.name,
      description: dto.description || null,
      rate: baseRate,
      sku: dto.sku || null,
      unit: dto.unit || 'pcs',
      category: dto.category || null,
      model: dto.model || null,
      hp: dto.hp || null,
      stage: dto.stage || null,
      outlet: dto.outlet || null,
      headRange: dto.headRange || null,
      onlyPumpRate,
      pumpSetRate,
      ssImpellerExtraPerStage:
        dto.ssImpellerExtraPerStage !== undefined && dto.ssImpellerExtraPerStage !== null
          ? Number(dto.ssImpellerExtraPerStage)
          : null,
    });
    return this.productRepo.save(product);
  }

  async bulkImportProducts(
    items: CreateProductDto[],
    replaceExisting = false,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<{ imported: number; skipped: number }> {
    if (replaceExisting) {
      await this.productRepo.delete({ ownerApiKeyId });
    }
    const existing = replaceExisting ? [] : await this.getProducts(ownerApiKeyId);
    const existingSkus = new Set(existing.map(p => (p.sku || '').toLowerCase()).filter(Boolean));
    const existingNames = new Set(existing.map(p => p.name.trim().toLowerCase()));

    const toCreate: InvoiceProduct[] = [];
    let skipped = 0;

    for (const dto of items) {
      const skuKey = (dto.sku || '').trim().toLowerCase();
      const nameKey = dto.name.trim().toLowerCase();
      if ((skuKey && existingSkus.has(skuKey)) || existingNames.has(nameKey)) {
        skipped += 1;
        continue;
      }
      if (skuKey) existingSkus.add(skuKey);
      existingNames.add(nameKey);

      const onlyPumpRate = dto.onlyPumpRate !== undefined && dto.onlyPumpRate !== null ? Number(dto.onlyPumpRate) : null;
      const pumpSetRate = dto.pumpSetRate !== undefined && dto.pumpSetRate !== null ? Number(dto.pumpSetRate) : null;
      toCreate.push(
        this.productRepo.create({
          ownerApiKeyId,
          name: dto.name,
          description: dto.description || null,
          rate: Number(dto.rate) || pumpSetRate || onlyPumpRate || 0,
          sku: dto.sku || null,
          unit: dto.unit || 'pcs',
          category: dto.category || null,
          model: dto.model || null,
          hp: dto.hp || null,
          stage: dto.stage || null,
          outlet: dto.outlet || null,
          headRange: dto.headRange || null,
          onlyPumpRate,
          pumpSetRate,
          ssImpellerExtraPerStage:
            dto.ssImpellerExtraPerStage !== undefined && dto.ssImpellerExtraPerStage !== null
              ? Number(dto.ssImpellerExtraPerStage)
              : null,
        }),
      );
    }

    if (toCreate.length > 0) {
      await this.productRepo.save(toCreate, { chunk: 50 });
    }
    return { imported: toCreate.length, skipped };
  }

  async importTrolkCatalog(
    replaceExisting = false,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<{ imported: number; skipped: number; total: number }> {
    const res = await this.bulkImportProducts(TROLK_PUMP_CATALOG, replaceExisting, ownerApiKeyId);
    return { ...res, total: TROLK_PUMP_CATALOG.length };
  }

  async deleteProduct(id: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<boolean> {
    await this.productRepo.delete({ id, ownerApiKeyId });
    return true;
  }

  // ── Invoices & Quotations ────────────────────────────────────
  async getInvoices(ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<Invoice[]> {
    return this.invoiceRepo.find({ where: { ownerApiKeyId }, order: { createdAt: 'DESC' } });
  }

  async getInvoice(id: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<Invoice> {
    const invoice = await this.invoiceRepo.findOne({ where: { id, ownerApiKeyId } });
    if (!invoice) throw new NotFoundException(`Invoice ${id} not found`);
    return invoice;
  }

  async generateSamplePreviewPdf(dto: PreviewPdfDto, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<Buffer> {
    const savedProfile = await this.getProfile(ownerApiKeyId);
    const mergedProfile = {
      ...savedProfile,
      pdfTemplate: dto.pdfTemplate ?? savedProfile.pdfTemplate ?? 'classic_gst',
      pdfAccentColor: dto.pdfAccentColor ?? savedProfile.pdfAccentColor ?? '#4F46E5',
      upiId: dto.upiId !== undefined ? dto.upiId : savedProfile.upiId,
      upiPayeeName: dto.upiPayeeName !== undefined ? dto.upiPayeeName : savedProfile.upiPayeeName,
      showUpiQr: dto.showUpiQr !== undefined ? dto.showUpiQr : savedProfile.showUpiQr,
      bankDetails: dto.bankDetails !== undefined ? dto.bankDetails : savedProfile.bankDetails,
      signatoryLabel: dto.signatoryLabel !== undefined ? dto.signatoryLabel : savedProfile.signatoryLabel,
    } as BusinessProfile;

    const docType: 'invoice' | 'quotation' = dto.documentType === 'quotation' ? 'quotation' : 'invoice';
    const sampleItems: InvoiceItem[] = [
      {
        name: 'TSP-80 Submersible Pump Set (5.00 HP / 6 Stg / 2" Outlet)',
        quantity: 1,
        rate: 31900,
        amount: 31900,
      },
      {
        name: 'Control Panel + Copper Cable Kit (30m)',
        quantity: 2,
        rate: 2450,
        amount: 4900,
      },
    ];
    const subtotal = 36800;
    const discount = 800;
    const taxRate = 18;
    const taxable = subtotal - discount;
    const taxAmount = Math.round(taxable * (taxRate / 100) * 100) / 100;
    const grandTotal = Math.round((taxable + taxAmount) * 100) / 100;

    const sampleInvoice = {
      id: 'sample-preview',
      ownerApiKeyId,
      invoiceNumber: docType === 'quotation' ? `${mergedProfile.invoicePrefix || 'INV-'}QT-1042` : `${mergedProfile.invoicePrefix || 'INV-'}1042`,
      documentType: docType,
      customerName: 'Rameshbhai Patel (Sample)',
      customerPhone: '919876543210',
      customerAddress: 'Adajan, Surat, Gujarat - 395009',
      date: new Date().toISOString().slice(0, 10),
      itemsJson: JSON.stringify(sampleItems),
      subtotal,
      discount,
      taxRate,
      taxAmount,
      grandTotal,
      status: dto.markPaid && docType === 'invoice' ? 'paid' : 'sent',
      notes: 'Thank you for your business! Payment due on receipt.',
    } as Invoice;

    const { buffer } = await this.pdfGenerator.generateInvoicePdf(sampleInvoice, mergedProfile, ownerApiKeyId, false);
    return buffer;
  }

  async ensurePdf(invoiceId: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<Invoice> {
    const invoice = await this.getInvoice(invoiceId, ownerApiKeyId);
    const profile = await this.getProfile(ownerApiKeyId);
    if (!invoice.pdfPath || !fs.existsSync(invoice.pdfPath)) {
      const generated = await this.pdfGenerator.generateInvoicePdf(invoice, profile, ownerApiKeyId);
      invoice.pdfPath = generated.filePath;
      await this.invoiceRepo.save(invoice);
    }
    return invoice;
  }

  async createInvoice(
    dto: CreateInvoiceDto,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<Invoice & { whatsappError?: string }> {
    const profile = await this.getProfile(ownerApiKeyId);
    const docType: 'invoice' | 'quotation' = dto.documentType === 'quotation' ? 'quotation' : 'invoice';

    // 1. Calculate numbering separately for invoices and quotations
    let invoiceNumber: string;
    if (docType === 'quotation') {
      const qNum = profile.nextQuotationNumber || 1001;
      invoiceNumber = `QT-${qNum}`;
      profile.nextQuotationNumber = qNum + 1;
    } else {
      const prefix = profile.invoicePrefix || 'INV-';
      const num = profile.nextInvoiceNumber || 1001;
      invoiceNumber = `${prefix}${num}`;
      profile.nextInvoiceNumber = num + 1;
    }
    await this.profileRepo.save(profile);

    // 2. Calculate item amounts and subtotal
    const processedItems: InvoiceItem[] = (dto.items || []).map(item => {
      const qty = Number(item.quantity) || 1;
      const rate = Number(item.rate) || 0;
      return {
        name: item.name,
        quantity: qty,
        rate,
        amount: Number((qty * rate).toFixed(2)),
      };
    });

    const subtotal = processedItems.reduce((sum, item) => sum + item.amount, 0);
    const taxRate = Number(dto.taxRate) || 0;
    const discount = Number(dto.discount) || 0;
    const taxableAmount = Math.max(0, subtotal - discount);
    const taxAmount = Number(((taxableAmount * taxRate) / 100).toFixed(2));
    const grandTotal = Number((taxableAmount + taxAmount).toFixed(2));

    const cleanPhone = (dto.customerPhone || '').replace(/[^0-9]/g, '');
    const today = dto.invoiceDate || dto.date || new Date().toISOString().slice(0, 10);

    // 3. Create invoice/quotation entity
    let invoice = this.invoiceRepo.create({
      ownerApiKeyId,
      invoiceNumber,
      documentType: docType,
      convertedInvoiceId: null,
      date: today,
      customerId: dto.customerId || null,
      customerName: dto.customerName,
      customerPhone: cleanPhone,
      customerAddress: dto.customerAddress || null,
      itemsJson: JSON.stringify(processedItems),
      subtotal,
      taxRate,
      taxAmount,
      discount,
      grandTotal,
      status: 'created',
      source: dto.source || 'dashboard',
      notes: dto.notes || null,
    });

    if (dto.customerId) {
      const customer = await this.customerRepo.findOne({ where: { id: dto.customerId, ownerApiKeyId } });
      if (!customer) throw new NotFoundException('Customer not found');
    }

    invoice = await this.invoiceRepo.save(invoice);

    // 4. Generate PDF
    try {
      const generated = await this.pdfGenerator.generateInvoicePdf(invoice, profile, ownerApiKeyId);
      invoice.pdfPath = generated.filePath;
      await this.invoiceRepo.save(invoice);
    } catch (err: any) {
      this.logger.error(`Failed to generate PDF for ${invoice.invoiceNumber}: ${err.message}`);
    }

    // Fire outgoing webhook for creation
    void this.emitOutgoingWebhook(docType === 'quotation' ? 'quotation.created' : 'invoice.created', {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      documentType: invoice.documentType,
      customerName: invoice.customerName,
      customerPhone: invoice.customerPhone,
      grandTotal: invoice.grandTotal,
      status: invoice.status,
      source: invoice.source,
      date: invoice.date,
    }, ownerApiKeyId);

    // 5. Send via WhatsApp if requested
    let whatsappError: string | undefined;
    if (dto.sendWhatsApp && cleanPhone) {
      try {
        await this.sendInvoiceWhatsApp(invoice.id, dto.sessionId, undefined, ownerApiKeyId);
        invoice = await this.getInvoice(invoice.id, ownerApiKeyId);
      } catch (err: any) {
        whatsappError = err?.message || 'WhatsApp dispatch failed';
        this.logger.warn(`Could not dispatch WhatsApp message: ${whatsappError}`);
      }
    }

    return whatsappError ? ({ ...invoice, whatsappError } as Invoice & { whatsappError?: string }) : invoice;
  }

  resolveCandidatePhones(rawPhone: string, sessionPhone?: string | null): string[] {
    const clean = rawPhone.replace(/[^0-9]/g, '').replace(/^0+/, '');
    if (!clean) return [];
    const candidates = [clean];

    if (clean.length === 10) {
      let prefix = '';
      const sessionDigits = (sessionPhone || '').replace(/[^0-9]/g, '');
      if (sessionDigits.length > 10) {
        prefix = sessionDigits.slice(0, sessionDigits.length - 10);
      } else if (/^[6-9]\d{9}$/.test(clean)) {
        prefix = '91';
      }
      if (prefix && !clean.startsWith(prefix)) {
        candidates.push(`${prefix}${clean}`);
      }
    }

    return candidates;
  }

  async resolveActiveSession(
    customSessionId?: string,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<Session> {
    let session: Session | null = null;
    if (customSessionId) {
      session = await this.sessionRepo.findOne({
        where: { id: customSessionId, ...(ownerApiKeyId === LEGACY_INVOICE_OWNER ? {} : { ownerApiKeyId }) },
      });
    }
    if (!session) {
      session = await this.sessionRepo.findOne({
        where: {
          status: SessionStatus.READY,
          ...(ownerApiKeyId === LEGACY_INVOICE_OWNER ? {} : { ownerApiKeyId }),
        },
      });
    }
    if (!session) {
      session = await this.sessionRepo.findOne({
        where: ownerApiKeyId === LEGACY_INVOICE_OWNER ? {} : { ownerApiKeyId },
      });
    }
    if (!session) {
      throw new BadRequestException('No WhatsApp session found. Please start a session in Sessions tab first.');
    }
    return session;
  }

  async checkWhatsAppNumber(
    rawPhone: string,
    customSessionId?: string,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<{ exists: boolean; phone: string; whatsappId?: string | null; reason?: string; message?: string }> {
    let session: Session | null = null;
    if (customSessionId) {
      session = await this.sessionRepo.findOne({
        where: { id: customSessionId, ...(ownerApiKeyId === LEGACY_INVOICE_OWNER ? {} : { ownerApiKeyId }) },
      });
    }
    if (!session) {
      session = await this.sessionRepo.findOne({
        where: {
          status: SessionStatus.READY,
          ...(ownerApiKeyId === LEGACY_INVOICE_OWNER ? {} : { ownerApiKeyId }),
        },
      });
    }
    if (!session || session.status !== SessionStatus.READY) {
      return {
        exists: false,
        phone: rawPhone.replace(/[^0-9]/g, ''),
        reason: 'no_session',
        message:
          'No active WhatsApp session is connected. Please start and connect a session in the Sessions tab first.',
      };
    }

    const candidates = this.resolveCandidatePhones(rawPhone, session.phone);
    if (candidates.length === 0) {
      return {
        exists: false,
        phone: '',
        reason: 'invalid_phone',
        message: 'Please enter a valid WhatsApp phone number.',
      };
    }

    for (const candidate of candidates) {
      try {
        const whatsappId = await this.contactService.getNumberId(session.id, candidate);
        if (whatsappId) {
          const resolvedPhone = whatsappId.split('@')[0] || candidate;
          return {
            exists: true,
            phone: resolvedPhone,
            whatsappId,
          };
        }
      } catch (err: any) {
        this.logger.warn(`WhatsApp number check failed for ${candidate}: ${err?.message || err}`);
        return {
          exists: false,
          phone: candidates[0],
          reason: 'check_failed',
          message: err?.message || 'Could not verify the number on WhatsApp right now.',
        };
      }
    }

    return {
      exists: false,
      phone: candidates[0],
      reason: 'not_registered',
      message: `The number +${candidates[0]} is not registered on WhatsApp.`,
    };
  }

  async sendInvoiceWhatsApp(
    invoiceId: string,
    customSessionId?: string,
    overrideChatId?: string,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<{ success: boolean; message: string }> {
    const invoice = await this.getInvoice(invoiceId, ownerApiKeyId);
    const profile = await this.getProfile(ownerApiKeyId);

    if (!invoice.customerPhone && !overrideChatId) {
      throw new BadRequestException('Customer phone number is required to send WhatsApp invoice');
    }

    // Ensure PDF exists and matches latest status
    let pdfBuffer: Buffer | null = null;
    if (invoice.pdfPath && fs.existsSync(invoice.pdfPath)) {
      try {
        const existing = fs.readFileSync(invoice.pdfPath);
        if (existing && existing.length > 0) pdfBuffer = existing;
      } catch {
        pdfBuffer = null;
      }
    }
    if (!pdfBuffer || pdfBuffer.length === 0) {
      const generated = await this.pdfGenerator.generateInvoicePdf(invoice, profile, ownerApiKeyId);
      invoice.pdfPath = generated.filePath;
      pdfBuffer = generated.buffer;
      await this.invoiceRepo.save(invoice);
    }

    const pdfBase64 = pdfBuffer.toString('base64');
    if (!pdfBase64) {
      throw new BadRequestException('Failed to generate base64 for invoice PDF');
    }

    const currency = profile.currency || 'Rs. ';
    const isQuotation = invoice.documentType === 'quotation';
    const isPaid = invoice.status === 'paid';

    const botGuideLines = profile.autoReplyBotEnabled
      ? `• Reply *BILL* / *HISTORY* → Latest invoice PDF & pending balance\n` +
        `• Reply *HELP* or ask any question → Products, prices & instant AI support`
      : '';

    let textMessage: string;
    if (isQuotation) {
      textMessage =
        `*📋 QUOTATION #${invoice.invoiceNumber}*\n` +
        `*${profile.name || 'Our Store'}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Hello *${invoice.customerName}*,\n\n` +
        `Here is your requested quotation/estimate:\n\n` +
        `📅 *Date:* ${invoice.date}\n` +
        `💰 *Estimated Total:* ${currency}${invoice.grandTotal.toFixed(2)}\n\n` +
        `📌 *Quick Reply Options:*\n` +
        `• Reply *YES* or *CONFIRM* → Approve & get official Tax Invoice PDF\n` +
        (botGuideLines ? `${botGuideLines}\n` : '') +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `_${profile.terms || 'Thank you!'}_`;
    } else if (isPaid) {
      textMessage =
        `*✅ PAYMENT RECEIPT #${invoice.invoiceNumber}*\n` +
        `*${profile.name || 'Our Store'}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Hello *${invoice.customerName}*,\n\n` +
        `We have verified your payment! Your official *PAID* receipt is attached below.\n\n` +
        `📅 *Date:* ${invoice.date}\n` +
        `💰 *Amount Paid:* ${currency}${invoice.grandTotal.toFixed(2)}\n` +
        `✅ *Status:* PAID\n` +
        (botGuideLines ? `\n📌 *Quick Reply Options:*\n${botGuideLines}\n` : '') +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `_${profile.terms || 'Thank you for your payment!'}_`;
    } else {
      textMessage =
        `*🧾 INVOICE #${invoice.invoiceNumber}*\n` +
        `*${profile.name || 'Our Store'}*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Hello *${invoice.customerName}*,\n\n` +
        `Thank you for your business! Your invoice details:\n\n` +
        `📅 *Date:* ${invoice.date}\n` +
        `💰 *Total Amount:* ${currency}${invoice.grandTotal.toFixed(2)}\n\n` +
        `Your official invoice PDF has been attached below.\n\n` +
        `📌 *Quick Reply Options:*\n` +
        `• 📸 *Send Payment Screenshot* in this chat → Get *PAID* receipt\n` +
        (botGuideLines ? `${botGuideLines}\n` : '') +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `_${profile.terms || 'Thank you!'}_`;
    }

    let sentTarget: string | null = null;
    let docMessageId: string | null = null;
    let lastError: any = null;

    if (profile.whatsappProvider === 'meta_cloud') {
      if (!profile.metaPhoneNumberId || !profile.metaAccessToken) {
        throw new BadRequestException(
          'Meta Cloud API selected, but Phone Number ID or Access Token is missing in Bot & Webhooks settings.',
        );
      }
      const rawTarget = (overrideChatId || invoice.customerPhone || '').replace(/@.*$/, '').replace(/[^0-9]/g, '');
      if (!rawTarget) throw new BadRequestException('Customer phone number is invalid');

      await this.metaCloudService.sendText(
        profile.metaPhoneNumberId,
        profile.metaAccessToken,
        rawTarget,
        textMessage,
      );
      const docRes = await this.metaCloudService.uploadAndSendDocument(
        profile.metaPhoneNumberId,
        profile.metaAccessToken,
        rawTarget,
        invoice.pdfPath!,
        `${invoice.invoiceNumber}.pdf`,
        `${isQuotation ? '📋 Quotation' : isPaid ? '✅ Paid Receipt' : '🧾 Invoice'} ${invoice.invoiceNumber} - ${profile.name || ''}`,
      );
      sentTarget = rawTarget;
      docMessageId = docRes?.messageId || null;

      if (profile.autoReplyBotEnabled || isQuotation) {
        try {
          const buttons = isQuotation
            ? [
                { id: 'confirm_quote', title: '✅ Confirm' },
                { id: 'latest_bill', title: '📄 BILL' },
                { id: 'price_list', title: '🛍️ HELP' },
              ]
            : [
                { id: 'latest_bill', title: '📄 BILL' },
                { id: 'price_list', title: '🛍️ HELP' },
                { id: 'payment_guide', title: '📸 Pay Guide' },
              ];
          await this.metaCloudService.sendInteractiveButtons(
            profile.metaPhoneNumberId,
            profile.metaAccessToken,
            rawTarget,
            {
              headerText: profile.name || 'BillFlow',
              bodyText: isQuotation
                ? `Tap a button below to confirm Quotation #${invoice.invoiceNumber}, get your latest bill, or view our price list:`
                : `Tap a button below for your latest bill, product price list, or payment guide:`,
              footerText: 'Instant WhatsApp Self-Service',
              buttons,
            },
          );
        } catch (metaMenuErr: any) {
          this.logger.warn(`Meta interactive buttons skipped: ${metaMenuErr?.message || metaMenuErr}`);
        }
      }
    } else {
      const session = await this.resolveActiveSession(customSessionId, ownerApiKeyId);
      const sessionId = session.id;
      const candidates = overrideChatId
        ? [overrideChatId]
        : this.resolveCandidatePhones(invoice.customerPhone, session.phone);

      if (candidates.length === 0) {
        throw new BadRequestException('Customer phone number is invalid');
      }

      let qrTextMessage = textMessage;
      let bizDigits = (session.phone || profile.phone || '').replace(/[^0-9]/g, '');
      if (bizDigits.length === 10) bizDigits = `91${bizDigits}`;
      if (bizDigits && (profile.autoReplyBotEnabled || isQuotation)) {
        const links: string[] = [];
        if (isQuotation) links.push(`✅ *Confirm Order:* https://wa.me/${bizDigits}?text=YES`);
        if (profile.autoReplyBotEnabled) {
          links.push(`📄 *Get Bill:* https://wa.me/${bizDigits}?text=BILL`);
          links.push(`🛍️ *Price List:* https://wa.me/${bizDigits}?text=HELP`);
        }
        if (links.length > 0) {
          qrTextMessage += `\n\n⚡ *Tap to Send Instantly:*\n${links.join('\n')}`;
        }
      }

      for (const candidate of candidates) {
        const chatId = candidate.includes('@') ? candidate : `${candidate}@c.us`;
        try {
          await this.messageService.sendText(sessionId, {
            chatId,
            text: qrTextMessage,
          });

          await new Promise(resolve => setTimeout(resolve, 1200));

          const docRes = await this.messageService.sendDocument(sessionId, {
            chatId,
            base64: pdfBase64,
            mimetype: 'application/pdf',
            filename: `${invoice.invoiceNumber}.pdf`,
            caption: `${isQuotation ? '📋 Quotation' : isPaid ? '✅ Paid Receipt' : '🧾 Invoice'} ${invoice.invoiceNumber} - ${profile.name || ''}`,
          });

          sentTarget = candidate.replace(/@.*$/, '');
          docMessageId = docRes?.messageId || null;
          break;
        } catch (err: any) {
          lastError = err;
          const msg = String(err?.message || '');
          const isUnregistered = /not registered|unreachable/i.test(msg);
          if (isUnregistered && candidate !== candidates[candidates.length - 1]) {
            this.logger.log(`Number ${candidate} unregistered on WhatsApp, trying with country prefix fallback...`);
            continue;
          }
          throw err;
        }
      }
    }

    if (!sentTarget) {
      throw lastError || new BadRequestException('Failed to dispatch WhatsApp invoice');
    }

    if (!overrideChatId && sentTarget !== invoice.customerPhone) {
      const previousPhone = invoice.customerPhone;
      invoice.customerPhone = sentTarget;
      if (invoice.customerId) {
        const cust = await this.customerRepo.findOne({
          where: { id: invoice.customerId, ownerApiKeyId },
        });
        if (cust && cust.phone === previousPhone) {
          cust.phone = sentTarget;
          await this.customerRepo.save(cust);
        }
      }
    }

    if (!isPaid && invoice.status !== 'converted') {
      invoice.status = 'sent';
    }
    invoice.sentAt = new Date();
    if (docMessageId) {
      invoice.whatsappMessageId = docMessageId;
      invoice.deliveryStatus = 'sent';
    }
    await this.invoiceRepo.save(invoice);

    void this.emitOutgoingWebhook(isQuotation ? 'quotation.sent' : 'invoice.sent', {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      customerPhone: invoice.customerPhone,
      grandTotal: invoice.grandTotal,
      status: invoice.status,
      whatsappMessageId: invoice.whatsappMessageId,
    }, ownerApiKeyId);

    return { success: true, message: `${isQuotation ? 'Quotation' : 'Invoice'} sent successfully to +${sentTarget}` };
  }

  // ── Feature 2: Payment Proof & Mark Paid ─────────────────────
  async submitPaymentProof(
    invoiceId: string,
    media: { mimetype?: string; data?: string; filename?: string },
    note?: string,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<Invoice> {
    const invoice = await this.getInvoice(invoiceId, ownerApiKeyId);
    if (!media?.data) {
      throw new BadRequestException('No image payload found in payment screenshot');
    }

    const safeOwner = ownerApiKeyId.replace(/[^A-Za-z0-9_-]/g, '_');
    const proofsDir = path.resolve(process.cwd(), 'data', 'invoices', safeOwner, 'proofs');
    if (!fs.existsSync(proofsDir)) {
      fs.mkdirSync(proofsDir, { recursive: true });
    }

    const cleanBase64 = media.data.replace(/^data:[^,]*;base64,/i, '');
    const ext = media.mimetype?.includes('png') ? 'png' : media.mimetype?.includes('webp') ? 'webp' : 'jpg';
    const safeInvoiceNumber = invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '_');
    const fileName = `${safeInvoiceNumber}-${Date.now()}.${ext}`;
    const filePath = path.join(proofsDir, fileName);
    fs.writeFileSync(filePath, Buffer.from(cleanBase64, 'base64'));

    invoice.paymentProofPath = filePath;
    invoice.paymentProofStatus = 'pending_review';
    invoice.paymentProofSubmittedAt = new Date();
    invoice.paymentProofNote = note || 'Payment screenshot received via WhatsApp';
    await this.invoiceRepo.save(invoice);

    this.recordActivity(
      'payment_proof',
      `Payment Screenshot Received (${invoice.invoiceNumber})`,
      `${invoice.customerName} (+${invoice.customerPhone}) uploaded payment proof`,
      'ok',
      ownerApiKeyId,
    );

    void this.emitOutgoingWebhook('invoice.payment_proof', {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      customerPhone: invoice.customerPhone,
      grandTotal: invoice.grandTotal,
      paymentProofStatus: invoice.paymentProofStatus,
    }, ownerApiKeyId);

    void this.notifyOwner(
      `📸 *Payment Proof Received!*\nInvoice: *#${invoice.invoiceNumber}*\nCustomer: *${invoice.customerName}* (+${invoice.customerPhone})\nAmount: ${invoice.grandTotal.toFixed(2)}\nOpen BillFlow Dashboard to Approve & Mark Paid.`,
      ownerApiKeyId,
    );

    return invoice;
  }

  async approvePaymentAndSendReceipt(
    invoiceId: string,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<Invoice> {
    const invoice = await this.getInvoice(invoiceId, ownerApiKeyId);
    const profile = await this.getProfile(ownerApiKeyId);

    invoice.status = 'paid';
    invoice.paidAt = new Date();
    if (invoice.paymentProofStatus === 'pending_review' || invoice.paymentProofPath) {
      invoice.paymentProofStatus = 'approved';
    }

    // Regenerate PDF with crisp PAID stamp
    const generated = await this.pdfGenerator.generateInvoicePdf(invoice, profile, ownerApiKeyId);
    invoice.pdfPath = generated.filePath;
    await this.invoiceRepo.save(invoice);

    // Send PAID Receipt on WhatsApp (best effort)
    try {
      await this.sendInvoiceWhatsApp(invoice.id, undefined, undefined, ownerApiKeyId);
    } catch (err: any) {
      this.logger.warn(`Marked paid but failed to send receipt on WhatsApp: ${err.message}`);
    }

    this.recordActivity(
      'payment_proof',
      `Payment Approved (${invoice.invoiceNumber})`,
      `Marked PAID and receipt sent to ${invoice.customerName}`,
      'ok',
      ownerApiKeyId,
    );

    void this.emitOutgoingWebhook('invoice.paid', {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      customerPhone: invoice.customerPhone,
      grandTotal: invoice.grandTotal,
      paidAt: invoice.paidAt,
    }, ownerApiKeyId);

    return this.getInvoice(invoice.id, ownerApiKeyId);
  }

  async rejectPaymentProof(
    invoiceId: string,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<Invoice> {
    const invoice = await this.getInvoice(invoiceId, ownerApiKeyId);
    invoice.paymentProofStatus = 'rejected';
    await this.invoiceRepo.save(invoice);

    try {
      const session = await this.resolveActiveSession(undefined, ownerApiKeyId);
      if (session.status === SessionStatus.READY && invoice.customerPhone) {
        const candidates = this.resolveCandidatePhones(invoice.customerPhone, session.phone);
        const target = candidates[candidates.length - 1] || invoice.customerPhone;
        await this.messageService.sendText(session.id, {
          chatId: `${target}@c.us`,
          text: `⚠️ Hello *${invoice.customerName}*, the payment screenshot for *#${invoice.invoiceNumber}* could not be verified. Please share a clear screenshot showing the transaction ID / UTR.`,
        });
      }
    } catch (err: any) {
      this.logger.warn(`Failed to notify customer of proof rejection: ${err.message}`);
    }

    this.recordActivity(
      'payment_proof',
      `Payment Proof Rejected (${invoice.invoiceNumber})`,
      `${invoice.customerName} asked to re-upload clear screenshot`,
      'warn',
      ownerApiKeyId,
    );

    return invoice;
  }

  // ── Feature 3: Live Delivery / Read Receipt Tracking ─────────
  async handleMessageAck(messageId: string, rawStatus: string): Promise<void> {
    if (!messageId) return;
    const invoice = await this.invoiceRepo.findOne({ where: { whatsappMessageId: messageId } });
    if (!invoice) return;

    const status = String(rawStatus || '').toLowerCase();
    const rank: Record<string, number> = { sent: 1, delivered: 2, read: 3, played: 3, failed: 0 };
    const currentRank = rank[invoice.deliveryStatus || 'sent'] ?? 1;

    let changed = false;
    if ((status === 'read' || status === 'played') && currentRank < 3) {
      invoice.deliveryStatus = 'read';
      invoice.readAt = new Date();
      if (!invoice.deliveredAt) invoice.deliveredAt = new Date();
      changed = true;
    } else if (status === 'delivered' && currentRank < 2) {
      invoice.deliveryStatus = 'delivered';
      invoice.deliveredAt = new Date();
      changed = true;
    } else if (status === 'failed' && currentRank <= 1) {
      invoice.deliveryStatus = 'failed';
      changed = true;
    }

    if (changed) {
      await this.invoiceRepo.save(invoice);
      this.recordActivity(
        'ack',
        `Invoice ${invoice.invoiceNumber} ${invoice.deliveryStatus === 'read' ? 'Seen 👁️' : invoice.deliveryStatus}`,
        `${invoice.customerName} (+${invoice.customerPhone})`,
        invoice.deliveryStatus === 'failed' ? 'error' : 'ok',
        invoice.ownerApiKeyId,
      );
    }
  }

  // ── Feature 4: Quotation → Final Invoice Conversion ──────────
  async convertQuotationToInvoice(
    quotationId: string,
    sendWhatsApp = true,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<{ quotation: Invoice; invoice: Invoice }> {
    const quotation = await this.getInvoice(quotationId, ownerApiKeyId);
    if (quotation.documentType !== 'quotation') {
      throw new BadRequestException('Only quotations can be converted to an invoice');
    }
    if (quotation.convertedInvoiceId) {
      const existing = await this.getInvoice(quotation.convertedInvoiceId, ownerApiKeyId);
      return { quotation, invoice: existing };
    }

    let items: InvoiceItem[] = [];
    try {
      items = JSON.parse(quotation.itemsJson || '[]');
    } catch {
      items = [];
    }

    const newInvoice = await this.createInvoice({
      customerId: quotation.customerId || undefined,
      customerName: quotation.customerName,
      customerPhone: quotation.customerPhone,
      customerAddress: quotation.customerAddress || undefined,
      items: items.map(it => ({ name: it.name, quantity: it.quantity, rate: it.rate })),
      taxRate: quotation.taxRate,
      discount: quotation.discount,
      notes: quotation.notes || `Converted from Quotation #${quotation.invoiceNumber}`,
      date: new Date().toISOString().slice(0, 10),
      sendWhatsApp,
      documentType: 'invoice',
      source: 'quotation',
    }, ownerApiKeyId);

    quotation.status = 'converted';
    quotation.convertedInvoiceId = newInvoice.id;
    await this.invoiceRepo.save(quotation);

    this.recordActivity(
      'quotation',
      `Quotation ${quotation.invoiceNumber} → ${newInvoice.invoiceNumber}`,
      `Converted to final invoice for ${quotation.customerName}`,
      'ok',
      ownerApiKeyId,
    );

    void this.emitOutgoingWebhook('quotation.converted', {
      quotationId: quotation.id,
      quotationNumber: quotation.invoiceNumber,
      invoiceId: newInvoice.id,
      invoiceNumber: newInvoice.invoiceNumber,
      customerName: newInvoice.customerName,
      customerPhone: newInvoice.customerPhone,
      grandTotal: newInvoice.grandTotal,
    }, ownerApiKeyId);

    return { quotation, invoice: newInvoice };
  }

  // ── Feature 5: Incoming & Outgoing External Webhooks ─────────
  async handleIncomingOrderWebhook(dto: IncomingOrderWebhookDto, providedSecret?: string): Promise<Invoice> {
    if (!providedSecret) throw new UnauthorizedException('Invalid BillFlow webhook secret');
    const profile = await this.profileRepo.findOne({ where: { incomingWebhookSecret: providedSecret } });
    if (!profile || !profile.incomingWebhookSecret) {
      throw new UnauthorizedException('Invalid BillFlow webhook secret');
    }
    const ownerApiKeyId = profile.ownerApiKeyId || LEGACY_INVOICE_OWNER;

    const cleanDigits = (dto.customerPhone || '').replace(/[^0-9]/g, '');
    if (!cleanDigits) {
      throw new BadRequestException('Valid customerPhone is required');
    }

    // Upsert customer by matching phone or last 10 digits
    const allCustomers = await this.getCustomers(ownerApiKeyId);
    const last10 = cleanDigits.length >= 10 ? cleanDigits.slice(-10) : cleanDigits;
    let customer = allCustomers.find(c => {
      const cDigits = c.phone.replace(/[^0-9]/g, '');
      return cDigits === cleanDigits || (last10.length === 10 && cDigits.endsWith(last10));
    });

    if (!customer) {
      customer = await this.createCustomer({
        name: dto.customerName,
        phone: cleanDigits,
        address: dto.customerAddress,
      }, ownerApiKeyId);
    }

    const created = await this.createInvoice({
      customerId: customer.id,
      customerName: dto.customerName || customer.name,
      customerPhone: cleanDigits,
      customerAddress: dto.customerAddress || customer.address || undefined,
      items: dto.items,
      taxRate: dto.taxRate ?? 0,
      discount: dto.discount ?? 0,
      notes: dto.notes,
      date: dto.date,
      sendWhatsApp: dto.sendWhatsApp !== false,
      documentType: dto.documentType === 'quotation' ? 'quotation' : 'invoice',
      source: 'webhook',
    }, ownerApiKeyId);

    this.recordActivity(
      'incoming_webhook',
      `Incoming Order → ${created.invoiceNumber}`,
      `Auto-billed ${created.customerName} (+${created.customerPhone}) for ${profile.currency || 'Rs. '}${created.grandTotal.toFixed(2)}`,
      'ok',
      ownerApiKeyId,
    );

    void this.notifyOwner(
      `🛒 *New Auto-Order Billed!*\nDoc: *#${created.invoiceNumber}*\nCustomer: *${created.customerName}* (+${created.customerPhone})\nTotal: ${profile.currency || 'Rs. '}${created.grandTotal.toFixed(2)}`,
      ownerApiKeyId,
    );

    return created;
  }

  async emitOutgoingWebhook(
    event: string,
    data: unknown,
    ownerApiKeyId = LEGACY_INVOICE_OWNER,
  ): Promise<{ delivered: boolean; status?: number; error?: string }> {
    const profile = await this.getProfile(ownerApiKeyId);
    const url = (profile.outgoingWebhookUrl || '').trim();
    if (!url) return { delivered: false, error: 'No outgoing webhook URL configured' };

    const bodyObj = {
      event,
      timestamp: new Date().toISOString(),
      source: 'BillFlow',
      businessName: profile.name,
      data,
    };
    const bodyString = JSON.stringify(bodyObj);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'BillFlow-Webhook/1.0',
      'X-BillFlow-Event': event,
    };

    if (profile.outgoingWebhookSecret) {
      const sig = crypto.createHmac('sha256', profile.outgoingWebhookSecret).update(bodyString).digest('hex');
      headers['X-BillFlow-Signature'] = `sha256=${sig}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      return await withSafeFetch(url, {
        method: 'POST',
        headers,
        body: bodyString,
        signal: controller.signal,
      }, res => {
        if (!res.ok) {
          this.recordActivity(
            'outgoing_webhook',
            `Outgoing ${event} (${res.status})`,
            `Target: ${url}`,
            'warn',
            ownerApiKeyId,
          );
          return { delivered: false, status: res.status, error: `HTTP ${res.status}` };
        }
        this.recordActivity(
          'outgoing_webhook',
          `Outgoing ${event} (${res.status})`,
          `Delivered to ${url}`,
          'ok',
          ownerApiKeyId,
        );
        return { delivered: true, status: res.status };
      });
    } catch (err: any) {
      const errMsg = redactSsrfError(err, this.logger, 'invoice outgoing webhook');
      this.logger.warn(`Outgoing webhook ${event} failed: ${errMsg}`);
      this.recordActivity('outgoing_webhook', `Outgoing ${event} Failed`, errMsg, 'error', ownerApiKeyId);
      return { delivered: false, error: errMsg };
    } finally {
      clearTimeout(timer);
    }
  }

  async testOutgoingWebhook(ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<{ delivered: boolean; status?: number; error?: string }> {
    return this.emitOutgoingWebhook('billflow.test', {
      message: 'Hello from BillFlow! Your outgoing webhook connection is working.',
      testedAt: new Date().toISOString(),
    }, ownerApiKeyId);
  }

  async notifyOwner(text: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<void> {
    try {
      const profile = await this.getProfile(ownerApiKeyId);
      if (!profile.notifyOwnerOnEvents || !profile.ownerPhone) return;
      if (profile.whatsappProvider === 'meta_cloud' && profile.metaPhoneNumberId && profile.metaAccessToken) {
        await this.metaCloudService.sendText(profile.metaPhoneNumberId, profile.metaAccessToken, profile.ownerPhone, text);
        return;
      }
      const session = await this.resolveActiveSession(undefined, ownerApiKeyId);
      if (session.status !== SessionStatus.READY) return;
      const candidates = this.resolveCandidatePhones(profile.ownerPhone, session.phone);
      const target = candidates[candidates.length - 1] || profile.ownerPhone.replace(/[^0-9]/g, '');
      if (!target) return;
      await this.messageService.sendText(session.id, {
        chatId: `${target}@c.us`,
        text,
      });
    } catch (err: any) {
      this.logger.warn(`Owner notification failed: ${err.message}`);
    }
  }

  // ── Helper for Customer Bot Matching (handles 10-digit + 91 suffix) ─
  async findDocsForPhone(rawDigits: string, ownerApiKeyId = LEGACY_INVOICE_OWNER): Promise<{
    customer: InvoiceCustomer | null;
    invoices: Invoice[];
    openQuotations: Invoice[];
  }> {
    const clean = rawDigits.replace(/[^0-9]/g, '');
    const last10 = clean.length >= 10 ? clean.slice(-10) : clean;

    const matchesPhone = (candidate: string | null | undefined): boolean => {
      if (!candidate) return false;
      const d = candidate.replace(/[^0-9]/g, '');
      if (!d) return false;
      return d === clean || (last10.length === 10 && d.endsWith(last10));
    };

    const allCustomers = await this.getCustomers(ownerApiKeyId);
    const customer = allCustomers.find(c => matchesPhone(c.phone)) || null;

    const allDocs = await this.getInvoices(ownerApiKeyId);
    const matchingDocs = allDocs.filter(inv => matchesPhone(inv.customerPhone) || (customer && inv.customerId === customer.id));

    return {
      customer,
      invoices: matchingDocs.filter(d => d.documentType !== 'quotation'),
      openQuotations: matchingDocs.filter(d => d.documentType === 'quotation' && d.status !== 'converted' && !d.convertedInvoiceId),
    };
  }
}
