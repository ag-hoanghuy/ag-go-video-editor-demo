import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetEntity } from '../assets/entities/asset.entity';
import { ProjectsModule } from '../projects/projects.module';
import { StorageModule } from '../storage/storage.module';
import { ProjectExportSourcesService } from './project-export-sources.service';

@Module({
  imports: [ProjectsModule, StorageModule, TypeOrmModule.forFeature([AssetEntity])],
  providers: [ProjectExportSourcesService],
  exports: [ProjectExportSourcesService],
})
export class ProjectExportModule {}
