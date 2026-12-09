# AG Go Video Editor Demo

Nền tảng monorepo TypeScript cho bản demo trình chỉnh sửa video trực tuyến. Người dùng có thể upload,
preview, chọn vùng trim, export bằng FFmpeg và xem hoặc tải output trực tiếp từ Cloudflare R2. Hai
ứng dụng có production image riêng và có thể chạy cùng nhau bằng Docker Compose.

**Phase hiện tại: Phase 8 — Docker & Production Deployment**

## Tech stack

- Node.js 22+
- pnpm workspace
- TypeScript
- Next.js với App Router
- NestJS
- Cloudflare R2 qua AWS SDK S3-compatible
- Docker và Docker Compose
- ESLint và Prettier

## Cấu trúc repository

```text
ag-go-video-editor-demo/
├── apps/
│   ├── api/                 # Backend NestJS
│   │   └── Dockerfile       # Production image API + FFmpeg
│   └── web/                 # Frontend Next.js
│       └── Dockerfile       # Production image Next.js standalone
├── packages/
│   └── shared/              # Kiểu dữ liệu và contract dùng chung
├── .dockerignore
├── .env.example
├── .gitignore
├── .prettierignore
├── .prettierrc
├── eslint.config.mjs
├── docker-compose.yml
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── README.md
```

## Yêu cầu môi trường

### Chạy bằng Docker

- Docker Engine hoặc Docker Desktop
- Docker Compose v2 (`docker compose`)

Không cần cài Node.js, pnpm, FFmpeg hoặc ffprobe trực tiếp trên host khi dùng Docker.

### Chạy trực tiếp trên host

- Node.js 22 trở lên
- pnpm 12 trở lên
- `ffmpeg` và `ffprobe` khả dụng trong `PATH`

Kiểm tra FFmpeg runtime:

```bash
ffmpeg -version
ffprobe -version
```

FFmpeg build phải hỗ trợ encoder H.264 `libx264` và AAC.

## Cấu hình environment

Sao chép `.env.example` thành `.env`, sau đó thay các giá trị mẫu R2 bằng thông tin từ Cloudflare.
Không commit file `.env` hoặc credential thật.

| Biến                              | Phạm vi            | Mô tả                                                             |
| --------------------------------- | ------------------ | ----------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`             | Web build          | URL API công khai mà browser truy cập                             |
| `WEB_PORT`                        | Docker Compose     | Port host publish cho web, mặc định `3000`                        |
| `PORT`                            | API chạy trực tiếp | Port API khi chạy ngoài Docker, mặc định `3001`                   |
| `API_PORT`                        | Docker Compose     | Port host publish cho API, mặc định `3001`                        |
| `WEB_URL`                         | API runtime        | Origin frontend chính xác được API cho phép qua CORS              |
| `R2_ACCOUNT_ID`                   | API runtime        | Cloudflare account ID gồm 32 ký tự hex                            |
| `R2_ACCESS_KEY_ID`                | API runtime        | Access Key ID của R2 API token                                    |
| `R2_SECRET_ACCESS_KEY`            | API runtime        | Secret Access Key của R2 API token                                |
| `R2_BUCKET`                       | API runtime        | Tên bucket lưu object                                             |
| `R2_ENDPOINT`                     | API runtime        | S3 API endpoint của account                                       |
| `R2_PRESIGNED_URL_TTL_SECONDS`    | API runtime        | Thời gian hiệu lực URL, từ 1 đến 604800 giây, mặc định `900`      |
| `R2_PLAYBACK_URL_TTL_SECONDS`     | API runtime        | Hiệu lực URL xem media trong thư viện, mặc định `21600` (6 giờ)   |
| `R2_CORS_ORIGINS`                 | Script `r2:cors`   | Origin web được phép GET/PUT trực tiếp lên R2, cách nhau dấu phẩy |
| `DATABASE_URL`                    | API runtime        | Chuỗi kết nối PostgreSQL khi chạy API trực tiếp trên host         |
| `POSTGRES_USER`/`_PASSWORD`/`_DB` | Docker Compose     | Tài khoản và database của service `postgres`                      |
| `ASSET_MAX_UPLOAD_BYTES`          | API runtime        | Dung lượng tối đa mỗi tệp tải lên, mặc định 20 GB                 |

`NEXT_PUBLIC_API_URL` được nhúng vào JavaScript client trong lúc `next build`. Giá trị này phải là URL
công khai nhìn thấy từ browser, ví dụ `https://api.example.com`; không dùng hostname nội bộ Docker
`http://api:3001`. Khi đổi biến này phải build lại web image.

Trong production, `WEB_URL` phải là origin chính xác của frontend, ví dụ
`https://editor.example.com`, để API trả CORS header phù hợp.

## Cài đặt local

```bash
pnpm install
```

## Chạy local

```bash
pnpm dev
```

Các địa chỉ mặc định:

- Web: http://localhost:3000
- API: http://localhost:3001
- Health Check: http://localhost:3001/health
- Upload URL: `POST http://localhost:3001/api/assets/upload-url`
- Playback URL: `GET http://localhost:3001/api/assets/{assetId}/playback-url`
- Render video: `POST http://localhost:3001/api/renders`
- Render output URL: `GET http://localhost:3001/api/renders/{renderId}/playback-url`
- Thư viện phương tiện: `GET http://localhost:3001/api/assets`
- Phiên tải lên: `POST http://localhost:3001/api/assets/upload-session`
- URL từng phần: `POST http://localhost:3001/api/assets/{assetId}/upload-parts`
- Hoàn tất tải lên: `POST http://localhost:3001/api/assets/{assetId}/complete`
- Xóa tệp: `DELETE http://localhost:3001/api/assets/{assetId}`
- Danh sách dự án: `GET http://localhost:3001/api/projects`
- Tạo dự án: `POST http://localhost:3001/api/projects`
- Mở dự án: `GET http://localhost:3001/api/projects/{projectId}`
- Lưu dự án: `PUT http://localhost:3001/api/projects/{projectId}` (kèm `version` đang sửa)

API cần PostgreSQL (`DATABASE_URL`) và tự chạy migration khi khởi động. Chạy nhanh một PostgreSQL
local bằng Docker:

```bash
docker run -d --name video-editor-postgres -e POSTGRES_USER=editor \
  -e POSTGRES_PASSWORD=change-me-local-only -e POSTGRES_DB=video_editor \
  -p 127.0.0.1:5432:5432 postgres:17-alpine
```

### Lưu và mở lại dự án

- Dự án lưu trong bảng `projects` (PostgreSQL): tên, timeline dạng JSON (track, clip, vị trí, điểm cắt,
  tắt tiếng) và số phiên bản. Clip tham chiếu media bằng `assetId`, không lưu URL ký tạm.
- Web tự lưu khoảng 1 giây sau mỗi thay đổi, hiện trạng thái lưu ở góc trên; clip dùng tệp chưa tải lên
  xong thì chờ tải xong mới lưu. Đóng tab khi còn thay đổi chưa lưu thì trình duyệt hỏi xác nhận.
- Mỗi lần lưu gửi kèm `version`; máy chủ chỉ cập nhật khi đúng phiên bản (`409` nếu tab hoặc máy khác đã
  lưu trước), nên không ghi đè lẫn nhau.
- Máy chủ kiểm tra timeline (track chính đứng đầu, không trùng id, clip ≥ 0,1 giây) và mọi `assetId` phải
  tồn tại, đúng loại. Không xóa được tệp đang được dự án nào dùng (`409` kèm tên dự án).
- Mở trang lấy dự án theo `?project=`, rồi dự án mở lần trước trên trình duyệt, rồi dự án sửa gần nhất;
  chưa có thì tạo mới. Chưa có đăng nhập nên mọi người dùng thấy chung danh sách dự án.
- URL xem media hết hạn sau `R2_PLAYBACK_URL_TTL_SECONDS`; web tự lấy lại mỗi 2 giờ.

### Thư viện phương tiện và tải lên R2

- Nhận video MP4/MOV và ảnh JPG/PNG/WebP, tối đa `ASSET_MAX_UPLOAD_BYTES` mỗi tệp.
- Tệp đến 100 MiB tải bằng một lần `PUT`; lớn hơn thì chia phần (tối thiểu 16 MiB, tối đa 10.000
  phần), 4 phần song song, mỗi phần lỗi mạng được thử lại tối đa 4 lần.
- Dừng rồi tiếp tục, hoặc chọn lại đúng tệp trong vòng 24 giờ (kể cả sau khi nạp lại trang), sẽ tải
  tiếp từ các phần đã lưu trên R2.
- Khi hoàn tất, API kiểm tra dung lượng object và chạy `ffprobe` qua URL ký để lấy thời lượng, kích
  thước, codec; tệp không đọc được bị đánh dấu `failed`.
- Với video, API dùng FFmpeg cắt một ảnh JPG (cạnh dài tối đa 480px) lưu ở
  `video-editor-demo/assets/{assetId}/thumbnail.jpg`; danh sách thư viện trả `thumbnailUrl` để web hiện
  ngay khi nạp lại trang. Video tải lên trước đó được tạo bù khi API khởi động. Tạo thumbnail lỗi không
  làm hỏng asset: web tự tạo ảnh xem trước như cũ.
- Video khó phát mượt từ R2 được tạo thêm proxy xem trước `video-editor-demo/assets/{assetId}/proxy.mp4`
  (H.264, cạnh ngắn tối đa 720px, tối đa 3 Mbps, keyframe mỗi giây, moov ở đầu file). Điều kiện: không
  phải H.264, lớn hơn 1080p, bitrate trên 10 Mbps, moov nằm sau mdat hoặc MP4 phân mảnh. API đánh giá
  bằng 64 KB đầu file lúc hoàn tất tải lên, tạo proxy chạy nền lần lượt từng video (tải file gốc về thư mục
  tạm rồi chuyển mã, nên máy chủ cần đủ dung lượng đĩa tạm bằng video lớn nhất). Danh sách trả `previewUrl`
  và `proxyStatus`; web dùng proxy để xem và tạo filmstrip, file gốc giữ nguyên cho xuất bản dựng. Video tải
  lên trước đó được đánh giá bù khi API khởi động; xóa asset thì xóa cả proxy.
- Object key: `video-editor-demo/assets/{assetId}/original.{mp4|mov|jpg|png|webp}`. Media gốc không bị
  ghi đè.
- Phần tải dở bị bỏ (không tiếp tục) được R2 tự dọn theo lifecycle mặc định của bucket.

Ví dụ tạo presigned PUT URL:

```bash
curl -X POST http://localhost:3001/api/assets/upload-url \
  -H "Content-Type: application/json" \
  -d '{"filename":"demo.mp4","contentType":"video/mp4"}'
```

Khi upload trực tiếp bằng URL nhận được, request PUT phải gửi header `Content-Type: video/mp4`.

Ví dụ tạo presigned GET URL để preview:

```bash
curl http://localhost:3001/api/assets/00000000-0000-4000-8000-000000000000/playback-url
```

Backend chỉ nhận UUID và tự derive object key theo convention
`video-editor-demo/assets/{assetId}/original.mp4`; client không thể cung cấp object key tùy ý.

Ví dụ render đoạn từ giây 5 đến giây 12:

```bash
curl -X POST http://localhost:3001/api/renders \
  -H "Content-Type: application/json" \
  -d '{"assetId":"00000000-0000-4000-8000-000000000000","trim":{"start":5,"end":12}}'
```

Render chạy đồng bộ theo luồng:

```text
download source từ R2
→ ffprobe và validate duration
→ FFmpeg cắt/re-encode MP4
→ upload output lên R2
→ trả response completed
```

Output được lưu tại `video-editor-demo/renders/{renderId}/output.mp4`. API không nhận source hoặc
output object key từ client.

Ví dụ tạo presigned GET URL cho output đã render:

```bash
curl http://localhost:3001/api/renders/00000000-0000-4000-8000-000000000000/playback-url
```

Backend validate `renderId` là UUID v4, tự derive output key và trả playback URL tạm thời. Frontend
dùng URL này để preview hoặc tải video trực tiếp từ R2; binary output không đi qua NestJS API.

Luồng end-to-end hiện tại:

```text
upload source
→ preview
→ chọn trim
→ export
→ backend FFmpeg render
→ output lên R2
→ preview/download output
```

## Chạy production bằng Docker Compose

Điền `.env` bằng credential R2 thật và URL public phù hợp, sau đó build hai image:

```bash
docker compose build
```

Khởi động production containers:

```bash
docker compose up -d
docker compose ps
```

Compose publish web ở `WEB_PORT` và API ở `API_PORT`. Với cấu hình mặc định:

- Web: http://localhost:3000
- API health: http://localhost:3001/health

Service `web` chỉ khởi động sau khi healthcheck `GET /health` của `api` thành công. Kiểm tra nhanh:

```bash
curl http://localhost:3001/health
curl http://localhost:3000
```

Theo dõi log và dừng stack:

```bash
docker compose logs -f web api
docker compose down
```

Web image chạy Next.js standalone production server. API image chạy `node dist/main.js`, cài FFmpeg
ở runtime và không dùng watch mode. Source/build dependencies không được copy vào runtime stages.

Thư mục tạm của render nằm tại `/tmp/video-editor` bên trong API container, không bind mount ra host.
Logic `finally` hiện tại tiếp tục cleanup file và thư mục tạm sau mỗi request.

### Build image riêng

```bash
docker build \
  --file apps/web/Dockerfile \
  --build-arg NEXT_PUBLIC_API_URL=https://api.example.com \
  --tag ag-go-video-editor-demo-web .

docker build \
  --file apps/api/Dockerfile \
  --tag ag-go-video-editor-demo-api .
```

### Kiểm tra FFmpeg trong API container

```bash
docker compose exec api ffmpeg -version
docker compose exec api ffprobe -version
docker compose exec api sh -lc "ffmpeg -hide_banner -encoders 2>/dev/null | grep -E 'libx264|aac'"
```

Kết quả encoder phải có `libx264` và `aac`.

### Smoke test sau deploy

1. Chạy `docker compose build` và `docker compose up -d`.
2. Xác nhận `GET /health` trả `{ "status": "ok" }`.
3. Mở frontend bằng URL public đã cấu hình.
4. Chọn một file MP4 thật và upload source trực tiếp lên R2.
5. Xác nhận preview source có thể play, pause và seek.
6. Chọn vùng trim rồi bấm Export.
7. Xác nhận API dùng FFmpeg render và upload output lên R2.
8. Phát thử output và tải file bằng nút `Tải video`.

Smoke test này cần bucket thật và R2 CORS đã cho phép frontend origin. Không dùng
`http://api:3001` ở bất kỳ cấu hình browser-facing nào.

### CORS cho Cloudflare R2

Bucket R2 phải cho phép origin của frontend thực hiện `PUT` để upload và `GET` để phát video trực
tiếp. Cấu hình local development hỗ trợ cả `Content-Type` và range request khi seek:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["Content-Type", "Range"],
    "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 3600
  }
]
```

Khi deploy, thay origin local bằng origin chính xác của frontend. Presigned URL hợp lệ vẫn bị browser
chặn nếu bucket chưa có CORS phù hợp. Có thể đặt CORS bằng script (gộp vào rule sẵn có, không xóa rule
của ứng dụng khác), với token R2 có quyền quản trị bucket:

```bash
pnpm --filter @ag-go-video-editor/api build
R2_CORS_ORIGINS=https://editor.example.com pnpm --filter @ag-go-video-editor/api r2:cors
```

Token chỉ có quyền đọc/ghi object sẽ bị R2 từ chối (`AccessDenied`); khi đó cấu hình bằng dashboard. Xem hướng dẫn
[Configure CORS](https://developers.cloudflare.com/r2/buckets/cors/) của Cloudflare R2.

Ví dụ production:

```json
[
  {
    "AllowedOrigins": ["https://editor.example.com"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["Content-Type", "Range"],
    "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 3600
  }
]
```

## Các scripts

| Script              | Chức năng                                      |
| ------------------- | ---------------------------------------------- |
| `pnpm dev`          | Chạy đồng thời frontend và backend             |
| `pnpm build`        | Build tất cả workspace package có script build |
| `pnpm typecheck`    | Kiểm tra TypeScript trong toàn workspace       |
| `pnpm lint`         | Kiểm tra mã nguồn bằng ESLint                  |
| `pnpm format`       | Định dạng repository bằng Prettier             |
| `pnpm format:check` | Kiểm tra định dạng mà không thay đổi file      |
| `pnpm test`         | Chạy unit test của web và API                  |

## Chức năng hiện tại

- Trang chủ Next.js hiển thị tên và mô tả dự án.
- Backend NestJS trả về `{ "status": "ok" }` từ `GET /health`.
- Package `@ag-go-video-editor/shared` cung cấp contract dùng chung cho frontend và backend.
- CORS cho phép frontend local truy cập backend.
- Backend validate cấu hình R2 ngay khi khởi động.
- `POST /api/assets/upload-url` chỉ chấp nhận file `.mp4` với MIME `video/mp4`.
- Server tạo UUID, kiểm soát object key dưới `video-editor-demo/assets/` và trả presigned PUT URL.
- Storage layer hỗ trợ cả presigned PUT URL và presigned GET URL.
- Frontend validate extension `.mp4` và MIME `video/mp4` trước khi gọi API.
- Browser upload video trực tiếp lên R2 bằng `PUT`; binary không đi qua NestJS API.
- UI hiển thị tên file, dung lượng, trạng thái, phần trăm tiến trình và lỗi rõ ràng.
- Sau khi upload thành công, frontend giữ `assetId` và `objectKey` trong React state.
- `GET /api/assets/:assetId/playback-url` validate UUID, tự derive object key và trả presigned GET URL.
- Frontend dùng URL tạm thời để phát video trực tiếp từ R2 bằng HTML5 `<video>` với controls.
- Preview hỗ trợ play, pause, seek, hiển thị duration và trạng thái lỗi bằng tiếng Việt.
- Chọn hoặc upload video mới sẽ reset preview trước đó; playback URL không được lưu lâu dài.
- Timeline hiển thị tổng thời lượng, vị trí phát hiện tại, vùng trim và hai handle `start` / `end`.
- Timeline và video đồng bộ hai chiều; thay đổi `start` sẽ seek video tới mốc mới.
- Edit state được giữ trên frontend dưới dạng `{ assetId, trim: { start, end } }` và luôn đảm bảo
  `0 <= start < end <= duration`.
- Người dùng có thể phát riêng đoạn đã chọn hoặc đặt lại vùng chọn về toàn bộ video.
- Upload video mới sẽ reset vùng trim về `start = 0` và `end = duration` sau khi metadata load xong.
- `POST /api/renders` nhận `assetId` cùng `trim`, validate dữ liệu và tự derive source/output key.
- Backend stream source từ R2 xuống file tạm, dùng `ffprobe` xác nhận khoảng trim không vượt duration.
- FFmpeg re-encode đoạn đã chọn sang H.264/AAC MP4 với `yuv420p` và `faststart` để tương thích browser.
- Output được stream lên R2 với `Content-Type: video/mp4`; file/thư mục tạm luôn được cleanup.
- Render synchronous và trả `{ renderId, status: "completed", outputKey }` sau khi upload hoàn tất.
- Frontend gửi trực tiếp edit state hiện tại tới `POST /api/renders` khi người dùng chọn Export.
- Trong khi backend render đồng bộ, nút Export bị disable và UI chỉ hiển thị trạng thái, không giả lập
  phần trăm tiến trình.
- `GET /api/renders/:renderId/playback-url` validate UUID, tự derive output key và trả presigned GET URL.
- Video output có thể được preview bằng HTML5 `<video controls>` hoặc tải xuống trực tiếp từ R2.
- Khi trim thay đổi, output cũ được đánh dấu không còn đại diện cho vùng chọn hiện tại và yêu cầu export
  lại; upload source mới sẽ reset toàn bộ export state.
- Frontend phân biệt lỗi render, lỗi lấy playback URL và lỗi phát video output.
- Web và API có multi-stage production Dockerfile riêng; web chạy Next.js standalone, API chạy NestJS
  build với production dependencies.
- API image cung cấp `ffmpeg`, `ffprobe`, encoder `libx264` và AAC.
- Docker Compose truyền R2 credential ở runtime, publish đúng hai port và dùng healthcheck API để điều
  phối thứ tự khởi động.
- `NEXT_PUBLIC_API_URL` được truyền vào web build dưới dạng URL public; `WEB_URL` cấu hình CORS API ở
  runtime.

## Ngoài scope Phase 8

Phase này chưa có queue, worker, render progress realtime, database, render history, danh sách export,
background retry, authentication, multi-clip, concat, transition, text overlay hoặc audio editing.
Không có cấu hình dành riêng cho một cloud/container provider cụ thể.

## Phase tiếp theo

**Phase 9 — Chưa được triển khai**

Scope Phase 9 sẽ được xác định trong yêu cầu riêng.
