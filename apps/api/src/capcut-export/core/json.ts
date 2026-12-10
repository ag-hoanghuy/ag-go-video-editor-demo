interface Options {
  floatKeys: ReadonlySet<string>;
  /** true: ', ' và ': ' như json.dumps mặc định của Python (dùng cho chuỗi JSON lồng trong text). */
  spaced: boolean;
}

/**
 * JSON.stringify không phân biệt 1 và 1.0, nhưng file CapCut đã kiểm ghi số thực có '.0'.
 * Hàm này ghi thêm '.0' cho số nguyên nằm ở các khóa được khai báo là số thực.
 */
export function stringifyDraft(value: unknown, options: Partial<Options> = {}): string {
  const opts: Options = { floatKeys: new Set(), spaced: false, ...options };
  return write(value, opts, undefined);
}

function write(value: unknown, opts: Options, key: string | undefined): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Số không hợp lệ tại khóa "${key}"`);
    const isFloatKey = key !== undefined && opts.floatKeys.has(key);
    return isFloatKey && Number.isInteger(value) ? `${value}.0` : String(value);
  }
  const comma = opts.spaced ? ', ' : ',';
  const colon = opts.spaced ? ': ' : ':';
  if (Array.isArray(value)) {
    return `[${value.map((item) => write(item, opts, key)).join(comma)}]`;
  }
  if (typeof value === 'object') {
    const parts = Object.entries(value as Record<string, unknown>).map(
      ([k, v]) => `${JSON.stringify(k)}${colon}${write(v, opts, k)}`,
    );
    return `{${parts.join(comma)}}`;
  }
  throw new Error(`Kiểu dữ liệu không hỗ trợ: ${typeof value}`);
}
