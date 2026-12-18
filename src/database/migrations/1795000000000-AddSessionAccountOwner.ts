import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSessionAccountOwner1795000000000 implements MigrationInterface {
  name = 'AddSessionAccountOwner1795000000000';

  private async hasColumn(queryRunner: QueryRunner): Promise<boolean> {
    if (queryRunner.connection.options.type === 'postgres') {
      const rows = (await queryRunner.query(
        `SELECT 1 FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = 'sessions' AND column_name = 'ownerApiKeyId'`,
      )) as unknown[];
      return rows.length > 0;
    }
    const rows = (await queryRunner.query(`PRAGMA table_info("sessions")`)) as Array<{ name: string }>;
    return rows.some(row => row.name === 'ownerApiKeyId');
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await this.hasColumn(queryRunner))) {
      await queryRunner.query(`ALTER TABLE "sessions" ADD COLUMN "ownerApiKeyId" varchar(36) NULL`);
    }
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_sessions_ownerApiKeyId" ON "sessions" ("ownerApiKeyId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_sessions_ownerApiKeyId"`);
    if (await this.hasColumn(queryRunner)) {
      await queryRunner.query(`ALTER TABLE "sessions" DROP COLUMN "ownerApiKeyId"`);
    }
  }
}
