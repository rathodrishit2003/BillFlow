import { Injectable, Logger } from '@nestjs/common';
import { BusinessProfile } from './entities/business-profile.entity';
import { InvoiceProduct } from './entities/product.entity';
import { Invoice } from './entities/invoice.entity';
import { InvoiceCustomer } from './entities/customer.entity';

export type AiBotAction = 'none' | 'bill_lookup' | 'catalog' | 'confirm_quote';

export interface AiBotInput {
  message: string;
  senderKey: string;
  profile: BusinessProfile;
  products: InvoiceProduct[];
  customer: InvoiceCustomer | null;
  invoices: Invoice[];
  openQuotations: Invoice[];
}

export interface AiBotResult {
  replyText: string;
  action: AiBotAction;
  providerUsed: 'builtin' | 'gemini' | 'openai';
}

const STOPWORDS = new Set([
  'hi', 'hello', 'hey', 'hii', 'hlw', 'namaste', 'please', 'pls', 'sir', 'madam',
  'bhai', 'ji', 'ka', 'ki', 'ke', 'ko', 'me', 'se', 'par', 'hai', 'he', 'ho', 'hain',
  'kya', 'kitna', 'kitne', 'batao', 'bataye', 'do', 'de', 'dena', 'bhejo', 'bhej',
  'chahiye', 'chaie', 'milega', 'mil', 'sakta', 'rate', 'price', 'cost', 'detail',
  'details', 'info', 'about', 'for', 'the', 'a', 'an', 'of', 'in', 'to', 'and', 'or',
  'is', 'are', 'what', 'how', 'much', 'need', 'want', 'send', 'give', 'show', 'can', 'you',
]);

@Injectable()
export class AiBotService {
  private readonly logger = new Logger(AiBotService.name);
  private readonly history = new Map<string, Array<{ role: 'user' | 'assistant'; content: string }>>();

  private pushHistory(key: string, role: 'user' | 'assistant', content: string) {
    const arr = this.history.get(key) || [];
    arr.push({ role, content });
    if (arr.length > 6) arr.splice(0, arr.length - 6);
    this.history.set(key, arr);
    if (this.history.size > 500) {
      const oldest = this.history.keys().next().value;
      if (oldest) this.history.delete(oldest);
    }
  }

  private buildSystemPrompt(input: AiBotInput): string {
    const { profile, products, customer, invoices, openQuotations } = input;
    const currency = profile.currency || 'Rs. ';

    const catalogLines =
      products.length > 0
        ? products
            .slice(0, 120)
            .map((p, idx) => {
              const priceInfo =
                p.onlyPumpRate && p.pumpSetRate
                  ? `Only Pump: ${currency}${p.onlyPumpRate} | Pump Set: ${currency}${p.pumpSetRate}`
                  : `${currency}${Number(p.rate).toFixed(2)}/${p.unit || 'pcs'}`;
              const extraSpecs = [p.category, p.model, p.hp ? `${p.hp} HP` : null, p.stage ? `${p.stage} Stg` : null, p.outlet ? `Outlet ${p.outlet}` : null, p.headRange]
                .filter(Boolean)
                .join(', ');
              return `${idx + 1}. ${p.name} — ${priceInfo}${p.sku ? ` [SKU: ${p.sku}]` : ''}${extraSpecs ? ` (${extraSpecs})` : ''}`;
            })
            .join('\n')
        : 'No products listed yet.';

    const unpaid = invoices.filter(i => i.status !== 'paid');
    const pendingTotal = unpaid.reduce((sum, i) => sum + (Number(i.grandTotal) || 0), 0);
    const customerSummary = customer
      ? `Customer Name: ${customer.name}\nTotal Invoices: ${invoices.length}\nPending Balance: ${currency}${pendingTotal.toFixed(2)}\nLatest Invoice: ${invoices[0] ? `#${invoices[0].invoiceNumber} (${currency}${invoices[0].grandTotal.toFixed(2)}, ${invoices[0].status})` : 'None'}\nOpen Quotations: ${openQuotations.map(q => `#${q.invoiceNumber} (${currency}${q.grandTotal.toFixed(2)})`).join(', ') || 'None'}`
      : 'Customer is not saved in records yet (new inquiry).';

    return [
      `You are the official WhatsApp Business Assistant for "${profile.name || 'our business'}".`,
      `Reply concisely in natural, polite WhatsApp style (match the customer's language: English, Hindi, or Hinglish).`,
      `ONLY state prices, products, and invoice details provided below. Never invent prices or products.`,
      ``,
      `BUSINESS DETAILS:`,
      `Name: ${profile.name || 'My Business'}`,
      profile.phone ? `Phone: ${profile.phone}` : '',
      profile.email ? `Email: ${profile.email}` : '',
      profile.address ? `Address: ${profile.address}` : '',
      profile.taxId ? `GSTIN/Tax ID: ${profile.taxId}` : '',
      profile.terms ? `Terms: ${profile.terms}` : '',
      profile.aiSystemPrompt ? `Custom Business Instructions:\n${profile.aiSystemPrompt}` : '',
      ``,
      `PRODUCT CATALOG:`,
      catalogLines,
      ``,
      `CUSTOMER ACCOUNT CONTEXT:`,
      customerSummary,
      ``,
      `SPECIAL ACTIONS (include tag ONLY at the very end if clearly requested):`,
      `- If customer asks to send/view their bill, invoice PDF, or history -> end with [ACTION:BILL_LOOKUP]`,
      `- If customer asks for full catalog / full price list -> end with [ACTION:CATALOG]`,
      `- If customer clearly confirms/approves an open quotation -> end with [ACTION:CONFIRM_QUOTE]`,
      `- Otherwise do NOT add any tag.`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  private parseActionTag(raw: string): { replyText: string; action: AiBotAction } {
    let action: AiBotAction = 'none';
    let replyText = raw.trim();
    if (/\[ACTION:BILL_LOOKUP\]/i.test(replyText)) {
      action = 'bill_lookup';
      replyText = replyText.replace(/\[ACTION:BILL_LOOKUP\]/gi, '').trim();
    } else if (/\[ACTION:CATALOG\]/i.test(replyText)) {
      action = 'catalog';
      replyText = replyText.replace(/\[ACTION:CATALOG\]/gi, '').trim();
    } else if (/\[ACTION:CONFIRM_QUOTE\]/i.test(replyText)) {
      action = 'confirm_quote';
      replyText = replyText.replace(/\[ACTION:CONFIRM_QUOTE\]/gi, '').trim();
    }
    return { replyText, action };
  }

  private async callGemini(apiKey: string, model: string, systemPrompt: string, history: Array<{ role: 'user' | 'assistant'; content: string }>, userMessage: string): Promise<string> {
    const modelId = (model || 'gemini-2.0-flash').trim();
    const contents = [
      ...history.map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: userMessage }] },
    ];

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.35, maxOutputTokens: 450 },
        }),
      },
    );
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
    }
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Empty Gemini response');
    return String(text);
  }

  private async callOpenAi(apiKey: string, model: string, systemPrompt: string, history: Array<{ role: 'user' | 'assistant'; content: string }>, userMessage: string): Promise<string> {
    const modelId = (model || 'gpt-4o-mini').trim();
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: modelId,
        temperature: 0.35,
        max_tokens: 450,
        messages: [
          { role: 'system', content: systemPrompt },
          ...history,
          { role: 'user', content: userMessage },
        ],
      }),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `OpenAI HTTP ${res.status}`);
    }
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error('Empty OpenAI response');
    return String(text);
  }

  private runBuiltinBot(input: AiBotInput): AiBotResult {
    const { message, profile, products, customer, invoices, openQuotations } = input;
    const lower = message.trim().toLowerCase();
    const currency = profile.currency || 'Rs. ';
    const bizName = profile.name || 'our business';

    // 1. Natural language quotation approval
    if (
      openQuotations.length > 0 &&
      /\b(confirm|approve|book|final|kar do|bhej do|haan|yes|ok)\b/i.test(lower) &&
      /\b(quote|quotation|estimate|order|bill|kar|yes|ok|confirm|approve|haan)\b/i.test(lower)
    ) {
      return { replyText: '', action: 'confirm_quote', providerUsed: 'builtin' };
    }

    // 2. Natural language bill / invoice / balance request
    if (/\b(bill|invoice|receipt|hisab|baki|due|balance|pending|udhar|statement|pdf)\b/i.test(lower)) {
      return { replyText: '', action: 'bill_lookup', providerUsed: 'builtin' };
    }

    // 3. Full catalog / price list request
    if (/\b(all product|full list|price list|catalog|catalogue|menu|rates|all items)\b/i.test(lower)) {
      return { replyText: '', action: 'catalog', providerUsed: 'builtin' };
    }

    // 4. Smart product search across name, description, sku
    const tokens = lower
      .replace(/[^a-z0-9.]+/g, ' ')
      .split(/\s+/)
      .filter(t => t.length >= 2 && !STOPWORDS.has(t));

    if (tokens.length > 0 && products.length > 0) {
      const scored = products
        .map(p => {
          const hay = `${p.name} ${p.category || ''} ${p.model || ''} ${p.hp || ''} ${p.stage || ''} ${p.outlet || ''} ${p.headRange || ''} ${p.description || ''} ${p.sku || ''}`.toLowerCase();
          const score = tokens.reduce((acc, tok) => (hay.includes(tok) ? acc + 1 : acc), 0);
          return { p, score };
        })
        .filter(x => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6);

      if (scored.length > 0) {
        const lines = scored
          .map(({ p }, idx) => {
            const priceText =
              p.onlyPumpRate && p.pumpSetRate
                ? `Only Pump: *${currency}${p.onlyPumpRate}* | Pump Set: *${currency}${p.pumpSetRate}*`
                : `*${currency}${Number(p.rate).toFixed(2)}* / ${p.unit || 'pcs'}`;
            const specs = [p.category, p.headRange].filter(Boolean).join(' • ');
            return `${idx + 1}. *${p.name}*\n   ${priceText}${specs ? `\n   _${specs}_` : ''}`;
          })
          .join('\n');

        return {
          replyText:
            `🔍 *Matching Products — ${bizName}*\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `${lines}\n\n` +
            `Reply *HELP* for full price list, or tell us which item & quantity you need for a quick Quotation!`,
          action: 'none',
          providerUsed: 'builtin',
        };
      }
    }

    // 5. Greeting or general inquiry
    const isGreeting = /^(hi|hello|hey|hii|hlw|namaste|good morning|good afternoon|good evening)\b/i.test(lower);
    const greetingPrefix = isGreeting
      ? `🙏 Welcome${customer ? ` *${customer.name}*` : ''} to *${bizName}*!\n\n`
      : `👋 Thank you for contacting *${bizName}*!\n\n`;

    const extraNotes = profile.aiSystemPrompt ? `ℹ️ ${profile.aiSystemPrompt.slice(0, 220)}\n\n` : '';
    const contactLine = profile.phone ? `\n📞 Support: *${profile.phone}*` : '';

    return {
      replyText:
        `${greetingPrefix}${extraNotes}` +
        `How can I help you today?\n` +
        `• Ask about any product or price (e.g. product name)\n` +
        `• Reply *HELP* for our Products & Price List\n` +
        `• Reply *BILL* for your latest invoice & pending balance\n` +
        `• Send a *Payment Screenshot* to get your PAID receipt` +
        contactLine,
      action: 'none',
      providerUsed: 'builtin',
    };
  }

  async generateReply(input: AiBotInput): Promise<AiBotResult> {
    const provider = input.profile.aiProvider || 'builtin';
    const apiKey = (input.profile.aiApiKey || '').trim();
    const priorHistory = this.history.get(input.senderKey) || [];

    if ((provider === 'gemini' || provider === 'openai') && apiKey) {
      try {
        const systemPrompt = this.buildSystemPrompt(input);
        const raw =
          provider === 'gemini'
            ? await this.callGemini(apiKey, input.profile.aiModel || '', systemPrompt, priorHistory, input.message)
            : await this.callOpenAi(apiKey, input.profile.aiModel || '', systemPrompt, priorHistory, input.message);

        const parsed = this.parseActionTag(raw);
        this.pushHistory(input.senderKey, 'user', input.message);
        if (parsed.replyText) {
          this.pushHistory(input.senderKey, 'assistant', parsed.replyText);
        }
        return {
          replyText: parsed.replyText,
          action: parsed.action,
          providerUsed: provider,
        };
      } catch (err: any) {
        this.logger.warn(`AI provider "${provider}" failed, falling back to built-in bot: ${err?.message || err}`);
      }
    }

    const fallback = this.runBuiltinBot(input);
    this.pushHistory(input.senderKey, 'user', input.message);
    if (fallback.replyText) {
      this.pushHistory(input.senderKey, 'assistant', fallback.replyText);
    }
    return fallback;
  }
}
