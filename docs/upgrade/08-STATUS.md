# 08. Sổ câu sai

Cập nhật: 28/12/2026. SHA: commit chứa tệp này. Trạng thái: xong mã và kiểm thử, migration đã áp dụng trên hệ thống thật.

## Đã có và đã thay

Trước đây có hai chỗ luyện câu sai tách rời (góc học tập và tab "Câu sai" của Toán, Anh), không nhớ đã khắc phục hay chưa. Giờ có một trang `so-cau-sai.html` dùng cho mọi môn. Tab cũ dẫn về cùng dữ liệu, không giữ hai cách tính.

## Quy tắc

Sổ không có bảng trạng thái riêng, mọi thứ suy ra từ bài đã nộp (`private.stat_answers`), nên không ghi đè lịch sử.

| Tình huống | Trạng thái |
|---|---|
| Lần trả lời cuối sai | Sai |
| Lần cuối đúng một phần | Đúng một phần |
| Sai rồi làm đúng | Đã khắc phục |
| Bỏ trống, chưa từng trả lời | Bỏ trống |
| Đúng rồi bỏ trống | Không đổi, vẫn đúng |
| Khắc phục rồi sai lại | Sai |
| Cùng câu ở hai đề | Một mục, đủ các lần gặp |
| Câu đã sửa nội dung | Bản cũ và bản mới là hai mục; bản mới làm đúng thì bản cũ coi là đã khắc phục |
| Câu đã thu hồi | Vẫn xem lại được, không đưa vào bộ luyện |
| Ghim | Độc lập với đúng sai |

Bộ luyện chọn câu theo thứ tự: chưa khắc phục trước, dạng yếu trước (từ 10 câu trả lời, dưới 70% điểm), lâu chưa ôn trước. Lý do chọn từng câu lưu ở `private.practice_picks`. Bộ đang làm dở được mở lại. Mỗi bộ vẫn tính một lượt trong 15 lượt của chuyên đề. Bài điền ô trống Tiếng Anh lấy trọn cả đoạn.

## Bằng chứng

| Kiểm tra | Kết quả |
|---|---|
| `npm run check` | Đạt |
| `npm test` | 267/267, có 10 ca mới ở `notebook.test.mjs` |
| Giao diện học sinh, đọc, luyện, đề ảnh, trang chung, học liệu | 12, 8, 4, 7, 9, 3, 4: đạt hết |
| `tests/ui/learning.test.mjs` trên Supabase Local cài lại từ đầu | 18/18 |
| Tải: 180 bộ đã nộp, khoảng 3.960 câu trả lời | 0,8 giây trên database tạm |
| Hệ thống thật, giao dịch thử rồi hủy | Vật lý và Toán: làm đề, sổ có câu, tạo được bộ luyện; không để lại tài khoản thử |

## Hoàn tác

Đảo ngược commit cho giao diện. Database: `drop function` bốn hàm công khai `notebook`, `start_notebook_practice`, `pin_question`, `pinned_positions`. Hai bảng mới chỉ giữ dấu ghim và lý do chọn câu, không ảnh hưởng bài làm và điểm.

Bước kế: 09 Lớp học, giao bài.
