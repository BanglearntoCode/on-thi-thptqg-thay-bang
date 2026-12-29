# Từ điển chỉ số học tập

Nguồn duy nhất: hàm `private.study_stats` (migration `20261228180000`). Trang học sinh (`study_stats`) và tổng hợp lớp (`class_stats`) gọi chung hàm này nên luôn ra cùng số. Trình duyệt chỉ đổi số thành chữ.

**Bài làm nằm ở đâu.** Vật lý và khóa Toán cũ: `public.attempts`. Toán, Tiếng Anh: `private.thpt_attempts`. Mỗi lượt chỉ ở một bảng nên không bị đếm hai lần.

**Bị loại:** lượt quản trị làm thử; lượt quản trị đã loại vì tạo trùng (`attempt_corrections`).

**Không tính vào điểm trung bình và 15 lượt:** bộ sửa câu sai của một bài (`origin = notebook`, mã có `:review:`). Từng câu trong bộ vẫn vào các chỉ số theo câu.

**Ngày:** giờ Việt Nam (Asia/Ho_Chi_Minh). Lượt đã nộp tính theo ngày nộp, lượt chưa nộp theo ngày bắt đầu. Câu trả lời theo ngày nộp bài.

| Chỉ số | Tử số / mẫu số | Loại khỏi mẫu | Ví dụ |
|---|---|---|---|
| Lượt đã tạo | Đếm lượt | | 4 |
| Đã nộp | Lượt có giờ nộp | Đang làm dở | 3 |
| Chờ điểm | Đã nộp, còn câu chưa có đáp án | | 1, không phải 0 điểm |
| Đã chấm | Đã nộp, có điểm | | 2 |
| Điểm trung bình | Tổng (điểm × 10 / điểm tối đa của lượt) / số lượt đã chấm. Đề luyện và chuyên đề tính riêng, không cộng giữa các môn | Chờ điểm, đang làm | 8 và 6 và một bài chờ: 7 |
| Lần trả lời | Câu đã chọn hoặc điền, trong bài đã nộp, đã có đáp án và đã được xem đáp án | Bỏ trống | 2 |
| Bỏ trống | Câu không trả lời trong bài đã nộp. Vẫn là 0 điểm trong điểm bài, nhưng không vào các tỉ lệ dưới | | |
| Câu khác nhau | Số mã câu gốc khác nhau đã trả lời. Câu dùng lại ở nhiều đề là một câu | | 1 |
| Đúng ngay lần đầu | Lần trả lời đầu tiên trong toàn bộ lịch sử mà đúng / số câu có lần đầu nằm trong khoảng lọc | Làm lại | 0/1 |
| Làm lại đúng | Lần trả lời sau lần đầu mà đúng / số lần đó | Lần đầu | 1/1 |
| Đúng ở lần gần nhất | Câu mà lần cuối trong khoảng lọc đúng / số câu khác nhau | | 1/1 |
| Tỉ lệ điểm đạt | Tổng điểm / tổng điểm tối đa của các câu đã trả lời. Câu đúng sai được điểm từng phần | Bỏ trống | 0,5/1 |
| Hoàn thành chuyên đề | Chuyên đề có bài đã nộp, đã chấm, có trả lời / chuyên đề bắt buộc trong lộ trình của học sinh. Môn chưa bật lộ trình: mọi chuyên đề đang mở. Không phụ thuộc bộ lọc ngày | Bài dở, bài trống, chuyên đề nháp | 1/2 |

"Đúng" nghĩa là đúng trọn vẹn. Mẫu số bằng 0 thì ghi "Chưa có dữ liệu".

**Lọc chuyên đề:** lượt tính theo chuyên đề của bài; câu trả lời tính theo chuyên đề của câu, kể cả khi câu nằm trong đề luyện.

**Gợi ý ôn:** dạng có từ 10 lần trả lời và đạt dưới 70% số điểm, tối đa ba dạng, thấp nhất trước, rồi tới dạng sai nhiều trong 10 lần gần nhất. Dưới 10 lần thì ghi "Chưa đủ dữ liệu". Trang giáo viên dùng cùng ngưỡng này cho lý do "Dạng yếu" ở mục Cần quan tâm, tỉ lệ làm tròn xuống. Không dự đoán điểm thi, không xếp hạng, không kết luận học lực.

**Thứ tự ưu tiên phiên bản.** Điểm và đúng sai lấy theo phiên bản câu, đáp án, thang điểm đã lưu trong lượt làm. Sửa câu hay đáp án sau đó không đổi thống kê cũ. Câu bị thay trong đề được tính là câu khác. Chuyên đề và dạng của câu lấy theo cách xếp hiện tại.
