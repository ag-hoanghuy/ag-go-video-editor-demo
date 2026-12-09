import type { CreateAssetUploadPartUrlsRequest } from '@ag-go-video-editor/shared';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, Min } from 'class-validator';

export class CreateAssetUploadPartUrlsDto implements CreateAssetUploadPartUrlsRequest {
  @IsArray({ message: 'partNumbers phải là mảng.' })
  @ArrayMinSize(1, { message: 'Cần ít nhất một phần.' })
  @ArrayMaxSize(100, { message: 'Mỗi lần chỉ xin tối đa 100 phần.' })
  @IsInt({ each: true, message: 'Số thứ tự phần phải là số nguyên.' })
  @Min(1, { each: true, message: 'Số thứ tự phần phải từ 1.' })
  partNumbers!: number[];
}
