import type { AssetUploadMode } from '@ag-go-video-editor/shared';
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

export type AssetUploadSessionStatus = 'uploading' | 'completed' | 'aborted';

@Entity('asset_upload_sessions')
@Index('idx_asset_upload_sessions_fingerprint', ['fingerprint', 'status'])
export class AssetUploadSessionEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'asset_id', type: 'uuid' })
  assetId!: string;

  @Column({ type: 'varchar', length: 10 })
  mode!: AssetUploadMode;

  @Column({ name: 'multipart_upload_id', type: 'text', nullable: true })
  multipartUploadId!: string | null;

  @Column({ type: 'varchar', length: 512 })
  fingerprint!: string;

  @Column({ type: 'varchar', length: 20 })
  status!: AssetUploadSessionStatus;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
