# Thiết kế database

Migration trong `supabase/migrations/` là nguồn đúng, tài liệu này tóm tắt. Kiểm thử trên PostgreSQL 17 chạy trong Node (`npm run test:db`) và Supabase đầy đủ chạy trên máy. Tình trạng trên Supabase thật ở `PROJECT_STATUS.md`.

## 1. Schema

| Schema | Chứa | Ai truy cập |
|---|---|---|
| `public` | Tài khoản, lớp, danh mục, đề (không có câu hỏi), kết quả | Trình duyệt qua RLS, chủ yếu chỉ đọc |
| `private` | Ngân hàng câu hỏi, đáp án, lời giải, nguồn, import, mã kích hoạt | Chỉ hàm máy chủ; không mở qua API |
| `app` | Hàm kiểm tra quyền dùng trong RLS | Không mở qua API |

## 2. Bảng

Phần lớn bảng có `id uuid` và `created_at`; bảng sửa được có thêm `updated_at`.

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
| `programs` | Kỳ thi riêng (`tsa`, `hsa`): `code`, `name`, `status` (`hidden`, `coming_soon`, `active`). `subjects.program_id` null là môn thi tốt nghiệp; khác null thì không xuất hiện ở các danh sách môn |
| `courses` | `subject_id`, `academic_year_id`, `code`, `title`, `status`, `kind` (`topic`, `exam`), `position` |
| `course_modules` | `course_id`, `code`, `title`, `position`, `topic_id`. Chuyên đề hoặc nhóm đề |
| `lessons`, `lesson_progress` | Bài lý thuyết và đánh dấu đã học. Nội dung ở `private.lesson_contents`, `private.lesson_media` |
| `topics` | `subject_id`, `parent_id` (cây chương và chuyên đề), `code`, `title`, `grade`, `position` |
| `course_topics` | `course_id`, `topic_id`, `position` |

### Ngân hàng câu hỏi (`private`)

| Bảng | Cột chính |
|---|---|
| `source_documents` | `external_id`, `subject_id`, `sha256` duy nhất, `file_name`, `page_count`, `storage_path`, `rights_note` |
| `question_groups` | `external_id` duy nhất, `subject_id`, `kind`, nguồn và trang |
| `question_group_versions` | `group_id`, `version`, `instruction`, `stimulus` (jsonb), `sealed_at` |
| `questions` | `external_id` duy nhất, `subject_id`, `type`, `group_id`, `group_position`, `grade`, `level`, `review_status`, `conversion_status` (đã chuyển sang chữ chưa, tách khỏi duyệt), `current_version_id` |
| `question_versions` | `question_id`, `version`, `group_version_id`, `stem` (jsonb), `answer_input`, `content_hash`, `search_text`, `sealed_at`. Đã khóa (`sealed_at`) thì không sửa |
| `question_parts` | `question_version_id`, `kind` (`option`, `statement`, `blank`), `key`, `parent_key`, `content`, `position` |
| `answer_keys` | `question_version_id` duy nhất, `status`, `answer` (jsonb), nguồn, `confirmed_by` |
| `answer_proposals` | Đáp án nháp: `revision`, `answer`, `explanation`, `provenance`, `status`. Duyệt xong mới chép sang `answer_keys` |
| `answer_key_revisions` | Lịch sử đáp án đã duyệt. Chỉ thêm |
| `review_issues` | `question_id`, `code`, `detail`, `resolved_at`. Còn cờ thì chưa duyệt được |
| `solutions` | `question_version_id`, `origin`, `content`, nguồn |
| `question_sources` | `question_id`, `source_document_id`, `page_start`, `page_end`, `label`, `bbox`. Một câu có thể xuất hiện ở nhiều tài liệu |
| `question_topics` | `question_id`, `topic_id`, `is_primary`. Kỹ năng (`topics.kind = 'skill'`) chỉ là chủ đề phụ |
| `question_extras` | Câu của kỳ thi riêng: mức đối chiếu đáp án, bản trắc nghiệm gốc, đoạn căn cứ, nhật ký soát. Chỉ quản trị thấy, trừ đoạn căn cứ trả cùng lời giải |
| `solution_media` | Ảnh trong lời giải theo phiên bản câu; chỉ đọc được khi đáp án của lượt làm đã mở |
| `program_imports`, `program_import_items` | Các đợt nhập đề kỳ thi riêng và trạng thái trước khi đổi, để `undo_program_import` hoàn tác |
| `media_assets` | `external_id`, `sha256` duy nhất, `storage_path`, `kind`, `alt_text`, `caption`, `is_essential`, `usage` (`display`, `source_only`, `pending_review`, `rejected`), nguồn |
| `question_media`, `question_group_media` | Phiên bản câu hoặc dữ kiện chung, `media_id` |
| `duplicate_candidates` | `question_id`, `other_question_id`, `score`, `decision` |
| `question_references` | Ảnh đề và ảnh lời giải gốc của câu, chỉ quản trị xem |
| `content_releases`, `content_release_questions` | Mỗi lần thay học liệu bằng bản chuẩn hóa: trạng thái cũ của khóa và từng câu, để quay lại được |
| `review_events` | `question_id`, `from_status`, `to_status`, `actor_id`. Database tự ghi |
| `import_batches`, `import_items` | Lô import, chế độ dry-run hay thật, kết quả từng câu |
| `activation_codes` | `code_hash` (SHA-256), `class_id`, `expires_at`, `used_by`, `used_at` |

### Đề và bài làm

| Bảng | Schema | Cột chính |
|---|---|---|
| `exams` | `public` | `subject_id`, `mode` (`fixed`, `generated`), `title`, `duration_seconds`, `max_attempts`, `answer_policy`, `status` (`draft`, `admin_only`, `published`, `archived`), `restricted_at` (khác null: chỉ quản trị viên thấy), `code`, `module_id`, `kind`, `version`, `settings_confirmed_at` |
| `exam_sections` | `public` | `exam_id`, `position`, `title`, `question_type`, `scoring` (jsonb: điểm mỗi câu, thang điểm theo số ý; `all_or_nothing` thì cả câu đúng hết mới có điểm) |
| `exam_items` | `private` | `exam_id`, `exam_section_id`, `question_id`, `question_version_id`, `position`. Đề cố định; một câu không lặp trong một đề. `included = false` là giữ để đối chiếu nguồn |
| `exam_notes` | `private` | Phần "Cho biết" ở đầu đề, có người xác nhận mới hiện cho học sinh |
| `exam_blueprints` | `private` | `exam_section_id`, `topic_id`, `type`, `level`, `count`. Đề sinh tự động |
| `exam_sets`, `exam_set_parts` | `public` | Đề trọn bộ của một kỳ thi và các phần: `slot` là thứ tự, mỗi phần là một đề con có giờ riêng, `choice_label` khi phần có nhiều lựa chọn. Chỉ phát hành khi mọi đề con đã phát hành |
| `exam_set_attempts` | `public` | Một lượt làm trọn bộ: `current_slot`, `status` (`in_progress`, `submitted`, `abandoned`). Bài từng phần ở `attempts` với `origin = 'set'`, `set_attempt_id`, `set_slot`; chỉ được chấm khi cả bộ kết thúc |
| `assignments`, `assignment_targets` | `public` | Bài giao, hạn nộp, lớp hoặc học sinh nhận |
| `attempts` | `public` | `student_id`, `kind` (`exam`, `practice`), `exam_id` hoặc `topic_id`, `assignment_id`, `client_id`, `started_at`, `expires_at`, `submitted_at`, `status`, `score` |
| `attempt_items` | `private` | `attempt_id`, `question_version_id`, `position`, bản chụp đáp án và thang điểm lúc bắt đầu, nên sửa sau không đổi bài đã làm |
| `responses` | `public` | `attempt_item_id`, `attempt_id`, `student_id`, `answer` (jsonb) |
| `response_grades` | `public` | `attempt_item_id`, `is_correct`, `points`. Chỉ hiện khi chính sách của đề cho mở đáp án |

### Bộ câu hỏi `private.thpt_*` (Tiếng Anh, Toán)

Bộ bảng riêng cho khóa có `courses.engine = 'reading'` (Q37, Q42). Trình duyệt chỉ gọi các hàm `public.thpt_*`.

| Bảng | Cột chính |
|---|---|
| `thpt_exams` | `id` (`TA26-01`), `sort`, `title`, `school`, `province`, `duration_minutes`, `status`, `version` |
| `thpt_passages`, `thpt_passage_translations` | Bài đọc theo khối, ô trống viết `{{7}}`. Bản dịch để riêng vì có thể lộ đáp án |
| `thpt_sections`, `thpt_skills` | Phần của đề (bốn loại) và 17 dạng câu |
| `thpt_questions` | `id` (`TA26-01-Q01`), `number`, `skill`, `stem_html`, `arrange`, `options`, `copied_from` (câu gốc của câu thay) |
| `thpt_answers` | `correct`, `explanation`, `stem_vi`, `review_status`, `reviewed_by`, `reviewed_at` |
| `thpt_attempts`, `thpt_attempt_answers` | Lượt làm, bản chụp đáp án lúc bắt đầu, lựa chọn và đánh dấu từng câu |

| `thpt_subjects` | Môn và thang điểm đề thi. Môn `anh` không có thang riêng: mọi câu bằng nhau |
| `thpt_lessons`, `thpt_lesson_reads` | Bài lý thuyết dạng ảnh của chuyên đề, và học sinh đã đọc bài nào |

Phần dùng cho Toán: `thpt_exams` có `subject`, `kind` (`exam`, `topic`), `collection`, `credit`, `course_id`. `thpt_questions.content` là câu dạng ảnh (đường dẫn trong bucket `thpt-media`, tọa độ từng cụm chữ).
Đáp án viết `A`-`D`, `TFFT` hoặc số dấu chấm; `correct` null là chưa có. `thpt_attempts.pending_count` là số câu chờ đáp án: lớn hơn 0 thì `score` null. Khi thầy nhập hoặc duyệt đáp án, `thpt_regrade` chấm nốt các bài đang chờ; câu đã chấm không đổi điểm.

Quyền ở `private.thpt_can_access`: đề đang mở, khóa đang mở và có dòng `access_rules` còn hạn. Quản trị phải qua xác thực hai lớp.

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

## 5. Quy tắc database tự giữ

Trigger chặn ngay cả khi mã máy chủ hay công cụ viết sai:

- Phiên bản đã khóa, cùng các phần và media của nó, không sửa được. Khóa chỉ được khi câu đúng cấu trúc và đáp án khớp câu.
- Duyệt câu cần phiên bản đã khóa và có trang nguồn trong tài liệu. Đổi nội dung thì phải duyệt lại.
- Đề nháp được chứa câu chưa duyệt, đúng môn, đúng dạng. **Phát hành** chỉ được khi mọi câu đã duyệt, hết cờ, đủ ảnh, có đáp án đã duyệt, và cài đặt được xác nhận. Đề đã phát hành không đổi cấu trúc.
- Câu trả lời bị từ chối khi hết giờ hoặc đã nộp, theo đồng hồ của máy chủ.
- `audit_logs` chỉ thêm và không chép nội dung đáp án. Đổi quyền, lớp, quyền học, đề, bài giao, đáp án được tự ghi.

Chấm điểm, chốt bài hết giờ do các hàm ở mục 6 giữ. Số lượt tối đa hiện chỉ `start_attempt` kiểm tra, khi đề có đặt `max_attempts`; các hàm tạo lượt khác chưa giới hạn (`docs/upgrade/BASELINE.md`). `mistakes`, `topic_progress` chỉ ghi khi đáp án của lượt đó đã được mở (ghi sớm là lộ câu đúng sai).

## 6. Hàm máy chủ

Trình duyệt chỉ làm việc qua các hàm này. Mỗi hàm tự kiểm tra người gọi; hàm `admin_*` luôn bắt đầu bằng `app.require_admin()` (vai trò quản trị và xác thực hai lớp), có kiểm thử quét mã để không hàm nào thiếu.

| Nhóm | Hàm |
|---|---|
| Xem khóa học | `course_catalog` (khách gọi được), `course_outline`, `module_detail`, `list_exams`, `lesson_detail`, `mark_lesson`, `exam_intro` |
| Làm bài | `start_attempt`, `start_mistake_practice`, `practice_options`, `start_practice`, `attempt_content`, `save_response`, `submit_attempt`, `attempt_result` |
| Đề trọn bộ | `start_set`, `set_state`, `enter_set_part`, `stop_set`; nộp phần bằng `submit_attempt`. Kỳ thi chưa `active` thì mọi quyền học của các môn trong đó chưa có tác dụng (`app.program_open`) |
| Cá nhân | `my_learning`, `my_skills`, `redeem_code` |
| Giáo viên | `teacher_classes`, `class_report` |
| Quản trị | `admin_*`: tổng quan, duyệt câu, đáp án, bài, lớp, quyền, tài khoản |
| Bộ `thpt_*`, học sinh | `thpt_exam_list`, `thpt_topic_list`, `thpt_topic`, `thpt_mark_lesson`, `thpt_start_exam`, `thpt_start_set`, `thpt_start_practice`, `thpt_get_attempt`, `thpt_save_answer`, `thpt_submit`, `thpt_history`, `thpt_mistakes`, `thpt_skill_list`, `thpt_skill_stats`, `thpt_media_ok` |
| Bộ `thpt_*`, quản trị | `thpt_admin_*`: xem đề, nhập và duyệt đáp án, đổi trạng thái. Tự kiểm tra bằng `private.thpt_staff_uid()` |
| Chỉ khóa secret, bộ `thpt_*` | `thpt_import_exam`, `thpt_import_finish`, `thpt_import_replace_set`, `thpt_import_restore_set`, `thpt_import_return_held`, `thpt_import_snapshot`, `thpt_import_hold_lessons` |
| Đủ điều kiện phát hành | `admin_readiness`, `admin_course_readiness` (quản trị); `import_readiness`, `import_question_versions`, `import_replace_items`, `import_undo_replacements` (khóa secret). Bảng `private.exam_item_replacements` ghi câu đã thay, `private.thpt_history` giữ bản cũ của câu `thpt_*` |
| Bài thử và đề miễn phí | `trial_home`, `trial_content`, `trial_submit`, `program_free`, `practice_topic_count` (khách gọi được); quản trị: `admin_free_exams`, `admin_set_free_exam`, `admin_trial_set`, `admin_set_trial`. Nhập câu: `import_entry_sets`, nhập phân loại: `import_topics` (khóa secret). Bảng `private.trial_sets`, `entry_questions`, `free_exams`, `trial_hits`, `trial_salts` |
| Kiểm tra đầu vào | `entry_state`, `entry_save`, `save_study_choice`, `save_study_goals`. Bảng `private.study_choices`, `private.entry_results` |
| Link thách đấu | Khách cũng gọi được: `challenge_view`, `challenge_start`, `challenge_submit`, `challenge_name`, `challenge_report`. Người tạo: `challenge_home`, `challenge_create`, `challenge_table`, `challenge_remove`. Quản trị: `admin_challenges`, `admin_lock_challenge`. Bảng `private.challenges`, `private.challenge_results` |
| Số liệu, việc cần xử lý | `entry_step` (khách gọi được), `save_signup_source`; quản trị: `admin_metrics`, `admin_attention`, `admin_suspects`; giáo viên: `class_focus`. Bảng `private.entry_steps`, `private.signup_sources`. Bảng quyền của mọi hàm kế hoạch 2027: `QUYEN-HAM-2027.md` |
| Trang chủ học sinh | `study_home` (khách cũng gọi được) |
| Quyền học, 15 lượt, lộ trình | `study_access`, `mistake_topics`; quản trị: `admin_attempts`, `admin_attempt_list`, `admin_correct_attempt`, `admin_learning_path`, `admin_save_learning_path`, `admin_activate_learning_path`, `admin_grant_resource`. Trigger `count_attempt` trên hai bảng lượt làm. Bảng `private.learning_paths`, `learning_path_items`, `learning_path_students`, `attempt_corrections`; view `private.study_attempts` gộp lượt của hai luồng |
| Quản lý học liệu | `admin_library`, `admin_release`, `admin_replacement_options`, `admin_replace_question`, `admin_undo_replacements`, `thpt_admin_question`, `thpt_admin_save_question`, `thpt_admin_restore_question` |
| Chỉ khóa secret | `restore_release`, `release_report`, `import_start`, `import_content`, `import_finish`, `import_counts`, `import_course_counts` |

Lỗi có mã `PT4xx` trở thành mã HTTP tương ứng, kèm thông báo tiếng Việt. Ảnh: trình duyệt tự xin đường dẫn có chữ ký, policy trên `storage.objects` gọi `app.can_read_media()` để chỉ cho ảnh của bài đang mở với người đó.

Bài hết giờ được chốt khi có người mở lại (không cần tác vụ định kỳ): `save_response` từ chối, `attempt_content` và `attempt_result` chấm các câu đã lưu.

## 7. Migration

- Tên `YYYYMMDDHHMMSS_mo_ta.sql`.
- Danh mục môn nằm ở `supabase/seed/subjects.sql`, kỳ thi ở `subjects_programs.sql`, sinh bằng `npm run seed:build`.
- Không sửa migration đã chạy. Sai thì viết migration mới.
- Mỗi migration tạo bảng có kiểm thử quyền trong `supabase/tests/`.
