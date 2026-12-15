# educraft-POSE
EduCraft - AI-supported learning system

## CI/CD

GitHub Actions validates the frontend, backend and migrations against an isolated PostgreSQL database. See the [CI/CD technical reference](docs/CI-CD.md) for pipeline jobs, local commands, validation results and deployment prerequisites. Deployment is not automatically enabled.

## Chạy ứng dụng

Xem [hướng dẫn backend](backend/README.md) để cấu hình PostgreSQL, migration và API; xem [hướng dẫn frontend](frontend/README.md) để chạy Vite. Cả Admin, Teacher và Student đều dùng API và phiên đăng nhập do backend xác thực. Tài khoản mẫu trên màn hình đăng nhập chỉ điền sẵn biểu mẫu.

## Tìm code theo luồng

- Frontend: `frontend/src/features/<vai trò>/<nghiệp vụ>/` chứa màn hình và CSS; `frontend/src/lib/api/` chứa một HTTP client chung và API theo vai trò; `frontend/src/lib/date/` chứa định dạng ngày giờ hiển thị.
- Backend: `backend/src/modules/<nghiệp vụ>/` chứa route → controller → service → repository; `backend/src/modules/automation/` chứa job chạy nền và payload; `backend/scripts/` chứa lệnh CLI, không chạy trong request.
- Test: `tests/frontend/` và `tests/backend/`. Chạy lint, typecheck, build, test từ từng package trước khi gộp thay đổi.
