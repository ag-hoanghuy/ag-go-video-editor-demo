export interface Mp4Layout {
  hasMoovBeforeMdat: boolean;
  isFragmented: boolean;
}

export interface PreviewProxyCandidate {
  videoCodec: string | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  sizeBytes: number;
}

// Đọc chừng này byte đầu file là đủ thấy các atom cấp cao trước mdat.
export const mp4LayoutProbeBytes = 64 * 1024;

const maximumDirectShortSide = 1080;
const maximumDirectLongSide = 1920;
const maximumDirectBitsPerSecond = 10_000_000;
const atomHeaderBytes = 8;
const extendedAtomHeaderBytes = 16;

export function inspectMp4Layout(header: Uint8Array): Mp4Layout {
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  let offset = 0;
  let hasMoovBeforeMdat = false;
  let isFragmented = false;

  while (offset + atomHeaderBytes <= header.byteLength) {
    let atomSize = view.getUint32(offset);
    const atomType = String.fromCharCode(...header.subarray(offset + 4, offset + 8));
    let headerSize = atomHeaderBytes;

    if (atomSize === 1) {
      if (offset + extendedAtomHeaderBytes > header.byteLength) {
        break;
      }

      atomSize = Number(view.getBigUint64(offset + 8));
      headerSize = extendedAtomHeaderBytes;
    }

    if (atomType === 'moov') {
      hasMoovBeforeMdat = true;
    } else if (atomType === 'moof') {
      isFragmented = true;
    } else if (atomType === 'mdat') {
      break;
    }

    // atomSize 0 nghĩa là atom kéo dài tới cuối file.
    if (atomSize < headerSize) {
      break;
    }

    offset += atomSize;
  }

  return { hasMoovBeforeMdat, isFragmented };
}

// Proxy chỉ cho video khó phát mượt từ R2: quá nặng, khó tua hoặc trình duyệt khó giải mã.
export function needsPreviewProxy(candidate: PreviewProxyCandidate, layout: Mp4Layout): boolean {
  const shortSide = Math.min(candidate.width ?? 0, candidate.height ?? 0);
  const longSide = Math.max(candidate.width ?? 0, candidate.height ?? 0);
  const bitsPerSecond =
    candidate.durationSeconds && candidate.durationSeconds > 0
      ? (candidate.sizeBytes * 8) / candidate.durationSeconds
      : 0;

  return (
    candidate.videoCodec !== 'h264' ||
    shortSide > maximumDirectShortSide ||
    longSide > maximumDirectLongSide ||
    bitsPerSecond > maximumDirectBitsPerSecond ||
    !layout.hasMoovBeforeMdat ||
    layout.isFragmented
  );
}
