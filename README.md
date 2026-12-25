# EduCraft

**EduCraft** là nền tảng hỗ trợ dạy và học trong lớp, kết hợp học liệu, hoạt động học tập và đánh giá vở viết với gợi ý AI. Hệ thống có ba không gian làm việc: quản trị viên, giáo viên và học sinh. AI phản hồi từng tiêu chí vở ngay sau khi xử lý ảnh. Giáo viên chốt điểm bài tự luận được giao.

## Chức năng chính

| Vai trò | Công việc |
| --- | --- |
| Quản trị viên | Quản lý tài khoản, môn học, lớp, học sinh trong lớp và phân công giáo viên; xem tổng quan hệ thống. |
| Giáo viên | Soạn và công bố bài học, học liệu, lịch, quiz, tự luận và hoạt động kiểm tra vở; theo dõi bài nộp, chấm bài, kết quả và tiến độ lớp. |
| Học sinh | Xem bài học và lịch, làm bài được giao, nộp vở, tự luyện, xem kết quả và tiến độ, hỏi trợ lý học tập trong phạm vi học liệu được công bố. |

AI hỗ trợ xử lý học liệu, gợi ý câu hỏi, giải đáp có nguồn, nhận diện vở, phản hồi theo tiêu chí và tạo bản nháp chấm tự luận. Các tác vụ dài được xử lý bằng hàng đợi trong backend. Một số tính năng cần cấu hình nhà cung cấp AI; luồng nhập và chấm thủ công vẫn có thể dùng khi AI không khả dụng.

## Kiến trúc và công nghệ

```mermaid
flowchart TD
    U[Admin · Teacher · Student] --> FE[React · TypeScript · Vite]
    FE -->|REST API · session cookie| BE[Node.js · Express · TypeScript]
    BE -->|Prisma| DB[(PostgreSQL)]
    BE --> FILE[Private file storage]
    BE --> JOB[Background jobs]
    JOB --> AI[Gemini API, khi được cấu hình]
```

Backend kiểm soát đăng nhập, phân quyền, dữ liệu và việc tải tệp riêng tư. Frontend không truy cập trực tiếp các bảng PostgreSQL. Tệp có thể lưu ở vùng riêng trên máy hoặc Supabase Storage, tùy cấu hình backend. `backend/compose.yaml` chỉ khởi chạy PostgreSQL cho môi trường phát triển; dự án chưa có cơ chế tự động triển khai ứng dụng lên staging hoặc production.

| Thành phần | Vị trí |
| --- | --- |
| Giao diện theo vai trò | [`frontend/src/features/`](frontend/src/features/) |
| API, nghiệp vụ và tác vụ nền | [`backend/src/modules/`](backend/src/modules/) |
| Prisma schema và migrations | [`backend/prisma/`](backend/prisma/) |
| Kiểm thử tự động | [`tests/`](tests/) |
| GitHub Actions CI | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |

## Chạy trên máy cá nhân

**Yêu cầu:** Node.js theo [`.node-version`](.node-version) (hiện là 24.15.0), npm và một PostgreSQL phù hợp. Cách nhanh nhất là dùng Docker Desktop để chạy PostgreSQL 16 bằng Compose. Hai ứng dụng có lockfile riêng nên cài dependencies trong từng thư mục.

### 1. Chuẩn bị backend và database

Trong PowerShell, từ thư mục gốc của repo:

```powershell
cd backend
npm ci
Copy-Item .env.example .env
docker compose up -d db
npm run db:deploy
npm run db:generate
npm run dev
```

Kiểm tra backend tại `http://localhost:4000/api/v1/health`. Nếu dùng PostgreSQL bên ngoài, cấu hình `DATABASE_URL` trong `backend/.env` trước khi áp migrations. Chỉ dùng `npm run db:deploy` với database phát triển mà bạn chủ động chọn; không chạy trên dữ liệu production. Không dùng `prisma db push` vì migrations có các ràng buộc SQL viết tay. Xem [hướng dẫn backend](backend/README.md) để biết các biến môi trường, Supabase, dữ liệu mẫu và quy tắc database.

### 2. Chạy frontend

Mở terminal khác tại thư mục gốc:

```powershell
cd frontend
npm ci
npm run dev
```

Mở địa chỉ Vite in trên terminal, thường là `http://localhost:5173`. Khi chạy cục bộ, Vite chuyển các yêu cầu `/api` tới backend ở `http://localhost:4000`; có thể đổi đích qua `VITE_BACKEND_URL`. Nếu backend chưa sẵn sàng, các màn hình cần API sẽ không tải được dữ liệu. Xem [hướng dẫn frontend](frontend/README.md) để biết cấu trúc giao diện và tài khoản demo.

### 3. Dữ liệu demo tùy chọn

Sau khi database đã sẵn sàng, chạy `npm run db:seed:demo` trong `backend` để chuẩn bị tài khoản và lớp mẫu cho việc trình diễn. Bộ dữ liệu nền THCS/THPT là lệnh riêng `npm run db:seed:foundation`; lệnh này mặc định chỉ xem trước, còn `-- --apply` mới ghi dữ liệu. Đọc kỹ [hướng dẫn seed](backend/README.md) trước khi áp dụng vào database. Không dùng tài khoản demo hoặc mật khẩu mẫu cho môi trường thật.

## Kiểm tra chất lượng

Chạy từ từng thư mục ứng dụng:

```powershell
# frontend
cd frontend
npm run lint
npm run typecheck
npm test
npm run build

# backend, trong terminal khác tại thư mục gốc
cd backend
npm run db:validate
npm run db:generate
npm run lint
npm run typecheck
npm test
npm run build
```

Các bài kiểm thử tích hợp backend dùng PostgreSQL thử nghiệm tách biệt: xem [hướng dẫn test](tests/README.md) và [tài liệu CI](docs/CI-CD.md) trước khi chạy `npm run test:integration`. GitHub Actions chạy kiểm tra workflow, frontend, backend và database trên mỗi push, pull request; không tự triển khai. Xem [EduCraft CI/CD](docs/CI-CD.md) để hiểu các job, kết quả kiểm chứng và giới hạn hiện tại.

## Lưu ý về cấu hình

- Giữ `backend/.env`, chuỗi kết nối database, khóa Gemini và thông tin Supabase ngoài Git. Chỉ commit `.env.example` với giá trị mẫu.
- Backend là điểm kiểm soát quyền truy cập dữ liệu học sinh, nội dung chat, bài nộp và ảnh vở. Các tệp riêng tư được trả qua API sau khi xác thực.
- Học sinh và giáo viên phụ trách xem kết quả AI của bộ ảnh mới nhất. Học sinh có thể bổ sung ảnh khi đợt còn mở và chưa hết hạn. Kiểm tra vở không tính vào biểu đồ điểm quiz/tự luận.

## Tài liệu chi tiết

- [Backend và database](backend/README.md)
- [Frontend](frontend/README.md)
- [Tổ chức kiểm thử](tests/README.md)
- [CI/CD](docs/CI-CD.md)
