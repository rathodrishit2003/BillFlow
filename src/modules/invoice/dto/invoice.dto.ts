import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsArray,
  IsIn,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateCustomerDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  phone!: string;

  @IsString()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsString()
  @IsOptional()
  city?: string;

  @IsString()
  @IsOptional()
  tags?: string;

  @IsString()
  @IsOptional()
  taxId?: string;
}

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsNumber()
  rate!: number;

  @IsString()
  @IsOptional()
  sku?: string;

  @IsString()
  @IsOptional()
  unit?: string;

  @IsString()
  @IsOptional()
  category?: string;

  @IsString()
  @IsOptional()
  model?: string;

  @IsString()
  @IsOptional()
  hp?: string;

  @IsString()
  @IsOptional()
  stage?: string;

  @IsString()
  @IsOptional()
  outlet?: string;

  @IsString()
  @IsOptional()
  headRange?: string;

  @IsNumber()
  @IsOptional()
  onlyPumpRate?: number;

  @IsNumber()
  @IsOptional()
  pumpSetRate?: number;

  @IsNumber()
  @IsOptional()
  ssImpellerExtraPerStage?: number;
}

export class BulkImportProductsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateProductDto)
  products!: CreateProductDto[];

  @IsBoolean()
  @IsOptional()
  replaceExisting?: boolean;
}

export class CreateInvoiceItemDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsNumber()
  quantity!: number;

  @IsNumber()
  rate!: number;

  @IsNumber()
  @IsOptional()
  amount?: number;
}

export class CreateInvoiceDto {
  @IsString()
  @IsOptional()
  customerId?: string;

  @IsString()
  @IsNotEmpty()
  customerName!: string;

  @IsString()
  @IsNotEmpty()
  customerPhone!: string;

  @IsString()
  @IsOptional()
  customerAddress?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateInvoiceItemDto)
  items!: CreateInvoiceItemDto[];

  @IsNumber()
  @IsOptional()
  taxRate?: number;

  @IsNumber()
  @IsOptional()
  discount?: number;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  date?: string;

  @IsString()
  @IsOptional()
  invoiceDate?: string;

  @IsString()
  @IsOptional()
  dueDate?: string;

  @IsBoolean()
  @IsOptional()
  sendWhatsApp?: boolean;

  @IsString()
  @IsOptional()
  sessionId?: string;

  @IsString()
  @IsOptional()
  documentType?: 'invoice' | 'quotation';

  @IsString()
  @IsOptional()
  source?: string;
}

export class UpdateProfileDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  logo?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsString()
  @IsOptional()
  city?: string;

  @IsString()
  @IsOptional()
  tags?: string;

  @IsString()
  @IsOptional()
  taxId?: string;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsString()
  @IsOptional()
  invoicePrefix?: string;

  @IsNumber()
  @IsOptional()
  nextInvoiceNumber?: number;

  @IsString()
  @IsOptional()
  terms?: string;

  @IsNumber()
  @IsOptional()
  nextQuotationNumber?: number;

  @IsBoolean()
  @IsOptional()
  autoReplyBotEnabled?: boolean;

  @IsString()
  @IsOptional()
  incomingWebhookSecret?: string;

  @IsString()
  @IsOptional()
  outgoingWebhookUrl?: string;

  @IsString()
  @IsOptional()
  outgoingWebhookSecret?: string;

  @IsString()
  @IsOptional()
  ownerPhone?: string;

  @IsBoolean()
  @IsOptional()
  notifyOwnerOnEvents?: boolean;

  @IsString()
  @IsOptional()
  whatsappProvider?: 'qr_session' | 'meta_cloud';

  @IsString()
  @IsOptional()
  metaPhoneNumberId?: string;

  @IsString()
  @IsOptional()
  metaWabaId?: string;

  @IsString()
  @IsOptional()
  metaAccessToken?: string;

  @IsString()
  @IsOptional()
  metaVerifyToken?: string;

  @IsString()
  @IsOptional()
  aiProvider?: 'builtin' | 'gemini' | 'openai';

  @IsString()
  @IsOptional()
  aiApiKey?: string;

  @IsString()
  @IsOptional()
  aiModel?: string;

  @IsString()
  @IsOptional()
  aiSystemPrompt?: string;

  @IsArray()
  @IsOptional()
  customKeywords?: Array<{
    id: string;
    keyword: string;
    matchType: 'exact' | 'contains';
    action: 'custom_text' | 'bill_lookup' | 'catalog' | 'confirm_quote';
    replyText?: string;
    enabled: boolean;
  }>;

  @IsIn(['classic_gst', 'modern_minimal', 'compact_receipt', 'technical_quote'])
  @IsOptional()
  pdfTemplate?: 'classic_gst' | 'modern_minimal' | 'compact_receipt' | 'technical_quote';

  @IsString()
  @IsOptional()
  pdfAccentColor?: string;

  @IsString()
  @IsOptional()
  upiId?: string;

  @IsString()
  @IsOptional()
  upiPayeeName?: string;

  @IsBoolean()
  @IsOptional()
  showUpiQr?: boolean;

  @IsString()
  @IsOptional()
  bankDetails?: string;

  @IsString()
  @IsOptional()
  signatoryLabel?: string;
}

export class PreviewPdfDto {
  @IsIn(['classic_gst', 'modern_minimal', 'compact_receipt', 'technical_quote'])
  @IsOptional()
  pdfTemplate?: 'classic_gst' | 'modern_minimal' | 'compact_receipt' | 'technical_quote';

  @IsString()
  @IsOptional()
  pdfAccentColor?: string;

  @IsString()
  @IsOptional()
  upiId?: string;

  @IsString()
  @IsOptional()
  upiPayeeName?: string;

  @IsBoolean()
  @IsOptional()
  showUpiQr?: boolean;

  @IsString()
  @IsOptional()
  bankDetails?: string;

  @IsString()
  @IsOptional()
  signatoryLabel?: string;

  @IsIn(['invoice', 'quotation'])
  @IsOptional()
  documentType?: 'invoice' | 'quotation';

  @IsBoolean()
  @IsOptional()
  markPaid?: boolean;
}

export class TestAiBotDto {
  @IsString()
  @IsNotEmpty()
  message!: string;
}

export class SendInvoiceDto {
  @IsString()
  @IsOptional()
  sessionId?: string;
}

export class CheckWhatsAppDto {
  @IsString()
  @IsNotEmpty()
  phone!: string;

  @IsString()
  @IsOptional()
  sessionId?: string;
}

export class IncomingOrderWebhookDto {
  @IsString()
  @IsNotEmpty()
  customerName!: string;

  @IsString()
  @IsNotEmpty()
  customerPhone!: string;

  @IsString()
  @IsOptional()
  customerAddress?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateInvoiceItemDto)
  items!: CreateInvoiceItemDto[];

  @IsNumber()
  @IsOptional()
  taxRate?: number;

  @IsNumber()
  @IsOptional()
  discount?: number;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  date?: string;

  @IsBoolean()
  @IsOptional()
  sendWhatsApp?: boolean;

  @IsString()
  @IsOptional()
  documentType?: 'invoice' | 'quotation';
}

export class CampaignRecipientDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  phone!: string;

  @IsString()
  @IsOptional()
  city?: string;
}

export class CreateCampaignDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  messageTemplate!: string;

  @IsString()
  @IsOptional()
  mediaBase64?: string;

  @IsString()
  @IsOptional()
  mediaFilename?: string;

  @IsString()
  @IsOptional()
  mediaMimeType?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CampaignRecipientDto)
  recipients!: CampaignRecipientDto[];

  @IsNumber()
  @IsOptional()
  delayMinSec?: number;

  @IsNumber()
  @IsOptional()
  delayMaxSec?: number;

  @IsBoolean()
  @IsOptional()
  startImmediately?: boolean;
}
