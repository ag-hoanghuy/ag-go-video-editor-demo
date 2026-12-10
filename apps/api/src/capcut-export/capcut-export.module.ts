import { Module } from '@nestjs/common';
import { FfmpegModule } from '../ffmpeg/ffmpeg.module';
import { ProjectExportModule } from '../project-export/project-export.module';
import { StorageModule } from '../storage/storage.module';
import { CapcutExportController } from './capcut-export.controller';
import { CapcutExportService } from './capcut-export.service';

@Module({
  imports: [ProjectExportModule, StorageModule, FfmpegModule],
  controllers: [CapcutExportController],
  providers: [CapcutExportService],
})
export class CapcutExportModule {}
