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

## Áp dụng khi có Supabase

- Project mới, riêng cho website này. Công cụ so project ref với `.env` trước khi ghi.
- RLS cho mọi bảng `public`; schema `private` và `app` không mở qua API. Chi tiết ở `DATABASE.md`.
- Khóa publishable được có trên trình duyệt. Khóa secret chỉ ở `.env` của người vận hành và secret của Edge Function.
- `verify_jwt` của nền tảng không hiểu khóa mới dạng `sb_`, nên Edge Function phải tự xác thực người gọi trong mã.
- Mỗi Edge Function kiểm tra đăng nhập, vai trò, quyền với đúng đối tượng, dữ liệu vào, và tên miền gọi tới.
- Giờ thi, điểm, việc mở lời giải do máy chủ quyết định.
- Storage: mọi bucket học liệu là riêng tư, dùng đường dẫn có chữ ký, hết hạn nhanh. Tên tệp không gợi ý đáp án.
- Quản trị bật xác thực hai lớp. Mã kích hoạt chỉ lưu dấu băm.
- Audit log cho đổi quyền, sửa điểm, mở đáp án, import, xuất dữ liệu.
- Thêm tên miền Supabase vào `connect-src` và `img-src` của CSP, không dùng `*`.

## Dữ liệu học sinh

Chỉ thu thập những gì cần để dạy: họ tên, email đăng nhập, lớp, kết quả học. Không đưa dữ liệu thật vào kiểm thử, ảnh chụp hay báo cáo. Đa số học sinh dưới 18 tuổi, nên cần thông báo cho phụ huynh và có cách xóa dữ liệu trước khi mở cho học sinh thật.

## Khi lộ secret

1. Thu hồi và tạo khóa mới ngay. Xóa khỏi kho mã không đủ vì lịch sử Git vẫn còn.
2. Xem nhật ký truy cập trong khoảng thời gian bị lộ.
3. Ghi lại sự việc và cách xử lý.
