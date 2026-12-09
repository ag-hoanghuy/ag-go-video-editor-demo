import type { ListProjectsResponse, ProjectResponse } from '@ag-go-video-editor/shared';
import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { CreateProjectDto } from './dto/create-project.dto';
import { ProjectIdParamDto } from './dto/project-id-param.dto';
import { SaveProjectDto } from './dto/save-project.dto';
import { ProjectsService } from './projects.service';

@Controller('api/projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  listProjects(): Promise<ListProjectsResponse> {
    return this.projectsService.listProjects();
  }

  @Post()
  createProject(@Body() request: CreateProjectDto): Promise<ProjectResponse> {
    return this.projectsService.createProject(request.name);
  }

  @Get(':projectId')
  getProject(@Param() params: ProjectIdParamDto): Promise<ProjectResponse> {
    return this.projectsService.getProject(params.projectId);
  }

  @Put(':projectId')
  saveProject(
    @Param() params: ProjectIdParamDto,
    @Body() request: SaveProjectDto,
  ): Promise<ProjectResponse> {
    return this.projectsService.saveProject(params.projectId, request);
  }
}
