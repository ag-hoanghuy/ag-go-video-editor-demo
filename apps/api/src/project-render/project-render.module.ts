import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FfmpegModule } from '../ffmpeg/ffmpeg.module';
import { ProjectExportModule } from '../project-export/project-export.module';
import { StorageModule } from '../storage/storage.module';
import { loadProjectRenderConfig, PROJECT_RENDER_CONFIG } from './project-render.config';
import { ProjectRenderController } from './project-render.controller';
import { ProjectRenderService } from './project-render.service';

@Module({
  imports: [ProjectExportModule, StorageModule, FfmpegModule],
  controllers: [ProjectRenderController],
  providers: [
    {
      provide: PROJECT_RENDER_CONFIG,
      inject: [ConfigService],
      useFactory: loadProjectRenderConfig,
    },
    ProjectRenderService,
  ],
})
export class ProjectRenderModule {}
