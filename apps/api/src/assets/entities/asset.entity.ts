import type {
  AssetContentType,
  AssetKind,
  AssetProxyStatus,
  AssetStatus,
} from '@ag-go-video-editor/shared';
import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity('assets')
export class AssetEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 10 })
  kind!: AssetKind;

  @Column({ type: 'varchar', length: 255 })
  filename!: string;

  @Column({ name: 'content_type', type: 'varchar', length: 50 })
  contentType!: AssetContentType;

  // pg trả bigint dưới dạng chuỗi để không mất độ chính xác.
  @Column({ name: 'size_bytes', type: 'bigint' })
  sizeBytes!: string;

  @Column({ name: 'storage_key', type: 'varchar', length: 500 })
  storageKey!: string;

  @Column({ type: 'varchar', length: 20 })
  status!: AssetStatus;

  @Column({ name: 'duration_seconds', type: 'double precision', nullable: true })
  durationSeconds!: number | null;

  @Column({ type: 'integer', nullable: true })
  width!: number | null;

  @Column({ type: 'integer', nullable: true })
  height!: number | null;

  @Column({ name: 'video_codec', type: 'varchar', length: 50, nullable: true })
  videoCodec!: string | null;

  @Column({ name: 'thumbnail_key', type: 'varchar', length: 500, nullable: true })
  thumbnailKey!: string | null;

  @Column({ name: 'proxy_key', type: 'varchar', length: 500, nullable: true })
  proxyKey!: string | null;

  // null: chưa đánh giá (asset tải lên trước khi có proxy), máy chủ sẽ đánh giá bù lúc khởi động.
  @Column({ name: 'proxy_status', type: 'varchar', length: 20, nullable: true })
  proxyStatus!: AssetProxyStatus | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
