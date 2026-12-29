# 12. Trang quản trị, giáo viên và số liệu quyết định

**Kết quả cần có.** Thầy mở quản trị là biết việc cần làm hôm nay. Giáo viên biết em nào cần giúp. Có số liệu thật để quyết định bước tiếp theo.

Nên tách 2 PR: quản trị kèm số liệu, rồi giáo viên.

Bố cục mới của quản trị và giáo viên đã làm ở đợt "5 phần". Giai đoạn này chỉ bổ sung các mục dưới đây.

## A. Quản trị

1. Thêm vào menu: Kho công khai (nhóm Học liệu); Tin tuyển sinh, Thách đấu, Số liệu (nhóm Vận hành).
2. "Việc cần xử lý" thêm: báo lỗi quá 48 giờ chưa trả lời, quyền hết hạn trong 7 ngày, câu công khai bị thu hồi, tin cần kiểm tra lại, dung lượng gần đầy. Không có việc thì ghi "Không có việc gấp".
3. **Câu cần soát trước:** xếp theo báo lỗi, tỷ lệ sai bất thường so với độ khó, nhiều học sinh giỏi cùng chọn một phương án khác đáp án, đáp án lệch nguồn. Chỉ xét câu có từ 20 lượt trả lời lần đầu. Đây là gợi ý để người soát, không tự đổi đáp án hay đóng đề.

## B. Giáo viên

1. "Cần quan tâm" tối đa 5 em, thêm lý do: chưa học 7 ngày, điểm giảm qua 3 bài. Không suy đoán về tính cách hay hoàn cảnh.
2. **Cả lớp hay sai:** 3 câu hoặc dạng sai nhiều nhất, có nút giao bài đúng chuyên đề. Chỉ hiện nút khi giáo viên có quyền giao bài.
3. Giáo viên không thấy điểm mục tiêu, lý do sai tự ghi hay link thách đấu của học sinh.

## C. Số liệu cho thầy

| Chỉ số | Cách tính | Mốc khởi đầu |
|---|---|---|
| Làm hết bài đầu vào | số lượt nộp chia số lượt bắt đầu, tính riêng môn 1, 2, 3 | 60% ở môn 1 |
| Quay lại sau 7 ngày | học sinh mới có học trong ngày 7 đến 13 sau lần đầu | 30% |
| Nhiệm vụ mỗi tuần | số nhiệm vụ xong chia số học sinh có học trong tuần | 3 |
| Từ thách đấu | số tài khoản mới đến từ link thách đấu | theo dõi |
| Mở gói | số tài khoản được cấp quyền có hạn | theo dõi |

- Mốc là mục tiêu do thầy đặt, không phải số liệu ngành. Ghi đúng như vậy trên trang.
- Dưới 20 người thì hiện số đếm và "Chưa đủ dữ liệu", không hiện phần trăm.
- Định nghĩa ghi vào `docs/STATISTICS.md`. Không tính tài khoản quản trị, giáo viên, bài làm thử. Không thêm công cụ theo dõi bên ngoài.
- Chỉ số "từ thách đấu" chỉ lưu nguồn đăng ký dạng loại, không lưu ai mời ai.

## D. Nghiệm thu toàn bộ

- [ ] Mọi `#hash` cũ của quản trị vẫn chạy; xác thực hai lớp giữ nguyên.
- [ ] Mỗi mục "Việc cần xử lý" có số khớp với trang nó dẫn tới.
- [ ] Giáo viên lớp A gọi API không lấy được dữ liệu lớp B.
- [ ] Đi trọn hành trình bằng database kiểm thử: khách chọn khối và môn, làm 3 bài đầu vào, đăng nhập, làm đề miễn phí, sửa câu sai, làm nhiệm vụ, xem lịch học, gửi thách đấu, dùng mã học, được giao bài, giáo viên xem kết quả.
- [ ] Rà lại quyền của mọi hàm và bảng mới từ giai đoạn 01 tới 12, lập một bảng: ai gọi được, trả về gì.
- [ ] Kiểm tra sao lưu theo `docs/BACKUP.md` có gồm các bảng mới.
- [ ] Danh sách việc còn nợ, xếp theo ảnh hưởng tới học sinh.
