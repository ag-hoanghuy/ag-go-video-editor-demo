import type { ProjectClipTransform } from '@ag-go-video-editor/shared';
import type {
  PremiereMedia,
  PremiereMediaItem,
  PremiereSequence,
  PremiereTextItem,
} from './premiere-sequence';

/*
 * Final Cut Pro 7 XML (xmeml v4): Premiere mở bằng File → Import. Các quy đổi dưới đây đã đo trên
 * Premiere Pro 2027 (27.0.1); đổi ở đây khi kiểm phiên bản khác.
 */
export const premiereMediaDirectory = 'media';
// Premiere nhân cỡ chữ trong XML theo (cao khung / 480); app vẽ chữ cao cỡ × (cao khung / 108).
const textSizeFactor = 480 / 108;
const textFont = 'Arial';
/*
 * Origin của chữ: horiz theo bề rộng khung, vert theo chiều cao khung (dương là xuống). Premiere neo chữ
 * thấp hơn tâm chữ khoảng 0,65 × cỡ chữ (px) nên cộng bù để tâm chữ trùng vị trí trên web.
 */
const textAnchorOffset = 0.65 / 108;
// Premiere đọc kiểu chữ 1 thành in nghiêng; 0 là chữ thường, 2 là đậm.
const plainFontStyle = '0';
const boldFontStyle = '2';

// XML 1.0 không cho phép ký tự điều khiển (trừ tab, xuống dòng).
function isAllowedXmlCharacter(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function escapeXml(value: string): string {
  return [...value]
    .filter(isAllowedXmlCharacter)
    .join('')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatNumber(value: number): string {
  return Number(value.toFixed(6)).toString();
}

function rateElement(fps: number): string {
  return `<rate><timebase>${fps}</timebase><ntsc>FALSE</ntsc></rate>`;
}

function parameter(id: string, name: string, value: string): string {
  return `<parameter><parameterid>${id}</parameterid><name>${name}</name><value>${value}</value></parameter>`;
}

function colorValue(hex: string): string {
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  return `<alpha>255</alpha><red>${red}</red><green>${green}</green><blue>${blue}</blue>`;
}

/*
 * Rotation dương là quay theo chiều kim đồng hồ như app. Premiere không dịch hiệu ứng lật nào từ XML
 * (Horizontal/Vertical Flip, Flop đều báo "not translated"); lật cả hai chiều đúng bằng xoay thêm 180°.
 */
function premiereRotation(transform: ProjectClipTransform): number {
  return (transform.rotation ?? 0) + (transform.flipX && transform.flipY ? 180 : 0);
}

/*
 * Scale 1 của app = vừa khít khung; Premiere tính scale theo kích thước gốc (100 = nguyên cỡ).
 * Premiere đổi center thành độ lệch tâm = horiz × rộng gốc, vert × cao gốc (vert dương là xuống),
 * còn app dùng x, y trong khoảng -1..1 của nửa khung với y dương là lên trên.
 */
function motionFilter(
  transform: ProjectClipTransform,
  sourceWidth: number,
  sourceHeight: number,
  sequence: PremiereSequence,
): string {
  const { width, height } = sequence.canvas;
  const fit = Math.min(width / sourceWidth, height / sourceHeight);
  const scale = transform.scale * fit * 100;
  const horiz = (transform.x * width) / 2 / sourceWidth;
  const vert = (-transform.y * height) / 2 / sourceHeight;
  const rotation = premiereRotation(transform);
  const rotationParameter = rotation
    ? parameter('rotation', 'Rotation', formatNumber(rotation))
    : '';

  return `<filter><effect><name>Basic Motion</name><effectid>basic</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype>${parameter('scale', 'Scale', formatNumber(scale))}${rotationParameter}${parameter('center', 'Center', `<horiz>${formatNumber(horiz)}</horiz><vert>${formatNumber(vert)}</vert>`)}</effect></filter>`;
}

// Opacity của Premiere tính theo phần trăm 0..100.
function opacityFilter(transform: ProjectClipTransform): string {
  const opacity = Math.min(Math.max(transform.opacity ?? 1, 0), 1);

  if (opacity === 1) {
    return '';
  }

  return `<filter><effect><name>Opacity</name><effectid>opacity</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype>${parameter('opacity', 'opacity', formatNumber(opacity * 100))}</effect></filter>`;
}

// Màu nền dự án: lớp Color Matte phủ cả sequence ở track video dưới cùng.
function backgroundTrack(
  id: string,
  color: string,
  durationFrames: number,
  sequence: PremiereSequence,
): string {
  const matte = `<effect><name>Color</name><effectid>Color</effectid><effectcategory>Matte</effectcategory><effecttype>generator</effecttype><mediatype>video</mediatype>${parameter('fillcolor', 'Color', colorValue(color))}</effect>`;

  return `<track><generatoritem id="${id}"><name>Nền</name><enabled>TRUE</enabled><duration>${durationFrames}</duration>${rateElement(sequence.fps)}<start>0</start><end>${durationFrames}</end><in>0</in><out>${durationFrames}</out>${matte}</generatoritem><enabled>TRUE</enabled><locked>FALSE</locked></track>`;
}

function fileElement(
  item: PremiereMedia,
  sequence: PremiereSequence,
  written: Set<string>,
): string {
  const id = `file-${item.assetId}`;

  if (written.has(item.assetId)) {
    return `<file id="${id}"/>`;
  }

  written.add(item.assetId);
  const rate = rateElement(sequence.fps);
  const audio = item.audio
    ? `<audio><samplecharacteristics><depth>16</depth><samplerate>${item.audio.sampleRate}</samplerate></samplecharacteristics><channelcount>${item.audio.channels}</channelcount></audio>`
    : '';
  // Tệp nhạc chỉ khai báo phần tiếng.
  const video =
    item.kind === 'audio'
      ? ''
      : `<video><samplecharacteristics>${rate}<width>${item.width}</width><height>${item.height}</height><pixelaspectratio>square</pixelaspectratio></samplecharacteristics></video>`;

  // Đường dẫn tương đối với tệp XML: giải nén gói ở đâu Premiere cũng tự tìm thấy media.
  return `<file id="${id}"><name>${escapeXml(item.file)}</name><pathurl>${premiereMediaDirectory}/${escapeXml(item.file)}</pathurl>${rate}<duration>${item.durationFrames}</duration><media>${video}${audio}</media></file>`;
}

/*
 * Clip đổi tốc độ: Premiere 27.0.1 tự xuất duration, in, out theo khung đã chia tốc độ (2× dài 20 s đọc
 * 40 s nguồn thì in..out = 0..600) và vẫn giữ file duration theo nguồn.
 */
function scaledInFrame(item: PremiereMediaItem): number {
  return Math.round(item.inFrame / (item.speed ?? 1));
}

function scaledDuration(item: PremiereMediaItem, media: PremiereMedia): number {
  return Math.round(media.durationFrames / (item.speed ?? 1));
}

function clipTiming(
  item: PremiereMediaItem | PremiereTextItem,
  sequence: PremiereSequence,
): string {
  const length = item.endFrame - item.startFrame;
  const inFrame = item.type === 'media' ? scaledInFrame(item) : 0;
  return `${rateElement(sequence.fps)}<start>${item.startFrame}</start><end>${item.endFrame}</end><in>${inFrame}</in><out>${inFrame + length}</out>`;
}

/*
 * Tốc độ như Premiere 27.0.1 tự xuất (Clip Speed/Duration): bộ lọc Time Remap với speed theo phần trăm
 * và graphdict ánh xạ thẳng từ khung đã chia tốc độ sang khung nguồn trên cả tệp.
 */
function timeRemapFilter(
  item: PremiereMediaItem,
  media: PremiereMedia,
  mediaType: 'video' | 'audio',
): string {
  if (item.speed === undefined || item.speed === 1) {
    return '';
  }

  const duration = scaledDuration(item, media);
  const parameter = (id: string, body: string) =>
    `<parameter authoringApp="PremierePro"><parameterid>${id}</parameterid><name>${id}</name>${body}</parameter>`;

  return `<filter><effect><name>Time Remap</name><effectid>timeremap</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>${mediaType}</mediatype>${parameter('variablespeed', '<valuemin>0</valuemin><valuemax>1</valuemax><value>0</value>')}${parameter('speed', `<valuemin>-100000</valuemin><valuemax>100000</valuemax><value>${formatNumber(item.speed * 100)}</value>`)}${parameter('reverse', '<value>FALSE</value>')}${parameter('frameblending', '<value>FALSE</value>')}${parameter('graphdict', `<valuemin>0</valuemin><valuemax>${media.durationFrames}</valuemax><value>0</value><keyframe><when>0</when><value>0</value><speedvirtualkf>TRUE</speedvirtualkf><speedkfin>TRUE</speedkfin></keyframe><keyframe><when>${duration}</when><value>${media.durationFrames}</value><speedvirtualkf>TRUE</speedvirtualkf><speedkfout>TRUE</speedkfout></keyframe><interpolation><name>FCPCurve</name></interpolation>`)}</effect></filter>`;
}

function textItem(item: PremiereTextItem, id: string, sequence: PremiereSequence): string {
  const { content, size, color, bold } = item.text;
  const generator = `<effect><name>Text</name><effectid>Text</effectid><effectcategory>Text</effectcategory><effecttype>generator</effecttype><mediatype>video</mediatype>${parameter('str', 'Text', escapeXml(content))}${parameter('fontname', 'Font', textFont)}${parameter('fontsize', 'Size', formatNumber(size * textSizeFactor))}${parameter('fontstyle', 'Style', bold ? boldFontStyle : plainFontStyle)}${parameter('fontalign', 'Alignment', '2')}${parameter('fontcolor', 'Font Color', colorValue(color))}${parameter('origin', 'Origin', `<horiz>${formatNumber(item.transform.x / 2)}</horiz><vert>${formatNumber(-item.transform.y / 2 + size * textAnchorOffset)}</vert>`)}</effect>`;

  // Premiere bỏ qua Basic Motion trên chữ nên vị trí chỉ đặt qua origin.
  return `<generatoritem id="${id}"><name>${escapeXml(content)}</name><enabled>TRUE</enabled><duration>${item.endFrame - item.startFrame}</duration>${clipTiming(item, sequence)}${generator}</generatoritem>`;
}

function audioLevelsEffect(level: string): string {
  return `<filter><effect><name>Audio Levels</name><effectid>audiolevels</effectid><effectcategory>audiolevels</effectcategory><effecttype>audiolevels</effecttype><mediatype>audio</mediatype><parameter><parameterid>level</parameterid><name>Level</name><valuemin>0</valuemin><valuemax>3.98109</valuemax>${level}</parameter></effect></filter>`;
}

/*
 * Audio Levels dùng hệ số tuyến tính (1 = 0 dB, 0,5 ≈ -6 dB). Fade là keyframe tăng từ 0 lên âm lượng
 * ở đầu clip và giảm về 0 ở cuối clip; mốc keyframe tính theo khung hình của nguồn (từ in tới out).
 * Track tắt tiếng hạ mức về 0 (Premiere hiện -∞ dB) để người dùng bật lại được.
 */
function audioLevelsFilter(item: PremiereMediaItem, muted: boolean): string {
  if (muted) {
    return audioLevelsEffect('<value>0</value>');
  }

  const { volume, fadeInFrames, fadeOutFrames } = item.audio;

  if (volume === 1 && fadeInFrames === 0 && fadeOutFrames === 0) {
    return '';
  }

  // Mốc keyframe luôn theo khung nguồn (đã kiểm trên Premiere 27.0.1 với clip 2×), nên độ dài nhân tốc độ.
  const speed = item.speed ?? 1;
  const toSource = (frames: number) => Math.round(frames * speed);
  const outFrame = item.inFrame + toSource(item.endFrame - item.startFrame);
  const points: Array<[number, number]> = [];

  if (fadeInFrames > 0) {
    points.push([item.inFrame, 0], [item.inFrame + toSource(fadeInFrames), volume]);
  }

  if (fadeOutFrames > 0) {
    points.push([outFrame - toSource(fadeOutFrames), volume], [outFrame, 0]);
  }

  const keyframes = points
    .map(
      ([when, value]) =>
        `<keyframe><when>${when}</when><value>${formatNumber(value)}</value></keyframe>`,
    )
    .join('');

  return audioLevelsEffect(`<value>${formatNumber(volume)}</value>${keyframes}`);
}

// file: khai báo tệp (đầy đủ ở lần dùng đầu, sau đó chỉ tham chiếu id).
function audioClipItem(
  id: string,
  item: PremiereMediaItem,
  media: PremiereMedia,
  file: string,
  muted: boolean,
  links: string,
  sequence: PremiereSequence,
): string {
  return `<clipitem id="${id}"><name>${escapeXml(media.file)}</name><enabled>TRUE</enabled><duration>${scaledDuration(item, media)}</duration>${clipTiming(item, sequence)}${file}<sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>${audioLevelsFilter(item, muted)}${timeRemapFilter(item, media, 'audio')}${links}</clipitem>`;
}

export function buildPremiereXml(sequence: PremiereSequence): string {
  const mediaById = new Map(sequence.media.map((item) => [item.assetId, item]));
  const writtenFiles = new Set<string>();
  const videoTracks: string[] = [];
  const audioTracks: string[] = [];
  const rate = rateElement(sequence.fps);
  // Track nền nằm dưới cùng nên chỉ số track trong link của các clip dời lên một.
  const backgroundTrackCount = sequence.background ? 1 : 0;
  let clipIndex = 0;
  let durationFrames = 0;

  for (const track of sequence.tracks) {
    if (track.kind === 'audio') {
      const items = track.items.flatMap((item) => {
        const media = item.type === 'media' ? mediaById.get(item.assetId) : undefined;

        if (item.type !== 'media' || !media) {
          return [];
        }

        durationFrames = Math.max(durationFrames, item.endFrame);
        return [
          audioClipItem(
            `clipitem-${++clipIndex}`,
            item,
            media,
            fileElement(media, sequence, writtenFiles),
            track.muted,
            '',
            sequence,
          ),
        ];
      });

      if (items.length > 0) {
        audioTracks.push(
          `<track>${items.join('')}<enabled>TRUE</enabled><locked>FALSE</locked></track>`,
        );
      }

      continue;
    }

    const trackIndex = backgroundTrackCount + videoTracks.length;
    const videoItems: string[] = [];
    const audioItems: string[] = [];

    for (const item of track.items) {
      const id = `clipitem-${++clipIndex}`;
      durationFrames = Math.max(durationFrames, item.endFrame);

      if (item.type === 'text') {
        videoItems.push(textItem(item, id, sequence));
        continue;
      }

      const media = mediaById.get(item.assetId);

      if (!media) {
        continue;
      }

      const audioId = `${id}-audio`;
      const audioTrackIndex = audioTracks.length + 1;
      const links = media.audio
        ? `<link><linkclipref>${id}</linkclipref><mediatype>video</mediatype><trackindex>${trackIndex + 1}</trackindex><clipindex>${videoItems.length + 1}</clipindex></link><link><linkclipref>${audioId}</linkclipref><mediatype>audio</mediatype><trackindex>${audioTrackIndex}</trackindex><clipindex>${audioItems.length + 1}</clipindex></link>`
        : '';
      const name = escapeXml(media.file);

      videoItems.push(
        `<clipitem id="${id}"><name>${name}</name><enabled>TRUE</enabled><duration>${scaledDuration(item, media)}</duration>${clipTiming(item, sequence)}${fileElement(media, sequence, writtenFiles)}${motionFilter(item.transform, media.width, media.height, sequence)}${opacityFilter(item.transform)}${timeRemapFilter(item, media, 'video')}${links}</clipitem>`,
      );

      if (media.audio) {
        audioItems.push(
          audioClipItem(
            audioId,
            item,
            media,
            `<file id="file-${media.assetId}"/>`,
            track.muted,
            links,
            sequence,
          ),
        );
      }
    }

    videoTracks.push(
      `<track>${videoItems.join('')}<enabled>TRUE</enabled><locked>FALSE</locked></track>`,
    );

    if (audioItems.length > 0) {
      audioTracks.push(
        `<track>${audioItems.join('')}<enabled>TRUE</enabled><locked>FALSE</locked></track>`,
      );
    }
  }

  if (sequence.background) {
    videoTracks.unshift(
      backgroundTrack(`clipitem-${++clipIndex}`, sequence.background, durationFrames, sequence),
    );
  }

  const format = `<format><samplecharacteristics>${rate}<width>${sequence.canvas.width}</width><height>${sequence.canvas.height}</height><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></format>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4"><sequence id="sequence-1"><name>${escapeXml(sequence.name)}</name><duration>${durationFrames}</duration>${rate}<timecode>${rate}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode><media><video>${format}${videoTracks.join('')}</video><audio><numOutputChannels>2</numOutputChannels>${audioTracks.join('')}</audio></media></sequence></xmeml>
`;
}
