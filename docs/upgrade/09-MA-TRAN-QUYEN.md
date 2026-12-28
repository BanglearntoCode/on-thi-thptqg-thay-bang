# Ma trận quyền của lớp học

Mọi quyền kiểm tra trên máy chủ, giao diện chỉ hiện theo. Kiểm thử: `supabase/tests/classes.test.mjs`, `supabase/tests/acceptance.test.mjs`.

| Việc | Quản trị (đã xác thực hai lớp) | Giáo viên được phân công | Giáo viên ngoài lớp hoặc khác môn | Học sinh |
|---|---|---|---|---|
| Tạo lớp, thêm, chuyển, cho rời lớp | Có | Không | Không | Tự vào bằng mã học |
| Cấp, thu hồi quyền; phân công giáo viên | Có | Không | Không | Không |
| Xem email học sinh | Có | Không | Không | Không |
| Xem báo cáo, bài đã nộp của học sinh trong lớp | Mọi môn | Đúng lớp, đúng môn | Không | Chỉ của mình |
| Xem bài đang làm dở của học sinh | Biết có bài dở, không xem câu trả lời | Như cột trước | Không | Của mình |
| Giao bài, đổi lịch, ngừng giao | Có | Khi quản trị bật "Cho giao bài" ở đúng lớp, đúng môn | Không | Không |
| Duyệt câu hỏi, phát hành đề | Có | Không | Không | Không |
| Bắt đầu bài mới | Làm thử | Không cần | Không | Khi có quyền còn hạn, đủ điều kiện lộ trình, còn lượt |

**Nguồn quyền của học sinh.** Quyền riêng và quyền qua từng lớp là các dòng độc lập, mỗi dòng có hạn riêng. Học được khi còn ít nhất một nguồn còn hiệu lực. Rời lớp chỉ mất nguồn của lớp đó. Kết quả đã làm luôn giữ.

**Đối soát trong kiểm thử.** Học sinh H có Toán riêng, Lý qua lớp A. Chuyển sang lớp B: Toán còn, Lý mất, được thêm quyền của lớp B. Danh mục, lúc bắt đầu bài, danh sách lớp và báo cáo cho cùng kết quả. Giáo viên lớp A không còn thấy H.
