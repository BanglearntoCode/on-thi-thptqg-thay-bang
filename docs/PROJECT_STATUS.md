# Trạng thái dự án

Cập nhật: 27/12/2026. Giai đoạn hiện tại: **1, nền tảng dữ liệu (đang làm: database đã viết và kiểm thử trên máy, chưa có Supabase project)**.

## Đã có

- Repository private, nhánh `main`.
- Trang chủ, template môn học, bảy môn ở trạng thái `coming_soon`.
- Khung thư mục, schema câu hỏi, máy chủ local, kiểm tra tĩnh, kiểm thử.
- Thiết kế kiến trúc, quy trình học liệu và bảo mật.
- Migration cho toàn bộ bảng, RLS, bucket riêng tư, seed bảy môn, kèm kiểm thử quyền.

## Chưa có

| Hạng mục | Tình trạng |
|---|---|
| Supabase project | Chưa tạo: thầy Bằng chọn để sau, khi có câu Toán cần nhập (Q25) |
| Áp dụng migration lên Supabase | Chờ project. Lúc đó kiểm tra lại bằng Security Advisor |
| Đăng nhập Google, phân quyền | Chưa làm |
| Xử lý PDF, ngân hàng câu hỏi | Mới có schema, chưa có công cụ, chưa có câu hỏi |
| Luyện tập, thi thử, giao bài, sổ tay câu sai, tiến độ | Chưa làm. Trang chủ chỉ giới thiệu |
| Trang quản trị, giáo viên | Chỉ có trang chờ |
| Hiển thị công thức (KaTeX) | Chưa cài |
| Hosting, tên miền | Chưa chọn |

## Điểm cần lưu ý

- Học liệu trong `content/` không lên GitHub nên cần nơi lưu và sao lưu riêng. Kế hoạch là bucket riêng tư của Supabase từ giai đoạn 1. Trước đó, bản gốc do thầy Bằng giữ.
- Cấu trúc đề ở `subjects.js` theo Quyết định 764/QĐ-BGDĐT, đối chiếu qua báo và trang luật, chưa đối chiếu với văn bản gốc của Bộ. Cần kiểm tra lại mỗi năm học.
- Kho private của GitHub bản miễn phí không dùng được GitHub Pages. Khi triển khai cần chọn hosting khác hoặc gói trả phí.

## Bước tiếp theo

Xử lý PDF Toán trên máy khi thầy Bằng gửi tài liệu và yêu cầu giai đoạn 2. Khi có câu đã duyệt: chọn nơi đặt, tạo project, áp dụng migration và seed, chạy Security Advisor để kết thúc giai đoạn 1 trong [ROADMAP.md](ROADMAP.md).
