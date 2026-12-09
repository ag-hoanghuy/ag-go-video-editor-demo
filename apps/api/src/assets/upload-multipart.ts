const mebibyte = 1024 * 1024;

// Cùng ngưỡng với ag-go-api: PUT đơn tối đa 5 GB và lỗi giữa chừng phải tải lại từ đầu.
export const multipartThresholdBytes = 100 * mebibyte;
const minimumPartBytes = 16 * mebibyte;
// R2/S3 giới hạn 10.000 phần cho mỗi multipart upload.
const maximumPartCount = 10_000;

// Thời gian giữ phiên dở dang để chọn lại cùng tệp thì tải tiếp.
export const multipartResumeWindowMs = 24 * 60 * 60 * 1000;

export interface MultipartLayout {
  partSize: number;
  partCount: number;
}

export interface UploadedPart {
  partNumber: number;
  sizeBytes: number;
}

export function getMultipartLayout(sizeBytes: number): MultipartLayout {
  const partSize = Math.max(
    minimumPartBytes,
    Math.ceil(sizeBytes / maximumPartCount / mebibyte) * mebibyte,
  );

  return { partSize, partCount: Math.ceil(sizeBytes / partSize) };
}

function getExpectedPartSize(layout: MultipartLayout, partNumber: number, sizeBytes: number) {
  return partNumber < layout.partCount
    ? layout.partSize
    : sizeBytes - layout.partSize * (layout.partCount - 1);
}

export function getCompletedPartNumbers(parts: UploadedPart[], sizeBytes: number): number[] {
  const layout = getMultipartLayout(sizeBytes);

  return parts
    .filter(
      (part) =>
        part.partNumber <= layout.partCount &&
        part.sizeBytes === getExpectedPartSize(layout, part.partNumber, sizeBytes),
    )
    .map((part) => part.partNumber)
    .sort((left, right) => left - right);
}

export function hasAllExpectedParts(parts: UploadedPart[], sizeBytes: number): boolean {
  const layout = getMultipartLayout(sizeBytes);
  const completedPartNumbers = getCompletedPartNumbers(parts, sizeBytes);

  return (
    parts.length === layout.partCount &&
    completedPartNumbers.length === layout.partCount &&
    completedPartNumbers.every((partNumber, index) => partNumber === index + 1)
  );
}
