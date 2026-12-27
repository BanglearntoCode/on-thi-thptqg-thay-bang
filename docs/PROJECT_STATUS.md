# Trạng thái dự án

Cập nhật: 27/12/2026. **Hai khóa Toán đã viết xong và chạy đủ trên máy; học liệu chờ duyệt nên chưa mở cho học sinh.**

## Đã có

- Database, quyền, bộ chấm, lưu trữ ảnh riêng tư. Kết quả kiểm thử ở [TEST_REPORT_MATH.md](TEST_REPORT_MATH.md).
- Trang khóa học, chuyên đề, lý thuyết, làm bài, kết quả, góc học tập, quản trị, giáo viên.
- Công cụ nhập gói học liệu. Số liệu ở [MATH_2026_IMPORT.md](MATH_2026_IMPORT.md).

## Supabase

| Mục | Giá trị |
|---|---|
| Project ref | `xjiaogrnzhjfssmfkdhj` (Singapore, gói miễn phí) |
| Migration, danh mục môn | Đã áp dụng đủ 9 migration ngày 27/12/2026 |
| Học liệu | Đã nhập hai khóa Toán, số đếm khớp gói; tất cả ở trạng thái nháp |
| Security Advisor | Chỉ còn cảnh báo có chủ ý: hàm `security definer` cho người đăng nhập gọi (mỗi hàm tự kiểm tra quyền), `course_catalog` cho khách, và bảng `private` không có policy (nghĩa là không ai đọc thẳng được) |
| Website | Đã gắn project này trong `runtime.js` và CSP |
| Hosting | Cloudflare Pages, https://on-thi-thptqg-thay-bang.pages.dev, tự cập nhật từ `main`, chỉ xuất bản thư mục `public`, không có lệnh build |
| Edge Function `nhap-lieu` | Cổng tạm để nhập lần đầu, đã khóa. Xóa được trên trang Supabase |

Không dùng bất kỳ project nào khác. Gói miễn phí tạm dừng project sau một thời gian không ai dùng và không có sao lưu tự động: cần giữ gói học liệu gốc, và cân nhắc gói trả phí trước khi có học sinh thật.

## Chưa có

| Hạng mục | Cần gì |
|---|---|
| Đăng nhập Google | Thầy tạo OAuth trên Google Cloud và nhập vào Supabase |
| Quản trị đầu tiên | Thầy đăng nhập một lần, sau đó cấp quyền trong database |
| Học liệu đã duyệt | 3.916 câu chờ duyệt nội dung; 3.861 câu chưa có đáp án; 55 đáp án nháp |
| Hosting, tên miền | Chưa chọn. Kho private miễn phí không dùng được GitHub Pages |
| Giao bài cho lớp, đề sinh tự động | Chưa làm |
| Sáu môn còn lại | Gói học liệu theo [CONTENT_FORMAT.md](CONTENT_FORMAT.md) |

## Điểm cần lưu ý

- Gói học liệu, PDF và ảnh không lên GitHub, nên thầy cần giữ bản gốc.
- Học sinh đa số dưới 18 tuổi: cần thông báo quyền riêng tư và cách xóa dữ liệu trước khi mở thật.
- Cấu trúc đề ở `subjects.js` theo Quyết định 764/QĐ-BGDĐT, chưa đối chiếu với văn bản gốc của Bộ.

## Bước tiếp theo

Bật đăng nhập Google, cấp quyền quản trị cho thầy, rồi duyệt thử Đề 01 và chuyên đề Lượng giác.
