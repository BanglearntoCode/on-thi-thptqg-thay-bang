# Nhật ký thay đổi

## 0.2.0 (27/12/2026): Database

- Migration cho tài khoản, lớp, danh mục, ngân hàng câu hỏi, đề, bài làm, theo dõi, nhật ký; RLS cho mọi bảng; hai bucket riêng tư.
- Danh mục môn trong database sinh từ `subjects.js` (`npm run seed:build`).
- Kiểm thử cấu trúc và quyền trên PostgreSQL 17 chạy trong Node (`npm run test:db`, nằm trong `npm test`).
- Chưa áp dụng lên Supabase vì chưa có project.

## 0.1.0 (27/12/2026): Khởi tạo dự án

- Trang chủ, template môn học dùng chung, trang 404, trang chờ cho quản trị và giáo viên.
- Danh mục bảy môn từ một tệp cấu hình, tất cả ở trạng thái `coming_soon`.
- Giao diện responsive, phông Be Vietnam Pro đặt sẵn trong dự án, chính sách CSP chặt.
- Schema cho câu hỏi, nhóm câu, đáp án, lời giải, media, tài liệu nguồn.
- Máy chủ local chỉ phục vụ `public/`; `npm run check`, `npm test`, `npm run test:ui`.
- Khung thư mục Supabase và học liệu.
- Tài liệu kiến trúc và CLAUDE.md.
