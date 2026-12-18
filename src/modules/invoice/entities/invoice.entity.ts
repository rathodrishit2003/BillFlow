import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

export interface InvoiceItem {
  id?: string;
  name: string;
  quantity: number;
  rate: number;
  amount: number;
}

@Entity('invoices')
@Index('UQ_invoices_owner_invoiceNumber', ['ownerApiKeyId', 'invoiceNumber'], { unique: true })
export class Invoice {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  ownerApiKeyId!: string;

  @Column({ type: 'varchar', length: 50 })
  invoiceNumber!: string; // e.g. INV-1001 or QT-1001

  @Column({ type: 'varchar', length: 20, default: 'invoice' })
  documentType!: string; // 'invoice' | 'quotation'

  @Column({ type: 'varchar', length: 50, nullable: true })
  convertedInvoiceId!: string | null; // Set when a quotation is converted to an invoice

  @Column({ type: 'varchar', length: 20 })
  date!: string; // YYYY-MM-DD

  @Column({ type: 'varchar', length: 50, nullable: true })
  customerId!: string | null;

  @Column({ type: 'varchar', length: 150 })
  customerName!: string;

  @Column({ type: 'varchar', length: 30 })
  customerPhone!: string;

  @Column({ type: 'text', nullable: true })
  customerAddress!: string | null;

  @Column({ type: 'text' })
  itemsJson!: string; // JSON encoded InvoiceItem[]

  @Column({ type: 'float', default: 0 })
  subtotal!: number;

  @Column({ type: 'float', default: 0 })
  taxRate!: number; // e.g. 18 (%)

  @Column({ type: 'float', default: 0 })
  taxAmount!: number;

  @Column({ type: 'float', default: 0 })
  discount!: number;

  @Column({ type: 'float', default: 0 })
  grandTotal!: number;

  @Column({ type: 'varchar', length: 20, default: 'created' })
  status!: string; // created, sent, paid, converted

  @Column({ type: 'varchar', length: 120, nullable: true })
  whatsappMessageId!: string | null; // Engine messageId for tracking message:ack

  @Column({ type: 'varchar', length: 20, nullable: true })
  deliveryStatus!: string | null; // sent, delivered, read, failed

  @Column({ type: 'datetime', nullable: true })
  deliveredAt!: Date | null;

  @Column({ type: 'datetime', nullable: true })
  readAt!: Date | null;

  @Column({ type: 'datetime', nullable: true })
  paidAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  paymentProofPath!: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  paymentProofStatus!: string | null; // pending_review, approved, rejected

  @Column({ type: 'datetime', nullable: true })
  paymentProofSubmittedAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  paymentProofNote!: string | null;

  @Column({ type: 'varchar', length: 30, default: 'dashboard' })
  source!: string; // dashboard, webhook, quotation

  @Column({ type: 'text', nullable: true })
  pdfPath!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ type: 'datetime', nullable: true })
  sentAt!: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
