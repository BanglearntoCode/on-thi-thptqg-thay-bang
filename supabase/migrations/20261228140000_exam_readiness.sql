-- Đánh giá đề dùng chung cho cả hai kho câu, thay câu có vấn đề trong đề nháp, và giữ nội dung cũ cho bài đã làm.
-- Quay lại: hoàn tác các lần thay bằng import_undo_replacements, rồi đặt lại exam_problems và import_content theo 20261228130000, start_attempt theo 20261227090000,
-- thpt_render theo 20261227100000. Hai bảng mới có thể giữ nguyên.

-- Đánh giá đề, kho câu chung ----------------------------------------------------------------

-- Dấu nội dung của một câu, không phụ thuộc mã câu và thứ tự phương án. Ảnh giống nhau chỉ có một mã trong database nên so theo mã là đủ.
create function private.question_fingerprint(target_version uuid) returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(regexp_replace(lower(concat_ws('|', g.stimulus::text, v.stem::text,
      (select string_agg(p.kind || p.content::text, '|' order by p.kind, regexp_replace(lower(p.content::text), '[\s.]+', '', 'g'))
         from private.question_parts p where p.question_version_id = v.id))), '[\s.]+', '', 'g'), 'UTF8')), 'hex')
  from private.question_versions v left join private.question_group_versions g on g.id = v.group_version_id where v.id = target_version
$$;

create function private.has_text(blocks jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from jsonb_array_elements(blocks) b where b ->> 'kind' <> 'media')
$$;

-- Dấu $ mở mà không đóng. Cú pháp bên trong công thức do công cụ nhập kiểm tra bằng KaTeX.
create function private.broken_math(content jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from jsonb_path_query(content, 'strict $.** ? (@.type() == "string")') s
    where (length(replace(s #>> '{}', '\$', '')) - length(replace(replace(s #>> '{}', '\$', ''), '$', ''))) % 2 = 1)
$$;

-- stage: technical (thiếu hoặc hỏng nội dung), review (còn điều phải xử lý trước khi duyệt), release (còn chờ quản trị duyệt).
create function private.exam_findings(target_exam uuid) returns table (question_code text, code text, message text, stage text, blocking boolean)
language sql stable set search_path = '' as $$
  with items as (
    select q.id, q.external_id as code, q.type, q.review_status, q.conversion_status, q.current_version_id, q.duplicate_cluster, i.question_version_id as version_id,
           v.sealed_at, v.stem, s.question_type, k.id as key_id, p.answer as draft, p.explanation, private.question_fingerprint(v.id) as fingerprint
    from private.exam_items i
    join private.questions q on q.id = i.question_id
    join private.question_versions v on v.id = i.question_version_id
    join public.exam_sections s on s.id = i.exam_section_id
    left join private.answer_keys k on k.question_version_id = v.id and k.status <> 'missing'
    left join lateral (select x.answer, x.explanation from private.answer_proposals x where x.question_version_id = v.id and x.status <> 'rejected' order by x.revision desc limit 1) p on true
    where i.exam_id = target_exam and i.included
  )
  select null, 'empty_section', 'Phần "' || s.title || '" chưa có câu hỏi', 'technical', true from public.exam_sections s
    where s.exam_id = target_exam and private.section_size(s.id) = 0
  union all select null, 'no_section', 'Đề chưa có phần nào', 'technical', true
    where not exists (select 1 from public.exam_sections where exam_id = target_exam)
  union all select null, 'no_scale', 'Phần "' || s.title || '" thiếu thang điểm cho câu đúng sai', 'technical', true from public.exam_sections s
    where s.exam_id = target_exam and s.question_type = 'true_false_group'
      and jsonb_array_length(coalesce(s.scoring -> 'true_false_scale', '[]')) = 0
  union all select null, 'blueprint', p.problem, 'technical', true from (select private.blueprint_problem(e.id) as problem from public.exams e where e.id = target_exam and e.mode = 'generated') p
    where p.problem is not null
  union all select i.code, 'not_text', 'Câu còn là ảnh chụp, chưa thành chữ', 'technical', true from items i where not private.has_text(i.stem)
  union all select i.code, 'broken_math', 'Công thức thiếu dấu đóng', 'technical', true from items i where private.broken_math(i.stem)
    or exists (select 1 from private.question_parts p where p.question_version_id = i.version_id and private.broken_math(p.content))
  union all select i.code, 'missing_media', 'Thiếu ảnh', 'technical', true from items i where exists (
    select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id
    where qm.question_version_id = i.version_id and m.verified_at is null)
  union all select i.code, 'no_answer', 'Chưa có đáp án', 'technical', true from items i where i.key_id is null and i.draft is null
  union all select i.code, 'bad_answer', 'Đáp án không khớp với các phần của câu hỏi', 'technical', true from items i
    where i.key_id is null and i.draft is not null and cardinality(private.answer_shape_problems(i.version_id, i.draft)) > 0
  union all select i.code, 'no_solution', 'Chưa có lời giải', 'technical', true from items i
    where coalesce(i.explanation, '') = '' and not exists (select 1 from private.solutions s where s.question_version_id = i.version_id)
  union all select i.code, 'duplicate', 'Trùng nội dung với ' || o.code || ' trong cùng đề', 'technical', true from items i join items o on o.fingerprint = i.fingerprint and o.code <> i.code
  union all select i.code, 'near_duplicate', 'Gần giống ' || o.code || ' trong cùng đề', 'technical', false from items i
    join items o on o.duplicate_cluster = i.duplicate_cluster and o.code <> i.code and o.fingerprint <> i.fingerprint
  union all select i.code, 'type_mismatch', 'Dạng câu không khớp với phần', 'technical', true from items i where question_type is not null and question_type <> type
  union all select i.code, 'type_unsupported', 'Dạng câu này chưa làm được trên website', 'technical', true from items i
    where type not in ('single_choice', 'true_false_group', 'short_answer')
  union all select i.code, 'open_issue', 'Còn cờ kiểm duyệt chưa xử lý', 'review', true from items i where exists (
    select 1 from private.review_issues r where r.question_id = i.id and r.resolved_at is null)
  union all select i.code, 'not_approved', 'Nội dung chưa duyệt', case when review_status = 'needs_review' then 'review' else 'release' end, true from items i where review_status <> 'approved'
  union all select i.code, 'old_version', 'Đề đang dùng phiên bản cũ của câu', 'release', true from items i where current_version_id is distinct from version_id
  union all select i.code, 'not_sealed', 'Phiên bản câu chưa khóa', 'release', true from items i where sealed_at is null
  union all select i.code, 'answer_not_approved', 'Chưa có đáp án được duyệt', 'release', true from items i where key_id is null
  union all select null, 'note_pending', 'Chưa xác nhận các hằng số in ở đầu đề', 'release', true from private.exam_notes where exam_id = target_exam and confirmed_at is null
  union all select i.code, 'source_note_pending', 'Chưa xác nhận hằng số in ở đầu đề gốc của câu này', 'release', true from items i where private.source_note_pending(i.id, target_exam)
  union all select null, 'rights_pending', 'Chưa xác nhận quyền sử dụng tài liệu nguồn', 'release', true where exists (select 1 from items where private.rights_pending(items.id))
$$;

create or replace function private.exam_problems(target_exam uuid) returns table (question_code text, problem text)
language sql stable set search_path = '' as $$
  select f.question_code, f.message from private.exam_findings(target_exam) f where f.blocking
$$;

-- Đề đang mở chỉ tạm ngừng khi không chấm hoặc không hiện đúng được. Điều kiện thêm sau (thiếu lời giải, trùng câu, còn dạng ảnh) chỉ chặn lần phát hành mới.
create function private.exam_paused(target_exam uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.exam_findings(target_exam) f where f.blocking and f.code not in ('no_solution', 'duplicate', 'not_text', 'broken_math'))
$$;

create or replace function public.start_attempt(p_exam text, p_client_id uuid, p_preview boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  e public.exams;
  me uuid := app.require_user();
  existing public.attempts;
  created uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0)); -- bấm hai lần hoặc hai máy cùng lúc chỉ tạo một lượt
  perform private.finalize_expired(me);
  select * into e from public.exams where code = p_exam and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy bài'); end if;

  select * into existing from public.attempts where student_id = me and client_id = p_client_id;
  if found then
    if existing.exam_id is distinct from e.id then perform app.fail(409, 'Mã lượt làm đã được dùng'); end if;
    return existing.id;
  end if;
  select * into existing from public.attempts
    where student_id = me and exam_id = e.id and assignment_id is null and status = 'in_progress';
  if found then
    if existing.is_preview = p_preview then return existing.id; end if;
    perform app.fail(409, 'Bạn đang có một lượt làm dở của bài này, hãy nộp lượt đó trước');
  end if;

  if p_preview then
    if not app.is_admin() then perform app.fail(403, 'Chỉ quản trị được làm thử'); end if;
  else
    if not app.has_exam_access(e.id) then
      perform app.fail(403, case when e.status = 'published' then 'Bạn chưa được cấp quyền làm bài này' else 'Bài này chưa được mở' end);
    end if;
    -- Đề tự tạo báo thiếu câu ngay lúc chọn câu, không cần thử trước.
    if e.mode = 'fixed' and private.exam_paused(e.id) then
      perform app.fail(409, 'Bài đang được chỉnh sửa, bạn quay lại sau nhé');
    end if;
    if e.max_attempts <= (select count(*) from public.attempts where student_id = me and exam_id = e.id and not is_preview) then
      perform app.fail(409, 'Bạn đã dùng hết số lượt làm bài này');
    end if;
  end if;

  insert into public.attempts (student_id, subject_id, kind, exam_id, client_id, expires_at, is_preview, exam_version)
    values (me, e.subject_id, 'exam', e.id, p_client_id, now() + make_interval(secs => e.duration_seconds), p_preview, e.version)
    returning id into created;
  perform private.create_attempt_items(created, p_preview);
  return created;
end $$;

-- Đánh giá đề, kho thpt_* --------------------------------------------------------------------

create function private.thpt_root(p_id text) returns text
language sql stable set search_path = '' as $$
  with recursive up(id, step) as (select p_id, 0 union all select q.copied_from, u.step + 1 from up u join private.thpt_questions q on q.id = u.id where q.copied_from is not null and u.step < 10)
  select id from up order by step desc limit 1
$$;

-- Phần chữ, công thức, bảng và hình mà học sinh nhìn thấy: [khối của lời dẫn, khối của từng phương án]. Câu Tiếng Anh dùng HTML.
create function private.thpt_shown(q private.thpt_questions) returns jsonb
language sql immutable set search_path = '' as $$
  select case when q.content ->> 'format' = 'text' then jsonb_build_array(q.content -> 'blocks', (select jsonb_agg(o -> 'content') from jsonb_array_elements(q.options) o))
    else jsonb_build_array(q.content -> 'img', q.stem_html, q.arrange, (select jsonb_agg(o -> 'html') from jsonb_array_elements(q.options) o)) end
$$;

-- Như question_fingerprint, cho kho thpt_*. Đường dẫn hình chứa mã câu nên so bằng mô tả và kích thước hình.
create function private.thpt_fingerprint(q private.thpt_questions) returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(regexp_replace(lower(regexp_replace(concat_ws('|', (select s.passage_id from private.thpt_sections s where s.id = q.section_id), shown - (jsonb_array_length(shown) - 1),
      (select string_agg(o.value::text, '|' order by o.value::text) from jsonb_array_elements(case jsonb_typeof(shown -> -1) when 'array' then shown -> -1 else '[]' end) o)),
      '"path": "[^"]*"', '', 'g')), '[\s.]+', '', 'g'), 'UTF8')), 'hex') from private.thpt_shown(q) shown
$$;

create function private.thpt_findings(p_exam text) returns table (question_code text, code text, message text, stage text, blocking boolean)
language sql stable set search_path = '' as $$
  with items as (
    select q.id, q.number, q.content, q.options, private.thpt_shown(q) as shown, s.type, k.correct, k.explanation, k.review_status, e.subject,
      private.thpt_fingerprint(q) as fingerprint, private.thpt_root(q.id) as root
    from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id join private.thpt_exams e on e.id = q.exam_id
    left join private.thpt_answers k on k.question_id = q.id where q.exam_id = p_exam
  )
  select null, 'wrong_count', format('Đề ghi %s câu nhưng có %s câu', e.question_count, (select count(*) from items)), 'technical', true
    from private.thpt_exams e where e.id = p_exam and (e.question_count <> (select count(*) from items) or not exists (select 1 from items))
  union all select null, 'wrong_number', 'Số thứ tự câu bị ngắt quãng', 'technical', true from private.thpt_exams e
    where e.id = p_exam and e.kind = 'exam' and (select count(*) from items) <> coalesce((select max(number) from items), 0)
  union all select null, 'no_credit', 'Chưa ghi nguồn hoặc tác giả của đề', 'technical', false from private.thpt_exams e where e.id = p_exam and e.credit = '' and e.source_files = '{}'
  union all select id, 'not_text', 'Câu còn là ảnh chụp, chưa thành chữ', 'technical', true from items where content is not null and content ->> 'format' is distinct from 'text'
  union all select id, 'broken_math', 'Công thức thiếu dấu đóng', 'technical', true from items where subject <> 'anh' and private.broken_math(shown)
  union all select id, 'missing_media', 'Thiếu ảnh', 'technical', true from items i where exists (
    select 1 from (select i.content -> 'img' as name union all select jsonb_path_query(i.shown, 'strict $.**.path ? (@.type() == "string")')) m
    where jsonb_typeof(m.name) = 'string' and not exists (select 1 from storage.objects o where o.bucket_id = 'thpt-media' and o.name = m.name #>> '{}'))
  union all select id, 'bad_options', 'Câu phải có đủ 4 phương án hoặc 4 ý', 'technical', true from items where type <> 'short_answer' and content ->> 'format' = 'text' and jsonb_array_length(options) <> 4
  union all select id, 'no_answer', 'Chưa có đáp án', 'technical', true from items where correct is null
  union all select id, 'bad_answer', 'Đáp án không đúng kiểu của câu', 'technical', true from items where correct is not null and
    (private.thpt_norm(case when type in ('true_false', 'short_answer') then type else 'single_choice' end, correct) is distinct from correct or type = 'true_false' and correct like '%-%')
  union all select id, 'no_solution', 'Chưa có lời giải', 'technical', true from items where coalesce(explanation, '[]') = '[]'
  union all select i.id, 'duplicate', 'Trùng nội dung với ' || o.id || ' trong cùng đề', 'technical', true from items i join items o on o.id <> i.id and (o.root = i.root or o.fingerprint = i.fingerprint)
  union all select id, 'answer_not_approved', 'Đáp án chưa được duyệt', 'release', true from items where correct is not null and review_status <> 'ok'
$$;

-- Kết quả dùng chung cho mọi nơi: { resource_id, technical_ok, review_ok, release_ok, problems }.
-- reading:exam:<mã>, reading:topic:<mã>, standard:exam:<mã đề>, standard:topic:<mã chuyên đề cấp một>. Không có tài nguyên thì trả về null.
create function private.resource_readiness(p_resource text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare engine text := split_part(p_resource, ':', 1); kind text := split_part(p_resource, ':', 2); key text := split_part(p_resource, ':', 3); found_problems jsonb; targets uuid[];
begin
  if engine = 'reading' then
    if not exists (select 1 from private.thpt_exams e where e.id = key and e.kind = split_part(p_resource, ':', 2)) then return null; end if;
    select jsonb_agg(jsonb_build_object('question_id', f.question_code, 'code', f.code, 'message', f.message, 'stage', f.stage, 'blocking', f.blocking) order by f.question_code nulls first, f.code)
      into found_problems from private.thpt_findings(key) f;
  elsif engine = 'standard' then
    if kind = 'exam' then select array_agg(e.id) into targets from public.exams e where e.code = key;
    else select array_agg(e.id) into targets from public.exams e join public.course_modules m on m.id = e.module_id join public.topics t on t.id = m.topic_id
      where t.code = key and e.status <> 'archived' and e.parent_exam_id is null; end if;
    if targets is null then return null; end if;
    select jsonb_agg(jsonb_build_object('question_id', f.question_code, 'code', f.code, 'message', f.message, 'stage', f.stage, 'blocking', f.blocking) order by f.question_code nulls first, f.code)
      into found_problems from (select distinct x.* from unnest(targets) t cross join lateral private.exam_findings(t) x) f;
  else return null; end if;
  found_problems := coalesce(found_problems, '[]');
  return jsonb_build_object('resource_id', p_resource,
    'technical_ok', not found_problems @> '[{"stage": "technical", "blocking": true}]',
    'review_ok', not found_problems @> '[{"stage": "technical", "blocking": true}]' and not found_problems @> '[{"stage": "review", "blocking": true}]',
    'release_ok', not found_problems @> '[{"blocking": true}]', 'problems', found_problems);
end $$;

create function private.course_readiness(p_course text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(private.resource_readiness(r.id) || jsonb_build_object('status', r.status, 'title', r.title) order by r.position, r.id), '[]') from (
    select 'reading:' || e.kind || ':' || e.id as id, e.status, e.title, e.sort as position from private.thpt_exams e join public.courses c on c.id = e.course_id where c.code = p_course and e.status <> 'archived'
    union all select 'standard:exam:' || e.code, e.status, e.title, e.position from public.exams e join public.courses c on c.id = e.course_id
      where c.code = p_course and e.status <> 'archived' and e.parent_exam_id is null and e.mode = 'fixed') r
$$;

create function public.admin_readiness(p_resource text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform app.require_admin();
  result := private.resource_readiness(p_resource);
  if result is null then perform app.fail(404, 'Không tìm thấy đề hoặc chuyên đề'); end if;
  return result;
end $$;

create function public.admin_course_readiness(p_course text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return private.course_readiness(p_course);
end $$;

create function public.import_readiness(p_course text) returns jsonb
language sql stable security definer set search_path = '' as $$ select private.course_readiness(p_course) $$;

-- Thay câu trong đề nháp ---------------------------------------------------------------------
-- Chỉ đổi liên kết của đúng vị trí đó sang câu khác. Câu nguồn, câu bị thay và lượt đã làm không đổi.

create table private.exam_item_replacements (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  exam_item_id uuid not null references private.exam_items (id) on delete cascade,
  position integer not null,
  old_question_id uuid not null references private.questions (id),
  old_version_id uuid not null references private.question_versions (id),
  new_question_id uuid not null references private.questions (id),
  new_version_id uuid not null references private.question_versions (id),
  reason text not null check (btrim(reason) <> ''),
  applied_at timestamptz not null default now(),
  reverted_at timestamptz
);
comment on table private.exam_item_replacements is 'Nhật ký thay câu. Người duyệt câu mới xem ở answer_proposals.reviewed_by và review_events.';
create unique index exam_item_replacements_active on private.exam_item_replacements (exam_item_id) where reverted_at is null;
create index on private.exam_item_replacements (exam_item_id);
create index on private.exam_item_replacements (exam_id);
create index on private.exam_item_replacements (old_question_id);
create index on private.exam_item_replacements (new_question_id);
create index on private.exam_item_replacements (old_version_id);
create index on private.exam_item_replacements (new_version_id);
alter table private.exam_item_replacements enable row level security;

-- Điều kiện cứng để câu mới đứng vào chỗ câu cũ.
create function private.replacement_problem(target_item uuid, new_question uuid) returns text
language sql stable set search_path = '' as $$
  with slot as (select i.*, q.type, q.subject_id from private.exam_items i join private.questions q on q.id = i.question_id where i.id = target_item),
  candidate as (select q.*, private.question_fingerprint(q.current_version_id) as fingerprint from private.questions q where q.id = new_question),
  others as (select q.id, q.external_id, q.duplicate_cluster, private.question_fingerprint(i.question_version_id) as fingerprint
    from slot join private.exam_items i on i.exam_id = slot.exam_id and i.id <> slot.id join private.questions q on q.id = i.question_id),
  topic as (select (select topic_id from private.question_topics where question_id = slot.question_id and is_primary) as old,
    (select topic_id from private.question_topics where question_id = new_question and is_primary) as new from slot)
  select problem from (
    select 1 as n, 'Khác môn hoặc khác kiểu trả lời' as problem from slot, candidate c where c.type <> slot.type or c.subject_id <> slot.subject_id
    union all select 2, 'Khác chuyên đề hoặc dạng bài' from topic where old is distinct from new
    union all select 3, 'Khác số ý' from slot, candidate c where (select count(*) from private.question_parts where question_version_id = slot.question_version_id)
      <> (select count(*) from private.question_parts where question_version_id = c.current_version_id)
    union all select 4, 'Đề đã có câu này hoặc câu trùng nội dung: ' || o.external_id from others o, candidate c
      where o.id = c.id or o.fingerprint = c.fingerprint or o.duplicate_cluster = c.duplicate_cluster
    union all select 5, 'Câu mới đang bị chặn hoặc còn cờ' from candidate c where c.review_status not in ('normalized', 'approved')
      or exists (select 1 from private.review_issues r where r.question_id = c.id and r.resolved_at is null)
    union all select 6, 'Câu mới chưa có đáp án' from candidate c where not exists (select 1 from private.answer_keys k where k.question_version_id = c.current_version_id and k.status <> 'missing')
      and not exists (select 1 from private.answer_proposals p where p.question_version_id = c.current_version_id and p.status <> 'rejected')
    union all select 7, 'Câu mới thiếu ảnh' from candidate c where exists (select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id
      where qm.question_version_id = c.current_version_id and m.verified_at is null)) p
  order by n limit 1
$$;

-- Phiên bản đang dùng của các câu, để lập kế hoạch thay.
create function public.import_question_versions(p_codes jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(q.external_id, v.content_hash), '{}') from private.questions q join private.question_versions v on v.id = q.current_version_id
  where q.external_id in (select jsonb_array_elements_text(p_codes))
$$;

-- p_rows: [{"slot", "old", "old_version", "new", "new_version", "reason"}], version là content_hash lúc lập kế hoạch.
-- Cả đề cùng thành công hoặc không đổi gì. Chạy lại thì bỏ qua chỗ đã thay.
create function public.import_replace_items(p_exam text, p_rows jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.exams; r jsonb; item private.exam_items; old_q private.questions; new_q private.questions; problem text; action text; report jsonb := '[]'; changed integer := 0;
begin
  select * into e from public.exams where code = p_exam and mode = 'fixed' for update;
  if not found then perform app.fail(404, 'Không tìm thấy đề ' || p_exam); end if;
  for r in select value from jsonb_array_elements(p_rows) order by (value ->> 'slot')::integer loop
    problem := null; action := 'replace';
    select * into old_q from private.questions where external_id = r ->> 'old';
    select * into new_q from private.questions where external_id = r ->> 'new';
    select i.* into item from private.exam_items i where i.exam_id = e.id and i.position = (r ->> 'slot')::integer and i.included;
    if exists (select 1 from private.exam_item_replacements x where x.exam_item_id = item.id and x.reverted_at is null and x.old_question_id = old_q.id and x.new_question_id = new_q.id)
       and item.question_id = new_q.id then
      action := 'skip';
    elsif e.status <> 'draft' then problem := 'Đề không ở dạng nháp';
    elsif item.id is null or item.question_id is distinct from old_q.id then problem := 'Vị trí này không còn là câu ' || (r ->> 'old');
    elsif new_q.id is null then problem := 'Không có câu ' || (r ->> 'new');
    elsif exists (select 1 from private.exam_item_replacements x where x.exam_item_id = item.id and x.reverted_at is null) then problem := 'Vị trí này đã thay một lần, cần hoàn tác trước';
    elsif (select content_hash from private.question_versions where id = item.question_version_id) is distinct from r ->> 'old_version'
       or (select content_hash from private.question_versions where id = new_q.current_version_id) is distinct from r ->> 'new_version' then
      problem := 'Nội dung đã có người sửa sau khi lập kế hoạch';
    else problem := private.replacement_problem(item.id, new_q.id); end if;

    if problem is not null then
      if p_apply then perform app.fail(409, format('%s câu %s: %s. Chưa đổi gì trong đề này', p_exam, r ->> 'slot', problem)); end if;
      action := 'error';
    elsif action = 'replace' then
      changed := changed + 1;
      -- Chạy thử cũng đổi rồi trả lại ở cuối, để các dòng sau được so với đề đã thay các dòng trước.
      insert into private.exam_item_replacements (exam_id, exam_item_id, position, old_question_id, old_version_id, new_question_id, new_version_id, reason)
        values (e.id, item.id, item.position, old_q.id, item.question_version_id, new_q.id, new_q.current_version_id, r ->> 'reason');
      update private.exam_items set question_id = new_q.id, question_version_id = new_q.current_version_id where id = item.id;
    end if;
    report := report || jsonb_build_object('slot', r -> 'slot', 'old', r -> 'old', 'new', r -> 'new', 'action', action, 'message', problem);
  end loop;
  if p_apply and changed > 0 then update public.exams set version = version + 1 where id = e.id; end if;
  if not p_apply and changed > 0 then raise exception 'chạy thử' using errcode = 'RB000'; end if;
  return report;
exception when sqlstate 'RB000' then return report; -- bản ghi đã được trả lại, biến report vẫn còn
end $$;

create function public.import_undo_replacements(p_exam text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.exams; r record; report jsonb := '[]';
begin
  select * into e from public.exams where code = p_exam for update;
  if not found then perform app.fail(404, 'Không tìm thấy đề ' || p_exam); end if;
  for r in select x.*, o.external_id as old_code, n.external_id as new_code, o.current_version_id, i.question_id as now_question
      from private.exam_item_replacements x join private.exam_items i on i.id = x.exam_item_id
      join private.questions o on o.id = x.old_question_id join private.questions n on n.id = x.new_question_id
      where x.exam_id = e.id and x.reverted_at is null order by x.position loop
    if e.status <> 'draft' then perform app.fail(409, 'Đề không ở dạng nháp'); end if;
    if r.now_question <> r.new_question_id then perform app.fail(409, format('Câu %s đã bị đổi bằng cách khác', r.position)); end if;
    report := report || jsonb_build_object('slot', r.position, 'back_to', r.old_code, 'from', r.new_code);
    if p_apply then
      update private.exam_items set question_id = r.old_question_id, question_version_id = r.current_version_id where id = r.exam_item_id;
      update private.exam_item_replacements set reverted_at = now() where id = r.id;
    end if;
  end loop;
  if p_apply and report <> '[]' then update public.exams set version = version + 1 where id = e.id; end if;
  return report;
end $$;

-- Nhập lại gói gốc sau khi đã thay câu: so và giữ theo danh sách câu đã thay.
create function private.with_replacements(p_rows jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(case when not exists (select 1 from private.exam_item_replacements x join public.exams e on e.id = x.exam_id where e.code = r.value ->> 'code' and x.reverted_at is null) then r.value
    else jsonb_set(r.value, '{sections}', (select jsonb_agg(s.value || jsonb_build_object('items', (
        select jsonb_agg(coalesce((select jsonb_set(i.value, '{0}', to_jsonb(n.external_id)) from private.exam_item_replacements x join public.exams e on e.id = x.exam_id
            join private.questions o on o.id = x.old_question_id join private.questions n on n.id = x.new_question_id
            where e.code = r.value ->> 'code' and x.reverted_at is null and o.external_id = i.value ->> 0 and x.position = (i.value ->> 1)::integer), i.value) order by i.ordinality)
          from jsonb_array_elements(s.value -> 'items') with ordinality i)) order by s.ordinality)
      from jsonb_array_elements(r.value -> 'sections') with ordinality s)) end order by r.ordinality), '[]')
  from jsonb_array_elements(p_rows) with ordinality r
$$;

create or replace function public.import_content(p_kind text, p_rows jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare item jsonb; result record; report jsonb := '[]';
begin
  if p_kind = 'exam' then return private.import_base(p_kind, private.with_replacements(p_rows), p_apply); end if;
  if p_kind in ('course', 'module', 'media', 'lesson', 'issue') then return private.import_base(p_kind, p_rows, p_apply); end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    if p_kind like 'release%' then select * into result from private.import_release_row(p_kind, item, p_apply);
    elsif p_kind like 'topic\_%' then select * into result from private.import_topic_row(p_kind, item, p_apply);
    else select * into result from private.import_row(p_kind, item, p_apply); end if;
    report := report || jsonb_build_object('id', item ->> 'code', 'action', result.action, 'message', result.message);
  end loop;
  if p_apply and report @> '[{"action": "error"}]' then
    raise exception 'Có xung đột, chưa ghi gì: %', (select value from jsonb_array_elements(report) where value ->> 'action' = 'error' limit 1);
  end if;
  return report;
end $$;

-- Thu hồi một bản phát hành khi đề còn câu thay thì đề sẽ lẫn hai nội dung, nên phải hoàn tác câu thay trước.
create function private.guard_release_replacements() returns trigger
language plpgsql set search_path = '' as $$
declare code text;
begin
  select e.code into code from private.exam_item_replacements x join public.exams e on e.id = x.exam_id where e.course_id = new.course_id and x.reverted_at is null order by 1 limit 1;
  if found then raise exception 'Đề % còn câu đã thay, cần hoàn tác việc thay câu trước', code using errcode = 'restrict_violation'; end if;
  return new;
end $$;
create trigger guard_replacements before update of status on private.content_releases
  for each row when (new.status = 'rolled_back' and old.status = 'active') execute function private.guard_release_replacements();

-- Kho thpt_*: sửa câu thì bài đã làm vẫn thấy nội dung cũ ---------------------------------------

create table private.thpt_history (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('question', 'passage')),
  target_id text not null,
  data jsonb not null,
  replaced_at timestamptz not null default now()
);
comment on table private.thpt_history is 'Nội dung trước khi sửa, chỉ lưu khi đã có bài làm dùng tới';
create index on private.thpt_history (kind, target_id, id);
alter table private.thpt_history enable row level security;
create index thpt_attempts_questions on private.thpt_attempts using gin (question_ids);

create function private.thpt_keep_question(p_id text) returns void
language sql set search_path = '' as $$
  insert into private.thpt_history (kind, target_id, data)
    select 'question', q.id, to_jsonb(q) || jsonb_build_object('answer', to_jsonb(k)) from private.thpt_questions q left join private.thpt_answers k on k.question_id = q.id
    where q.id = p_id and exists (select 1 from private.thpt_attempts a where a.question_ids @> array[p_id])
$$;

-- Đổi nội dung thì đáp án đã duyệt phải duyệt lại.
create function private.thpt_question_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.thpt_keep_question(old.id);
  update private.thpt_answers set review_status = 'can_duyet', reviewed_by = null, reviewed_at = null, review_note = 'Nội dung câu đã đổi sau khi duyệt'
    where question_id = old.id and reviewed_at is not null;
  return new;
end $$;
create trigger keep_history before update on private.thpt_questions for each row
  when ((old.stem_html, old.arrange, old.options, old.content, old.section_id) is distinct from (new.stem_html, new.arrange, new.options, new.content, new.section_id))
  execute function private.thpt_question_changed();

-- Chỉ đáp án đổi: bài cũ đã giữ đáp án lúc làm, nên giữ luôn lời giải đi cùng đáp án đó.
create function private.thpt_answer_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.thpt_keep_question(old.question_id);
  return new;
end $$;
create trigger keep_history before update on private.thpt_answers for each row
  when (old.correct is not null and old.correct is distinct from new.correct) execute function private.thpt_answer_changed();

create function private.thpt_passage_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.thpt_attempts a join private.thpt_questions q on a.question_ids @> array[q.id] join private.thpt_sections s on s.id = q.section_id where s.passage_id = old.id) then
    insert into private.thpt_history (kind, target_id, data) values ('passage', old.id, to_jsonb(old)
      || jsonb_build_object('translation', coalesce((select paragraphs from private.thpt_passage_translations where passage_id = old.id), '[]')));
  end if;
  update private.thpt_answers k set review_status = 'can_duyet', reviewed_by = null, reviewed_at = null, review_note = 'Bài đọc đã đổi sau khi duyệt'
    from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where s.passage_id = old.id and k.question_id = q.id and k.reviewed_at is not null;
  return new;
end $$;
create trigger keep_history before update on private.thpt_passages for each row
  when ((old.blocks, old.title) is distinct from (new.blocks, new.title)) execute function private.thpt_passage_changed();

create function private.thpt_old(p_kind text, p_id text, p_at timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select h.data from private.thpt_history h where h.kind = p_kind and h.target_id = p_id and h.replaced_at > p_at order by h.id limit 1
$$;

create or replace function private.thpt_render(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a private.thpt_attempts; done boolean; v jsonb;
begin
  select * into a from private.thpt_attempts where id = p_attempt;
  done := a.submitted_at is not null;
  select jsonb_build_object(
    'id', a.id, 'mode', a.mode, 'exam_id', a.exam_id, 'set_key', a.set_key,
    'title', (select title from private.thpt_exams where id = coalesce(a.exam_id, split_part(a.set_key, '-S', 1))),
    'credit', (select max(e.credit) from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id where q.id = any(a.question_ids)),
    'started_at', a.started_at, 'deadline_at', a.deadline_at, 'submitted_at', a.submitted_at,
    'seconds_left', case when a.deadline_at is null or done then null
                         else greatest(0, floor(extract(epoch from a.deadline_at - now())))::int end,
    'question_count', cardinality(a.question_ids),
    'correct_count', a.correct_count, 'score', a.score, 'pending_count', a.pending_count,
    'sections', (select jsonb_agg(jsonb_build_object(
        'id', s.id, 'type', s.type, 'instruction', s.instruction,
        'passage', (select jsonb_build_object('id', p.id, 'genre', p.genre, 'title', coalesce(h.data ->> 'title', p.title), 'blocks', coalesce(h.data -> 'blocks', p.blocks))
             || case when done then jsonb_build_object('translation',
                  coalesce(h.data -> 'translation', (select t.paragraphs from private.thpt_passage_translations t where t.passage_id = p.id), '[]')) else '{}' end
             from private.thpt_passages p left join lateral (select private.thpt_old('passage', p.id, a.started_at) as data) h on true where p.id = s.passage_id),
        'questions', q.items) order by q.ord)
      from (
        select qq.section_id, min(u.ord) as ord, jsonb_agg(
          jsonb_build_object('id', qq.id, 'number', qq.number, 'position', u.ord, 'skill', qq.skill, 'stem_html', qq.stem_html,
            'arrange', qq.arrange, 'content', qq.content, 'options', qq.options,
            'max_points', private.thpt_max_points(ss.type, a.scoring, a.points_per_question),
            'choice', x.choice, 'flagged', coalesce(x.flagged, false))
          || case when done then jsonb_build_object(
               'correct', a.answer_key ->> qq.id, 'points', case when a.answer_key ? qq.id then coalesce(x.points, 0) end,
               'is_correct', case when a.answer_key ? qq.id then coalesce(x.is_correct, false) end, 'stem_vi', k.stem_vi,
               'explanation', case when k.review_status = 'ok' then k.explanation else '[]' end,
               'pending', not a.answer_key ? qq.id,
               'under_review', k.review_status <> 'ok') else '{}' end
          order by u.ord) as items
        from unnest(a.question_ids) with ordinality u(qid, ord)
        left join lateral (select private.thpt_old('question', u.qid, a.started_at) as data) h on true
        join lateral (select (jsonb_populate_record(q, h.data - 'answer')).* from private.thpt_questions q where q.id = u.qid) qq on true
        join private.thpt_sections ss on ss.id = qq.section_id
        join lateral (select (jsonb_populate_record(z, coalesce(nullif(h.data -> 'answer', 'null'), '{}'))).* from private.thpt_answers z where z.question_id = u.qid) k on true
        left join private.thpt_attempt_answers x on x.attempt_id = a.id and x.question_id = qq.id
        group by qq.section_id) q
      join private.thpt_sections s on s.id = q.section_id)
  ) into v;
  return v;
end $$;

-- Quyền -------------------------------------------------------------------------------------

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('admin_readiness', 'admin_course_readiness', 'import_readiness', 'import_question_versions', 'import_replace_items', 'import_undo_replacements') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to %I', f.sig, case when f.proname like 'admin%' then 'authenticated' else 'service_role' end);
  end loop;
end $$;
revoke all on all functions in schema private from public, anon, authenticated;
