# Trạng thái dự án

Cập nhật: 28/12/2026. **Website đã lên mạng, đăng nhập Google và trang quản trị dùng được; hai khóa Toán mới (124 đề, 13 chuyên đề) đã nằm trong database thật ở dạng nháp, chờ thầy mở. Khóa 45 đề Tiếng Anh thầy đã mở, chưa cấp quyền cho học sinh nào.**

## Đã có

- Database, quyền, bộ chấm, lưu trữ ảnh riêng tư. Kết quả kiểm thử ở [TEST_REPORT_MATH.md](TEST_REPORT_MATH.md).
- Trang khóa học, chuyên đề, lý thuyết, làm bài, kết quả, góc học tập, quản trị, giáo viên.
- Luyện đề Toán và Tiếng Anh dùng chung: danh sách, phòng thi, kết quả, luyện tập, câu sai, quản trị. Toán có thêm trang chuyên đề và trang nhập, duyệt đáp án. Lỗi dữ liệu cần thầy xem ở [loi-du-lieu.md](loi-du-lieu.md).
- Vật lý chuẩn hóa: 25 đề (01 đến 26, không có đề 15), 700 câu đã nằm trên Supabase thật ở dạng nháp, học sinh chưa làm được. Đề 27 đến 57 đã cất. Kết quả ở [PHYSICS_NORMALIZATION_REPORT.md](PHYSICS_NORMALIZATION_REPORT.md), việc còn lại ở [CONTENT_NORMALIZATION_CHECKPOINT.md](CONTENT_NORMALIZATION_CHECKPOINT.md).
- Toán dạng chữ và công thức (49 đề, 6 chuyên đề, 1.643 câu có đáp án đề xuất và lời giải): mã xong, đã chạy thử, chưa nhập lên Supabase thật, chờ thầy đồng ý. Xem [MATH_2026_IMPORT.md](MATH_2026_IMPORT.md).
- Công cụ nhập gói học liệu. Số liệu ở [MATH_2026_IMPORT.md](MATH_2026_IMPORT.md).

## Supabase

| Mục | Giá trị |
|---|---|
| Project ref | `xjiaogrnzhjfssmfkdhj` (Singapore, gói miễn phí) |
| Migration, danh mục môn | `20261228030000_content_releases` áp dụng ngày 28/12/2026. Trước đó đã áp dụng 13 migration đầu và hai migration Toán `20261227100000`, `20261227100100` ngày 27/12/2026; mã hàm, bảng, ràng buộc đối chiếu khớp với bản kiểm thử |
| Đề Tiếng Anh | 45 đề, 1.800 câu, 1.800 đáp án, đối chiếu từng bảng khớp gói. Khóa `anh-luyen-de-2026` thầy đã mở ngày 27/12/2026, chưa cấp quyền cho ai |
| Toán 2026 | Khóa `toan-de-thi-2026` (124 đề, 2.728 câu) và `toan-theo-chuyen-de-2026` (13 chuyên đề, 41 bài lý thuyết, 1.186 câu), cả hai ở dạng nháp. 3.992 ảnh trong kho riêng tư `thpt-media`, tên và dung lượng khớp gói |
| Hai khóa Toán cũ | `toan-chuyen-de-2026`, `toan-luyen-de-2026` đã lưu trữ, dữ liệu còn nguyên |
| Security Advisor | Chỉ còn cảnh báo có chủ ý: hàm `security definer` cho người đăng nhập gọi (mỗi hàm tự kiểm tra quyền), `course_catalog` cho khách, và bảng `private` không có policy (nghĩa là không ai đọc thẳng được) |
| Website | Đã gắn project này trong `runtime.js` và CSP |
| Hosting | Cloudflare Pages, https://on-thi-thptqg-thay-bang.pages.dev, tự cập nhật từ `main`, chỉ xuất bản thư mục `public`, không có lệnh build |
| Đăng nhập | Chỉ dùng Google (OAuth ở chế độ In production). Đăng ký bằng email và mật khẩu đã tắt |
| Quản trị | Đã cấp cho một tài khoản, đã bật xác thực hai lớp |
| Edge Function `nhap-lieu` | Cổng tạm để nhập lần đầu, đã khóa. Xóa được trên trang Supabase |

Không dùng bất kỳ project nào khác. Gói miễn phí tạm dừng project sau một thời gian không ai dùng và không có sao lưu tự động: cần giữ gói học liệu gốc, và cân nhắc gói trả phí trước khi có học sinh thật.

## Chưa có

| Hạng mục | Cần gì |
|---|---|
| Đáp án Toán | 3.767 câu chưa có đáp án; 147 đáp án đề xuất chờ thầy duyệt. Bài thi có câu thiếu đáp án sẽ chờ điểm |
| Quyền dùng tài liệu Toán | Thầy báo đã có đủ quyền dùng đề (27/12/2026). Hai khóa vẫn ở dạng nháp, thầy tự mở |
| Tên miền riêng | Chưa mua, đang dùng địa chỉ miễn phí `pages.dev` |
| Kết quả Tiếng Anh trong báo cáo lớp của giáo viên | Chưa làm, báo cáo lớp mới có khóa Toán |
| Mở đề Vật lý | Xác nhận quyền dùng nguồn và hằng số từng đề; duyệt 625 câu bằng nút duyệt cả đề, 75 câu có cờ duyệt từng câu |
| Giao bài cho lớp | Chưa làm |
| Các môn chưa có học liệu | Gói học liệu theo [CONTENT_FORMAT.md](CONTENT_FORMAT.md) |

## Điểm cần lưu ý

- Gói học liệu, PDF và ảnh không lên GitHub, nên thầy cần giữ bản gốc.
- Học sinh đa số dưới 18 tuổi: đã có trang `quyen-rieng-tu.html`; việc xóa dữ liệu theo yêu cầu hiện làm bằng tay.
- Cấu trúc đề ở `subjects.js` theo Quyết định 764/QĐ-BGDĐT, chưa đối chiếu với văn bản gốc của Bộ.

## Bước tiếp theo

Thầy nhập hoặc duyệt đáp án ở trang quản trị Đáp án, mở khóa Toán, rồi thử làm bài bằng tài khoản học sinh trên website thật.
