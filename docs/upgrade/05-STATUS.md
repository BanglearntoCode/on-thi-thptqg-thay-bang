# 05. Giao diện học sinh

Cập nhật: 28/12/2026. Nền: `main` sau PR 21. SHA: commit chứa tệp này. Trạng thái: **xong mã và kiểm thử, migration `20261228170000_student_home.sql` đã áp dụng lên Supabase thật, 280 hàm khớp mã băm với kho mã.** Giao diện lên website khi gộp PR 22.

Phạm vi: 16/16 trang HTML công khai (không tính `admin/`, `teacher/`) đã rà.

## Trang, mục tiêu, lối vào

| Trang | Mục tiêu | Hành động chính | Quay lại | Khi lỗi hoặc bị khóa |
|---|---|---|---|---|
| `index.html` | Chọn môn | Chuyên đề, Đề luyện, Tiếp tục bài | | "Chưa tải được khóa học", Thử lại |
| `mon-hoc.html` | Hai lối vào của một môn | Như trên | Logo, môn khác | Môn chưa có học liệu: một câu và cấu trúc đề |
| `on-chuyen-de.html` | Danh sách, một chuyên đề (Toán) | Làm bài | Đường dẫn trên đầu | Nhập mã học, hết lượt thì Xem lịch sử |
| `de-thi.html` | Danh sách đề (Toán, Anh) | Làm bài | Đường dẫn | Danh sách chuyên đề còn thiếu, có liên kết |
| `khoa-hoc.html`, `chuyen-de.html` | Khóa, chuyên đề (Vật lý) | Mở đề, luyện ngẫu nhiên | Đường dẫn | Ghi rõ được học mấy mục |
| `ly-thuyet.html` | Đọc bài | Đã học xong | Đường dẫn | Nhập mã học |
| `lam-bai.html`, `lam-de.html` | Làm bài | Nộp bài | Thoát | Mất mạng tự gửi lại; hết phiên thì đăng nhập lại, bài còn nguyên |
| `ket-qua.html`, `ket-qua-de.html` | Xem kết quả | Làm lại, xem lời giải khi được mở | Đường dẫn | Chờ điểm ghi rõ số câu |
| `luyen-tap.html`, `luyen-chuyen-de.html` | Luyện ngẫu nhiên, tiến bộ | Luyện | Đường dẫn | Hết lượt, đang khóa |
| `hoc-tap.html` | Mã học, bài gần đây của mọi môn, câu sai | Dùng mã | Menu | |
| `dang-nhap.html`, `quyen-rieng-tu.html`, `404.html` | Phụ trợ | | Trang trước hoặc trang chủ | |

## Trang, vấn đề, thay đổi, bằng chứng

Test nằm trong `tests/ui/student.test.mjs`, trừ khi ghi khác.

| Trang | Vấn đề | Thay đổi | Bằng chứng |
|---|---|---|---|
| Trang chủ | Ảnh bìa đẩy môn học xuống dưới, mọi môn ghi "Đang cập nhật" | Môn hiện ngay, đúng hai lối vào, trạng thái lấy từ máy chủ (`study_home`); môn trống gom một dòng | "khách: mỗi môn đúng hai lối vào" |
| Trang chủ, trang môn | Lỗi tải trông như môn chưa có khóa | Báo lỗi và Thử lại | "không tải được khóa học" |
| Mọi danh sách | "Chưa kích hoạt", "Chưa mở" không nói phải làm gì | Trạng thái kèm hành động | "chưa có quyền", "đề bị khóa" |
| Trước khi làm | Không thấy số lượt | "Bạn còn n/15 lượt cho đề này" hoặc "chuyên đề này" | "Vật lý", "Tiếng Anh" |
| Danh sách đề, trang bài | Hết lượt vẫn có nút, bấm mới báo lỗi | "Hết lượt · Xem lại", dẫn tới lịch sử | "hết 15 lượt" |
| Danh sách đề | Quay lại thì mất bộ lọc | Bộ lọc, số đề đã mở nằm trên địa chỉ; nhớ vị trí cuộn | "hết 15 lượt" |
| Màn hình làm bài | Hết phiên chỉ báo lỗi chung | Liên kết đăng nhập quay về đúng bài, câu trả lời giữ trên máy | "Tiếng Anh" |
| Màn hình làm bài | Chữ 200% bị tràn ngang ở 360 px | Dòng đầu câu tự xuống hàng | "Vật lý" |
| Góc học tập | Bài gần đây thiếu Toán, Tiếng Anh | Một danh sách cho cả hai kho bài | "Tiếng Anh" |

## Chữ cũ, chữ mới

| Cũ | Mới |
|---|---|
| Đang cập nhật; Các môn đang được chuẩn bị học liệu và sẽ mở dần | Trạng thái thật của từng lối vào; Đang chuẩn bị học liệu |
| Chưa kích hoạt | Cần mã học; Nhập mã học |
| Chưa mở | Đang chuẩn bị |
| Mã kích hoạt; Kích hoạt | Mã học; Dùng mã |
| Phần thi thử chưa mở; Những tính năng đang được xây dựng; Website đang được xây dựng | Bỏ |
| Khóa học đang đóng | Khóa học đang được chuẩn bị |
| Tải lại | Thử lại |
| em (trên trang học sinh) | bạn |
| Tác giả tài liệu ở đầu danh sách | Cuối danh sách; giữ ở trang chuyên đề và kết quả |

Đường dẫn: không trang nào bị đổi tên. Menu bỏ "Luyện tập", "Thi thử", thêm "Cấu trúc đề thi" (`index.html#thi-thu`, neo cũ vẫn dùng được). Neo mới `hoc-tap.html#ma-hoc`, `#bai-da-lam`.

## Ba hành trình

| Hành trình | Số lần bấm tới lúc làm bài | Đã bỏ | Quay lại về đâu |
|---|---|---|---|
| Toán, được học một phần | 3 (lối vào, chuyên đề, Làm bài) | Bước qua trang môn, chọn giữa hai khóa | Trang chuyên đề; trang chủ có "Tiếp tục bài" |
| Vật lý, dữ kiện chung | 3 (lối vào, đề, Bắt đầu) | Như trên | Trang thông tin của đề |
| Tiếng Anh, đoạn đọc và ô trống | 3 (lối vào, Làm bài, Bắt đầu) | Như trên | Danh sách đề |

## Kiểm tra đã chạy

- `npm run check` đạt. `npm test` 226/226.
- Kiểm thử giao diện 45/45, gồm 10 kiểm thử mới: khách, chưa có quyền, một phần, đã mở, khóa vì thiếu chuyên đề, hết lượt, quản trị xem trước; 11 trang ở 360, 390, 768, 1440 px; mọi liên kết trong trang mở được.
- `learning.test.mjs` **chưa chạy**, cần Supabase chạy trên máy. Mới chỉ sửa chữ trong đó theo giao diện.
- Ảnh trước và sau (dữ liệu giả) nằm trong thư mục chung của dự án, không đưa lên Git. Chụp lại từng bước: `ANH=<thư mục> node --test tests/ui/student.test.mjs`.

## Còn thiếu

- Ngưỡng 1000 px để coi ảnh là "ảnh chụp trang" giữ nguyên: dữ liệu ảnh chưa có loại ảnh. Cần thêm một cột khi nhập, chưa làm vì gói thật không còn ảnh chụp trang.
- Đường báo lỗi công thức: nhiệm vụ 11.
- Vật lý nằm ở dòng "Đang chuẩn bị học liệu" trên website thật vì chưa có đề hay chuyên đề nào được phát hành. Phát hành đề đầu tiên thì môn tự hiện thành thẻ.

## Đưa lên hệ thống thật

Migration đã áp dụng ngày 28/12/2026, còn lại là gộp PR. Migration chỉ thêm và thay hàm, không đổi bảng hay dữ liệu. Giao diện cũ vẫn chạy với database mới.

Nghiệm thu: mở trang chủ ở cửa sổ ẩn danh, bấm Chuyên đề của môn Toán, đăng nhập, kiểm tra quay về đúng trang.

Hoàn tác: đảo ngược commit; tạo lại `missing_topics`, `my_learning`, `thpt_skill_list`, `module_detail` từ migration trước, bỏ `study_home`, `course_units`, `recent_attempts`.

Bước kế: nhiệm vụ 06 lần A.
