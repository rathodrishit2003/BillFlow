import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export interface CampaignRecipient {
  name: string;
  phone: string;
  city?: string;
  status: 'pending' | 'sent' | 'failed';
  error?: string;
  sentAt?: string;
}

export type CampaignStatus = 'draft' | 'running' | 'paused' | 'completed' | 'stopped';

@Entity('invoice_campaigns')
export class InvoiceCampaign {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  ownerApiKeyId!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'text' })
  messageTemplate!: string;

  @Column({ type: 'text', nullable: true })
  mediaBase64!: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  mediaFilename!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  mediaMimeType!: string | null;

  @Column({ type: 'text' })
  recipientsJson!: string;

  @Column({ type: 'int', default: 0 })
  totalCount!: number;

  @Column({ type: 'int', default: 0 })
  sentCount!: number;

  @Column({ type: 'int', default: 0 })
  failedCount!: number;

  @Column({ type: 'int', default: 5 })
  delayMinSec!: number;

  @Column({ type: 'int', default: 10 })
  delayMaxSec!: number;

  @Column({ type: 'varchar', length: 24, default: 'draft' })
  status!: CampaignStatus;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
