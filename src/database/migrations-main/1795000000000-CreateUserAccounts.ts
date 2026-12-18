import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUserAccounts1795000000000 implements MigrationInterface {
  name = 'CreateUserAccounts1795000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "user_accounts" (` +
        `"id" varchar PRIMARY KEY NOT NULL, ` +
        `"email" varchar(254) NOT NULL, ` +
        `"displayName" varchar(120) NOT NULL, ` +
        `"passwordHash" varchar(180) NOT NULL, ` +
        `"apiKeyId" varchar(36) NOT NULL, ` +
        `"isActive" boolean NOT NULL DEFAULT 1, ` +
        `"mustChangePassword" boolean NOT NULL DEFAULT 1, ` +
        `"createdAt" datetime NOT NULL DEFAULT (datetime('now')), ` +
        `"updatedAt" datetime NOT NULL DEFAULT (datetime('now'))` +
        `)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_user_accounts_email" ON "user_accounts" ("email")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_user_accounts_apiKeyId" ON "user_accounts" ("apiKeyId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_user_accounts_apiKeyId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_user_accounts_email"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_accounts"`);
  }
}
