# Thiết kế database

**Chưa có migration nào.** Đây là thiết kế để viết migration ở giai đoạn 1. Khi viết xong, migration là nguồn đúng và tài liệu này được cập nhật theo.

## 1. Schema

| Schema | Chứa | Ai truy cập |
|---|---|---|
| `public` | Tài khoản, lớp, danh mục, đề (không có câu hỏi), kết quả | Trình duyệt qua RLS, chủ yếu chỉ đọc |
| `private` | Ngân hàng câu hỏi, đáp án, lời giải, nguồn, import, mã kích hoạt | Chỉ Edge Function và hàm máy chủ; không mở qua API |
| `app` | Hàm kiểm tra quyền dùng trong RLS | Không mở qua API |

## 2. Bảng

Mọi bảng có `id uuid`, `created_at`, `updated_at` trừ khi ghi khác.

### Tài khoản và lớp (`public`)

| Bảng | Cột chính |
|---|---|
| `profiles` | `user_id` (khóa chính, trỏ `auth.users`), `full_name`, `status` |
| `user_roles` | `user_id`, `role` (`student`, `teacher`, `admin`), duy nhất theo cặp |
| `academic_years` | `code` (`2026-2027`), `starts_on`, `ends_on` |
| `classes` | `academic_year_id`, `name`, `status` |
| `class_teachers` | `class_id`, `teacher_id`, `subject_id`, `can_grade`, `can_assign` |
| `class_students` | `class_id`, `student_id`, `joined_at`, `left_at` |
| `access_rules` | Đối tượng (lớp hoặc học sinh), phạm vi (môn, khóa, chuyên đề, đề), `starts_at`, `expires_at` |

### Danh mục (`public`)

| Bảng | Cột chính |
|---|---|
| `subjects` | `code` duy nhất, `name`, `status`, `position`. Sinh từ `config/subjects.js` |
| `courses` | `subject_id`, `academic_year_id`, `code`, `title`, `status` |
| `topics` | `subject_id`, `parent_id` (cây chương và chuyên đề), `code`, `title`, `grade`, `position` |
| `course_topics` | `course_id`, `topic_id`, `position` |

### Ngân hàng câu hỏi (`private`)

| Bảng | Cột chính |
|---|---|
| `source_documents` | `external_id`, `subject_id`, `sha256` duy nhất, `file_name`, `page_count`, `storage_path`, `rights_note` |
| `question_groups` | `external_id` duy nhất, `subject_id`, `kind`, `instruction`, `stimulus` (jsonb), nguồn và trang |
| `questions` | `external_id` duy nhất, `subject_id`, `type`, `group_id`, `group_position`, `review_status`, `current_version_id` |
| `question_versions` | `question_id`, `version`, `stem` (jsonb), `answer_input`, `content_hash`. Không sửa sau khi xuất bản |
| `question_parts` | `question_version_id`, `kind` (`option`, `statement`, `blank`), `key`, `parent_key`, `content`, `position` |
| `answer_keys` | `question_version_id` duy nhất, `status`, `answer` (jsonb), nguồn, `confirmed_by` |
| `solutions` | `question_version_id`, `origin`, `content`, nguồn |
| `question_sources` | `question_id`, `source_document_id`, `page_start`, `page_end`, `label`, `bbox`. Một câu có thể xuất hiện ở nhiều tài liệu |
| `question_topics` | `question_id`, `topic_id`, `is_primary` |
| `media_assets` | `external_id`, `sha256` duy nhất, `storage_path`, `kind`, `alt_text`, nguồn |
| `question_media` | `question_version_id`, `media_id` |
| `duplicate_candidates` | `question_id`, `other_question_id`, `score`, `decision` |
| `review_events` | `question_id`, `from_status`, `to_status`, `actor_id`, `note` |
| `import_batches`, `import_items` | Lô import, chế độ dry-run hay thật, kết quả từng câu |
| `activation_codes` | `code_hash` (SHA-256), `class_id`, `expires_at`, `used_by`, `used_at` |

### Đề và bài làm

| Bảng | Schema | Cột chính |
|---|---|---|
| `exams` | `public` | `subject_id`, `mode` (`fixed`, `generated`), `title`, `duration_seconds`, `max_attempts`, `answer_policy`, `status` |
| `exam_sections` | `public` | `exam_id`, `position`, `title`, `question_type`, `scoring` (jsonb: điểm mỗi câu, thang điểm theo số ý) |
| `exam_items` | `private` | `exam_section_id`, `question_version_id`, `position`. Đề cố định |
| `exam_blueprints` | `private` | `exam_section_id`, `topic_id`, `type`, `level`, `count`. Đề sinh tự động |
| `assignments`, `assignment_targets` | `public` | Bài giao, hạn nộp, lớp hoặc học sinh nhận |
| `attempts` | `public` | `student_id`, `exam_id` hoặc bộ luyện tập, `assignment_id`, `client_id`, `started_at`, `expires_at`, `submitted_at`, `status`, `score` |
| `attempt_items` | `private` | `attempt_id`, `question_version_id`, `position`, thứ tự phương án đã trộn |
| `responses` | `public` | `attempt_item_id`, `student_id`, `answer` (jsonb), `is_correct`, `points`. Điểm chỉ hiện sau khi nộp |

### Theo dõi và vận hành (`public`)

| Bảng | Cột chính |
|---|---|
| `mistakes` | `student_id`, `question_id`, `wrong_count`, `last_wrong_at`, `mastered_at` |
| `topic_progress` | `student_id`, `topic_id`, `answered`, `correct`, `last_activity_at` |
| `notifications` | `user_id`, `kind`, `payload`, `read_at` |
| `audit_logs` | `actor_id`, `action`, `target_type`, `target_id`, `changes`, `created_at`. Chỉ thêm, không sửa hay xóa |

## 3. Chỉ mục quan trọng

- `question_topics (topic_id, question_id)` và `questions (subject_id, type, review_status)` để lọc và bốc câu.
- `question_versions (content_hash)` để tìm trùng chính xác; `pg_trgm` trên văn bản đã chuẩn hóa để tìm gần trùng.
- `attempts (student_id, created_at desc)`, và chỉ mục một phần `attempts (expires_at) where status = 'in_progress'` để chốt bài hết giờ.
- Duy nhất `attempts (student_id, client_id)` để chống nộp trùng.
- Chỉ mục cho mọi cột xuất hiện trong điều kiện RLS.

## 4. RLS

| Dữ liệu | Học sinh | Giáo viên | Quản trị |
|---|---|---|---|
| Hồ sơ | Của mình | Học sinh lớp mình | Tất cả |
| Lớp | Lớp đang học | Lớp được phân công | Tất cả |
| Danh mục | Môn và khóa đang mở | Tất cả | Tất cả |
| Bài làm, kết quả | Của mình | Lớp và môn được phân công | Tất cả |
| Ngân hàng câu hỏi | Chỉ câu trong lượt làm, qua hàm | Xem qua hàm, theo quyền | Qua hàm |
| Audit log | Không | Không | Đọc |

Quy tắc viết:

- Bật RLS ngay trong migration tạo bảng. Không có policy nghĩa là không ai đọc được.
- Trình duyệt không ghi thẳng vào bảng điểm, quyền, lớp. Ghi qua hàm.
- Hàm `security definer` luôn đặt `set search_path = ''`, thu hồi quyền chạy của `public`, chỉ cấp cho vai trò cần.
- Viết `(select auth.uid())` trong policy để Postgres không tính lại từng dòng.

## 5. Migration

- Tên `YYYYMMDDHHMMSS_mo_ta.sql`, do `supabase migration new` tạo.
- Không sửa migration đã chạy. Sai thì viết migration mới.
- Mỗi migration tạo bảng có kiểm thử quyền trong `supabase/tests/`.
