import { API_BASE_URL } from './api';
import { DASHBOARD_CSRF_HEADER, DASHBOARD_CSRF_HEADER_VALUE } from '../utils/authLifecycle';

export type PdfTemplateId = 'classic_gst' | 'modern_minimal' | 'compact_receipt' | 'technical_quote';

export interface CustomBotKeywordRule {
  id: string;
  keyword: string;
  matchType: 'exact' | 'contains';
  action: 'custom_text' | 'bill_lookup' | 'catalog' | 'confirm_quote';
  replyText?: string;
  enabled: boolean;
}

export interface BusinessProfile {
  id?: string;
  ownerApiKeyId?: string;
  name: string;
  logo: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  taxId: string | null;
  currency: string;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  nextQuotationNumber?: number;
  terms: string | null;
  autoReplyBotEnabled?: boolean;
  incomingWebhookSecret?: string | null;
  outgoingWebhookUrl?: string | null;
  outgoingWebhookSecret?: string | null;
  ownerPhone?: string | null;
  notifyOwnerOnEvents?: boolean;
  whatsappProvider?: 'qr_session' | 'meta_cloud';
  metaPhoneNumberId?: string | null;
  metaWabaId?: string | null;
  metaAccessToken?: string | null;
  metaVerifyToken?: string | null;
  aiProvider?: 'builtin' | 'gemini' | 'openai';
  aiApiKey?: string | null;
  aiModel?: string | null;
  aiSystemPrompt?: string | null;
  customKeywords?: CustomBotKeywordRule[] | null;
  pdfTemplate?: PdfTemplateId;
  pdfAccentColor?: string;
  upiId?: string | null;
  upiPayeeName?: string | null;
  showUpiQr?: boolean;
  bankDetails?: string | null;
  signatoryLabel?: string | null;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  tags?: string | null;
  taxId?: string | null;
}

export interface CampaignRecipient {
  name: string;
  phone: string;
  city?: string;
  status: 'pending' | 'sent' | 'failed';
  error?: string;
  sentAt?: string;
}

export interface InvoiceCampaign {
  id: string;
  name: string;
  messageTemplate: string;
  mediaBase64?: string | null;
  mediaFilename?: string | null;
  mediaMimeType?: string | null;
  recipientsJson: string;
  totalCount: number;
  sentCount: number;
  failedCount: number;
  delayMinSec: number;
  delayMaxSec: number;
  status: 'draft' | 'running' | 'paused' | 'completed' | 'stopped';
  createdAt: string;
}

export interface Product {
  id: string;
  name: string;
  description?: string | null;
  rate: number;
  sku?: string | null;
  unit: string;
  category?: string | null;
  model?: string | null;
  hp?: string | null;
  stage?: string | null;
  outlet?: string | null;
  headRange?: string | null;
  onlyPumpRate?: number | null;
  pumpSetRate?: number | null;
  ssImpellerExtraPerStage?: number | null;
}

export interface InvoiceItem {
  name: string;
  quantity: number;
  rate: number;
  amount: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  documentType?: 'invoice' | 'quotation' | string;
  convertedInvoiceId?: string | null;
  date: string;
  customerId?: string | null;
  customerName: string;
  customerPhone: string;
  customerAddress?: string | null;
  itemsJson: string;
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  discount: number;
  grandTotal: number;
  status: string;
  whatsappMessageId?: string | null;
  deliveryStatus?: 'sent' | 'delivered' | 'read' | 'failed' | string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  paidAt?: string | null;
  paymentProofPath?: string | null;
  paymentProofStatus?: 'pending_review' | 'approved' | 'rejected' | string | null;
  paymentProofSubmittedAt?: string | null;
  paymentProofNote?: string | null;
  source?: string;
  pdfPath?: string | null;
  notes?: string | null;
  sentAt?: string | null;
  createdAt: string;
  whatsappError?: string;
}

export interface InvoiceActivityLog {
  id: string;
  timestamp: string;
  type: 'bot' | 'ack' | 'payment_proof' | 'incoming_webhook' | 'outgoing_webhook' | 'quotation';
  title: string;
  details: string;
  status: 'ok' | 'warn' | 'error';
}

export interface CreateInvoicePayload {
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  items: Array<{ name: string; quantity: number; rate: number }>;
  taxRate?: number;
  discount?: number;
  notes?: string;
  date?: string;
  sendWhatsApp?: boolean;
  sessionId?: string;
  documentType?: 'invoice' | 'quotation';
}

const defaultHeaders = {
  'Content-Type': 'application/json',
  [DASHBOARD_CSRF_HEADER]: DASHBOARD_CSRF_HEADER_VALUE,
};

export const invoiceApi = {
  // Business Profile
  getProfile: async (): Promise<BusinessProfile> => {
    const res = await fetch(`${API_BASE_URL}/invoice/profile`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to fetch profile');
    return res.json();
  },
  updateProfile: async (data: Partial<BusinessProfile>): Promise<BusinessProfile> => {
    const res = await fetch(`${API_BASE_URL}/invoice/profile`, {
      method: 'PUT',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to update profile');
    return res.json();
  },
  previewSamplePdf: async (data: {
    pdfTemplate?: PdfTemplateId;
    pdfAccentColor?: string;
    upiId?: string;
    upiPayeeName?: string;
    showUpiQr?: boolean;
    bankDetails?: string;
    signatoryLabel?: string;
    documentType?: 'invoice' | 'quotation';
    markPaid?: boolean;
  }): Promise<Blob> => {
    const res = await fetch(`${API_BASE_URL}/invoice/pdf-preview`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to generate sample PDF preview');
    return res.blob();
  },

  // Customers
  getCustomers: async (): Promise<Customer[]> => {
    const res = await fetch(`${API_BASE_URL}/invoice/customers`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to fetch customers');
    return res.json();
  },
  createCustomer: async (data: Omit<Customer, 'id'>): Promise<Customer> => {
    const res = await fetch(`${API_BASE_URL}/invoice/customers`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to create customer');
    return res.json();
  },
  deleteCustomer: async (id: string): Promise<void> => {
    const res = await fetch(`${API_BASE_URL}/invoice/customers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: defaultHeaders,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to delete customer');
  },

  // Products
  getProducts: async (): Promise<Product[]> => {
    const res = await fetch(`${API_BASE_URL}/invoice/products`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to fetch products');
    return res.json();
  },
  createProduct: async (data: Omit<Product, 'id'>): Promise<Product> => {
    const res = await fetch(`${API_BASE_URL}/invoice/products`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to create product');
    return res.json();
  },
  importTrolkCatalog: async (
    replaceExisting = false,
  ): Promise<{ imported: number; skipped: number; total: number }> => {
    const res = await fetch(`${API_BASE_URL}/invoice/products/import-trolk`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify({ replaceExisting }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to import pump catalog');
    }
    return res.json();
  },
  deleteProduct: async (id: string): Promise<void> => {
    const res = await fetch(`${API_BASE_URL}/invoice/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: defaultHeaders,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to delete product');
  },

  // Invoices & Quotations
  getInvoices: async (): Promise<Invoice[]> => {
    const res = await fetch(`${API_BASE_URL}/invoice/invoices`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to fetch invoices');
    return res.json();
  },
  createInvoice: async (data: CreateInvoicePayload): Promise<Invoice> => {
    const res = await fetch(`${API_BASE_URL}/invoice/invoices`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to create invoice');
    }
    return res.json();
  },
  sendInvoice: async (id: string, sessionId?: string): Promise<{ success: boolean; message: string }> => {
    const res = await fetch(`${API_BASE_URL}/invoice/invoices/${encodeURIComponent(id)}/send`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify({ sessionId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to send invoice via WhatsApp');
    }
    return res.json();
  },
  approvePayment: async (id: string): Promise<Invoice> => {
    const res = await fetch(`${API_BASE_URL}/invoice/invoices/${encodeURIComponent(id)}/approve-payment`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to mark invoice as paid');
    }
    return res.json();
  },
  rejectPayment: async (id: string): Promise<Invoice> => {
    const res = await fetch(`${API_BASE_URL}/invoice/invoices/${encodeURIComponent(id)}/reject-payment`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to reject payment proof');
    return res.json();
  },
  convertQuotation: async (id: string): Promise<{ quotation: Invoice; invoice: Invoice }> => {
    const res = await fetch(`${API_BASE_URL}/invoice/quotations/${encodeURIComponent(id)}/convert`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to convert quotation');
    }
    return res.json();
  },
  checkWhatsApp: async (
    phone: string,
    sessionId?: string,
  ): Promise<{ exists: boolean; phone: string; whatsappId?: string | null; reason?: string; message?: string }> => {
    const res = await fetch(`${API_BASE_URL}/invoice/check-whatsapp`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify({ phone, sessionId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to check WhatsApp number');
    }
    return res.json();
  },
  getPdfUrl: (id: string): string => {
    return `${API_BASE_URL}/invoice/invoices/${encodeURIComponent(id)}/pdf`;
  },
  getProofUrl: (id: string): string => {
    return `${API_BASE_URL}/invoice/invoices/${encodeURIComponent(id)}/proof`;
  },

  // Webhooks & Activity
  getWebhookLogs: async (): Promise<InvoiceActivityLog[]> => {
    const res = await fetch(`${API_BASE_URL}/invoice/webhook/logs`, { credentials: 'include' });
    if (!res.ok) return [];
    return res.json();
  },
  testOutgoingWebhook: async (): Promise<{ delivered: boolean; status?: number; error?: string }> => {
    const res = await fetch(`${API_BASE_URL}/invoice/webhook/test-outgoing`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
    });
    return res.json();
  },
  triggerIncomingOrderTest: async (
    payload: Record<string, unknown>,
    secret: string,
  ): Promise<Invoice> => {
    const res = await fetch(`${API_BASE_URL}/invoice/webhook/order`, {
      method: 'POST',
      headers: {
        ...defaultHeaders,
        'X-BillFlow-Secret': secret,
      },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Incoming webhook test failed');
    }
    return res.json();
  },
  testAiBot: async (
    message: string,
  ): Promise<{ replyText: string; action: string; providerUsed: string }> => {
    const res = await fetch(`${API_BASE_URL}/invoice/bot/test`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify({ message }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'AI Bot test failed');
    }
    return res.json();
  },

  // Personalized WhatsApp Campaigns
  getCampaigns: async (): Promise<InvoiceCampaign[]> => {
    const res = await fetch(`${API_BASE_URL}/invoice/campaigns`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to load campaigns');
    return res.json();
  },
  createCampaign: async (data: {
    name: string;
    messageTemplate: string;
    mediaBase64?: string;
    mediaFilename?: string;
    mediaMimeType?: string;
    recipients: Array<{ name: string; phone: string; city?: string }>;
    delayMinSec?: number;
    delayMaxSec?: number;
    startImmediately?: boolean;
  }): Promise<InvoiceCampaign> => {
    const res = await fetch(`${API_BASE_URL}/invoice/campaigns`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to create campaign');
    }
    return res.json();
  },
  startCampaign: async (id: string): Promise<InvoiceCampaign> => {
    const res = await fetch(`${API_BASE_URL}/invoice/campaigns/${encodeURIComponent(id)}/start`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to start campaign');
    return res.json();
  },
  pauseCampaign: async (id: string): Promise<InvoiceCampaign> => {
    const res = await fetch(`${API_BASE_URL}/invoice/campaigns/${encodeURIComponent(id)}/pause`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to pause campaign');
    return res.json();
  },
  stopCampaign: async (id: string): Promise<InvoiceCampaign> => {
    const res = await fetch(`${API_BASE_URL}/invoice/campaigns/${encodeURIComponent(id)}/stop`, {
      method: 'POST',
      headers: defaultHeaders,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to stop campaign');
    return res.json();
  },
  deleteCampaign: async (id: string): Promise<void> => {
    const res = await fetch(`${API_BASE_URL}/invoice/campaigns/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: defaultHeaders,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to delete campaign');
  },
};
