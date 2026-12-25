# EduCraft database

## Đăng nhập Google

Tạo OAuth client loại **Web application** trong Google Cloud Console, thêm địa chỉ frontend vào **Authorized JavaScript origins**, rồi đặt client ID vào `GOOGLE_CLIENT_ID` trong `backend/.env` và `VITE_GOOGLE_CLIENT_ID` trong `frontend/.env`. Hai giá trị phải giống nhau; khởi động lại backend và Vite sau khi đổi cấu hình. Với bản triển khai, cấu hình biến môi trường tương ứng trên cả hai dịch vụ và build lại frontend.

Đăng nhập bằng mật khẩu ưu tiên tên đăng nhập đã có, kể cả tên dạng email. Nếu tên đăng nhập không khớp, email liên hệ chỉ được dùng khi khớp đúng một tài khoản.

Google Sign-In dùng email Google đã xác minh để tìm **đúng một** tài khoản EduCraft đang hoạt động có `contact` là email đó. Tài khoản phải được quản trị viên tạo trước; liên hệ bằng số điện thoại không dùng được cách này. Với email ngoài `gmail.com`, Google Workspace cần cung cấp `hd` khớp miền email. Hệ thống không tự tạo tài khoản qua Google.

## AI tạo hoạt động

Các chức năng AI dùng Gemini khi `AI_PROVIDER=gemini` và có `GEMINI_API_KEY`. Mỗi chức năng có system prompt riêng trong module tương ứng; dữ liệu bài học, yêu cầu giáo viên và tiêu chí chấm luôn được gửi ở user content.

- `AI_TIMEOUT_MS`: thời gian chờ mỗi lần gọi Gemini.
- `AI_MAX_RETRIES`: số lần thử lại tối đa cho lỗi 429/5xx.
- `AI_MAX_TEXT_CONTEXT_BYTES`: giới hạn tổng nội dung học liệu cho Quiz/Tự luận, mặc định `200000`.
- `AI_MAX_TOTAL_BYTES`: giới hạn tổng kích thước ảnh cho Notebook Check.

Luồng Quiz/Tự luận mới sinh bản nháp theo `classroomSubjectId`, không tạo Activity rỗng. Giáo viên xem và sửa câu hỏi trong form, sau đó gọi endpoint publish nguyên tử để tạo Activity, citation và notification trong cùng một transaction. Khi AI bị tắt hoặc lỗi, giao diện vẫn cho phép nhập thủ công; backend vẫn kiểm tra nguồn, citation và hình dạng câu hỏi trước khi công bố.

Schema PostgreSQL của TLCN nằm ở `prisma/schema.prisma`. Migration khởi tạo nằm ở `prisma/migrations/20261109_init/migration.sql`. Đây là database mới; không nhập schema từ project môn học cũ.

## Chạy trên máy cá nhân

Yêu cầu: Node.js, npm, Docker Desktop với Docker engine đang chạy.

1. Trong thư mục `backend`, chạy `npm ci`.
2. Sao chép `.env.example` thành `.env`. Tài khoản/mật khẩu trong ví dụ **chỉ dùng trên máy cá nhân**.
3. Chạy `docker compose up -d db` và đợi healthcheck của `db` đạt `healthy`.
4. Chạy `npm run db:deploy` để áp migration đã được lưu trong Git. Không dùng `prisma db push` vì nó bỏ qua các ràng buộc SQL viết tay.
5. Chạy `npm run db:generate` để tạo Prisma Client, rồi `npm run db:validate` để kiểm tra schema.

Nếu dùng Supabase PostgreSQL, thay `DATABASE_URL` bằng chuỗi kết nối PostgreSQL của dự án Supabase rồi chạy `npm run db:deploy`. Giữ URL và mật khẩu trong `.env` riêng, không commit. Khi chạy migration trên Supabase, dùng kết nối có quyền tạo bảng, enum, function và trigger. Backend là nơi duy nhất truy cập database; không cấp cho trình duyệt quyền đọc trực tiếp các bảng chứa dữ liệu học sinh, chat, ảnh hay kết quả AI tạm.

Với Supabase session pooler (cổng `5432`), backend giới hạn Prisma ở 3 kết nối nếu URL chưa có `connection_limit`. Có thể đặt `connection_limit` trong `DATABASE_URL` để chủ động điều chỉnh khi biết rõ ngân sách kết nối của dự án. Nếu còn gặp `EMAXCONNSESSION`, kiểm tra các tiến trình backend/Prisma khác và số phiên đang mở trong Supabase Database Connections; giới hạn của pooler được chia sẻ với các client khác.

## Bộ dữ liệu nền cấp 2–3

Seed riêng `npm run db:seed:foundation` mặc định chỉ dry-run. Bộ dữ liệu giả lập gồm danh mục 18 môn THCS/THPT, 18 giáo viên đúng chuyên môn, 7 lớp khối 6–12, 140 học sinh và 74 lớp-môn. Tái sử dụng môn đang có không phân biệt hoa/thường; không đổi tài khoản, mật khẩu, trạng thái hay phân công cũ. Không tạo học liệu, bài tập, điểm, thông báo hoặc dữ liệu AI.

```text
npm run db:seed:foundation
npm run db:seed:foundation -- --apply
```

Kiểm tra dry-run và database đích trước khi áp dụng. Năm học của bộ này là `2026-2027`; nếu tên lớp đã có, dry-run chọn mã A tiếp theo còn trống. Username mới có tiền tố `mau.gv.` hoặc `mau.hs`; email `.example` là giả lập.

Mật khẩu khởi tạo ngẫu nhiên được hash bằng Argon2id; yêu cầu đổi lần đầu. Chỉ lưu plaintext trong `storage_private/seed-foundation/<target-fingerprint>/manifest.json` và `accounts.csv`, không hiển thị trên console và không đưa lên Git. Thư mục được giới hạn quyền truy cập: POSIX 0700/0600 hoặc Windows ACL cho người chạy. CSV ghi mật khẩu **khởi tạo**, không theo dõi mật khẩu người dùng đổi sau này.

Giữ manifest PREPARED/APPLIED để chạy lại, kể cả sau lỗi hoặc commit DB thành công nhưng cập nhật tệp thất bại. Script dùng ID đã chuẩn bị để nhận diện bản ghi của mình, chỉ thêm phần còn thiếu; không reset mật khẩu hoặc di chuyển học sinh. Nếu mất manifest trong khi tài khoản đã tồn tại, script báo xung đột thay vì chiếm dụng tài khoản. Không sửa manifest thủ công, dùng chung giữa các database, hoặc chạy seed này tự động trong CI/server startup.

## Tài khoản Student mẫu hiện có

Để đăng nhập Student qua API và xem dữ liệu lớp mẫu, chạy `npm run db:seed:demo:student` trong thư mục `backend`. Lệnh này chỉ tạo/cập nhật `student@demo.educraft` cùng lớp `11A2 Demo` và môn Lịch sử; mật khẩu mẫu là `demo123`. Đây là dữ liệu phát triển, không dùng làm tài khoản triển khai thật.

## Script CLI cho dữ liệu phát triển

Các file trong `backend/scripts/` chỉ chạy khi gọi lệnh npm dưới đây, không phải route hoặc job tự động của server:

- `npm run db:seed:demo`: tạo/cập nhật ba tài khoản mẫu và dữ liệu lớp mẫu.
- `npm run db:seed:demo:student`: chuẩn bị riêng tài khoản và lớp Student mẫu.
- `npm run db:backfill:exercise-calendar -- --dry-run`: xem trước số sự kiện lịch cần tạo cho bài tập đã công bố trước đây. Bỏ `--dry-run` khi chủ động áp dữ liệu bù.
- `npm run test:integration`: chạy kiểm tra tích hợp theo cấu hình trong `scripts/run-integration-tests.mjs`.

## Những quyết định đã đưa vào schema

- `classroom_enrollments` giữ nhiều lớp cũ và chỉ tối đa một lớp hiện tại mỗi học sinh. Lớp lưu trữ và kết quả cũ không bị xóa.
- `notebook_check_activities` có mốc khóa tiêu chí; mỗi lần mở nộp là một `notebook_check_periods` có hạn riêng. Bài nộp giữ một ID trong một kỳ; ảnh thay được khi kỳ còn mở.
- `notebook_ai_drafts` lưu kết quả AI mới nhất cho mỗi bài. Học sinh xem phản hồi theo tiêu chí, giáo viên phụ trách xem thêm bản chép. `notebook_assessments` và `criterion_results` lưu các kết quả giáo viên đã chốt trước đây.
- `ai_chat_turns` giữ trạng thái một lượt hỏi; `ai_messages` lưu tối đa một prompt và một phản hồi cho lượt đó. `subject_prompt_topics` lưu danh sách chủ đề theo học sinh, môn/lớp và kỳ, không chứa nguyên văn chat.
- `material_versions` giữ phiên bản cũ để trích dẫn lịch sử. Truy hồi AI mới phải chọn phiên bản đã công bố, xử lý thành công, có `version_no` lớn nhất của mỗi tài liệu.
- `lesson_score_results.occurred_at` xác định thứ tự **học sinh làm bài**; tiến độ được tính lại theo thứ tự này nếu AI chấm một bài cũ muộn.

## Quy tắc backend phải kiểm tra trong giao dịch

Một FK đơn lẻ không thể xác nhận các quan hệ xuyên bảng sau. Khi viết API, không gọi `create`/`update` trực tiếp mà bỏ các kiểm tra này:

1. Admin chỉ phân học sinh vào lớp `ACTIVE`; kết thúc enrollment cũ và mở enrollment mới trong một transaction. Học sinh chưa có enrollment vẫn đăng nhập được. Quyền **đọc** lớp cũ dựa trên enrollment lịch sử; quyền tạo bài, chat, tự ôn, nộp bài mới dựa trên lớp hiện tại.
2. `classroom_subjects.teacher_id` phải là giáo viên có `teacher_profiles.specialized_subject_id = subject_id`. Giáo viên chỉ tạo/công bố bài học, hoạt động, lịch ở môn/lớp mình đang phụ trách và lớp `ACTIVE`.
3. Bài kiểm tra vở chỉ công bố khi có ít nhất một ảnh vở mẫu hợp lệ và một tiêu chí đã xác nhận. Sau bài nộp hợp lệ đầu tiên, đặt `criteria_locked_at` một lần; xóa bài nộp không mở khóa tiêu chí. Khi thay ảnh trong kỳ mở, xóa gợi ý AI cũ và đặt xử lý về `PENDING`.
4. Khi đóng kỳ nộp vở, khóa bài hiện tại. AI vẫn xử lý bài đã nhận. Chỉ hiển thị kết quả khi `processing_status` là `PROCESSED` và `analysis_version` khớp bộ ảnh hiện tại. Giáo viên có thể yêu cầu phân tích lại khi AI lỗi. Bài cũ đã chốt giữ nguyên kết quả.
5. Question phải thuộc đúng phạm vi lesson của activity hoặc self-practice; đáp án phải thuộc đúng question của bài nộp/phiên tự ôn; điểm câu không vượt `max_points`; tổng điểm không vượt tổng điểm câu. Quiz cần lựa chọn và đáp án; tự luận cần tiêu chí chấm. Khi đã có bài nộp, không sửa đề, đáp án hoặc nguồn trích dẫn cũ.
6. Citation phải trỏ tới segment của tài liệu đã công bố, xử lý thành công, thuộc lesson/môn được phép ở thời điểm tạo. Link cũ vẫn mở được khi học sinh đã chuyển lớp; chỉ học sinh sở hữu và giáo viên có quyền mới được xem bài/kết quả tương ứng.
7. Lưu câu hỏi chat trước khi gọi AI; retry trên cùng `ai_chat_turns.id`. Khi chưa rõ môn hoặc hỏi nhiều môn, không gán `attributed_classroom_subject_id` và không đưa vào danh sách chủ đề của một môn. Giáo viên chỉ đọc `subject_prompt_topics` theo học sinh và môn mình phụ trách; không đọc `ai_messages` của học sinh.
8. Chỉ ghi `lesson_score_results` sau khi chấm quiz/tự luận thành công; kiểm tra vở không vào biểu đồ điểm. Ghi kết quả và tính lại `student_lesson_progress` theo `(occurred_at, id)` trong transaction; dưới 50% đánh dấu khó, từ 70% trở lên bỏ dấu, khoảng giữa giữ nguyên. Giáo viên chỉ xem `ASSIGNED`; học sinh xem hai luồng tách biệt.
9. Khi công bố lịch hoặc activity, tạo notification cho học sinh đang thuộc lớp, một lần cho mỗi nguồn. Không tạo thông báo khi chỉ mở lịch hay trang chuông.

File ở private local storage. Database chỉ giữ `storage_key` và metadata; API phải xác thực trước khi trả file. Không xóa file hoặc bản ghi được bài làm, kết quả hay trích dẫn lịch sử tham chiếu.

## Giới hạn kiểm tra hiện tại

`prisma validate` và `prisma generate` đã chạy, migration SQL đã được phân tích cú pháp. Chưa áp migration lên PostgreSQL thật trên máy này vì Docker engine chưa chạy và chưa có `DATABASE_URL` của một máy chủ PostgreSQL. Cần chạy `npm run db:deploy` khi có database, sau đó thử các transaction API nêu trên.

## Tên tệp của các phiên bản học liệu

Migration `20261203030000_add_material_version_file_name` thêm tên tệp riêng cho `material_versions`.
Sau khi cập nhật source, dừng backend, chạy `npm run db:deploy`, `npm run db:generate` rồi khởi động lại.
Trên Windows cần dừng tiến trình backend trước khi generate để tránh DLL Prisma bị khóa.
Phiên bản cũ có tên NULL dùng tên học liệu làm dự phòng; không suy đoán tên tệp đã bị mất trước khi sửa.
Teacher thấy tên bản mới nhất; Student và AI thấy tên bản đã công bố; nguồn trích dẫn/tải xuống dùng tên đúng phiên bản.
