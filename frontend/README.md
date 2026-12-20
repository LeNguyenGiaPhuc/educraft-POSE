# EduCraft frontend

Admin, Teacher và Student đều đăng nhập, lấy dữ liệu và thao tác qua backend API.

## Chạy trên máy

```powershell
cd frontend
npm install
npm run dev
```

Mở địa chỉ Vite in ra trong terminal. Kiểm tra mã bằng `npm run lint`, `npx tsc -b --noEmit`, `npm run build` và `npm test`.

## Cấu trúc chính

- `src/data/navigation.ts`: menu theo vai trò.
- `src/lib/api/adminDashboard.ts`: API tổng quan Admin.
- `src/lib/api/teacher/dashboard.ts`: API tổng quan Teacher.
- `src/components/RoleLayout.tsx`: sidebar và thanh đầu trang dùng chung.
- `src/pages/LandingPage.tsx`: trang giới thiệu và hộp thoại đăng nhập; `src/pages/LoginForm.tsx` chứa biểu mẫu xác thực dùng trong hộp thoại.
- `src/features/admin/`, `src/features/teacher/`, `src/features/student/`: màn hình theo vai trò.
- `src/lib/api/client.ts`: request, envelope và `ApiError` dùng chung; các file API theo vai trò nằm cùng thư mục.
- `src/lib/date/format.ts`: định dạng giờ Việt Nam cho dữ liệu hiển thị.

Không đưa mật khẩu thật hoặc khóa Gemini vào frontend. Khóa AI chỉ được cấu hình ở backend.
