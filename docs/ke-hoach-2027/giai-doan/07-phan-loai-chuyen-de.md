# 07. Nghiên cứu cấu trúc đề và xếp chuyên đề cho mọi câu

**Kết quả cần có.** Năm môn Hóa học, Lịch sử, Địa lý, Tin học, Công nghệ có cây chuyên đề và dạng bài. Mỗi câu có một chuyên đề chính, một dạng và một độ khó. Sinh học và GDKTPL chỉ kiểm tra lại, sửa chỗ sai. Không đụng Toán, Vật lý, Tiếng Anh.

Đây là việc xử lý dữ liệu, không làm giao diện mới. Quy mô khoảng 4.100 câu của năm môn, gồm cả câu trong đề chưa mở.

## A. Lập cây chuyên đề

1. Nguồn, theo thứ tự tin cậy: Quyết định 764/QĐ-BGDĐT; chương trình môn học 2018; đề thi chính thức 2025 và 2026; đề tham khảo Bộ công bố cho kỳ thi từ 2025. Tối đa 3 nguồn mỗi môn, ghi link vào tài liệu.
2. Bộ không công bố đề tham khảo riêng cho năm 2026, và quy chế thi 2027 chưa ban hành chính thức tính tới 29/12/2026. Kiểm tra lại lúc làm. Chưa có văn bản mới thì ghi "tham chiếu tạm thời" như Q86.
3. Mỗi môn 6 đến 12 chuyên đề, mỗi chuyên đề 3 đến 8 dạng. **Dạng** là việc học sinh phải làm, không phải tên bài học. Ví dụ Địa lý: "nhận xét biểu đồ", "tính từ bảng số liệu"; Lịch sử: "đọc đoạn tư liệu rồi xét đúng sai".
4. Tin học và Công nghệ: gắn thêm phần chung hoặc định hướng (Khoa học máy tính, Tin học ứng dụng; Công nghiệp, Nông nghiệp).
5. Dùng cấu trúc sẵn có: `public.topics` (chuyên đề là cha, dạng là con), `private.question_topics` (`is_primary`), `course_topics`, độ khó 1 đến 4. Mã môn kèm trong mã chuyên đề, theo cách của Vật lý ở `tools/physics-topics.mjs`. Không tạo hệ phân loại thứ hai.
6. Ghi cây vào `docs/CHUYEN-DE-2027.md`, mỗi môn một bảng gọn.

## B. Xếp câu, tiết kiệm token

1. Xuất câu ra tệp tạm ngoài Git, mỗi dòng: mã, dạng thức, tối đa 200 ký tự đầu của đề. **Không** kèm đáp án, lời giải, ảnh.
2. Câu trùng nhau hoặc cùng cụm dữ kiện: phân loại một lần, áp dụng cho cả cụm.
3. Dùng từ khóa đặc trưng xếp trước các câu rõ ràng, ghi lại quy tắc nào đã xếp.
4. Câu còn lại đọc theo lô 80 đến 100 câu. Kết quả chỉ gồm `mã,dạng,độ_khó,độ_chắc` (`cao`, `vua`, `thap`). Không viết giải thích từng câu.
5. Chỉ câu `thap` mới đọc thêm phương án, lời giải hoặc hình. Vẫn không chắc thì giữ ở "Chưa phân loại", không ép.
6. Lưu kết quả sau từng lô để bị ngắt vẫn làm tiếp được. Làm lần lượt từng môn cho tới hết. Được dùng tác tử phụ mức nhẹ, mỗi tác tử một môn.

## C. Kiểm tra và nhập

1. Mỗi môn lấy ngẫu nhiên 5% số câu, ít nhất 40 câu, đọc lại đủ nội dung mà không xem nhãn cũ. Khớp chuyên đề dưới 90% thì tìm nguyên nhân và xếp lại nhóm sai.
2. Công cụ nhập mặc định chạy thử, báo thêm, đổi, bỏ. Có mã đợt và hoàn tác theo từng môn. Chạy lại không tạo trùng.
3. Chỉ đổi phân loại. Không đổi nội dung câu, đáp án, trạng thái duyệt, trạng thái phát hành hay bài đã làm.
4. Câu trong đề `admin_only` hoặc nháp vẫn được phân loại nhưng không lọt vào mục luyện của học sinh.
5. Mục "Luyện theo chuyên đề" tự hiện khi chuyên đề có từ 10 câu đã mở. Ít hơn thì ghi "Đang bổ sung".

## Báo cáo riêng của giai đoạn này

Mỗi môn: số chuyên đề, số dạng, tỷ lệ câu đã xếp, tỷ lệ khớp khi kiểm tra lại, và 20 câu mẫu để thầy đọc.

## Nghiệm thu

- [ ] Từ 95% câu của mỗi môn có chuyên đề; phần còn lại có danh sách và lý do.
- [ ] Mỗi câu đúng một chuyên đề chính. Không chuyên đề nào trỏ sang môn khác.
- [ ] Thống kê, sổ câu sai và gợi ý ôn của năm môn hiện đúng tên chuyên đề.
- [ ] Đếm đề, câu, đáp án trước và sau khi nhập bằng nhau. Hoàn tác từng môn đã thử trên database kiểm thử.
