import { Controller, Get, HttpCode, Param, Res, StreamableFile } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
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
  async exportProject(
    @Param() params: ProjectIdParamDto,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<StreamableFile> {
    const cancelled = new AbortController();
    // 'close' cũng đến khi tải xong; chỉ hủy khi kết nối đóng lúc chưa gửi hết.
    response.on('close', () => {
      if (!response.writableFinished) {
        cancelled.abort();
      }
    });
    const file = await this.capcutExportService.createExport(params.projectId, cancelled.signal);

    return new StreamableFile(file.stream, {
      type: 'application/zip',
      disposition: `attachment; filename="${file.fileName}"`,
    });
  }
}
