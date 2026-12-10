export interface ByteRange {
  start: number;
  end: number;
}

/*
 * Chỉ hỗ trợ một khoảng "bytes=a-b", "bytes=a-" hoặc "bytes=-n" để trình duyệt tải tiếp khi rớt mạng.
 * Khoảng khác hoặc không hợp lệ trả null: gửi cả tệp (HTTP cho phép máy chủ bỏ qua Range).
 */
export function parseByteRange(header: string | undefined, size: number): ByteRange | null {
  const match = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;

  if (!match || size === 0 || (match[1] === '' && match[2] === '')) {
    return null;
  }

  const [, first = '', last = ''] = match;
  const range =
    first === ''
      ? { start: Math.max(0, size - Number(last)), end: size - 1 }
      : { start: Number(first), end: last === '' ? size - 1 : Math.min(Number(last), size - 1) };

  return range.start <= range.end && range.start < size ? range : null;
}
