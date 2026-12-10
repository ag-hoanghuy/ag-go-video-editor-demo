import { Module } from '@nestjs/common';
import { FfmpegModule } from '../ffmpeg/ffmpeg.module';
import { ProjectExportModule } from '../project-export/project-export.module';
import { StorageModule } from '../storage/storage.module';
import { PremiereExportController } from './premiere-export.controller';
import { PremiereExportService } from './premiere-export.service';

@Module({
  imports: [ProjectExportModule, StorageModule, FfmpegModule],
  controllers: [PremiereExportController],
  providers: [PremiereExportService],
})
export class PremiereExportModule {}
