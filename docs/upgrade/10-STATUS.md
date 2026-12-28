# 10 Vận hành, chi phí, sao lưu

Ngày 28/12/2026. Nền: `57cf73e`. Migration `20261228220000_performance.sql` **đã áp dụng lên database thật**.

## Đo bằng gì

`tests/load/` chỉ chạy trên máy (từ chối mọi địa chỉ khác localhost, dừng sau 5 phút): 300 học sinh giả, 10 lớp, 7 môn, khoảng 7.200 lượt. Máy 4 nhân, 16 GB, Supabase Local, JIT tắt như hệ thống thật, database đã nóng, mỗi trang 8 lần. **Đây là số đo trên dữ liệu giả, không phải cam kết website chịu được bao nhiêu người.**

| Thao tác (mili giây, p50 / p95) | Trước | Sau |
|---|---|---|
| Sổ câu sai, học sinh làm rất nhiều | quá 8 giây, lỗi 8/8 | 743 / 946, không lỗi |
| Thống kê, học sinh làm rất nhiều | 2917 / 4295 | 437 / 566 |
| Thống kê, học sinh thường | 97 / 119 | 47 / 57 |
| Thống kê cả lớp | 4980 / 6971 | 1108 / 1323 |
| Kho học liệu Toán | 970 / 1292 | 258 / 330 |
| Kho học liệu Vật lý | 1011 / 1489 | 223 / 342 |
| Danh sách lượt làm | 646 / 945 | 363 / 495 |
| Danh sách chủ đề | 122 / 182 | 96 / 111 |
| Trang chủ học sinh, danh sách đề | 142 đến 195 | 146 đến 209, không cải thiện |
| 30 người thi cùng lúc: lưu câu, p95 | 28 đến 30 | 11 đến 12, không lỗi |

Hệ thống thật, một lần gọi trong giao dịch luôn hủy: kho học liệu Toán 5,7 giây còn 2,5 giây, danh sách chủ đề 1,0 giây còn 0,3 giây. Mã băm kết quả của kho học liệu, danh sách lượt, chủ đề, thống kê và sổ câu sai giống hệt trước và sau. Mã băm toàn bộ hàm khớp với bản trên máy.

Không thêm index: phần chậm là tính lặp trong hàm, không phải thiếu index. Dung lượng tải: đề khoảng 30 KB, kết quả khoảng 42 KB.

## Tệp tĩnh và ảnh

- Thư viện và phông chữ mang số phiên bản trong tên, trình duyệt giữ một năm. Đổi phiên bản thì đổi tên. Trang và mã của website không giữ lâu.
- Địa chỉ ảnh ký được dùng lại trong một phiên trình duyệt thay vì xin lại mỗi trang; xóa khi đăng nhập, đăng xuất. Không có điểm, quyền, đề hay đáp án trong bộ nhớ công cộng.
- Tự lưu chỉ gửi khi có thay đổi và gửi hết trước khi nộp: đã có từ trước, giữ nguyên.

## Dung lượng và chi phí

Trang quản trị có mục "Dung lượng hệ thống" (`admin_usage`).

| | Đang dùng | Mức gói miễn phí |
|---|---|---|
| Database | 182 MB, trong đó 58 MB là bản chép cũ `backup_*` | 500 MB |
| Storage | 403 MB, 12.662 ảnh | 1 GB |
| Băng thông | Xem trên trang Supabase | 5 GB, thêm 5 GB có cache mỗi tháng |

Phần cố định là học liệu và ảnh. Phần tăng theo lượt, đo trên dữ liệu giả gồm câu trả lời, phiên bản tham chiếu và nhật ký: **Toán, Anh khoảng 7,7 KB; Vật lý và ngân hàng chung khoảng 26,3 KB**.

Ước tính = học sinh × số bài × số lượt trung bình × KB. Số học sinh, số bài và số lượt dưới đây là **giả định**:

| Kịch bản | Lượt | Tăng thêm |
|---|---|---|
| 100 học sinh, 20 bài Toán và 10 bài Lý, 2 lượt | 4.000 + 2.000 | khoảng 80 MB, còn trong gói miễn phí |
| 200 học sinh, đủ 61 bài Toán, 15 lượt | 183.000 | khoảng 1,4 GB, vượt gói miễn phí |
| 200 học sinh, 30 đề Lý, 15 lượt | 90.000 | khoảng 2,3 GB, vượt gói miễn phí |

Gói Pro theo tài liệu Supabase tra ngày 28/12/2026: 25 USD mỗi tháng, 8 GB database, 100 GB Storage, 250 GB băng thông. Hạn mức Cloudflare Pages chưa đối chiếu trong đợt này. **Chưa nâng gói.** Nên cân nhắc khi database qua 400 MB.

## Chính sách vận hành (Q83)

- **Nhật ký:** giữ nhật ký chấm, sửa câu, cấp quyền; không tự xóa gì của học sinh. Không ghi nội dung câu trả lời, email hay token vào nhật ký lỗi. Nhật ký truy cập dùng bản có sẵn của Supabase, không chép thêm.
- **Cảnh báo:** chưa có kênh gửi tự động. Hằng tuần xem mục dung lượng và Advisor trên trang Supabase.
- **Giới hạn tần suất, theo tài khoản và không theo địa chỉ mạng**, để cả lớp dùng chung Wi-Fi không bị khóa:

| Việc | Mức | Tình trạng |
|---|---|---|
| Tạo lượt | 15 lượt mỗi bài; một bài đang dở thì mở lại đúng bài đó | Đang chạy |
| Nộp bài | Nộp lại trả về kết quả cũ | Đang chạy |
| Tự lưu | Chỉ gửi khi đổi. Đề xuất 120 lần mỗi phút mỗi tài khoản, chỉ bật khi thấy lạm dụng vì mỗi lần đếm làm chậm việc lưu | Thiết kế |
| Báo lỗi câu hỏi | Theo tài khoản, chặn gửi lặp | Làm ở prompt 11 |

## Sao lưu

[BACKUP.md](../BACKUP.md). Đã thử khôi phục bằng dữ liệu giả, khớp hoàn toàn. **Chưa sao lưu hệ thống thật, chưa bật lịch tự động.**

## Kiểm tra

`npm run check` đạt. `npm test` 302 bài: lần chạy đầu 2 bài lỗi do tệp kiểm thử, đã sửa và chạy lại hai tệp đó 10/10. Giao diện: học liệu 3, đề ảnh 7, luyện 4, trang chung 9, đọc 8, học sinh 12, lớp 2, phát hành 4, toàn luồng trên Supabase Local 18, đều đạt.

## Còn lại, cần thầy

- Chọn nơi giữ bản sao và chạy lần đầu, hoặc cho phép đặt lịch tự động.
- Cho phép xóa 58 MB bản chép cũ trong database, sau khi đã có bản sao lưu ngoài.

## Hoàn tác

Giao diện: đảo ngược commit. Database: không đổi bảng, không đổi dữ liệu; chạy lại định nghĩa cũ của các hàm theo danh sách ở đầu tệp migration, `drop function public.admin_usage()`.

Bước kế: 11 Báo lỗi câu hỏi.
