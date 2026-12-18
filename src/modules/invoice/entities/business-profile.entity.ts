import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

export type PdfTemplateId = 'classic_gst' | 'modern_minimal' | 'compact_receipt' | 'technical_quote';

export interface CustomBotKeywordRule {
  id: string;
  keyword: string;
  matchType: 'exact' | 'contains';
  action: 'custom_text' | 'bill_lookup' | 'catalog' | 'confirm_quote';
  replyText?: string;
  enabled: boolean;
}

@Entity('business_profiles')
@Index('UQ_business_profiles_ownerApiKeyId', ['ownerApiKeyId'], { unique: true })
export class BusinessProfile {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  ownerApiKeyId!: string;

  @Column({ type: 'varchar', length: 150, default: 'My Business' })
  name!: string;

  @Column({ type: 'text', nullable: true })
  logo!: string | null; // Base64 data URL or file URL

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  email!: string | null;

  @Column({ type: 'text', nullable: true })
  address!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  taxId!: string | null; // GSTIN / Tax number

  @Column({ type: 'varchar', length: 10, default: '₹' })
  currency!: string;

  @Column({ type: 'varchar', length: 20, default: 'INV-' })
  invoicePrefix!: string;

  @Column({ type: 'int', default: 1001 })
  nextInvoiceNumber!: number;

  @Column({ type: 'int', default: 1001 })
  nextQuotationNumber!: number;

  @Column({ type: 'text', nullable: true })
  terms!: string | null;

  @Column({ type: 'boolean', default: true })
  autoReplyBotEnabled!: boolean;

  @Column({ type: 'varchar', length: 120, nullable: true })
  incomingWebhookSecret!: string | null;

  @Column({ type: 'text', nullable: true })
  outgoingWebhookUrl!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  outgoingWebhookSecret!: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  ownerPhone!: string | null;

  @Column({ type: 'boolean', default: false })
  notifyOwnerOnEvents!: boolean;

  @Column({ type: 'varchar', length: 24, default: 'qr_session' })
  whatsappProvider!: 'qr_session' | 'meta_cloud';

  @Column({ type: 'varchar', length: 80, nullable: true })
  metaPhoneNumberId!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  metaWabaId!: string | null;

  @Column({ type: 'text', nullable: true })
  metaAccessToken!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  metaVerifyToken!: string | null;

  @Column({ type: 'varchar', length: 24, default: 'builtin' })
  aiProvider!: 'builtin' | 'gemini' | 'openai';

  @Column({ type: 'text', nullable: true })
  aiApiKey!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  aiModel!: string | null;

  @Column({ type: 'text', nullable: true })
  aiSystemPrompt!: string | null;

  @Column({ type: 'simple-json', nullable: true })
  customKeywords!: CustomBotKeywordRule[] | null;

  @Column({ type: 'varchar', length: 32, default: 'classic_gst' })
  pdfTemplate!: PdfTemplateId;

  @Column({ type: 'varchar', length: 20, default: '#4F46E5' })
  pdfAccentColor!: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  upiId!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  upiPayeeName!: string | null;

  @Column({ type: 'boolean', default: true })
  showUpiQr!: boolean;

  @Column({ type: 'text', nullable: true })
  bankDetails!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true, default: 'Authorized Signatory' })
  signatoryLabel!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
