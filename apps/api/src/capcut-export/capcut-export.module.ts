import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetEntity } from '../assets/entities/asset.entity';
import { FfmpegModule } from '../ffmpeg/ffmpeg.module';
import { ProjectsModule } from '../projects/projects.module';
import { StorageModule } from '../storage/storage.module';
import { CapcutExportController } from './capcut-export.controller';
import { CapcutExportService } from './capcut-export.service';

@Module({
  imports: [ProjectsModule, StorageModule, FfmpegModule, TypeOrmModule.forFeature([AssetEntity])],
  controllers: [CapcutExportController],
  providers: [CapcutExportService],
})
export class CapcutExportModule {}
