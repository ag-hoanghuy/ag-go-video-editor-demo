import type { CreateProjectRequest } from '@ag-go-video-editor/shared';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateProjectDto implements CreateProjectRequest {
  @IsOptional()
  @IsString({ message: 'name phải là chuỗi.' })
  @MinLength(1, { message: 'Tên dự án không được để trống.' })
  @MaxLength(120, { message: 'Tên dự án không được vượt quá 120 ký tự.' })
  name?: string;
}
