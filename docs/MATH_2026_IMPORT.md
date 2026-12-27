# Nhập hai khóa Toán 2026

Nguồn `NK26`: "Tài liệu ôn thi tốt nghiệp THPT 2026 môn Toán", 725 trang. Gói, PDF và ảnh không nằm trong Git. Định dạng gói ở [CONTENT_FORMAT.md](CONTENT_FORMAT.md).

## Ánh xạ

| Gói | Database |
|---|---|
| `courses` | `public.courses`, `kind` là `topic` hoặc `exam` |
| `modules` | `public.course_modules`; khóa chuyên đề tạo thêm `public.topics` để tính tiến độ |
| `lessons` | `public.lessons`, nội dung ở `private.lesson_contents` |
| `exercises`, `sections` | `public.exams`, `public.exam_sections`; thang điểm lưu theo từng phần |
| `questions` | `private.questions`, `question_versions`, `question_parts`, `question_sources` |
| `status = draft` | `normalized` (chờ duyệt) |
| `status = blocked` | `needs_review` (bị chặn) |
| `answer_keys` | `private.answer_proposals`. **Không** vào `answer_keys`, nên không dùng để chấm học sinh |
| `review_issues` | `private.review_issues` |
| Ảnh cắt | Bucket riêng tư `question-media`, tên theo mã nguồn và SHA-256 của PDF |

`lms_ingest` (schema tạm trong gói) đã thử chạy trên máy nhưng không dùng: công cụ đọc thẳng SQLite, nên database thật không giữ hai bản.

## Các bước

```bash
python validate.py                      # trong thư mục gói
python render_assets.py                 # cắt 4.644 ảnh từ PDF
npm run import -- --package <gói> --media <ảnh>           # chạy thử, không ghi
npm run import -- --package <gói> --media <ảnh> --apply   # ghi thật
```

`.env` cần `SUPABASE_PROJECT_REF`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`. Công cụ dừng khi địa chỉ không khớp project ref. Lỗi giữa chừng thì chạy lại đúng lệnh cũ: phần đã có được bỏ qua, ảnh được đọc lại để so mã băm.

## Đối chiếu

Kết quả ngày 27/12/2026 trên Supabase chạy trên máy. Công cụ đếm lại từ database sau khi ghi.

| Loại | Gói | Database |
|---|---:|---:|
| Khóa học | 2 | 2 |
| Chuyên đề và nhóm đề | 15 | 15 |
| Bài lý thuyết | 41 | 41 |
| Bài luyện và đề | 160 (36 + 124) | 160 |
| Phần trong bài | 408 | 408 |
| Câu hỏi | 3.916 (1.187 + 2.729) | 3.916 |
| Trắc nghiệm, đúng sai, trả lời ngắn | 2.183, 664, 1.069 | 2.183, 664, 1.069 |
| Câu đưa vào bài | 3.915 | 3.915 |
| Đáp án nháp | 55 | 55 |
| Cờ kiểm tra | 957 | 957 |
| Ảnh | 4.644, trong đó 292 trùng hệt | 4.352 tệp, đều khớp mã băm |
| Câu bị chặn | 2 | 2 |
| Câu, đáp án đã duyệt | 0 | 0 |

Chạy lại lần hai: mọi dòng đều "bỏ qua". Dữ liệu chiếm khoảng 61 MB database và 127 MB ảnh.

## Trường hợp đặc biệt

- `NK26-TT01-017` bị chặn: nguồn có điều kiện sai. Đề 01 chỉ mở được khi câu này được sửa và duyệt.
- `NK26-TT75-023` là bản trùng của câu 22, giữ để đối chiếu nguồn, không đưa vào bài.
- Chuyên đề 5 chỉ có lý thuyết trong nguồn, nên không có tab luyện tập.
- 55 đáp án nháp nằm ở chuyên đề Lượng giác (34 câu) và Đề 01 (21 câu).

## Supabase thật

Nhập ngày 27/12/2026 vào `xjiaogrnzhjfssmfkdhj`: chạy thử không có xung đột, nhập thật khớp toàn bộ bảng đối chiếu trên, 4.352 ảnh đều được đọc lại và so mã băm. Khóa secret không đưa ra ngoài Supabase: lần đầu nhập qua Edge Function tạm `nhap-lieu` dùng mã một lần, sau đó đã đóng. Các lần sau dùng `npm run import` với khóa trong `.env`.
