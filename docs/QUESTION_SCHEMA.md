# Định dạng câu hỏi

Định dạng nằm trong `schemas/`, viết theo JSON Schema 2020-12. `npm test` kiểm tra chúng bằng dữ liệu giả.

| Tệp | Nội dung | Được commit dữ liệu? |
|---|---|---|
| `source-document` | Tài liệu nguồn: tên tệp, mã băm, số trang | Có |
| `question` | Phần học sinh thấy khi làm bài | Không |
| `question-group` | Bài đọc, đoạn điền từ, dữ kiện chung | Không |
| `answer-key` | Đáp án | Không |
| `solution` | Lời giải | Không |
| `media` | Hình, đồ thị, bản đồ, công thức cấu tạo, audio | Không |
| `common` | Định nghĩa dùng chung | |

`question` không nhận trường lạ, nên đáp án hay lời giải lọt vào sẽ bị báo lỗi.

## Dạng câu

| `type` | Dùng cho | Trường riêng | Đáp án |
|---|---|---|---|
| `single_choice` | Trắc nghiệm một đáp án | `options`, từ 2 phương án trở lên | `option` |
| `true_false_group` | Đúng sai nhiều ý | `statements` | `statements`: mỗi ý đúng hay sai |
| `short_answer` | Trả lời ngắn | | `accepted`: các cách viết được chấp nhận |
| `numeric` | Câu hỏi số | `answer_input.unit` | `value`, `tolerance` |
| `multiple_choice` | Nhiều đáp án | `options` | `options`: danh sách mã, không kể thứ tự |
| `drag_drop` | Kéo thả | `blanks`, và `options` là các thẻ dùng chung; `answer_input.reuse_options` khi một thẻ dùng được nhiều lần | `blanks`: mã thẻ của từng ô |
| `fill_blank` | Điền khuyết | `blanks`; ô có `options` là chọn, không có là tự điền | `blanks`: theo từng ô |

Đọc hiểu, điền từ vào đoạn văn và câu dùng chung dữ kiện: tạo một `question-group`, mỗi câu con ghi `group_id` và `group_position`.

## Nội dung

`stem`, `content`, `stimulus` là danh sách khối theo thứ tự:

```json
[
  { "kind": "text", "text": "Cho hàm số $y = f(x)$ có bảng giá trị sau." },
  { "kind": "table", "header": ["x", "y"], "rows": [["0", "1"]] },
  { "kind": "formula", "latex": "\\int_0^1 f(x)\\,dx" },
  { "kind": "media", "media_id": "toan-de-mau.h01" }
]
```

Công thức trong dòng viết giữa hai dấu `$`. Hóa học dùng `$\ce{H2SO4}$` (mhchem). Không dùng HTML.

## Mã câu

Dạng `<mã tài liệu>.<số thứ tự>`, ví dụ `toan-de-mau.c012`. Mã sinh từ tài liệu nguồn và vị trí câu nên xử lý lại cùng một PDF cho ra cùng mã. Không đổi sau khi đã import.

## Đáp án

| `status` | Nghĩa | Bắt buộc |
|---|---|---|
| `from_source` | Lấy từ tài liệu | Trang nguồn |
| `teacher_confirmed` | Giáo viên xác nhận | `confirmed_by` |
| `missing` | Nguồn không có đáp án | Không được có `answer` |

## Trạng thái kiểm duyệt

`extracted` → `normalized` → `needs_review` → `approved` hoặc `rejected`. Chỉ `approved` có đáp án khác `missing` mới được đưa vào đề.

## Câu Toán dạng chữ ở bảng `thpt_*`

- `content.format = 'text'`, `content.blocks` là danh sách khối: `{kind:'text', text}`, `{kind:'table', header, rows}`, `{kind:'media', path, width, height, alt}`. Mỗi phương án có `content` cùng dạng.
- Công thức nằm giữa hai dấu `$`. Hình riêng tên `toan/<mã đề>/<mã câu>.h<số>.webp`, để quyền xem ảnh xét theo câu.
- Các trường cũ (`content.img`, `stem`, `text`, `options[].blocks`) vẫn còn; `content.source = 'source_only'` nghĩa là ảnh gốc chỉ để đối chiếu.
- Trong `explanation`, ký tự `<`, `>`, `&` ghi thành `&lt;`, `&gt;`, `&amp;`.
- Kiểm tra lúc nhập: hàm `checkText` trong `tools/import-math.mjs`.
