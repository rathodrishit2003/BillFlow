import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import * as fs from 'fs';

const META_GRAPH_VERSION = 'v21.0';
const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

export interface MetaListRow {
  id: string;
  title: string;
  description?: string;
}

export interface MetaListSection {
  title: string;
  rows: MetaListRow[];
}

export interface MetaButtonOption {
  id: string;
  title: string;
}

@Injectable()
export class MetaCloudService {
  private readonly logger = new Logger(MetaCloudService.name);

  private normalizeRecipient(phone: string): string {
    const digits = (phone || '').replace(/[^0-9]/g, '');
    if (digits.length === 10) return `91${digits}`;
    return digits;
  }

  private async postMessages(
    phoneNumberId: string,
    accessToken: string,
    payload: Record<string, unknown>,
  ): Promise<{ messageId: string | null }> {
    const res = await fetch(`${META_GRAPH_BASE}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        ...payload,
      }),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data?.error?.message || `Meta Cloud API HTTP ${res.status}`;
      this.logger.warn(`Meta Cloud API send failed: ${errMsg}`);
      throw new BadRequestException(`Meta Cloud API Error: ${errMsg}`);
    }
    const messageId = data?.messages?.[0]?.id || null;
    return { messageId };
  }

  async sendText(
    phoneNumberId: string,
    accessToken: string,
    toPhone: string,
    text: string,
  ): Promise<{ messageId: string | null }> {
    return this.postMessages(phoneNumberId, accessToken, {
      to: this.normalizeRecipient(toPhone),
      type: 'text',
      text: { preview_url: false, body: text },
    });
  }

  async uploadAndSendDocument(
    phoneNumberId: string,
    accessToken: string,
    toPhone: string,
    filePath: string,
    filename: string,
    caption?: string,
  ): Promise<{ messageId: string | null }> {
    if (!fs.existsSync(filePath)) {
      throw new BadRequestException('PDF file not found for Meta upload');
    }

    const pdfBytes = fs.readFileSync(filePath);
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', 'application/pdf');
    form.append('file', new Blob([pdfBytes], { type: 'application/pdf' }), filename);

    const uploadRes = await fetch(`${META_GRAPH_BASE}/${encodeURIComponent(phoneNumberId)}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    const uploadData: any = await uploadRes.json().catch(() => ({}));
    if (!uploadRes.ok || !uploadData?.id) {
      const errMsg = uploadData?.error?.message || `Meta media upload HTTP ${uploadRes.status}`;
      throw new BadRequestException(`Meta Media Upload Error: ${errMsg}`);
    }

    return this.postMessages(phoneNumberId, accessToken, {
      to: this.normalizeRecipient(toPhone),
      type: 'document',
      document: {
        id: uploadData.id,
        filename,
        ...(caption ? { caption } : {}),
      },
    });
  }

  /**
   * Sends an official EPFO-style Interactive List Message ("See all options" bottom sheet).
   */
  async sendInteractiveList(
    phoneNumberId: string,
    accessToken: string,
    toPhone: string,
    params: {
      headerText?: string;
      bodyText: string;
      footerText?: string;
      buttonText: string;
      sections: MetaListSection[];
    },
  ): Promise<{ messageId: string | null }> {
    const interactive: Record<string, unknown> = {
      type: 'list',
      body: { text: params.bodyText },
      action: {
        button: params.buttonText.slice(0, 20),
        sections: params.sections.map(s => ({
          title: s.title.slice(0, 24),
          rows: s.rows.slice(0, 10).map(r => ({
            id: r.id,
            title: r.title.slice(0, 24),
            ...(r.description ? { description: r.description.slice(0, 72) } : {}),
          })),
        })),
      },
    };
    if (params.headerText) interactive.header = { type: 'text', text: params.headerText.slice(0, 60) };
    if (params.footerText) interactive.footer = { text: params.footerText.slice(0, 60) };

    return this.postMessages(phoneNumberId, accessToken, {
      to: this.normalizeRecipient(toPhone),
      type: 'interactive',
      interactive,
    });
  }

  /**
   * Sends up to 3 quick-reply buttons (e.g. Confirm Quotation / Latest Bill / Price List).
   */
  async sendInteractiveButtons(
    phoneNumberId: string,
    accessToken: string,
    toPhone: string,
    params: {
      headerText?: string;
      bodyText: string;
      footerText?: string;
      buttons: MetaButtonOption[];
    },
  ): Promise<{ messageId: string | null }> {
    const interactive: Record<string, unknown> = {
      type: 'button',
      body: { text: params.bodyText },
      action: {
        buttons: params.buttons.slice(0, 3).map(b => ({
          type: 'reply',
          reply: {
            id: b.id,
            title: b.title.slice(0, 20),
          },
        })),
      },
    };
    if (params.headerText) interactive.header = { type: 'text', text: params.headerText.slice(0, 60) };
    if (params.footerText) interactive.footer = { text: params.footerText.slice(0, 60) };

    return this.postMessages(phoneNumberId, accessToken, {
      to: this.normalizeRecipient(toPhone),
      type: 'interactive',
      interactive,
    });
  }

  async downloadMedia(
    accessToken: string,
    mediaId: string,
  ): Promise<{ mimetype: string; data: string } | null> {
    const metaRes = await fetch(`${META_GRAPH_BASE}/${encodeURIComponent(mediaId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!metaRes.ok) return null;
    const metaJson: any = await metaRes.json().catch(() => ({}));
    if (!metaJson?.url) return null;

    const fileRes = await fetch(metaJson.url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!fileRes.ok) return null;
    const buf = Buffer.from(await fileRes.arrayBuffer());
    return {
      mimetype: metaJson.mime_type || 'image/jpeg',
      data: buf.toString('base64'),
    };
  }
}
