import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAssetThumbnailKey1765440000000 implements MigrationInterface {
  name = 'AddAssetThumbnailKey1765440000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE assets ADD COLUMN thumbnail_key varchar(500)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE assets DROP COLUMN thumbnail_key');
  }
}
