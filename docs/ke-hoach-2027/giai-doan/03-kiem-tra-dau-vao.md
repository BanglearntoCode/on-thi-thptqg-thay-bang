# 03. Kiểm tra đầu vào: chọn khối, chọn môn, làm 3 bài 12 câu

**Kết quả cần có.** Người mới vào web gặp một hộp lớn, chọn khối và môn thi, làm bài Toán cùng hai môn đã chọn, rồi biết nên bắt đầu học từ đâu.

## Đã có sẵn, dùng lại

- `private.trial_sets` (mỗi môn một bộ câu), `private.trial_problems`, `trial_home`, `trial_content`, `trial_submit`, `trial_guard`: khách đọc và nộp bài thử, máy chủ chấm.
- `lam-thu.html`, `pages/trial.js`, `services/trial-service.js`: trang làm bài, lưu nháp trên máy.
- `private.free_exams`: một đề miễn phí mỗi môn. Toán, Vật lý, Tiếng Anh đã có bộ câu thử và đề miễn phí.

## A. Mười môn đều có 12 câu: câu đã soạn sẵn, chỉ việc nhập

Tệp `cau-dau-vao/96-cau.json` có 8 bộ, mỗi bộ 12 câu: Hóa, Sinh, Sử, Địa, GDKTPL, Tin, Công nghệ định hướng Công nghiệp, Công nghệ định hướng Nông nghiệp. Toán, Vật lý, Tiếng Anh giữ bộ đang có trong `private.trial_sets`.

**Tệp này chứa đáp án. Không commit, không chép vào `docs/` hay `public/`.** Chỉ đọc bộ đầu để hiểu khuôn dạng, phần còn lại để công cụ nhập xử lý. Không soạn thêm, không viết lại câu. Tệp nằm ở thư mục đã giải nén ngoài kho mã; mất tệp thì ghi "cần gửi lại zip" vào "Việc chờ thầy" và làm các phần còn lại.

Mỗi câu có `ma`, `dang`, `do_kho` (1 đến 4), `chuyen_de`, `de`, `phuong_an` hoặc `y`, `dap_an`, `loi_giai`. Nội dung là chữ thuần, dùng ký tự Unicode cho chỉ số (CH₃, √3), không có LaTeX hay hình. Câu Tin học có thẻ HTML như `<a>` là **chữ cần hiện ra**, không phải mã.

1. Viết công cụ nhập vào ngân hàng chung, mặc định chạy thử, chạy lại không tạo trùng, có mã đợt và hoàn tác. Nguồn ghi "Câu AI soạn cho bài kiểm tra đầu vào", ghi chú duyệt "Duyệt theo quyết định của thầy ngày 29/12/2026, chưa có người đọc lại".
2. **Bẫy cần tránh:** `private.trial_problems` đang yêu cầu câu phải nằm trong một đề đang mở. 96 câu này không thuộc đề nào. Thêm một loại nguồn "đầu vào" được chấp nhận, thay vì tạo đề giả làm học sinh thấy thừa một đề. Các điều kiện còn lại (đã duyệt, có đáp án, có lời giải, không cờ, không lỗi) giữ nguyên.
3. Những câu này không vào kho luyện theo chuyên đề, đề tự tạo hay số liệu "đề đang mở" của môn.
4. `trial_sets` hiện mỗi môn một dòng: thêm cột định hướng để Công nghệ có hai bộ. Tin học dùng một bộ chung cho cả hai định hướng.
5. Trả thêm điểm từng câu, độ khó, dạng thức cho hàm nhận xét, chỉ sau khi nộp. Chuyên đề: tạo trong `public.topics` đúng tên ghi ở tệp, giai đoạn 07 sẽ dùng lại.
6. Màn hình quản trị để xem, sửa và đổi 12 câu của từng môn.
7. Mỗi môn có **một đề miễn phí** để đi tiếp: thêm 7 môn vào `private.free_exams`, chọn đề đang mở có lời giải tốt nhất. Công nghệ mỗi định hướng một đề nếu có. Môn không có đề đạt thì ghi vào "Việc chờ thầy" và đi tiếp.

## B. Hộp chọn khối và môn

1. **Khi nào hiện.** Khách vào Trang chủ lần đầu, và người đã đăng nhập mà chưa chọn môn. Không hiện khi vào từ link đề, link thách đấu, trang quản trị hoặc giáo viên. Bấm "Để sau" thì không tự hiện lại trong 7 ngày; Trang chủ giữ một dải "Kiểm tra đầu vào" để mở lại.
2. **Hình thức.** Hộp thoại lớn ở giữa trên máy tính, phủ kín màn trên điện thoại. Dùng `dialog`, đóng được bằng phím Esc và nút.

```
Em thi khối nào?
[A00 Toán, Lý, Hóa] [A01 Toán, Lý, Anh] [B00 Toán, Hóa, Sinh]
[C00 Văn, Sử, Địa]  [D01 Văn, Toán, Anh] [D07 Toán, Hóa, Anh]
[Khối khác]         [Chưa chọn khối]

Bốn môn thi của em
Toán (bắt buộc)   Ngữ văn (bắt buộc)   [ Vật lý ▾ ]   [ Hóa học ▾ ]

[ Bắt đầu kiểm tra: 3 môn, 36 câu, khoảng 45 phút ]       Để sau
```

3. Chọn khối thì **tự điền môn tự chọn**. Khối chỉ cần một môn ngoài Toán và Ngữ văn (như D01) thì để học sinh chọn môn còn lại. Học sinh đổi được môn; môn không còn khớp khối thì báo nhẹ, không chặn.
4. Danh sách khối lấy từ `du-lieu/khoi-thi.json` (69 khối, chia nhóm sẵn, `tu_chon` là môn cần điền). Màn đầu hiện 6 khối phổ biến kèm đủ tên môn; "Khối khác" mở danh sách theo nhóm A, B, C, D, X và ô tìm theo mã hoặc tên môn. Mã môn `ngu-van` không có trên web, chỉ dùng để hiện tên. Không ghi khối nào vào được trường nào.
5. Toán và Ngữ văn bắt buộc, chọn đúng 2 môn khác nhau trong số còn lại. Quy tắc môn thi đặt ở cấu hình, có năm áp dụng, để đổi khi quy chế 2027 ban hành.
6. Chọn Tin học hoặc Công nghệ thì hỏi thêm định hướng; khối đã ghi rõ định hướng Công nghệ thì điền luôn.
7. **Web tạm thời chưa làm môn Ngữ văn.** Chỉ hiện tên trong bốn môn thi ở hộp này, không có bài đầu vào, không có thẻ môn, không thêm vào `subjects.js`.

## C. Làm bài

1. Thứ tự: **Toán trước**, rồi hai môn đã chọn. Đầu trang có "Môn 1/3". Không cần đăng nhập.
2. Nộp xong mỗi môn thì thấy ngay điểm và nhận xét của môn đó, rồi nút "Làm tiếp môn Vật lý". Được nghỉ giữa chừng: quay lại thì tiếp đúng môn đang dở.
3. Dừng ở bất kỳ môn nào vẫn có kết quả của các môn đã làm. Không ép làm hết.
4. **Trang tổng kết** sau môn cuối: mỗi môn một thẻ gồm số câu đúng, tiêu đề nhận xét, phần cần học trước. Trên cùng là một câu: "Nên bắt đầu từ môn X, phần Y". Chọn môn có tỷ lệ điểm thấp nhất; bằng nhau thì theo thứ tự môn đã chọn. Lời giải mở theo từng môn.
5. Nút chính: khách thấy "Đăng nhập để lưu kết quả"; người đã đăng nhập thấy "Làm đề miễn phí môn X".

## D. Giữ kết quả sau khi đăng nhập

1. Trước khi đăng nhập, lựa chọn môn và câu trả lời chỉ nằm trên máy. Thông báo ngắn ở trang Quyền riêng tư.
2. Đăng nhập xong thì gửi lại **câu trả lời**, máy chủ chấm lại rồi lưu. Không nhận điểm do trình duyệt gửi. Gửi hai lần không tạo hai kết quả.
3. Lưu riêng, là "kết quả đầu vào": không tính vào 15 lượt, không tính điểm trung bình đề, không tính streak. Dùng làm phần cần ôn ban đầu cho tới khi có đủ dữ liệu theo `docs/STATISTICS.md`.
4. Mỗi môn giữ kết quả đầu tiên làm mốc và kết quả mới nhất. Làm lại được sau 14 ngày.
5. Lựa chọn khối, môn, định hướng lưu theo tài khoản. Tài khoản đã có lựa chọn thì không bị lựa chọn trên máy ghi đè.
6. Bước ngắn sau đăng nhập lần đầu: điểm mục tiêu từng môn và số phút học mỗi ngày, bỏ qua được.

## Nghiệm thu

- [ ] Chọn thử mọi khối trong danh sách: môn tự chọn được điền đúng.
- [ ] Khách mới, màn 360px: mở web, chọn A00, làm xong Toán, Lý, Hóa, thấy tổng kết, đăng nhập, kết quả còn nguyên.
- [ ] Đủ 10 môn mở được bài 12 câu; quản trị đổi một câu thì khách thấy bộ mới.
- [ ] Gọi thẳng API: không đọc được đáp án trước khi nộp, không đọc được câu ngoài bộ, không tự gửi điểm vào tài khoản được.
- [ ] Không lưu được 1, 3 môn tự chọn hoặc hai môn trùng nhau, kể cả gọi thẳng API.
- [ ] Đóng trình duyệt giữa môn 2, mở lại tiếp đúng chỗ. "Để sau" không hiện lại trong 7 ngày.
- [ ] Cả lớp 45 em dùng chung mạng làm đủ 3 môn không bị `trial_guard` chặn (hiện 400 lần gọi mỗi 10 phút cho một mạng, tính lại và nâng nếu cần).
- [ ] Đủ 96 câu, nhập lại lần hai không thêm câu nào. Làm thử mỗi bộ bằng đúng `dap_an` trong tệp thì được 12/12.
- [ ] Tệp câu hỏi không có trong Git. Báo cáo kèm danh sách đề miễn phí của 10 môn.
