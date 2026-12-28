# 07. Thống kê năng lực và tiến độ

Cập nhật: 28/12/2026. SHA: commit chứa tệp này. Trạng thái: xong mã và kiểm thử.

## Đã có và đã thay

`my_learning`, `my_skills`, `thpt_history`, `thpt_skill_stats` tính theo bốn cách khác nhau, thiếu bộ lọc và không phân biệt lần đầu với làm lại. Giờ mọi số trên góc học tập và tab "Điểm mạnh, điểm yếu" lấy từ một hàm. `my_skills` giữ ở trang luyện Vật lý vì tính theo từng ý đúng sai, có ghi rõ. Định nghĩa: [../STATISTICS.md](../STATISTICS.md).

Thêm: tổng quan từng môn, điểm trung bình, lần đầu và lần gần nhất, tiến độ chuyên đề, theo hình thức, theo dạng, theo ngày, gợi ý ôn có lý do và liên kết đúng quyền, lịch sử phân trang, bộ lọc giữ trên địa chỉ. `class_stats` cho giáo viên đúng lớp và đúng môn, giao diện làm ở nhiệm vụ 09.

## Đối soát

| Tình huống | Tính tay | Hàm SQL | Giao diện |
|---|---|---|---|
| 8, 6, một bài chờ | Trung bình 7 trên 2 lượt | 7, 2 đã chấm, 1 chờ | |
| Nộp lại cùng lượt | Vẫn 3 lượt | 3 | |
| Một câu ở hai đề, sai rồi đúng | 2 lần, 1 câu, lần đầu 0, gần nhất đúng | Khớp | |
| Đúng sai đúng 3 ý | 0,5 điểm, không tính câu đúng | Khớp | |
| Nộp 23:59 và 00:01 giờ Việt Nam | Hai ngày khác nhau | Khớp | |
| Chuyên đề chỉ có bài dở | Chưa hoàn thành | `doing` | |
| Đề đã cất | Lịch sử còn nguyên | Khớp | |
| Chưa làm bài | Chưa có dữ liệu | 0, trống | "Chưa có dữ liệu" |
| Học sinh và giáo viên cùng khoảng ngày | Bằng nhau | Khớp cả 3 học sinh | |
| Số câu, trung bình, số lượt trên trang | Bằng hàm SQL | | Khớp |

Test: `supabase/tests/study-stats.test.mjs` (10), `tests/unit/stats-service.test.mjs` (4), `tests/ui/student.test.mjs`, `tests/ui/learning.test.mjs` trên Supabase Local.

## Đưa lên, hoàn tác

Migration `20261228180000_study_stats.sql` chỉ thêm hàm. Áp dụng trước khi gộp PR. Hoàn tác: đảo ngược commit rồi `drop function` ba hàm công khai `study_stats`, `study_history`, `class_stats`.

Bước kế: prompt bổ sung, kiểm duyệt và phát hành Toán, Vật lý.
