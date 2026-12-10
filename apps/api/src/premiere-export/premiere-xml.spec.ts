import { describe, expect, it } from 'vitest';
import type { PremiereSequence } from './premiere-sequence';
import { buildPremiereXml } from './premiere-xml';

const sequence: PremiereSequence = {
  name: 'Phim <thử> & "giới thiệu"',
  packageName: 'Phim_thu-5cbf2d54',
  canvas: { width: 1920, height: 1080 },
  fps: 30,
  media: [
    {
      assetId: 'main-asset',
      file: 'chinh-8a199cbc.mp4',
      kind: 'video',
      width: 1920,
      height: 1080,
      durationFrames: 300,
      audio: { channels: 2, sampleRate: 48000 },
    },
    {
      assetId: 'vertical-asset',
      file: 'doc-4e41883d.mp4',
      kind: 'video',
      width: 1080,
      height: 1920,
      durationFrames: 300,
      audio: { channels: 1, sampleRate: 44100 },
    },
  ],
  tracks: [
    {
      muted: false,
      items: [
        {
          type: 'media',
          assetId: 'main-asset',
          startFrame: 0,
          endFrame: 180,
          inFrame: 60,
          transform: { scale: 1, x: 0, y: 0 },
        },
        {
          type: 'media',
          assetId: 'main-asset',
          startFrame: 180,
          endFrame: 240,
          inFrame: 0,
          transform: { scale: 1, x: 0, y: 0 },
        },
      ],
    },
    {
      muted: true,
      items: [
        {
          type: 'media',
          assetId: 'vertical-asset',
          startFrame: 30,
          endFrame: 150,
          inFrame: 0,
          transform: { scale: 0.4, x: 0.5, y: 0.5 },
        },
      ],
    },
    {
      muted: false,
      items: [
        {
          type: 'text',
          startFrame: 15,
          endFrame: 120,
          text: { content: 'Xin chào <A&B>', size: 10, color: '#FFCC00', bold: true },
          transform: { scale: 1, x: 0, y: -0.6 },
        },
      ],
    },
  ],
};

const count = (xml: string, pattern: string) => xml.split(pattern).length - 1;

describe('buildPremiereXml', () => {
  const xml = buildPremiereXml(sequence);

  it('tạo xmeml v4 với khung, fps, tổng thời lượng và tên đã escape', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<xmeml version="4">');
    expect(xml).toContain('<name>Phim &lt;thử&gt; &amp; &quot;giới thiệu&quot;</name>');
    expect(xml).toContain('<duration>240</duration>');
    expect(xml).toContain('<width>1920</width><height>1080</height>');
    expect(count(xml, '<clipitem ')).toBe(count(xml, '</clipitem>'));
    expect(count(xml, '<track>')).toBe(count(xml, '</track>'));
  });

  it('media dùng đường dẫn tương đối và chỉ khai báo đầy đủ một lần', () => {
    expect(count(xml, '<pathurl>media/chinh-8a199cbc.mp4</pathurl>')).toBe(1);
    expect(count(xml, '<file id="file-main-asset"/>')).toBe(3);
    expect(xml).toContain('<start>0</start><end>180</end><in>60</in><out>240</out>');
  });

  it('quy đổi thu phóng và vị trí theo kích thước gốc như Premiere đã đo', () => {
    // Video dọc 1080×1920 scale 0,4 → 0,4 × 0,5625 × 100; tâm lệch 480px ngang, 270px lên trên.
    expect(xml).toContain('<value>22.5</value>');
    expect(xml).toContain('<horiz>0.444444</horiz><vert>-0.140625</vert>');
  });

  it('track tắt tiếng hạ mức tiếng về 0, track thường thì không', () => {
    expect(count(xml, '<effectid>audiolevels</effectid>')).toBe(1);
    expect(count(xml, '<mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>')).toBe(
      3,
    );
  });

  it('chữ thành lớp chữ: nội dung escape, cỡ, màu, đậm, vị trí qua origin', () => {
    expect(xml).toContain('<value>Xin chào &lt;A&amp;B&gt;</value>');
    expect(xml).toContain(
      '<parameterid>fontsize</parameterid><name>Size</name><value>44.444444</value>',
    );
    expect(xml).toContain('<parameterid>fontstyle</parameterid><name>Style</name><value>2</value>');
    expect(xml).toContain('<red>255</red><green>204</green><blue>0</blue>');
    // y = -0,6 → 0,3 khung xuống dưới, cộng bù neo 0,65 × 10 / 108.
    expect(xml).toContain(
      '<parameterid>origin</parameterid><name>Origin</name><value><horiz>0</horiz><vert>0.360185</vert></value>',
    );
    expect(xml).not.toMatch(/<generatoritem[^]*?Basic Motion[^]*?<\/generatoritem>/);
  });

  it('chữ thường dùng kiểu 0 vì Premiere đọc 1 thành in nghiêng', () => {
    const plain = buildPremiereXml({
      ...sequence,
      tracks: [
        {
          muted: false,
          items: [
            {
              type: 'text',
              startFrame: 0,
              endFrame: 30,
              text: { content: 'Thường', size: 20, color: '#FFFFFF', bold: false },
              transform: { scale: 1, x: -0.4, y: 0.5 },
            },
          ],
        },
      ],
    });

    expect(plain).toContain(
      '<parameterid>fontstyle</parameterid><name>Style</name><value>0</value>',
    );
    expect(plain).toContain('<horiz>-0.2</horiz><vert>-0.12963</vert>');
  });

  it('không có track tiếng khi media không có tiếng', () => {
    const silent = buildPremiereXml({
      ...sequence,
      media: sequence.media.map((item) => ({ ...item, audio: null })),
    });

    expect(silent).toContain('<audio><numOutputChannels>2</numOutputChannels></audio>');
    expect(silent).not.toContain('<link>');
  });
});
