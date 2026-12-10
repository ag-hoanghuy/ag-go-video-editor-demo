import type { AssetEntity } from '../assets/entities/asset.entity';

const idSuffixLength = 8;
const maximumNameBaseLength = 64 - idSuffixLength - 1;
const maximumFileBaseLength = 60;

// Tên thư mục/tệp trong gói xuất chỉ dùng ASCII an toàn: bỏ dấu tiếng Việt, ký tự khác thành '_'.
function toAsciiSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Gắn đầu id để hai dự án trùng tên không ghi đè nhau khi giải nén cùng chỗ.
export function toExportProjectName(projectName: string, projectId: string): string {
  const base = toAsciiSlug(projectName).slice(0, maximumNameBaseLength) || 'Du_an';
  return `${base}-${projectId.slice(0, idSuffixLength)}`;
}

export function toExportMediaFile(asset: Pick<AssetEntity, 'id' | 'filename'>): string {
  const dotIndex = asset.filename.lastIndexOf('.');
  const name = dotIndex > 0 ? asset.filename.slice(0, dotIndex) : asset.filename;
  const extension =
    dotIndex > 0
      ? asset.filename
          .slice(dotIndex + 1)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
      : '';
  const base = toAsciiSlug(name).slice(0, maximumFileBaseLength) || 'media';

  return `${base}-${asset.id.slice(0, idSuffixLength)}${extension ? `.${extension}` : ''}`;
}
