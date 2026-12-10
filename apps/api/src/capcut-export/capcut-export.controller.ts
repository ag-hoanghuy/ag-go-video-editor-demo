import { Controller, Get, HttpCode, Param, StreamableFile } from '@nestjs/common';
import { ProjectIdParamDto } from '../projects/dto/project-id-param.dto';
import { CapcutExportService } from './capcut-export.service';

@Controller('api/projects/:projectId/export/capcut')
export class CapcutExportController {
  constructor(private readonly capcutExportService: CapcutExportService) {}

  @Get('check')
  @HttpCode(204)
  checkExport(@Param() params: ProjectIdParamDto): Promise<void> {
    return this.capcutExportService.checkExport(params.projectId);
  }

  @Get()
  async exportProject(@Param() params: ProjectIdParamDto): Promise<StreamableFile> {
    const file = await this.capcutExportService.createExport(params.projectId);

    return new StreamableFile(file.stream, {
      type: 'application/zip',
      disposition: `attachment; filename="${file.fileName}"`,
    });
  }
}
