# Bảo mật

## Đang áp dụng

| Rủi ro | Biện pháp | Kiểm tra bằng |
|---|---|---|
| Secret lên GitHub | `.gitignore`, quét mẫu khóa trong mọi tệp | `npm run check` |
| PDF, đáp án, danh sách học sinh lên GitHub | `.gitignore` theo thư mục và loại tệp; danh sách cho phép trong `content/` | `npm run check`, `npm test` |
| Đọc `content/`, `.env` qua máy chủ local | Chỉ phục vụ `public/`, chặn `../`, mã hóa, symlink, tệp ẩn; chỉ nghe trên `127.0.0.1` | `npm test` |
| Chèn mã vào trang | CSP không cho script viết trực tiếp; DOM tạo bằng văn bản, cấm `innerHTML` | `npm run check`, `npm run test:ui` |
| Đáp án lẫn vào câu hỏi | Schema câu hỏi không nhận trường lạ | `npm test` |

`npm run check` chỉ nhận ra các mẫu secret phổ biến, không thay cho việc đọc lại `git diff` trước khi commit.

| Học sinh tự nâng quyền, xem đáp án, xem bài người khác | RLS, hàm máy chủ tự kiểm tra quyền, đáp án nằm ở schema `private` | `npm test`, `npm run test:ui` với Supabase trên máy |
| Khách đọc câu ngoài bài thử, thấy đáp án sớm, gọi dồn dập | Ba hàm `trial_*` chỉ trả đúng bộ câu cố định, đáp án chỉ có trong kết quả sau khi nộp, bài gửi lên tối đa 4.000 byte, đếm theo mạng đã băm | `supabase/tests/free-trial.test.mjs` |
| Đề miễn phí mở lây sang đề khác | Quyền kiểm tra bằng `private.is_free` theo đúng mã đề, tại máy chủ | `supabase/tests/free-trial.test.mjs` |
| Công thức trong học liệu chèn mã | KaTeX đặt `trust: false`, giới hạn mở rộng macro | Đọc mã |
| Gắn nhầm khóa hay nhầm project lên website | `npm run configure` chỉ nhận khóa publishable và project ref khớp địa chỉ | `npm test` |

| Lợi dụng nhắc học để gửi bừa hoặc gọi địa chỉ lạ | Edge Function `nhac-hoc` đòi mã ngẫu nhiên chỉ nằm trong database, không nhận nội dung từ người gọi; máy chủ chỉ nhận địa chỉ của Google, Apple, Mozilla, Microsoft. Khóa VAPID và địa chỉ nhận nằm ở bảng `*_secrets`, không vào bản sao lưu |
| Lấy trộm dữ liệu qua đường sao lưu | Edge Function `sao-luu` chỉ trả tệp đã mã hóa bằng khóa công khai, đòi mã truy cập ngẫu nhiên 44 ký tự (máy chủ chỉ lưu dấu băm), sai 10 lần trong 15 phút thì chặn mạng đó; khóa mở không lên máy chủ | `supabase/tests/drive-backup.test.mjs` |
| Giả tín hiệu "đã trả tiền" | Trình duyệt không có lệnh nào báo đã trả. Edge Function `nhan-tien` chỉ tin gói tin đúng chữ ký HMAC-SHA256 trên nguyên văn, lệch giờ không quá 300 giây, so chữ ký trong thời gian cố định. Khóa nằm ở Secrets của Supabase, khóa thật và khóa thử tách riêng |
| Gửi lại một giao dịch nhiều lần, hoặc nhiều giao dịch cùng lúc | Mã giao dịch của SePay là khóa chính, đơn được khóa dòng khi xử lý: 20 lần song song chỉ mở một lần |
| Sửa giá, tổng tiền, quyền ở trình duyệt; xem đơn của người khác | Máy chủ tự tính theo bảng giá lúc tạo đơn, đơn chỉ chủ đơn đọc được. Link gửi bố mẹ dùng mã ngẫu nhiên 64 ký tự khác mã đơn, nằm sau dấu #, không trả tên, email |
| Đổi tài khoản nhận tiền để lấy tiền | Cần quản trị viên đã xác thực hai lớp; trang Tổng quan nhắc 7 ngày; nhật ký chỉ ghi 4 số cuối |

## Nguyên tắc với Supabase

- Project mới, riêng cho website này. Công cụ so project ref với `.env` trước khi ghi.
- RLS cho mọi bảng `public`; schema `private` và `app` không mở qua API. Chi tiết ở `DATABASE.md`.
- Khóa publishable được có trên trình duyệt. Khóa secret chỉ ở `.env` của người vận hành và secret của Edge Function.
- Mỗi hàm trong schema `public` tự kiểm tra đăng nhập, vai trò, quyền với đúng đối tượng và dữ liệu vào.
- Giờ thi, điểm, việc mở lời giải do máy chủ quyết định.
- Storage: mọi bucket học liệu là riêng tư, dùng đường dẫn có chữ ký, có hạn. Người đang có đường dẫn vẫn mở được ảnh tới khi hết hạn. Tên tệp không gợi ý đáp án.
- Quản trị bật xác thực hai lớp. Mã kích hoạt chỉ lưu dấu băm.
- Audit log cho đổi quyền, sửa điểm, mở đáp án, import, xuất dữ liệu.
- Thêm tên miền Supabase vào `connect-src` và `img-src` của CSP, không dùng `*`.

## Dữ liệu học sinh

Bản sao lưu chứa dữ liệu học sinh và đáp án: luôn mã hóa, để ngoài kho mã, mật khẩu cất nơi khác ([BACKUP.md](BACKUP.md)).

Chỉ thu thập những gì cần để dạy: họ tên, email đăng nhập, lớp, kết quả học. Không đưa dữ liệu thật vào kiểm thử, ảnh chụp hay báo cáo. Đa số học sinh dưới 18 tuổi, nên cần thông báo cho phụ huynh và có cách xóa dữ liệu trước khi mở cho học sinh thật.

## Khi lộ secret

1. Thu hồi và tạo khóa mới ngay. Xóa khỏi kho mã không đủ vì lịch sử Git vẫn còn.
2. Xem nhật ký truy cập trong khoảng thời gian bị lộ.
3. Ghi lại sự việc và cách xử lý.
