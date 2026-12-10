import { Module } from '@nestjs/common';
import { FfmpegModule } from '../ffmpeg/ffmpeg.module';
import { ProjectExportModule } from '../project-export/project-export.module';
import { StorageModule } from '../storage/storage.module';
import { ProjectRenderController } from './project-render.controller';
import { ProjectRenderService } from './project-render.service';

@Module({
  imports: [ProjectExportModule, StorageModule, FfmpegModule],
  controllers: [ProjectRenderController],
  providers: [ProjectRenderService],
})
export class ProjectRenderModule {}
