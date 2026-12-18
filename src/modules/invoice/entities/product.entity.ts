import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('invoice_products')
export class InvoiceProduct {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36, nullable: true })
  ownerApiKeyId!: string;

  @Column({ type: 'varchar', length: 150 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'float', default: 0 })
  rate!: number; // Unit price

  @Column({ type: 'varchar', length: 50, nullable: true })
  sku!: string | null;

  @Column({ type: 'varchar', length: 20, default: 'pcs' })
  unit!: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  category!: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  model!: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  hp!: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  stage!: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  outlet!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  headRange!: string | null;

  @Column({ type: 'float', nullable: true })
  onlyPumpRate!: number | null;

  @Column({ type: 'float', nullable: true })
  pumpSetRate!: number | null;

  @Column({ type: 'float', nullable: true })
  ssImpellerExtraPerStage!: number | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
