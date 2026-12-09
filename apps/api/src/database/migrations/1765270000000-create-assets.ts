import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAssets1765270000000 implements MigrationInterface {
  name = 'CreateAssets1765270000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE assets (
        id uuid PRIMARY KEY,
        kind varchar(10) NOT NULL,
        filename varchar(255) NOT NULL,
        content_type varchar(50) NOT NULL,
        size_bytes bigint NOT NULL,
        storage_key varchar(500) NOT NULL,
        status varchar(20) NOT NULL,
        duration_seconds double precision,
        width integer,
        height integer,
        video_codec varchar(50),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE asset_upload_sessions (
        id uuid PRIMARY KEY,
        asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        mode varchar(10) NOT NULL,
        multipart_upload_id text,
        fingerprint varchar(512) NOT NULL,
        status varchar(20) NOT NULL,
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      'CREATE INDEX idx_asset_upload_sessions_fingerprint ON asset_upload_sessions (fingerprint, status)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE asset_upload_sessions');
    await queryRunner.query('DROP TABLE assets');
  }
}
