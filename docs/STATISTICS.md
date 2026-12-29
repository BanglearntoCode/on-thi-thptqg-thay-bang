# Từ điển chỉ số học tập

Nguồn duy nhất: hàm `private.study_stats` (migration `20261228180000`). Trang học sinh (`study_stats`) và tổng hợp lớp (`class_stats`) gọi chung hàm này nên luôn ra cùng số. Trình duyệt chỉ đổi số thành chữ.

**Bài làm nằm ở đâu.** Vật lý và khóa Toán cũ: `public.attempts`. Toán, Tiếng Anh: `private.thpt_attempts`. Mỗi lượt chỉ ở một bảng nên không bị đếm hai lần.

**Bị loại:** lượt quản trị làm thử; lượt quản trị đã loại vì tạo trùng (`attempt_corrections`).

**Không tính vào điểm trung bình và 15 lượt:** bộ sửa câu sai của một bài, bộ ôn câu đến hạn (`origin = notebook`, mã có `:review:`) và nhiệm vụ hôm nay (`origin = mission`, mã có `:mission:`). Từng câu trong bộ vẫn vào các chỉ số theo câu.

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

## Lịch ôn câu sai

Suy ra từ các lần làm đã nộp mỗi khi đọc (`private.review_plan`), không lưu trạng thái. Ngày tính theo giờ Việt Nam.

| Việc xảy ra | Lần ôn tiếp theo |
|---|---|
| Làm sai, đúng một phần, hoặc bỏ trống khi chưa từng trả lời câu đó | Sau 1 ngày |
| Làm đúng khi đã đến hạn | Sang mốc kế tiếp: 3, 7, rồi 14 ngày kể từ ngày làm |
| Làm đúng khi chưa đến hạn | Giữ nguyên hạn cũ |
| Làm đúng ở mốc 14 ngày | Đã vững, không ôn nữa |
| Sai lại ở bất kỳ mốc nào | Về mốc 1 ngày |

Câu quá hạn vẫn nằm trong "Đến hạn hôm nay". Số trên nút chỉ đếm câu học sinh còn được làm.

## Nhiệm vụ hôm nay

10 câu khi có mã học của môn, 5 câu trong kho công khai khi không có. Phần chia: nửa câu đến hạn, ba phần mười thuộc dạng cần ôn (từ 10 lần trả lời, dưới 70% số điểm; dưới 10 câu đã trả lời ở môn đó thì lấy các phần sai của bài đầu vào), còn lại là câu chưa làm. Nhóm thiếu thì bù theo thứ tự đến hạn, cần ôn, câu mới, câu cũ. Câu làm đúng trong 14 ngày không lặp lại, trừ câu đến hạn ôn. Dưới 3 câu thì không giao.

## Trạng thái chuyên đề

Tính trên 20 lần trả lời gần nhất của chuyên đề, không tính câu bỏ trống, bằng tỉ lệ điểm đạt (`private.topic_level`).

| Trạng thái | Điều kiện, xét từ trên xuống |
|---|---|
| Chưa đủ dữ liệu | Dưới 10 lần trả lời |
| Cần ôn | 10 lần gần nhất đạt dưới 70% |
| Vững | 10 lần và 20 lần gần nhất đều đạt từ 85% |
| Đang lên | Còn lại |

## Thời gian học và streak

Quy tắc nằm ở `private.streak_rules`, đang dùng: khung 19:00 đến 21:00 giờ Việt Nam, 60 phút, nghỉ tối đa 5 phút, lỡ 1 ngày mỗi tuần. Đổi quy tắc: thêm dòng có `from_day` sau hôm nay.

| Số | Cách tính |
|---|---|
| Phút học | Tổng thời gian giữa các nhịp trên trang lý thuyết, chuyên đề, làm bài, kết quả, sổ câu sai. Mỗi nhịp cộng tối đa 90 giây |
| Phiên | Các nhịp cách nhau không quá 5 phút trong cùng một ngày |
| Đạt streak | Một phiên có đủ 60 phút nằm trong khung giờ |
| Chuỗi | Số ngày đạt. Tuần từ thứ Hai, lỡ quá 1 ngày thì về 0. Hôm nay chưa đạt thì chưa tính là lỡ |

Trình duyệt chỉ gửi nhịp khi tab đang hiện và có thao tác trong 5 phút (10 phút khi làm bài có giờ).

Dung lượng đo trên PostgreSQL: 1.000 học sinh, mỗi ngày 3 phiên trong 6 tháng, hết khoảng 88MB (phiên 68MB, ngày 20MB) trên 500MB của gói miễn phí.

## Số liệu quyết định cho thầy

Mục Số liệu của quản trị, hàm `admin_metrics`. Không tính quản trị viên, giáo viên và bài làm thử của họ. Ngày theo giờ Việt Nam. Mốc là mục tiêu do thầy đặt, không phải số liệu ngành.

| Chỉ số | Cách tính | Mốc |
|---|---|---|
| Làm hết bài đầu vào, môn 1, 2, 3 | Lượt nộp / lượt bắt đầu trong 30 ngày, theo thứ tự môn trong bài của học sinh. Trình duyệt báo một lần mỗi bài, máy chủ chỉ cộng số | 60% ở môn 1 |
| Quay lại sau 7 ngày | Học sinh có học trong ngày thứ 7 đến 13 kể từ ngày học đầu tiên / học sinh có ngày đầu tiên cách đây 14 đến 103 ngày. "Có học" là có phiên học, có bắt đầu một bài hoặc đọc xong một bài lý thuyết | 30% |
| Nhiệm vụ mỗi tuần | Nhiệm vụ đã nộp trong 7 ngày trước hôm nay / số học sinh có học trong 7 ngày đó | 3 |
| Đến từ thách đấu | Tài khoản mới đăng nhập lần đầu trong vòng 7 ngày sau khi mở link thách đấu trên cùng máy. Chỉ lưu loại nguồn, không lưu link hay người mời | Theo dõi |
| Mở gói | Học sinh đã được cấp quyền có hạn, cấp riêng hoặc theo lớp đang học, tính cả quyền đã hết hạn | Theo dõi |

Mẫu số dưới 20 thì hiện số đếm và "Chưa đủ dữ liệu", không hiện phần trăm.

## Câu cần soát trước

Chỉ xét câu có từ 20 học sinh trả lời lần đầu (`private.suspect_questions`). Câu vào danh sách khi có một trong các dấu hiệu, xếp theo thứ tự này:

1. Đang có báo lỗi chưa xử lý xong.
2. Từ 5 em trong nhóm khá nhất cùng chọn một phương án khác đáp án, chiếm ít nhất một nửa nhóm và đông hơn số em chọn đúng. Nhóm khá nhất là một phần tư đứng đầu môn theo tỉ lệ đúng lần đầu, chỉ xét em đã trả lời từ 20 câu.
3. Tỉ lệ sai từ 50%, 65%, 80%, 90% với độ khó 1, 2, 3, 4; câu chưa xếp độ khó: 75%.
4. Đáp án khác nguồn hoặc còn ghi chú.

Chỉ là gợi ý cho người soát. Không tự đổi đáp án, không tự đóng đề.

## Cần quan tâm và Cả lớp hay sai (giáo viên)

| Mục | Điều kiện |
|---|---|
| Lâu chưa học | Từ 7 ngày chưa làm bài nào của môn; em chưa làm bài nào thì tính từ ngày vào lớp |
| Điểm giảm | Ba đề luyện đã chấm gần nhất có điểm giảm dần |
| Cả lớp hay sai | Tối đa ba dạng, 30 ngày qua, từ 3 em và 10 lần trả lời, đạt dưới 70% số điểm, thấp nhất trước |
