# Kiểm toán khả năng đọc hiểu source EduCraft (30/11/2026)

## Phạm vi và mốc trước khi sửa

- Branch: `phuc-UIUX-refresh`; working tree sạch khi bắt đầu.
- Quét `backend/src`, `frontend/src`, `tests`: 533 file TS/TSX/CSS/MJS; 145 file dài tối đa 25 dòng; 14 file dài ít nhất 500 dòng; 38 file CSS trong `frontend/src`.
- Backend và frontend đều qua lint, typecheck, build, test (exit code 0). Frontend typecheck dùng `npx tsc -b --noEmit` vì chưa có script riêng.
- Phân loại bên dưới dựa trên import, route, HTML entry, test và package script; không kết luận file chết chỉ từ tên `mock` hoặc độ dài.

## (a) File chết hoặc luồng cũ cần dọn

- Chuỗi dữ liệu mẫu `frontend/src/features/student/{fixtures.ts,studentRules.ts,summary/summary.mock.ts,results/results.mock.ts,profile/profile.mock.ts,assistant/assistant.mock.ts,calendar/calendar.mock.ts,practice/practice.mock.ts}` không được route production sử dụng. `admin/fixtures.ts` và `teacher/fixtures.ts` hiện chỉ được chuỗi fixture học sinh import. Cần kiểm tra từng export, giữ type thực sự dùng ở nơi phù hợp rồi xóa chuỗi này.
- `frontend/src/features/student/activities/activities.mock.ts` vẫn cấp *type* cho `ActivitiesPage.tsx` và `ExerciseWork.tsx`, dù dữ liệu mẫu không còn dùng. Chuyển type sang module hoạt động thật trước khi xóa.
- `frontend/src/features/student/assistant/AssistantPage.tsx` không được `student/routes.tsx` đăng ký; route `/student/assistant` chuyển sang chat drawer. Backend vẫn có `/student/conversations` và service tạo/gửi hội thoại cũ song song với `/student/chat`. Cần rà soát test, client ngoài và ảnh hưởng dữ liệu cũ trước khi bỏ endpoint.
- `frontend/src/data/demo.ts` *không* phải file chết: `App`, `LoginPage`, `RoleLayout`, `app-session` đang dùng type/session. Tên `DemoUser`, `saveDemoSession` và khóa storage làm người đọc tưởng phiên thật là demo; đổi tên sau khi kiểm tra test.
- Các HTML preview (`design-foundation-preview.html`, `teacher-dashboard-preview.html`, `notebook-review-preview.html`) được test `design-foundation.test.mjs` tham chiếu trực tiếp. Giữ dưới khu vực preview/dev hoặc dọn cùng test theo quyết định riêng, không xóa như boilerplate vô chủ.

## (b) File nhỏ nên gộp có chọn lọc

- Nhiều CSS 1–3 dòng: `student/{student,scenario}.css`, `student/{calendar,notifications,results,activities,practice,profile}/*.css`. Một dòng thực tế chứa nhiều rule minified; đo số dòng không đủ. Gộp theo vùng sở hữu, giữ ranh giới giữa shell, vai trò và trang.
- Các prompt 7–9 dòng (`teacher/activities/{quiz,written}-system-prompt.ts`, `teacher/notebook-checks/notebook-{ocr,evaluation,criteria}-system-prompt.ts`, `teacher/materials/material-system-prompt.ts`) chỉ nên gộp theo provider tương ứng nếu giảm số lần mở file mà vẫn giữ prompt dễ tìm.
- Bảy schema payload nhỏ trong `backend/src/modules/automation/payloads/` có một handler dùng từng schema; gộp vào `automation-job.payloads.ts` khi giữ được tên export và test. Không gộp route/controller/schema ngắn một cách máy móc: đây là ranh giới HTTP và kiểm tra đầu vào hữu ích.

## (c) File lớn nên chia theo nghiệp vụ

- `backend/src/modules/student/student.service.ts` (1.049 dòng) trộn workspace, học liệu, bài nộp, lịch, thông báo, tự luyện và chat cũ. Tách theo nhóm hành trình học sinh, không tách mỗi hàm thành file.
- `backend/src/modules/teacher/{activities/activity.repository.ts,notebook-checks/notebook-check.repository.ts,results/results.repository.ts}` đều trên 1.000 dòng. Tách theo CRUD/công bố/hạn, đợt nộp/chấm, danh sách/thống kê tương ứng; giữ API service dễ trace.
- `frontend/src/features/admin/classrooms/ClassroomDetailPage.tsx` (1.235 dòng) và `frontend/src/features/teacher/activities/ActivitiesPage.tsx` (865 dòng) nên tách khối UI có nhiệm vụ độc lập, giữ state điều phối ở trang.
- CSS lớn: `admin/classrooms/classrooms.css` (1.657), `teacher/activities/activities.css` (1.018), `admin/subjects/subjects.css` (703). Chia theo màn hình/khối UI rồi tránh import chéo.
- `frontend/src/api/client.ts` gom HTTP client, auth, toàn bộ student API và type; đồng thời tồn tại client khác. Đây là cụm ưu tiên hợp nhất.

## (d) Luồng, logic, API, CSS trùng/chồng lấn

- `frontend/src/api/client.ts` và `frontend/src/lib/api/client.ts` đều định nghĩa `ApiError`, envelope, fetch/JSON/error nhưng khác chữ ký và cách trả dữ liệu. Student dùng tầng đầu; Admin/Teacher/Auth dùng tầng sau. Chọn `lib/api/client.ts` làm cơ chế chung, chuyển Student sang `lib/api/student.ts` và hook GET dùng cùng cơ chế.
- AI provider của Student/Teacher đã dùng `shared/ai-provider-retry.ts` một phần nhưng còn lặp khởi tạo fetch, parse JSON, schema và ánh xạ lỗi. Chỉ hợp nhất đoạn thật sự đồng nhất sau khi có test provider hiện hành; không tạo framework AI.
- Hạn nộp của exercise/notebook nằm ở repository, lịch và automation; kiểm tra trạng thái ở `teacher/activities`, `student/activities`, `student/OverviewPage`, `student/activities/NotebookWork`. Quy tắc nghiệp vụ phía server vẫn là nguồn quyết định; frontend chỉ dùng helper hiển thị.
- Ngày giờ được format rải ở `admin/classrooms/classroomDate.ts`, `teacher/schedule`, `student/calendar/calendarDay.ts`, `student/notifications`, `StudentAssistantDrawer`, nhiều page dùng `toLocaleString` mặc định. Cần một helper hiển thị múi giờ `Asia/Ho_Chi_Minh`, vẫn giữ helper ngày lịch và input `datetime-local` nơi cần xử lý riêng.
- CSS nền (`index.css`, `role-refinement.css`, `design-system/*`), role CSS và page CSS đang cùng áp dụng. Sơ đồ sở hữu/import CSS cần được ghi rõ; giảm selector ghi đè toàn cục.

## (e) Tên gọi và cấu trúc cần chuẩn hóa

- `DemoUser`/`saveDemoSession` trong phiên đăng nhập thật; `activities.mock.ts` chỉ để cấp type; `AssistantPage` không có route chính. Đây là các tên gây trace nhầm rõ nhất.
- Giữ file React component `PascalCase.tsx`, helper/hook `camelCase.ts`, API và backend module theo `kebab-case.ts` khi chạm vào file; không đổi hàng loạt tên chỉ vì thẩm mỹ.
- Giữ thuật ngữ `calendar` cho lịch sự kiện ở ba vai trò; `ai-summary` cho tổng hợp AI, `chat` cho hội thoại; phân biệt `results` (kết quả) với `progress` (tiến độ).
- Cấu trúc Admin, Teacher, Student không cần đối xứng cứng: các vai trò có quyền và hành trình khác nhau. Đối xứng ở tầng API và quy ước đặt tên, không tạo module rỗng để đủ ba vai trò.

## Cây thư mục mục tiêu

```text
frontend/src/
  lib/api/             client.ts, auth.ts, admin.ts, student.ts, teacher/*
  lib/date/            format.ts (hiển thị giờ Việt Nam)
  design-system/       token, shell và component dùng chung
  features/{admin,teacher,student}/<nghiệp-vụ>/  page, component, CSS cùng ngữ cảnh
backend/src/
  shared/              lỗi HTTP, tiện ích AI/ngày giờ thật sự dùng chung
  modules/{auth,admin,teacher,student,automation}/<nghiệp-vụ>/
  dev/ và scripts/     seed/backfill chỉ chạy CLI; ghi lệnh chạy ở README
tests/{backend,frontend}/   test cùng luồng nghiệp vụ
```

## Thứ tự thực hiện và điều kiện an toàn

1. Gỡ mock không còn dùng; chuyển type còn dùng về module thật; giữ preview đang được test. Kiểm chứng toàn bộ.
2. Hợp nhất frontend HTTP client, Student API, `ApiError` và hook GET; kiểm chứng request/response/error bằng test; chạy toàn bộ.
3. Rà soát rồi bỏ luồng chat legacy sau khi chứng minh không còn consumer; bảo toàn dữ liệu đã ghi và kiểm tra quyền Teacher; chạy toàn bộ.
4. Gộp CSS nhỏ và helper ngày giờ theo màn hình; kiểm tra selector/import; chạy toàn bộ.
5. Chia service/repository/page/CSS lớn theo nghiệp vụ, từng file một; mỗi cụm có test hành vi; chạy toàn bộ.
6. Gộp prompt/payload và thống nhất tên/session sau khi cập nhật test; chạy toàn bộ.

Mỗi cụm chỉ hoàn tất khi lint, typecheck, build, test của cả hai package đều trả mã 0. Không đổi schema hoặc dữ liệu từ xa trong đợt dọn cấu trúc này.

## Nhật ký thực hiện

- Cụm 1: chuyển type hoạt động khỏi `activities.mock.ts`, chuyển type phạm vi lớp khỏi `student/fixtures.ts`, xóa 12 file fixture/mock/rule chỉ còn tham chiếu trong chuỗi giả lập. Giữ ba preview HTML vì test dùng trực tiếp. Sau sửa: backend lint/typecheck/build/test = 0; frontend lint/typecheck/build/test = 0.
- Cụm 2: Student API và hook đọc dữ liệu chuyển sang `lib/api/`, dùng chung `client.ts`/`ApiError` với Admin, Teacher; xóa client/hook cũ. Test mới kiểm tra JSON, FormData, lỗi máy chủ và mạng; cập nhật mock response test để có `Content-Type: application/json` giống Express. Sau sửa: backend lint/typecheck/build/test = 0; frontend lint/typecheck/build/test = 0.
- Cụm 3: bỏ trang `AssistantPage` không có route chính, ba endpoint hội thoại legacy, hàm service/API và test dành riêng cho cách tạo nhiều hội thoại cũ. Giữ dữ liệu hội thoại đã lưu, chat drawer mới vẫn đọc lịch sử qua `/student/chat`. Giữ redirect cho bookmark `/student/assistant`, `/student/chat-history`, `/student/results`; bỏ redirect `/student/summary` trỏ đến ID fixture không hợp lệ. Link nội bộ kết quả đi thẳng tới `activities?view=results`. Test mới xác nhận ba endpoint cũ trả 404; backend và frontend lint/typecheck/build/test = 0.
- Cụm 4: thống nhất các định dạng thời gian máy chủ trên frontend qua `lib/date/format.ts` với múi giờ Việt Nam, giữ logic lịch ngày và input đặc thù riêng. Gộp CSS ngày lịch vào CSS lịch, CSS danh sách hoạt động vào CSS hoạt động, bỏ selector trang chat cũ và format các file CSS Student khó đọc. Test ranh giới ngày UTC và dữ liệu ngày không hợp lệ; backend và frontend lint/typecheck/build/test = 0.
- Cụm 5a: chuyển đọc lịch và thông báo học sinh sang `student-calendar.service.ts`, controller gọi thẳng đúng service, cập nhật spy của test HTTP; `student.service.ts` bớt 100 dòng và không còn trộn truy vấn lịch với bài học/bài nộp. Backend và frontend lint/typecheck/build/test = 0.
- Cụm 5b: chuyển toàn bộ tạo/nộp/xem/chấm lại phiên tự luyện sang `student-practice.service.ts`, cập nhật controller và test. `student.service.ts` tiếp tục ngắn hơn khoảng 230 dòng; hàm tra câu trả lời trong transaction tự luyện được viết rõ ngay tại chỗ sau bước xác thực. Backend và frontend lint/typecheck/build/test = 0 (lần chạy backend đầu sau sửa có một test cũ còn gọi service cũ, đã cập nhật; lần chạy lại đạt 623/623).
- Cụm 5c: chuyển nộp/xóa/đọc ảnh kiểm tra vở cùng dọn file storage sang `student-notebook.service.ts`; controller và test dùng đúng ranh giới mới. Backend và frontend lint/typecheck/build/test = 0. Một lần `vitest` sinh lỗi worker Windows (exit 3221226505) trong `role-guard.e2e.test.ts`; chạy lại riêng backend đạt 92 file, 623 test, không thấy lỗi assertion.
- Cụm 5d: tách `results.repository.ts` của Teacher thành truy vấn bài nộp và `results-analytics.repository.ts` (thống kê, tiến độ, chủ đề AI), chỉ chia sẻ hai helper truy vấn nhỏ đang dùng ở cả hai phần. Service và test gọi đúng repository. Lint/typecheck/build của cả hai package và frontend test đạt; backend test lần đầu có worker Windows tự thoát khi chạy song song, chạy lại riêng đạt 92 file, 623 test.
- Cụm 5e: tách repository kiểm tra vở của Teacher thành cấu hình/đợt nộp và `notebook-submission.repository.ts` cho xem bài, phân tích nền, chấm/chốt. Handler automation, service và test gọi trực tiếp repository mới. Backend và frontend lint/typecheck/build/test = 0 (chạy tuần tự để tránh lỗi worker Windows do tải đồng thời).
- Cụm 5f: tách các truy vấn chỉ đọc của hoạt động giáo viên (danh sách, chi tiết, học liệu nguồn, bài nộp, bối cảnh nhắc hạn) sang `activity-read.repository.ts`; các transaction chỉnh sửa gọi hàm đọc qua tên repository rõ ràng. Cập nhật service, handler nhắc hạn và test. Backend và frontend lint/typecheck/build/test = 0.
- Cụm 5g: `ActivitiesPage.tsx` của Teacher chỉ còn điều phối dữ liệu/trạng thái; chuyển phần hiển thị chi tiết hoạt động, tab loại hoạt động và nhãn hiển thị sang `ActivityDetail.tsx` cùng ngữ cảnh (khoảng 279 dòng). Trang chính giảm từ khoảng 900 xuống 622 dòng. Backend và frontend lint/typecheck/build/test = 0; frontend lint còn một số warning `set-state-in-effect` đã có từ baseline, không phát sinh lỗi.
- Cụm 6a: gộp bảy schema payload job 7–11 dòng thành một `automation-job.payloads.ts` cùng thư mục automation, giữ nguyên tên export và cấu trúc schema; sửa handler/test imports, xóa bảy file cũ. Giảm ròng sáu file; backend và frontend lint/typecheck/build/test = 0.
- Cụm 6b: phiên đăng nhập thật dùng type `AppUser` trong `lib/auth/app-session.ts`; bỏ hàm đọc/ghi/xác thực phiên demo không còn dùng. Danh sách tài khoản mẫu chỉ còn ở `data/demoAccounts.ts` để điền form và vẫn gửi tới backend xác thực. Gộp trạng thái hạn và nhãn hoạt động Teacher vào `activityLabels.ts`, xóa file 11 dòng `effectiveDeadlineState.ts`; cập nhật test và README frontend. Backend và frontend lint/typecheck/build/test = 0.
- Cụm 6c: chia CSS Admin lớp học 1.896 dòng theo đúng nơi sửa: `classrooms.css` (danh sách và style chung, 821 dòng), `classroom-detail.css` (chi tiết, 781 dòng), `classroom-import.css` (import Excel, 291 dòng), giữ thứ tự import trên trang chi tiết. Sửa README gốc/frontend/backend để phản ánh ba vai trò dùng API thật, sơ đồ đường đi source và lệnh script CLI. Backend và frontend lint/typecheck/build/test = 0.
- Cụm 5h: chuyển hai bảng môn/giáo viên và học sinh/lịch sử từ `ClassroomDetailPage.tsx` sang `ClassroomDetailTables.tsx` cùng module. Trang Admin giữ state và handler, các bảng nhận props theo tên nghiệp vụ; trang chính giảm từ khoảng 1.300 xuống dưới 1.000 dòng, file bảng 369 dòng trước khi format. Backend và frontend lint/typecheck/build/test = 0.
- Cụm 5i: chia `teacher/activities/activities.css` thành style nền của hoạt động và `activities-studio.css` cho phần tinh chỉnh studio/kiểm tra vở, giữ thứ tự import ở trang chính và preview. Format phần rule minified; cập nhật test thiết kế đọc đúng file và chấp nhận khoảng trắng CSS. Backend và frontend lint/typecheck/build/test = 0.
- Cụm 6d: kiểm tra tham chiếu trên source, test và HTML entry rồi xóa `teacher/classes/classes.mock.ts`, `teacher/demo/teacherDemoData.ts`, `App.css`, `assets/{vite,react}.svg`, `assets/hero.png` và `public/icons.svg`. Ba preview HTML/component/CSS vẫn được test thiết kế dùng nên giữ. Backend và frontend lint/typecheck/build/test = 0.
- Cụm 6e: gộp hai thao tác giống nhau giữa năm Gemini provider — lấy text từ `candidates[].content.parts[]` và parse JSON object — vào `shared/ai-provider-retry.ts`. Prompt, schema và quy tắc fallback riêng vẫn ở provider của tính năng; không thay đổi HTTP request. Backend và frontend lint/typecheck/build/test = 0.

## Kết quả sau tinh gọn

- Số file TS/TSX/CSS/MJS trong `backend/src`, `frontend/src`, `tests`: **533 → 523** (giảm ròng 10); file dài tối đa 25 dòng: **145 → 96**. Số file CSS vẫn là 38 vì hai cặp CSS nhỏ được gộp và hai CSS lớn được chia theo màn hình. File từ 500 dòng: **14 → 19** theo số dòng vật lý; chỉ số này tăng chủ yếu vì CSS Student minified đã được format thành rule dễ đọc, không phải tăng logic.
- Một HTTP client/frontend API error/envelope chung ở `lib/api`; Student không còn client riêng. Chat Student chỉ còn luồng `/student/chat`; ba endpoint hội thoại cũ không còn đăng ký, redirect bookmark vẫn được giữ. Test HTTP cho endpoint cũ xác nhận 404.
- Service Student và repository Teacher được chia theo học liệu/bài nộp/tự luyện/lịch, dữ liệu hoạt động chỉ đọc/chỉnh sửa, bài kiểm tra vở cấu hình/bài nộp, kết quả/thống kê. Những transaction lớn còn ở file chính để đọc tuần tự và giữ ranh giới giao dịch.
- File preview, seed và backfill được giữ có chủ đích. README phân biệt entry runtime với preview/CLI. `AGENTS.md` được cập nhật để không còn mô tả sai rằng cả ba vai trò vẫn chạy mock.
- React Doctor (`--scope changed`) trả **65/100, 77 cảnh báo** trên phạm vi so với `origin/main`, gồm nhiều mã có trước đợt tinh gọn trên branch hiện tại. Đây không phải điểm trước/sau của riêng đợt này; lint, typecheck, build và test là cổng kiểm chứng hồi quy chính. Các cảnh báo còn lại cần triage riêng theo mức độ ảnh hưởng, không sửa hàng loạt trong một refactor giữ nguyên hành vi.

## Những ranh giới được giữ có chủ đích

- Không gộp tất cả retry/fetch Gemini vào một framework: các provider có payload đa phương tiện, timeout, fallback và điều kiện parse khác nhau. Chỉ phần đọc phản hồi/parse thật sự giống nhau được chia sẻ. Nếu tiếp tục hợp nhất retry cần characterization test cho từng provider trước.
- Không hợp nhất schema kiểm tra URL của mọi module thành một file lớn: nhiều route có quyền truy cập và điều kiện tham số riêng; đặt schema cạnh route giúp trace từ HTTP vào service.
- Không gộp CSS toàn bộ role hoặc đổi tên mọi file chỉ để đồng nhất hình thức; CSS theo role/màn hình và các tên API hiện hành giúp tìm màn hình nhanh hơn. Các CSS lớn còn lại và repository transaction phức tạp nên được chia theo nhu cầu chỉnh sửa thực tế, tránh chia file chỉ vì ngưỡng dòng.
- Chưa kiểm tra giao diện bằng trình duyệt hoặc cơ sở dữ liệu thật trong đợt refactor; kết luận giữ nguyên hành vi dựa trên test tự động, typecheck và build.
