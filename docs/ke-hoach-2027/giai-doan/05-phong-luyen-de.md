# 05. Phòng luyện đề toàn màn hình

**Kết quả cần có.** Mở đề là vào không gian thi riêng, toàn màn hình, tập trung, giống cảm giác thi trên máy tính.

## Quyết định về tái sử dụng (đã so sánh, không cần nghiên cứu lại)

Web đã có hai phòng thi `pages/attempt.js` và `pages/reading-attempt.js`: đồng hồ theo máy chủ, tự lưu, chịu mất mạng, bảng câu, đánh dấu, báo lỗi, công thức, hình, bài đọc. **Giữ toàn bộ phần này.**

Mượn bố cục từ `devoloper-1/quanta` (JavaScript thuần, không build; README ghi mã nguồn theo MIT). Chỉ mở hai tệp: `js/views/ExamView.js` và `css/views.css`; tìm theo tên lớp `exam-`, `qmap-`, `flag-btn`. Lấy các ý: dải tiến độ mỏng trên cùng, thanh đầu gọn, vùng câu hỏi ở giữa, chân trang cố định, bảng câu dạng lớp phủ.

Không lấy: `innerHTML`, `Session.js`, `Timer.js`, `CSVParser.js` (chạy ở trình duyệt, trái quy tắc bảo mật của dự án) và thư mục `data/` (giấy phép phi thương mại). Đoạn CSS nào chép nguyên thì ghi nguồn và giấy phép vào tài liệu dự án.

## Việc cần làm

1. **Một component khung phòng thi** cho cả hai kho câu, để không phải sửa hai nơi. Phần hiển thị câu hỏi vẫn do hai trang hiện có vẽ.
2. **Toàn màn hình.** Trình duyệt chỉ cho phép khi người dùng bấm, và sẽ thoát khi chuyển trang. Vì vậy gọi ở nút "Vào phòng thi" nằm **ngay trên trang làm bài**, không gọi ở trang giới thiệu đề. Từ chối, thoát hoặc trình duyệt không hỗ trợ (một số iPhone) thì phòng thi vẫn phủ kín khung nhìn bằng `100dvh` và làm bài bình thường. Có nút bật tắt. Không phạt khi thoát toàn màn hình.
3. **Bố cục máy tính:** đầu trang gồm tên đề, đồng hồ, trạng thái lưu, nút Nộp bài; giữa là câu hỏi; bên phải là bảng câu chia theo Phần I, II, III. Môn có bài đọc thì bài đọc và câu hỏi nằm hai cột, cuộn riêng.
4. **Điện thoại:** một câu mỗi màn, chân trang có Trước, Bảng câu, Tiếp. Bảng câu trượt lên.
5. **Bảng câu** phân biệt bằng cả hình và màu: chưa xem, đang làm, đã làm, còn ý trống, đánh dấu xem lại.
6. **Phím tắt:** mũi tên chuyển câu, A đến D chọn đáp án, F đánh dấu. Tắt khi con trỏ ở ô nhập hoặc hộp thoại. Có bảng hướng dẫn ngắn.
7. **Đồng hồ:** ẩn hiện được, tự hiện lại khi còn 5 phút.
8. **Tùy chọn đọc:** cỡ chữ 3 mức, nhớ trên máy.
9. **Trước khi nộp:** giữ hộp tổng kết hiện có, bấm số câu để quay lại câu trống.
10. Trang danh sách "Luyện đề": thẻ đề ghi số câu, số phút, trạng thái, điểm cao nhất, số lượt còn lại; lọc theo chưa làm, đang dở, đã làm.

## Nghiệm thu

- [ ] Làm trọn một đề ở Toán, Tiếng Anh, Vật lý và một môn mới; điểm giống trước khi đổi giao diện.
- [ ] Tắt mạng giữa chừng rồi bật lại, tải lại trang, mở hai tab: không mất câu trả lời, không thêm lượt.
- [ ] Hết giờ tự nộp như cũ. Đồng hồ không chạy lại từ đầu khi tải lại.
- [ ] Từ chối quyền toàn màn hình vẫn làm bài được; đã thử ở kích thước iPhone.
- [ ] Phản hồi mạng trong lúc làm không chứa đáp án hay lời giải.
- [ ] Phím F không kích hoạt khi đang gõ trả lời ngắn.
