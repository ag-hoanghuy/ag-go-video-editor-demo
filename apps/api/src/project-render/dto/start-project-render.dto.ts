import type {
  ProjectRenderResolution,
  StartProjectRenderRequest,
} from '@ag-go-video-editor/shared';
import { IsIn } from 'class-validator';

export const projectRenderResolutions: ProjectRenderResolution[] = [1080, 720];

export class StartProjectRenderDto implements StartProjectRenderRequest {
  @IsIn(projectRenderResolutions, { message: 'resolution phải là 1080 hoặc 720.' })
  resolution!: ProjectRenderResolution;
}
