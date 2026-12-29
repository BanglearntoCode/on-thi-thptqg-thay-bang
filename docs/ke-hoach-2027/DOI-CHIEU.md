# Đối chiếu yêu cầu của thầy với kế hoạch

Dành cho thầy kiểm tra xem có thiếu ý nào không. Claude Code không cần đọc tệp này.

| Yêu cầu | Hiểu là | Ở giai đoạn |
|---|---|---|
| Nghiên cứu cấu trúc đề, tách chuyên đề theo dạng câu hỏi | Hai tầng: chuyên đề và dạng bài, thêm độ khó | 07 |
| Ôn câu sai không trừ lượt | Không tính vào 15 lượt, kể cả khi đã hết lượt | 01 |
| Trang kết quả không còn là ngõ cụt | Mọi môn có phần cần xem lại và một nút học tiếp | 01 |
| Hộp lớn chọn khối và môn tự chọn, rồi làm 12 câu Toán và 2 môn đã chọn | Chọn khối thì tự điền môn; mỗi môn có kết quả riêng, cuối cùng có tổng kết | 03 |
| Mọi môn đều có bài đầu vào 12 câu | 96 câu soạn sẵn cho 7 môn, Công nghệ có hai bộ theo định hướng | 03 |
| Liệt kê đủ các khối kèm môn | `KHOI-THI.md` để đọc, `du-lieu/khoi-thi.json` để web dùng | 03 |
| Ngữ văn tạm chưa cần | Không có thẻ môn, không có bài đầu vào | 03, 04 |
| Làm liên tục tới khi xong hết | Tự sang giai đoạn sau, việc cần thầy thì xếp hàng chờ | MASTER |
| Chọn nhận xét bằng cách xét thẳng bài làm, không tìm học sinh giống nhất | Đã chốt, 4 bước ghi rõ trong giai đoạn 02 | 02 |
| 1.000 đoạn nhận xét, chọn bằng thuật toán, không dùng AI | Dữ liệu, thuật toán và 1.000 học sinh giả có sẵn trong `du-lieu/` | 02 |
| Bỏ ghi chú kiểu "chưa đủ để kết luận" | Quy tắc chung cho cả giao diện | 02, mọi giai đoạn |
| Lần đầu vào chọn 4 môn, mục tiêu, thời gian | Lưu theo tài khoản, đổi ở Trang cá nhân | 03, 04 |
| Trang chủ có tin về nghị quyết, đề án tuyển sinh | Dòng tin do thầy duyệt, có nguồn và nhãn Chính thức hoặc Dự thảo | 08 |
| Môn học xếp chồng bên trái, luôn trong tầm mắt | Cột dính trên máy tính, hàng dính trên điện thoại | 08 |
| Mục Môn học ra 4 môn đã chọn | Toán và 2 môn tự chọn, có lối "Xem tất cả môn" | 04 |
| Luyện đề dùng project miễn phí, toàn màn hình | Mượn bố cục Quanta, giữ phần chấm và lưu bài đang có | 05 |
| Câu sai | Thêm lịch ôn 1, 3, 7, 14 ngày | 09 |
| Chăm học có lịch ngày học | Lịch tô màu theo số phút, xem được từng ngày | 10 |
| Học liên tục 1 tiếng trong 19h-21h được 1 streak, có chúc mừng và quy tắc | Đúng như vậy, máy chủ đo thời gian | 10 |
| Link thách đấu 5 câu, không cần đăng nhập | Kho câu công khai, biệt danh, hết hạn sau 7 ngày | 11 |
| Miễn phí bài thử, 1 đề mỗi môn, nhiệm vụ có giới hạn | Đủ 10 môn; nhiệm vụ miễn phí 5 câu mỗi ngày | 03, 09 |
| Thu phí khóa đầy đủ, thi thử có chữa, nhóm kèm | Trang gói học và nút liên hệ, chưa thu tiền trên web | 06 |
| Ba mốc theo dõi 60%, 30%, 3 nhiệm vụ | Trang Số liệu | 12 |
| Nhóm Zalo và mã QR | Hiện khi đã có link | 06 |
| Quản trị, giáo viên dễ nhìn | Bố cục mới, rồi bổ sung | Đợt "5 phần", 12 |

## Chưa đưa vào đợt này

- **Đoán điểm thi:** cần học sinh làm đủ nhiều đề có giờ rồi mới đáng tin. Dữ liệu từ các giai đoạn trên là nền cho việc này.
- **Thi thử chung có bảng phân bố điểm:** nên làm khi có khoảng 30 em dùng đều.
- **Cổng thanh toán:** sau khi bán thử cho khoảng 10 em.
- **Báo cáo cho phụ huynh, thông báo đẩy:** cần quyết định riêng về quyền riêng tư của học sinh dưới 18 tuổi.
