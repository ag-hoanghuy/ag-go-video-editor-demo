import { describe, expect, it } from 'vitest';
import { toExportMediaFile, toExportProjectName } from './export-names';

const projectId = '5cbf2d54-14d9-43a0-9a7c-4739c0570243';

describe('toExportProjectName', () => {
  it('bỏ dấu tiếng Việt và gắn đầu id dự án', () => {
    expect(toExportProjectName('Dự án chưa đặt tên', projectId)).toBe(
      'Du_an_chua_dat_ten-5cbf2d54',
    );
  });

  it('dùng tên mặc định khi tên không còn ký tự hợp lệ và không vượt 64 ký tự', () => {
    expect(toExportProjectName('🎬🎬', projectId)).toBe('Du_an-5cbf2d54');
    expect(toExportProjectName('a'.repeat(120), projectId)).toHaveLength(64);
  });
});

describe('toExportMediaFile', () => {
  it('tạo tên tệp ASCII duy nhất, giữ phần mở rộng viết thường', () => {
    expect(
      toExportMediaFile({
        id: '8a199cbc-55ae-4d41-8d14-84c67c0c7fc6',
        filename: '20260629105134_1 The light of alhalla.mp4',
      }),
    ).toBe('20260629105134_1_The_light_of_alhalla-8a199cbc.mp4');
    expect(
      toExportMediaFile({ id: '4e41883d-3e91-49d6-953c-f1dc4ab44df3', filename: 'Ảnh đẹp.PNG' }),
    ).toBe('Anh_dep-4e41883d.png');
  });
});
