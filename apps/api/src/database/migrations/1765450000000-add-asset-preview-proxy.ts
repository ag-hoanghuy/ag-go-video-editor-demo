import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAssetPreviewProxy1765450000000 implements MigrationInterface {
  name = 'AddAssetPreviewProxy1765450000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE assets ADD COLUMN proxy_key varchar(500), ADD COLUMN proxy_status varchar(20)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE assets DROP COLUMN proxy_key, DROP COLUMN proxy_status');
  }
}
