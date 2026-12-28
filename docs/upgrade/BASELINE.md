# Mốc nền trước khi nâng cấp

Lập ngày 28/12/2026 (nhiệm vụ 00).

| Mục | Giá trị |
|---|---|
| Nhánh, SHA nền | `claude/project-thread-bwjow3`, từ `main` `c2daf3db548419373f3b03943ca479f33ddd4ea7`; không có thay đổi cục bộ, không có PR đang mở |
| Node, khóa thư viện | 22.24.0, `package-lock.json` (PGlite 0.3.16, Playwright 1.63.0, ajv 8.21.0) |
| `npm run check` | Đạt |
| `npm test` | 173 đạt, 0 lỗi. Đã gồm toàn bộ `test:db`, không cộng hai lần |
| `npm run test:ui` | 31 đạt, 0 lỗi. Nhóm "luồng học và quản trị" trong `learning.test.mjs` **không chạy** vì máy không có Supabase Local |
| Migration mới nhất | `20261228100000_thpt_replace_set.sql`, tệp thứ 19 |

## Nguồn số liệu

- **Đọc trực tiếp hôm nay**: mã nguồn, database tạm dựng từ migration, gói `goi-toan.zip` và `VatLy_2026_V3.sqlite` trong thư mục tệp riêng của dự án.
- **Supabase thật, đọc lại lúc 16:13 ngày 28/12/2026** (project `xjiaogrnzhjfssmfkdhj`, chỉ lệnh đọc): bảng dưới đây.
- **Chưa làm**: thử bằng tài khoản học sinh thật; đối chiếu nội dung từng câu với gói.
- `content/` trong Git rỗng có chủ ý. Không suy ra số học liệu từ kho mã. `version` trong `package.json` (0.5.0) không cho biết bản đang chạy thật.

| Trên website thật | Kết quả |
|---|---|
| Migration, hàm | 19 migration khớp tên; 199 hàm trong `public`, `private`, `app` giống mã nguồn (so mã băm thân hàm) |
| Tiếng Anh | 45 đề mở, 1.800 câu đều có đáp án |
| Toán đang dùng | 49 đề (1.078 câu) và 6 chuyên đề (565 câu), 16 bài lý thuyết. Có đủ 1.643 đáp án đề xuất, **0 câu được duyệt** |
| Toán đang ẩn | 75 đề (1.650 câu), 7 chuyên đề và phần ẩn của CD07 (621 câu), 25 bài lý thuyết |
| Vật lý | 25 đề nháp và một mẫu đề ngẫu nhiên `VL26-TH-01`; 31 đề lưu trữ |
| Khóa học | **Cả 6 khóa đang `active`**, kể cả hai khóa Toán cũ. Năm khóa Toán, Vật lý đổi lúc 10:54 ngày 28/12/2026. Đề trong hai khóa cũ đều là nháp |
| Người dùng | 2 tài khoản (1 quản trị), 0 lớp, **0 quyền truy cập**, 7 lượt làm đều của quản trị |

Vì chưa có quyền truy cập nào, học sinh chưa mở được câu, đáp án, lời giải hay ảnh. Khi được cấp quyền khóa Toán, học sinh làm bài được ngay; đáp án và lời giải chưa duyệt vẫn không gửi xuống, bài ở trạng thái chờ chấm (`thpt_keys`, `thpt_render`).

| Học liệu | Số | Nguồn |
|---|---:|---|
| Toán trong gói | 1.643 câu: 898 trắc nghiệm, 288 đúng sai, 457 trả lời ngắn | Đọc `dap-an.csv` |
| Toán, 6 chuyên đề | CD01 66, CD02 56, CD03 68, CD04 147, CD06 88, CD07 140; tổng 565 | Đọc `dap-an.csv` |
| Toán, phần ẩn thuộc chuyên đề | 621 câu (CD08 đến CD13 và câu 141 đến 185 của CD07), 25 bài lý thuyết; CD05 không có câu | Đọc database thật; mã câu liên tục, không thiếu số nào |
| Vật lý trong gói | 700 câu, 43 dạng. Vật lí nhiệt 311, Khí lí tưởng 231, Từ trường 129, Vật lí hạt nhân 18, lớp 10, 11 và khác 11 | Đọc SQLite |
| Vật lý, cờ | 77 cờ chặn trên 75 câu, 24 ghi chú không chặn | Đọc SQLite |
| Tiếng Anh | 45 đề, 1.800 câu | Đọc database thật |

## Hai luồng làm bài

| | Luồng chung (`standard`) | Luồng đề (`reading`) |
|---|---|---|
| Môn đang dùng | Vật lý. Hai khóa Toán cũ `toan-chuyen-de-2026`, `toan-luyen-de-2026` tài liệu ghi đã lưu trữ, thực tế đang mở | Toán (`toan-theo-chuyen-de-2026`, `toan-de-thi-2026`), Tiếng Anh (`anh-luyen-de-2026`) |
| Trang | `khoa-hoc`, `chuyen-de`, `ly-thuyet`, `luyen-chuyen-de`, `lam-bai`, `ket-qua` | `de-thi`, `on-chuyen-de`, `luyen-tap`, `lam-de`, `ket-qua-de` |
| Repository | `learning-repository.js` | `reading-repository.js` |
| Tạo lượt | `start_attempt`, `start_practice`, `start_mistake_practice` | `thpt_start_exam`, `thpt_start_set`, `thpt_start_practice` |
| Lưu, nộp, xem | `save_response`, `submit_attempt`, `attempt_result` | `thpt_save_answer`, `thpt_submit`, `thpt_get_attempt` |
| Câu hỏi | `private.questions`, `question_versions` (bất biến) | `private.thpt_questions` (sửa tại chỗ, **không có phiên bản câu**) |
| Bài làm | `public.attempts`, `private.attempt_items` | `private.thpt_attempts`, chụp đáp án lúc bắt đầu, không chụp nội dung câu |
| Chọn luồng | `courses.engine`, qua `courseHomePath` trong `services/navigation.js` | như bên trái |

Hóa, Sinh, Sử, Địa chưa có khóa hay câu nào ở cả hai luồng.

## Định nghĩa RPC đang có hiệu lực

Bản cuối cùng thắng. Các hàm bị ghi đè:

| Hàm | Bản có hiệu lực |
|---|---|
| `start_attempt`, `start_mistake_practice`, `attempt_content`, `course_outline` | `20261227090000` |
| `admin_exam`, `class_report` | `20261227090100` |
| `course_catalog`, `thpt_media_ok`, `thpt_import_exam` | `20261227100100` |
| `thpt_start_exam`, `thpt_start_practice`, `thpt_exam_list`, `thpt_history`, `thpt_mistakes`, `thpt_skill_stats` | `20261227100000` |

`finalize_attempt`, `my_learning` (`20261227060100`), `start_practice`, `my_skills` (`20261227090000`), `thpt_start_set`, `thpt_topic_list` (`20261227100000`) chỉ có một bản.

## Danh mục và điều kiện xem

| Hàm | Trả về | Điều kiện |
|---|---|---|
| `course_catalog` | Mọi khóa không lưu trữ của môn, kể cả khóa nháp (`is_open = false`). Khóa `reading` chỉ đếm đề `published` | Khách gọi được |
| `course_outline` | Khóa `standard`. Gọi với khóa `reading` ra khóa rỗng, nên giao diện phải đi qua `courseHomePath` | Đăng nhập |
| `thpt_topic_list`, `thpt_exam_list` | Đề, chuyên đề không lưu trữ | Quản trị thấy cả nháp; học sinh cần đề `published`, khóa `active` và quyền |
| `admin_overview`, `thpt_admin_key_progress` | Danh mục quản trị của từng luồng, hai trang riêng | Quản trị, hai lớp |

Hai khóa Toán cũ và mới chứa cùng nội dung (`doi-chieu-ma-cau.csv` nối `TOAN-…` với `NK26-…`). Không cộng số liệu hai kho. `TOAN-CD07-AN` là chỗ cất 45 câu của `TOAN-CD07`, không phải chuyên đề riêng.

## Chức năng đã có và phần thiếu

| Chức năng | Mã | Kiểm thử chứng minh | Thiếu | Prompt |
|---|---|---|---|---|
| Giới hạn lượt | `exams.max_attempts` trong `start_attempt` | `learning.test.mjs` (gửi lại cùng mã, hai lượt mở) | Luồng `reading` không giới hạn: đã tạo thử được 17 lượt một đề. Ba hàm luyện tập không giới hạn. `max_attempts` rỗng nghĩa là không giới hạn | 04 |
| Mở đề sau chuyên đề | Không có | | Toàn bộ | 04 |
| Quyền từng phần | `app.has_rule` nhận môn, khóa, chuyên đề, đề | `database.test.mjs`, `reading.test.mjs` | `thpt_can_access` chỉ xét môn và khóa | 04 |
| Cửa phát hành | `private.exam_problems` và trigger | `learning.test.mjs`, `physics.test.mjs` | `thpt_admin_set_status` **mở được đề mà không kiểm tra gì** | 03, 04 |
| Duyệt đáp án | `admin_approve_exam`, `thpt_admin_approve_exam` | `release.test.mjs`, `math.test.mjs` | Luồng `reading` không gắn duyệt với phiên bản | 03, 04 |
| Sổ câu sai | `mistakes`, `thpt_mistakes` | `learning.test.mjs`, `reading.test.mjs` | Hai sổ riêng, không ghim, không lọc; đúng một phần bị xếp là sai | 08 |
| Thống kê | `my_learning`, `my_skills`, `thpt_skill_stats` | `physics.test.mjs`, `math.test.mjs` | Góc học tập chỉ liệt kê lượt của luồng `standard`; không có số câu duy nhất, lần đầu, xu hướng | 07 |
| Lớp, mã, quyền | `admin_create_class`, `admin_grant_course`, `redeem_code` | `learning.test.mjs` | Không nhập danh sách, không chuyển lớp, không xem trước | 09 |
| Giao bài | Bảng `assignments`, RLS | `database.test.mjs` (chỉ quyền đọc) | Không có hàm, giao diện; bảng chỉ trỏ tới đề `standard` | 09 |
| Báo cáo lớp | `class_report` | `learning.test.mjs` | Không có Toán, Tiếng Anh; cắt ở 50 lượt mỗi học sinh | 09 |
| Nhập, khôi phục học liệu | `tools/import-*.mjs`, `restore_release`, `thpt_import_restore_set` | `release.test.mjs`, `math.test.mjs` | Toán không khôi phục được nội dung cũ, chỉ trạng thái. Không có sao lưu ra ngoài database | 01, 10 |
| Cờ kiểm duyệt | `review_issues`, `admin_resolve_issue` | `physics.test.mjs` | Chỉ có ở luồng `standard`; học sinh chưa báo lỗi được | 11 |

## Giao diện lệch thực tế

- Mọi môn có `status: coming_soon` trong `subjects.js`, nên thẻ môn ghi "Đang cập nhật" cả khi khóa Tiếng Anh đã mở.
- `index.html` ghi "Phần thi thử chưa mở"; mục "Luyện tập" ghi "Những tính năng đang được xây dựng".
- `getCourses` nuốt lỗi mạng và trả danh sách rỗng, không phân biệt được lỗi với môn chưa có khóa.

Xử lý ở nhiệm vụ 05.

## Sai lệch tài liệu đã sửa trong 00

- `DATABASE.md` thiếu toàn bộ hàm `thpt_*`; chưa nói hàm nào không giữ giới hạn lượt.
- `ARCHITECTURE.md` nói câu thiếu đáp án không được đưa vào đề, trái với Q44 và mã.
- `PROJECT_STATUS.md` bỏ sót hai migration Vật lý trong danh sách đã áp dụng (`PHYSICS_2026_IMPORT.md` ghi đã chạy).
