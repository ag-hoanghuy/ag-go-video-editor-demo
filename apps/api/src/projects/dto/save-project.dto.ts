import type {
  ProjectClipKind,
  ProjectTimeline,
  ProjectTimelineClip,
  ProjectTimelineTrack,
  SaveProjectRequest,
} from '@ag-go-video-editor/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const projectClipKinds: ProjectClipKind[] = ['video', 'image'];
// Giới hạn chống payload quá lớn; dư sức cho dự án dựng video thông thường.
const maximumTracks = 50;
const maximumClipsPerTrack = 1000;
const maximumTimelineSeconds = 24 * 60 * 60;

export class ProjectTimelineClipDto implements ProjectTimelineClip {
  @IsString({ message: 'id của clip phải là chuỗi.' })
  @MinLength(1, { message: 'id của clip không được để trống.' })
  @MaxLength(64, { message: 'id của clip không được vượt quá 64 ký tự.' })
  id!: string;

  @IsUUID('4', { message: 'assetId của clip phải là UUID v4 hợp lệ.' })
  assetId!: string;

  @IsIn(projectClipKinds, { message: 'kind của clip phải là video hoặc image.' })
  kind!: ProjectClipKind;

  @IsNumber({ allowInfinity: false, allowNaN: false }, { message: 'start phải là số.' })
  @Min(0, { message: 'start không được âm.' })
  @Max(maximumTimelineSeconds, { message: 'start vượt quá thời lượng cho phép.' })
  start!: number;

  @IsNumber({ allowInfinity: false, allowNaN: false }, { message: 'trimStart phải là số.' })
  @Min(0, { message: 'trimStart không được âm.' })
  trimStart!: number;

  @IsNumber({ allowInfinity: false, allowNaN: false }, { message: 'trimEnd phải là số.' })
  @Max(maximumTimelineSeconds, { message: 'trimEnd vượt quá thời lượng cho phép.' })
  trimEnd!: number;
}

export class ProjectTimelineTrackDto implements ProjectTimelineTrack {
  @IsString({ message: 'id của track phải là chuỗi.' })
  @MinLength(1, { message: 'id của track không được để trống.' })
  @MaxLength(64, { message: 'id của track không được vượt quá 64 ký tự.' })
  id!: string;

  @IsBoolean({ message: 'muted phải là true hoặc false.' })
  muted!: boolean;

  @IsArray({ message: 'clips phải là mảng.' })
  @ArrayMaxSize(maximumClipsPerTrack, { message: 'Một track có quá nhiều clip.' })
  @ValidateNested({ each: true })
  @Type(() => ProjectTimelineClipDto)
  clips!: ProjectTimelineClipDto[];
}

export class ProjectTimelineDto implements ProjectTimeline {
  @IsArray({ message: 'tracks phải là mảng.' })
  @ArrayMinSize(1, { message: 'Dự án phải có track chính.' })
  @ArrayMaxSize(maximumTracks, { message: 'Dự án có quá nhiều track.' })
  @ValidateNested({ each: true })
  @Type(() => ProjectTimelineTrackDto)
  tracks!: ProjectTimelineTrackDto[];
}

export class SaveProjectDto implements SaveProjectRequest {
  @IsInt({ message: 'version phải là số nguyên.' })
  @Min(1, { message: 'version không hợp lệ.' })
  version!: number;

  @IsString({ message: 'name phải là chuỗi.' })
  @MinLength(1, { message: 'Tên dự án không được để trống.' })
  @MaxLength(120, { message: 'Tên dự án không được vượt quá 120 ký tự.' })
  name!: string;

  @ValidateNested()
  @Type(() => ProjectTimelineDto)
  timeline!: ProjectTimelineDto;
}
