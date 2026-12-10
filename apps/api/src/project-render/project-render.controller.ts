import type { ProjectRenderResponse } from '@ag-go-video-editor/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { ProjectIdParamDto } from '../projects/dto/project-id-param.dto';
import { parseByteRange } from './byte-range';
import { ProjectRenderIdParamDto } from './dto/project-render-id-param.dto';
import { StartProjectRenderDto } from './dto/start-project-render.dto';
import { ProjectRenderService } from './project-render.service';

@Controller('api')
export class ProjectRenderController {
  constructor(private readonly projectRenderService: ProjectRenderService) {}

  @Post('projects/:projectId/render')
  startRender(
    @Param() params: ProjectIdParamDto,
    @Body() request: StartProjectRenderDto,
  ): Promise<ProjectRenderResponse> {
    return this.projectRenderService.startRender(params.projectId, request.resolution);
  }

  @Get('project-renders/:renderId')
  getRender(@Param() params: ProjectRenderIdParamDto): ProjectRenderResponse {
    return this.projectRenderService.getRender(params.renderId);
  }

  @Delete('project-renders/:renderId')
  @HttpCode(204)
  discardRender(@Param() params: ProjectRenderIdParamDto): Promise<void> {
    return this.projectRenderService.discardRender(params.renderId);
  }

  // Tự ghi phản hồi vì Nest luôn đặt mã 200, còn tải tiếp cần 206 kèm Content-Range.
  @Get('project-renders/:renderId/file')
  async downloadRender(
    @Param() params: ProjectRenderIdParamDto,
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
  ): Promise<void> {
    const file = this.projectRenderService.getRenderFile(params.renderId);
    const range = parseByteRange(request.headers.range, file.sizeBytes);
    const start = range?.start ?? 0;
    const end = range?.end ?? file.sizeBytes - 1;

    response.writeHead(range ? 206 : 200, {
      'Accept-Ranges': 'bytes',
      'Content-Type': 'video/mp4',
      'Content-Length': end - start + 1,
      'Content-Disposition': `attachment; filename="${file.fileName}"`,
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${file.sizeBytes}` } : {}),
    });

    // Người tải ngắt giữa chừng làm pipeline báo lỗi; trình duyệt tự tải tiếp bằng Range.
    await pipeline(createReadStream(file.path, { start, end }), response).catch(() =>
      response.destroy(),
    );
  }
}
