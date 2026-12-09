import { IsUUID } from 'class-validator';

export class ProjectIdParamDto {
  @IsUUID('4', { message: 'projectId phải là UUID v4 hợp lệ.' })
  projectId!: string;
}
