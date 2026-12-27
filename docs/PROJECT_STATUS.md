# Trạng thái dự án

Cập nhật: 27/12/2026. **Website đã lên mạng, đăng nhập Google và trang quản trị dùng được; hai khóa Toán đã mở (thầy bật ngày 27/12/2026) nhưng mọi bài bên trong còn khóa vì chờ duyệt. Khóa 45 đề Tiếng Anh thầy cũng đã mở, chưa cấp quyền cho học sinh nào.**

## Đã có

- Database, quyền, bộ chấm, lưu trữ ảnh riêng tư. Kết quả kiểm thử ở [TEST_REPORT_MATH.md](TEST_REPORT_MATH.md).
- Trang khóa học, chuyên đề, lý thuyết, làm bài, kết quả, góc học tập, quản trị, giáo viên.
- Luyện đề Tiếng Anh: danh sách, phòng thi, kết quả, luyện theo dạng, câu sai, quản trị. Lỗi dữ liệu cần thầy xem ở [loi-du-lieu.md](loi-du-lieu.md).
- Vật lý: mã, migration và công cụ nhập 56 đề đã xong và kiểm thử trên máy, **chưa** đưa lên Supabase thật. Xem [PHYSICS_2026_IMPORT.md](PHYSICS_2026_IMPORT.md).
- Công cụ nhập gói học liệu. Số liệu ở [MATH_2026_IMPORT.md](MATH_2026_IMPORT.md).

## Supabase

| Mục | Giá trị |
|---|---|
| Project ref | `xjiaogrnzhjfssmfkdhj` (Singapore, gói miễn phí) |
| Migration, danh mục môn | Đã áp dụng đủ 13 migration ngày 27/12/2026 |
| Đề Tiếng Anh | 45 đề, 1.800 câu, 1.800 đáp án, đối chiếu từng bảng khớp gói. Khóa `anh-luyen-de-2026` thầy đã mở ngày 27/12/2026, chưa cấp quyền cho ai |
| Học liệu | Đã nhập hai khóa Toán, số đếm khớp gói; 160 đề và 41 bài lý thuyết ở trạng thái nháp |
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
| Học liệu đã duyệt | 3.916 câu chờ duyệt nội dung; 3.861 câu chưa có đáp án; 55 đáp án nháp |
| Tên miền riêng | Chưa mua, đang dùng địa chỉ miễn phí `pages.dev` |
| Kết quả Tiếng Anh trong báo cáo lớp của giáo viên | Chưa làm, báo cáo lớp mới có khóa Toán |
| Vật lý trên website thật | Thầy đồng ý áp dụng hai migration và nhập dữ liệu; xác nhận quyền dùng nguồn; duyệt 1.568 câu |
| Giao bài cho lớp | Chưa làm |
| Các môn chưa có học liệu | Gói học liệu theo [CONTENT_FORMAT.md](CONTENT_FORMAT.md) |

## Điểm cần lưu ý

- Gói học liệu, PDF và ảnh không lên GitHub, nên thầy cần giữ bản gốc.
- Học sinh đa số dưới 18 tuổi: đã có trang `quyen-rieng-tu.html`; việc xóa dữ liệu theo yêu cầu hiện làm bằng tay.
- Cấu trúc đề ở `subjects.js` theo Quyết định 764/QĐ-BGDĐT, chưa đối chiếu với văn bản gốc của Bộ.

## Bước tiếp theo

Thầy duyệt thử Đề 01 và chuyên đề Lượng giác ở trang quản trị, mở một đề, rồi thử làm bài bằng tài khoản học sinh trên website thật.
