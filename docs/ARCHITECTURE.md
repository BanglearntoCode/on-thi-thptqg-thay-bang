# Kiến trúc


## 1. Tổng thể

```
Trình duyệt (học sinh, giáo viên, quản trị)
  |-- Hosting tĩnh        chỉ thư mục public/
  |-- Supabase
        |-- Auth          Google OAuth, xác thực hai lớp cho quản trị
        |-- PostgreSQL    RLS; ngân hàng câu hỏi ở schema private
        |-- Hàm SQL      bắt đầu bài, lưu, nộp, chấm, duyệt, import
        |-- Storage       bucket riêng tư, đường dẫn có chữ ký và hết hạn

Máy của người quản lý học liệu
  content/ -> tools/ -> (dry-run) -> Supabase
```

Nguyên tắc:

1. Máy chủ quyết định quyền, điểm và giờ. Giao diện chỉ hiển thị.
2. Đáp án nằm riêng từ đầu, không bao giờ đi cùng câu hỏi.
3. Nội dung tách khỏi giao diện: thêm môn, chương, đề bằng dữ liệu.
4. Mỗi thứ có một nguồn: một danh mục môn, một bộ chấm, một bản của mỗi câu hỏi.

## 2. Giao diện

```
pages/         ghép trang, xử lý sự kiện
  components/  vẽ DOM, không tự lấy dữ liệu (trừ header, footer). app-shell.js là khung của Quản trị, Giáo viên, Góc học tập
  services/    quy tắc: môn nào hiện, nhãn trạng thái, đường dẫn
    repositories/  nơi duy nhất lấy dữ liệu và gọi Supabase
      config/      cấu hình tĩnh
```

Địa chỉ Supabase ở `config/runtime.js` và CSP, ghi bằng `npm run configure`. Chưa cấu hình thì trang chủ và trang môn vẫn chạy, các trang học báo đang chuẩn bị. Mỗi loại trang là một template dùng cho mọi môn: `khoa-hoc`, `chuyen-de`, `ly-thuyet`, `lam-bai`, `ket-qua`, `hoc-tap`.

Trạng thái môn: `coming_soon` (hiện, chưa học được), `active` (đang mở), `hidden` (ẩn khỏi mọi nơi, kể cả khi gõ thẳng địa chỉ).

## 3. Mô hình nội dung

```
Năm học
Môn -> Khóa học -> Chương -> Chuyên đề (cây nhiều cấp)
                               |
Tài liệu nguồn -> Câu hỏi -> Phiên bản câu hỏi -> Đáp án, Lời giải, Media
                                   |
                 Đề cố định, Đề theo ma trận, Luyện tập, Bài tập giao
```

- Câu hỏi thuộc môn và gắn nhiều chuyên đề. Khóa học chỉ sắp xếp chuyên đề, không sở hữu câu hỏi.
- Đề cố định lưu danh sách phiên bản câu. Đề sinh tự động lưu ma trận (chuyên đề, dạng, mức độ, số câu); mỗi lượt thi ghi lại các câu đã bốc.
- Luyện tập, thi thử và bài tập cùng dùng một cơ chế "lượt làm bài", khác nhau ở giới hạn giờ, số lần làm và lúc mở đáp án.

## 4. Luồng làm bài

1. `start_attempt`: kiểm tra quyền, chốt danh sách câu, ghi `started_at` và `expires_at` theo giờ máy chủ, trả câu hỏi không kèm đáp án.
2. `save_response`: lưu từng câu, kèm số lần sửa để hai thiết bị không ghi đè nhau. Quá `expires_at` thì từ chối. Mất mạng thì trình duyệt giữ câu chưa gửi và tự gửi lại.
3. `submit_attempt`: chấm, lưu trong một giao dịch. Nộp lại nhận kết quả cũ.
4. Lượt hết giờ mà chưa nộp được chốt bằng các câu đã lưu khi có người mở lại.
5. Lời giải chỉ trả về khi chính sách của bài cho phép: sau khi nộp, sau hạn, hoặc khi giáo viên mở. Lượt nộp trống không mở lời giải.

Đồng hồ trên màn hình chỉ để xem, tính từ `expires_at` và chênh lệch giờ với máy chủ.

## 5. Chấm điểm

| Dạng | Cách chấm |
|---|---|
| Một đáp án | So mã phương án |
| Đúng sai nhiều ý | Đếm số ý đúng, tra thang điểm của phần. Đề tốt nghiệp: 1, 2, 3, 4 ý đúng được 0,1; 0,25; 0,5; 1 điểm |
| Trả lời ngắn | Chuẩn hóa khoảng trắng, chữ hoa, dấu thập phân; so với danh sách chấp nhận |
| Câu hỏi số | So giá trị trong sai số cho phép |
| Điền khuyết | Chấm từng ô |

Ở ngân hàng chung, đề có câu thiếu đáp án (`missing`) không phát hành được. Ở bộ `thpt_*`, câu thiếu đáp án vẫn làm được và bài chờ điểm (Q44).

## 6. Kế thừa từ website tiếng Anh

Dựa trên `KIEN_TRUC.md` và `README.md` của website cũ (bản ngày 27/12/2026).

| Giữ lại | Làm khác |
|---|---|
| Máy chủ quyết định quyền và điểm | Bỏ biến toàn cục và việc thay `fetch`, dùng ES Modules có lớp |
| Schema `public`, `private`, `app` | Đáp án là bảng riêng, thay cho bản `body_locked` đã lọc |
| Đề, giờ thi do máy chủ giữ, chấm theo phiên bản lúc bắt đầu (khóa vào 10) | Áp dụng cho mọi môn, không riêng một khóa |
| `client_id` chống nộp trùng | Bài đang làm lưu trên máy chủ, trình duyệt chỉ giữ tạm khi mất mạng |
| Mã kích hoạt chỉ lưu dấu băm, dùng một lần | Cho phép nhiều quản trị viên, thay vì chỉ một |
| Quyền học theo lớp hoặc học sinh, có hạn | Giao bài có giờ thì tự chốt khi hết giờ, không chỉ đánh dấu nộp muộn |
| Migration có phiên bản, dry-run, audit log | Câu hỏi là từng dòng dữ liệu, không phải tệp đề lớn; mở một đề không lộ đề khác |
| Kiểm tra tĩnh bằng `npm run check` | Đề không nằm trong kho mã hay hosting |

Không mang sang: Google Sheets, Apps Script, Service Worker, IndexedDB, chấm nháp bằng AI. Xem xét lại khi có nhu cầu thật.

Google chặn đăng nhập trong trình duyệt của Zalo và Facebook. Trang đăng nhập cần nhận ra trường hợp này và hướng dẫn mở bằng Chrome hoặc Safari.
