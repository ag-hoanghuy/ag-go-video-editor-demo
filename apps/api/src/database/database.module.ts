import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetUploadSessionEntity } from '../assets/entities/asset-upload-session.entity';
import { AssetEntity } from '../assets/entities/asset.entity';
import { CreateAssets1765270000000 } from './migrations/1765270000000-create-assets';

function readDatabaseUrl(configService: ConfigService): string {
  const value = configService.get<unknown>('DATABASE_URL');

  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Thiếu cấu hình bắt buộc: DATABASE_URL.');
  }

  return value.trim();
}

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        url: readDatabaseUrl(configService),
        entities: [AssetEntity, AssetUploadSessionEntity],
        migrations: [CreateAssets1765270000000],
        // Demo chạy một instance API nên tự chạy migration lúc khởi động.
        migrationsRun: true,
        synchronize: false,
      }),
    }),
  ],
})
export class DatabaseModule {}
