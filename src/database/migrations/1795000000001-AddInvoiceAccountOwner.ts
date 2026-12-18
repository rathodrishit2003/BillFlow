import { MigrationInterface, QueryRunner, TableIndex, TableUnique } from 'typeorm';

export class AddInvoiceAccountOwner1795000000001 implements MigrationInterface {
  name = 'AddInvoiceAccountOwner1795000000001';

  private async hasColumn(queryRunner: QueryRunner, table: string): Promise<boolean> {
    if (queryRunner.connection.options.type === 'postgres') {
      const rows = (await queryRunner.query(
        `SELECT 1 FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = $1 AND column_name = 'ownerApiKeyId'`,
        [table],
      )) as unknown[];
      return rows.length > 0;
    }
    if (!(await queryRunner.hasTable(table))) return false;
    return queryRunner.hasColumn(table, 'ownerApiKeyId');
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['business_profiles', 'invoice_customers', 'invoice_products', 'invoices']) {
      if (!(await queryRunner.hasTable(table))) continue;
      if (!(await this.hasColumn(queryRunner, table))) {
        await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN "ownerApiKeyId" varchar(36)`);
      }
      await queryRunner.query(`UPDATE "${table}" SET "ownerApiKeyId" = 'legacy-admin' WHERE "ownerApiKeyId" IS NULL`);
      await queryRunner.query(
        `CREATE INDEX IF NOT EXISTS "IDX_${table}_ownerApiKeyId" ON "${table}" ("ownerApiKeyId")`,
      );
    }

    const profileTable = await queryRunner.getTable('business_profiles');
    if (profileTable && !profileTable.indices.some(index => index.isUnique && index.columnNames.length === 1 && index.columnNames[0] === 'ownerApiKeyId')) {
      await queryRunner.createIndex(
        'business_profiles',
        new TableIndex({
          name: 'UQ_business_profiles_ownerApiKeyId',
          columnNames: ['ownerApiKeyId'],
          isUnique: true,
        }),
      );
    }

    const invoiceTable = await queryRunner.getTable('invoices');
    if (invoiceTable) {
      const globalUnique = invoiceTable.uniques.find(
        unique => unique.columnNames.length === 1 && unique.columnNames[0] === 'invoiceNumber',
      );
      if (globalUnique) await queryRunner.dropUniqueConstraint('invoices', globalUnique);
      const refreshed = await queryRunner.getTable('invoices');
      if (
        refreshed &&
        !refreshed.uniques.some(
          unique => unique.columnNames.length === 2 && unique.columnNames.includes('ownerApiKeyId') && unique.columnNames.includes('invoiceNumber'),
        )
      ) {
        await queryRunner.createUniqueConstraint(
          'invoices',
          new TableUnique({
            name: 'UQ_invoices_owner_invoiceNumber',
            columnNames: ['ownerApiKeyId', 'invoiceNumber'],
          }),
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const invoiceTable = await queryRunner.getTable('invoices');
    if (invoiceTable) {
      const composite = invoiceTable.uniques.find(
        unique => unique.columnNames.length === 2 && unique.columnNames.includes('ownerApiKeyId') && unique.columnNames.includes('invoiceNumber'),
      );
      if (composite) await queryRunner.dropUniqueConstraint('invoices', composite);
      const refreshed = await queryRunner.getTable('invoices');
      if (refreshed && !refreshed.uniques.some(unique => unique.columnNames.length === 1 && unique.columnNames[0] === 'invoiceNumber')) {
        await queryRunner.createUniqueConstraint(
          'invoices',
          new TableUnique({ name: 'UQ_invoices_invoiceNumber', columnNames: ['invoiceNumber'] }),
        );
      }
    }
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_business_profiles_ownerApiKeyId"`);
    for (const table of ['business_profiles', 'invoice_customers', 'invoice_products', 'invoices']) {
      await queryRunner.query(`DROP INDEX IF EXISTS "IDX_${table}_ownerApiKeyId"`);
      if (await this.hasColumn(queryRunner, table)) {
        await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "ownerApiKeyId"`);
      }
    }
  }
}
