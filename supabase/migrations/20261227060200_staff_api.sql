-- Hàm cho quản trị (duyệt học liệu, lớp, quyền học) và giáo viên (kết quả lớp mình).

create function app.require_admin() returns uuid
language plpgsql stable set search_path = '' as $$
declare me uuid := app.require_user();
begin
  if not app.is_admin() then perform app.fail(403, 'Cần quyền quản trị và xác thực hai lớp'); end if;
  return me;
end $$;

-- Tổng quan ------------------------------------------------------------------------

create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'status', c.status,
      'subject', (select name from public.subjects where id = c.subject_id),
      'modules', (select jsonb_agg(jsonb_build_object('code', m.code, 'title', m.title) order by m.position) from public.course_modules m where m.course_id = c.id),
      'lessons', (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id),
      'open_lessons', (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id and l.status = 'published'),
      'exams', (select count(*) from public.exams where course_id = c.id and status <> 'archived'),
      'open_exams', (select count(*) from public.exams where course_id = c.id and status = 'published')) || q.stats
    order by c.position, c.title), '[]')
  from public.courses c cross join lateral (
    select jsonb_build_object('questions', count(*), 'approved', count(*) filter (where b.review_status = 'approved'),
      'blocked', count(*) filter (where b.review_status = 'needs_review'),
      'with_key', count(*) filter (where b.has_key), 'with_draft_key', count(*) filter (where b.has_draft and not b.has_key),
      'with_issues', count(*) filter (where b.has_issue), 'missing_media', count(*) filter (where b.lacks_media),
      'ready', count(*) filter (where b.review_status = 'approved' and b.has_key and not b.has_issue and not b.lacks_media)) as stats
    from (select distinct on (q.id) q.review_status,
        exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing') as has_key,
        exists (select 1 from private.answer_proposals p where p.question_version_id = q.current_version_id and p.status in ('draft', 'verified')) as has_draft,
        exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null) as has_issue,
        exists (select 1 from private.question_media qm join private.media_assets a on a.id = qm.media_id
          where qm.question_version_id = q.current_version_id and a.verified_at is null) as lacks_media
      from private.exam_items i join public.exams e on e.id = i.exam_id join private.questions q on q.id = i.question_id
      where e.course_id = c.id) b) q);
end $$;

-- Đề và lý thuyết ---------------------------------------------------------------------

create function public.admin_module(p_module text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.course_modules;
begin
  perform app.require_admin();
  select * into m from public.course_modules where code = p_module;
  if not found then perform app.fail(404, 'Không tìm thấy học phần'); end if;
  return jsonb_build_object('code', m.code, 'title', m.title,
    'lessons', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'title', title, 'status', status) order by position), '[]')
                from public.lessons where module_id = m.id),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('code', e.code, 'title', e.title, 'status', e.status, 'kind', e.kind, 'version', e.version,
        'questions', (select count(*) from private.exam_items where exam_id = e.id and included),
        'ready', (select count(*) from private.exam_items i where i.exam_id = e.id and i.included and not exists (
          select 1 from private.exam_problems(e.id) p join private.questions q on q.external_id = p.question_code where q.id = i.question_id)))
        order by e.position, e.code), '[]')
      from public.exams e where e.module_id = m.id and e.status <> 'archived'));
end $$;

create function public.admin_exam(p_exam text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e public.exams;
begin
  perform app.require_admin();
  select * into e from public.exams where code = p_exam;
  if not found then perform app.fail(404, 'Không tìm thấy đề'); end if;
  return jsonb_build_object('code', e.code, 'title', e.title, 'status', e.status, 'kind', e.kind, 'version', e.version,
    'duration_seconds', e.duration_seconds, 'max_attempts', e.max_attempts, 'answer_policy', e.answer_policy,
    'answers_released_at', e.answers_released_at, 'settings_confirmed_at', e.settings_confirmed_at,
    'sections', (select jsonb_agg(jsonb_build_object('position', s.position, 'title', s.title, 'type', s.question_type, 'scoring', s.scoring,
        'questions', (select count(*) from private.exam_items i where i.exam_section_id = s.id and i.included)) order by s.position)
      from public.exam_sections s where s.exam_id = e.id),
    'problems', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question_code, 'problem', p.problem) order by p.question_code nulls first, p.problem), '[]')
      from private.exam_problems(e.id) p));
end $$;

-- p_scoring: {"1": {"points_per_question": ..}, ...} theo vị trí phần; chỉ đổi được khi đề còn nháp.
create function public.admin_update_exam(p_exam text, p_duration_seconds integer, p_max_attempts integer, p_answer_policy text, p_scoring jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare e public.exams; item record; s public.exam_sections;
begin
  perform app.require_admin();
  select * into e from public.exams where code = p_exam for update;
  if not found then perform app.fail(404, 'Không tìm thấy đề'); end if;
  if e.status <> 'draft' and (e.duration_seconds is distinct from p_duration_seconds) then
    perform app.fail(409, 'Đề đang mở, hãy đóng đề trước khi đổi thời gian');
  end if;
  for item in select key, value from jsonb_each(p_scoring) loop
    select * into s from public.exam_sections where exam_id = e.id and position = item.key::integer;
    if not found or jsonb_typeof(item.value -> 'points_per_question') is distinct from 'number' or (item.value ->> 'points_per_question')::numeric <= 0
       or (s.question_type = 'true_false_group' and (select count(*) filter (where jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric >= 0) <> 4
            from jsonb_array_elements(coalesce(item.value -> 'true_false_scale', '[]')) v)) then
      perform app.fail(400, 'Thang điểm không hợp lệ');
    end if;
    if s.scoring <> item.value then
      if e.status <> 'draft' then perform app.fail(409, 'Đề đang mở, hãy đóng đề trước khi đổi thang điểm'); end if;
      update public.exam_sections set scoring = item.value where id = s.id;
    end if;
  end loop;
  update public.exams set duration_seconds = p_duration_seconds, max_attempts = p_max_attempts, answer_policy = p_answer_policy,
    settings_confirmed_at = null, settings_confirmed_by = null where id = e.id;
end $$;

-- p_status: published hoặc archived; draft để đóng lại đề chưa ai làm.
create function public.admin_set_exam_status(p_exam text, p_status text, p_confirm_settings boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin();
begin
  if p_status = 'published' and not p_confirm_settings then
    perform app.fail(400, 'Cần xác nhận thời gian và thang điểm trước khi mở');
  end if;
  update public.exams set status = p_status,
      settings_confirmed_at = case when p_status = 'published' then now() else settings_confirmed_at end,
      settings_confirmed_by = case when p_status = 'published' then me else settings_confirmed_by end
    where code = p_exam;
  if not found then perform app.fail(404, 'Không tìm thấy đề'); end if;
end $$;

create function public.admin_release_answers(p_exam text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update public.exams set answers_released_at = now() where code = p_exam;
end $$;

create function public.admin_set_lesson_status(p_lesson text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if p_status = 'published' and exists (select 1 from public.lessons l join private.lesson_media lm on lm.lesson_id = l.id
      join private.media_assets m on m.id = lm.media_id where l.code = p_lesson and m.verified_at is null) then
    perform app.fail(409, 'Bài lý thuyết còn thiếu ảnh');
  end if;
  update public.lessons set status = p_status where code = p_lesson;
  if not found then perform app.fail(404, 'Không tìm thấy bài lý thuyết'); end if;
end $$;

create function public.admin_set_course_status(p_course text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update public.courses set status = p_status where code = p_course;
  if not found then perform app.fail(404, 'Không tìm thấy khóa học'); end if;
end $$;

-- Bài luyện con: gom các câu đã sẵn sàng của một bài luyện chưa duyệt xong. Không áp dụng cho đề thi.
create function public.admin_create_subset(p_exam text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); e public.exams; created public.exams; number integer; total integer;
begin
  select * into e from public.exams where code = p_exam for update;
  if not found then perform app.fail(404, 'Không tìm thấy bài'); end if;
  if e.kind <> 'practice' or e.parent_exam_id is not null then
    perform app.fail(400, 'Chỉ tách được bài luyện theo dạng. Đề thi phải đủ câu mới mở');
  end if;
  create temporary table ready_items on commit drop as
    select i.* from private.exam_items i join private.questions q on q.id = i.question_id
    where i.exam_id = e.id and i.included
      and not exists (select 1 from private.exam_problems(e.id) p where p.question_code = q.external_id)
      and not exists (select 1 from private.exam_items other join public.exams o on o.id = other.exam_id
        where o.parent_exam_id = e.id and o.status <> 'archived' and other.question_id = i.question_id);
  select count(*) into total from pg_temp.ready_items;
  if total = 0 then perform app.fail(409, 'Chưa có câu nào vừa sẵn sàng vừa chưa nằm trong bài con khác'); end if;
  select count(*) + 1 into number from public.exams where parent_exam_id = e.id;
  insert into public.exams (subject_id, course_id, module_id, mode, kind, code, title, position, duration_seconds, max_attempts, answer_policy, parent_exam_id, created_by)
    values (e.subject_id, e.course_id, e.module_id, 'fixed', 'practice', e.code || '.B' || number,
      e.title || ' – Bộ ' || number || ' (' || total || ' câu đã duyệt)', e.position, e.duration_seconds, e.max_attempts, e.answer_policy, e.id, me)
    returning * into created;
  insert into public.exam_sections (exam_id, position, title, question_type, scoring)
    select created.id, s.position, s.title, s.question_type, s.scoring from public.exam_sections s
    where s.exam_id = e.id and exists (select 1 from pg_temp.ready_items r where r.exam_section_id = s.id);
  insert into private.exam_items (exam_id, exam_section_id, question_id, question_version_id, position)
    select created.id, n.id, r.question_id, r.question_version_id, r.position
    from pg_temp.ready_items r join public.exam_sections s on s.id = r.exam_section_id
    join public.exam_sections n on n.exam_id = created.id and n.position = s.position;
  drop table pg_temp.ready_items;
  return created.code;
end $$;

-- Duyệt câu -----------------------------------------------------------------------------------

create function public.admin_questions(p_course text default null, p_module text default null, p_exam text default null, p_type text default null,
  p_status text default null, p_key text default null, p_issue text default null, p_search text default '',
  p_offset integer default 0, p_limit integer default 25) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform app.require_admin();
  with matched as (
    select q.id, q.external_id, q.type, q.review_status, q.current_version_id, s.label, s.page_start, s.page_end,
      exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing') as has_key,
      (select p.status from private.answer_proposals p where p.question_version_id = q.current_version_id order by p.revision desc limit 1) as proposal,
      (select count(*) from private.review_issues r where r.question_id = q.id and r.resolved_at is null) as issues
    from private.questions q
    join private.question_versions v on v.id = q.current_version_id
    left join lateral (select * from private.question_sources where question_id = q.id order by page_start limit 1) s on true
    where (p_type is null or q.type = p_type) and (p_status is null or q.review_status = p_status)
      and (coalesce(p_course, p_module, p_exam) is null or exists (
        select 1 from private.exam_items i join public.exams e on e.id = i.exam_id
        join public.course_modules m on m.id = e.module_id join public.courses c on c.id = m.course_id
        where i.question_id = q.id and (p_course is null or c.code = p_course) and (p_module is null or m.code = p_module) and (p_exam is null or e.code = p_exam)))
      and (p_issue is null or exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null and (p_issue = 'any' or r.code = p_issue)))
      and (btrim(p_search) = '' or q.external_id ilike '%' || btrim(p_search) || '%' or v.search_text ilike '%' || btrim(p_search) || '%')
  ), filtered as (
    select * from matched where case p_key when 'approved' then has_key when 'draft' then not has_key and proposal = 'draft'
      when 'verified' then not has_key and proposal = 'verified' when 'missing' then not has_key and coalesce(proposal, 'rejected') = 'rejected' else true end
  )
  select jsonb_build_object('total', (select count(*) from filtered), 'items', (select coalesce(jsonb_agg(jsonb_build_object(
      'code', external_id, 'type', type, 'status', review_status, 'label', label, 'page_start', page_start, 'page_end', page_end,
      'key', case when has_key then 'approved' when proposal in ('draft', 'verified') then proposal else 'missing' end, 'issues', issues) order by external_id), '[]')
    from (select * from filtered order by external_id offset greatest(p_offset, 0) limit least(greatest(p_limit, 1), 100)) page)) into result;
  return result;
end $$;

create function private.find_question(p_question text) returns private.questions
language plpgsql stable set search_path = '' as $$
declare q private.questions;
begin
  select * into q from private.questions where external_id = p_question;
  if not found then perform app.fail(404, 'Không tìm thấy câu hỏi'); end if;
  return q;
end $$;

create function public.admin_question(p_question text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q private.questions;
begin
  perform app.require_admin();
  q := private.find_question(p_question);
  return private.question_payload(q.current_version_id) || jsonb_build_object('code', q.external_id, 'status', q.review_status,
    'version', (select version from private.question_versions where id = q.current_version_id),
    'search_text', (select search_text from private.question_versions where id = q.current_version_id),
    'sources', (select jsonb_agg(jsonb_build_object('title', d.title, 'author', d.publisher, 'file_name', d.file_name, 'label', s.label, 'unit', s.unit,
        'page_start', s.page_start, 'page_end', s.page_end, 'regions', s.regions))
      from private.question_sources s join private.source_documents d on d.id = s.source_document_id where s.question_id = q.id),
    'key', (select jsonb_build_object('answer', answer, 'revision', revision, 'status', status, 'updated_at', updated_at)
            from private.answer_keys where question_version_id = q.current_version_id),
    'solution', (select content from private.solutions where question_version_id = q.current_version_id order by origin = 'teacher' desc limit 1),
    'proposals', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'revision', revision, 'answer', answer, 'explanation', explanation,
        'provenance', provenance, 'status', status, 'created_at', created_at) order by revision desc), '[]')
      from private.answer_proposals where question_version_id = q.current_version_id),
    'issues', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'detail', detail, 'resolved_at', resolved_at, 'note', resolution_note) order by created_at, code), '[]')
      from private.review_issues where question_id = q.id),
    'versions', (select jsonb_agg(jsonb_build_object('version', version, 'created_at', created_at) order by version desc) from private.question_versions where question_id = q.id),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('code', e.code, 'title', e.title, 'included', i.included, 'position', i.position) order by e.code), '[]')
      from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('to', r.to_status, 'at', r.created_at, 'by', (select full_name from public.profiles where user_id = r.actor_id)) order by r.created_at desc), '[]')
      from private.review_events r where r.question_id = q.id));
end $$;

-- Khi câu vừa sẵn sàng, các đề đang mở chuyển sang phiên bản mới. Lượt đang làm giữ phiên bản cũ.
create function private.refresh_exam_versions(target_question uuid) returns void
language plpgsql set search_path = '' as $$
begin
  with changed as (
    update private.exam_items i set question_version_id = q.current_version_id
    from private.questions q where q.id = target_question and i.question_id = q.id and i.question_version_id <> q.current_version_id
    returning i.exam_id)
  update public.exams set version = version + 1 where id in (select exam_id from changed);
end $$;

-- p_status: approved, needs_review (chặn, cần sửa), normalized (đưa về chờ duyệt).
create function public.admin_review_question(p_question text, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); q private.questions;
begin
  if p_status not in ('approved', 'needs_review', 'normalized') then perform app.fail(400, 'Trạng thái không hợp lệ'); end if;
  q := private.find_question(p_question);
  if p_status = 'approved' then
    if exists (select 1 from private.review_issues where question_id = q.id and resolved_at is null) then
      perform app.fail(409, 'Còn cờ kiểm duyệt chưa xử lý');
    end if;
    if exists (select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id
        where qm.question_version_id = q.current_version_id and m.verified_at is null) then
      perform app.fail(409, 'Câu còn thiếu ảnh');
    end if;
  elsif p_status = 'needs_review' then
    if coalesce(btrim(p_note), '') = '' then perform app.fail(400, 'Cần ghi lý do khi chặn câu'); end if;
    insert into private.review_issues (question_id, code, detail) values (q.id, 'manual_block', left(btrim(p_note), 1000));
  end if;
  update private.questions set review_status = p_status where id = q.id;
  if p_status = 'approved' then perform private.refresh_exam_versions(q.id); end if;
end $$;

create function public.admin_resolve_issue(p_issue uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin();
begin
  update private.review_issues set resolved_at = now(), resolved_by = me, resolution_note = nullif(btrim(p_note), '')
    where id = p_issue and resolved_at is null;
  if not found then perform app.fail(404, 'Cờ này đã được xử lý'); end if;
end $$;

create function private.add_proposal(version_id uuid, new_answer jsonb, new_explanation text, new_provenance text, author uuid) returns uuid
language sql set search_path = '' as $$
  insert into private.answer_proposals (question_version_id, revision, answer, explanation, provenance, created_by)
  select version_id, coalesce(max(revision), 0) + 1, new_answer, coalesce(new_explanation, ''), new_provenance, author
    from private.answer_proposals where question_version_id = version_id
  returning id
$$;

create function public.admin_save_answer(p_question text, p_answer jsonb, p_explanation text, p_provenance text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); q private.questions := private.find_question(p_question);
begin
  if coalesce(btrim(p_provenance), '') = '' then perform app.fail(400, 'Cần ghi nguồn của đáp án'); end if;
  perform 1 from private.question_versions where id = q.current_version_id for update;
  return private.add_proposal(q.current_version_id, p_answer, p_explanation, btrim(p_provenance), me);
end $$;

-- Duyệt là bước duy nhất biến bản nháp thành đáp án chấm bài.
create function private.set_proposal_status(target uuid, new_status text, me uuid) returns void
language plpgsql set search_path = '' as $$
declare p private.answer_proposals;
begin
  select * into p from private.answer_proposals where id = target for update;
  if not found then perform app.fail(404, 'Không tìm thấy bản đáp án'); end if;
  if p.status = 'approved' or new_status not in ('verified', 'approved', 'rejected') then
    perform app.fail(409, 'Bản đáp án đã duyệt thì không đổi trạng thái, hãy nhập bản mới');
  end if;
  update private.answer_proposals set status = new_status, reviewed_by = me, reviewed_at = now() where id = p.id;
  if new_status <> 'approved' then return; end if;
  insert into private.answer_keys (question_version_id, status, answer, confirmed_by)
    values (p.question_version_id, 'teacher_confirmed', p.answer, me::text)
    on conflict (question_version_id) do update set status = excluded.status, answer = excluded.answer, confirmed_by = excluded.confirmed_by,
      source_document_id = null, page_start = null, page_end = null;
  if p.explanation <> '' then
    insert into private.solutions (question_version_id, origin, content)
      values (p.question_version_id, 'teacher', jsonb_build_array(jsonb_build_object('kind', 'text', 'text', p.explanation)))
      on conflict (question_version_id, origin) do update set content = excluded.content;
  else
    delete from private.solutions where question_version_id = p.question_version_id and origin = 'teacher'; -- lời giải cũ có thể trái đáp án mới
  end if;
end $$;

create function public.admin_set_answer_status(p_proposal uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.set_proposal_status(p_proposal, p_status, app.require_admin());
end $$;

-- Duyệt hàng loạt chỉ nhận danh sách mã câu cụ thể mà đáp án đã được đánh dấu "đã kiểm tra".
create function public.admin_approve_answers(p_questions text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); target uuid; total integer := 0;
begin
  if cardinality(p_questions) > 100 then perform app.fail(400, 'Mỗi lần duyệt tối đa 100 câu'); end if;
  for target in select p.id from private.questions q cross join lateral (
      select id, status from private.answer_proposals where question_version_id = q.current_version_id order by revision desc limit 1) p
    where q.external_id = any (p_questions) and p.status = 'verified' loop
    perform private.set_proposal_status(target, 'approved', me);
    total := total + 1;
  end loop;
  return total;
end $$;

-- p_rows: [{"question_id", "question_version", "answer", "explanation"}]; answer là "A", {"a": true, ...} hoặc "4,41".
-- p_apply = false chỉ xem trước. Có dòng lỗi thì không ghi dòng nào.
create function public.admin_import_answers(p_rows jsonb, p_provenance text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.require_admin();
  item jsonb; q record; converted jsonb; latest private.answer_proposals; current_key jsonb; problem text; action text;
  seen text[] := '{}'; report jsonb := '[]'; errors integer := 0; pending jsonb := '[]';
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 1000 then
    perform app.fail(400, 'Mỗi lần nhập từ 1 đến 1.000 dòng');
  end if;
  if coalesce(btrim(p_provenance), '') = '' then perform app.fail(400, 'Cần ghi nguồn của đáp án'); end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    problem := null; action := 'insert'; converted := null; current_key := null;
    select questions.id, questions.external_id, questions.type, questions.current_version_id, v.version into q
      from private.questions join private.question_versions v on v.id = questions.current_version_id
      where questions.external_id = item ->> 'question_id';
    if not found then problem := 'Không có câu này';
    elsif q.external_id = any (seen) then problem := 'Trùng mã câu trong tệp';
    elsif coalesce(item ->> 'question_version', '1') <> q.version::text then problem := 'Phiên bản hiện tại của câu là ' || q.version;
    else
      converted := private.import_answer(q.type, item -> 'answer');
      problem := (private.answer_shape_problems(q.current_version_id, coalesce(converted, '{}')))[1];
      select * into latest from private.answer_proposals where question_version_id = q.current_version_id order by revision desc limit 1;
      if found and latest.answer = converted and latest.explanation = coalesce(item ->> 'explanation', '') then action := 'skip'; end if;
      select answer into current_key from private.answer_keys where question_version_id = q.current_version_id;
    end if;
    seen := seen || (item ->> 'question_id');
    if problem is not null then action := 'error'; errors := errors + 1; end if;
    report := report || jsonb_build_object('question_id', item ->> 'question_id', 'action', action, 'message', problem,
      'replaces_approved', current_key is not null and current_key <> converted);
    if action = 'insert' then pending := pending || jsonb_build_object('version', q.current_version_id, 'answer', converted, 'explanation', item ->> 'explanation'); end if;
  end loop;
  if p_apply and errors > 0 then perform app.fail(400, 'Có ' || errors || ' dòng lỗi, chưa ghi gì'); end if;
  if p_apply then
    perform private.add_proposal((value ->> 'version')::uuid, value -> 'answer', value ->> 'explanation', btrim(p_provenance), me)
      from jsonb_array_elements(pending);
  end if;
  return jsonb_build_object('applied', p_apply, 'errors', errors, 'rows', report);
end $$;

-- Đổi dạng viết gọn trong tệp học liệu sang dạng lưu trong database.
create function private.import_answer(q_type text, value jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when q_type = 'single_choice' and jsonb_typeof(value) = 'string' then jsonb_build_object('type', q_type, 'option', value)
    when q_type = 'true_false_group' and jsonb_typeof(value) = 'object' then jsonb_build_object('type', q_type, 'statements', value)
    when q_type = 'short_answer' and jsonb_typeof(value) = 'string' then jsonb_build_object('type', q_type, 'accepted', jsonb_build_array(value))
    when q_type = 'short_answer' and jsonb_typeof(value) = 'array' then jsonb_build_object('type', q_type, 'accepted', value)
  end
$$;

create function private.content_hash(stem jsonb, parts jsonb) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_array(stem, parts)::text, 'UTF8')), 'hex')
$$;

-- parts: [{"kind", "key", "content"}] theo thứ tự.
create function private.add_version(target_question uuid, new_stem jsonb, new_parts jsonb, new_search_text text) returns uuid
language plpgsql set search_path = '' as $$
declare created uuid;
begin
  insert into private.question_versions (question_id, version, stem, content_hash, search_text)
    select target_question, coalesce(max(version), 0) + 1, new_stem, private.content_hash(new_stem, new_parts), coalesce(new_search_text, '')
    from private.question_versions where question_id = target_question returning id into created;
  insert into private.question_parts (question_version_id, kind, key, content, position)
    select created, value ->> 'kind', value ->> 'key', nullif(value -> 'content', 'null'), ordinality
    from jsonb_array_elements(new_parts) with ordinality;
  insert into private.question_media (question_version_id, media_id)
    select distinct created, m.id from private.media_assets m join private.questions q on q.id = target_question and q.subject_id = m.subject_id
    where m.external_id in (select private.media_ids(new_stem) union
      select private.media_ids(value -> 'content') from jsonb_array_elements(new_parts) where jsonb_typeof(value -> 'content') = 'array');
  update private.question_versions set sealed_at = now() where id = created;
  return created;
end $$;

create function public.admin_edit_question(p_question text, p_stem jsonb, p_parts jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.require_admin();
  q private.questions := private.find_question(p_question);
  created uuid; old_key record;
begin
  perform 1 from private.questions where id = q.id for update;
  if exists (select 1 from private.question_versions where id = q.current_version_id and content_hash = private.content_hash(p_stem, p_parts)) then
    perform app.fail(409, 'Nội dung không thay đổi');
  end if;
  created := private.add_version(q.id, p_stem, p_parts, (select search_text from private.question_versions where id = q.current_version_id));
  -- Đáp án cũ chỉ được chép thành bản nháp: nội dung đổi thì phải kiểm tra lại.
  select k.answer, coalesce((select s.content -> 0 ->> 'text' from private.solutions s where s.question_version_id = q.current_version_id and s.origin = 'teacher'), '') as explanation
    into old_key from private.answer_keys k where k.question_version_id = q.current_version_id and k.answer is not null;
  if found and cardinality(private.answer_shape_problems(created, old_key.answer)) = 0 then
    perform private.add_proposal(created, old_key.answer, old_key.explanation, 'Chép từ phiên bản trước, cần kiểm tra lại', me);
  end if;
  update private.questions set current_version_id = created, review_status = 'normalized' where id = q.id;
  -- Đề nháp dùng ngay bản mới; đề đang mở đợi tới khi câu được duyệt lại.
  update private.exam_items i set question_version_id = created from public.exams e
    where i.question_id = q.id and e.id = i.exam_id and e.status = 'draft';
  return (select version from private.question_versions where id = created);
end $$;

-- Học sinh, lớp, quyền học ------------------------------------------------------------------------

create function public.admin_people(p_search text default '', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with matched as (
      select p.user_id, p.full_name, p.status, to_jsonb(u) ->> 'email' as email from public.profiles p join auth.users u on u.id = p.user_id
      where position(app.fold(btrim(p_search)) in app.fold(p.full_name || ' ' || coalesce(to_jsonb(u) ->> 'email', ''))) > 0)
    select jsonb_build_object('total', (select count(*) from matched), 'items', (select coalesce(jsonb_agg(to_jsonb(page) || jsonb_build_object(
        'roles', (select coalesce(jsonb_agg(role order by role), '[]') from public.user_roles r where r.user_id = page.user_id),
        'classes', (select coalesce(jsonb_agg(c.name order by c.name), '[]') from public.class_students s join public.classes c on c.id = s.class_id
                    where s.student_id = page.user_id and s.left_at is null)) order by full_name, email), '[]')
      from (select * from matched order by full_name, email offset greatest(p_offset, 0) limit 25) page)));
end $$;

create function public.admin_set_person_status(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user = app.require_admin() then perform app.fail(400, 'Không tự khóa tài khoản của mình'); end if;
  update public.profiles set status = p_status where user_id = p_user;
end $$;

create function public.admin_set_teacher(p_user uuid, p_is_teacher boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if p_is_teacher then insert into public.user_roles (user_id, role) values (p_user, 'teacher') on conflict do nothing;
  else delete from public.user_roles where user_id = p_user and role = 'teacher'; end if;
end $$;

create function public.admin_classes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'year', y.code, 'status', c.status,
      'students', (select coalesce(jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.full_name) order by p.full_name), '[]')
        from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = c.id and s.left_at is null),
      'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'subject', s.name) order by p.full_name), '[]')
        from public.class_teachers t join public.profiles p on p.user_id = t.teacher_id join public.subjects s on s.id = t.subject_id where t.class_id = c.id),
      'access', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'course', co.title, 'expires_at', r.expires_at) order by co.position), '[]')
        from public.access_rules r join public.courses co on co.id = r.course_id where r.class_id = c.id),
      'unused_codes', (select count(*) from private.activation_codes a where a.class_id = c.id and a.used_at is null and a.expires_at > now()))
    order by y.code desc, c.name), '[]')
  from public.classes c join public.academic_years y on y.id = c.academic_year_id);
end $$;

-- Năm học chạy từ tháng 9 tới hết tháng 8 năm sau.
create function public.admin_create_class(p_name text, p_year text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare year uuid; created uuid; first_year integer;
begin
  perform app.require_admin();
  if p_year !~ '^\d{4}-\d{4}$' or right(p_year, 4)::integer <> left(p_year, 4)::integer + 1 then perform app.fail(400, 'Năm học viết dạng 2026-2027'); end if;
  if coalesce(btrim(p_name), '') = '' then perform app.fail(400, 'Cần tên lớp'); end if;
  first_year := left(p_year, 4)::integer;
  insert into public.academic_years (code, starts_on, ends_on) values (p_year, make_date(first_year, 9, 1), make_date(first_year + 1, 8, 31)) on conflict (code) do nothing;
  select id into year from public.academic_years where code = p_year;
  if exists (select 1 from public.classes where academic_year_id = year and name = btrim(p_name)) then perform app.fail(409, 'Đã có lớp này'); end if;
  insert into public.classes (academic_year_id, name) values (year, btrim(p_name)) returning id into created;
  return created;
end $$;

-- Mã chỉ hiện một lần lúc tạo; database chỉ giữ dấu băm.
create function public.admin_create_codes(p_class uuid, p_count integer, p_days integer default 30) returns text[]
language plpgsql security definer set search_path = '' as $$
declare raw text; codes text[] := '{}';
begin
  perform app.require_admin();
  if p_count not between 1 and 100 or p_days not between 1 and 365 then perform app.fail(400, 'Tạo từ 1 đến 100 mã, hạn từ 1 đến 365 ngày'); end if;
  for i in 1..p_count loop
    raw := upper(left(replace(gen_random_uuid()::text, '-', ''), 12));
    insert into private.activation_codes (code_hash, class_id, expires_at) values (private.code_hash(raw), p_class, now() + make_interval(days => p_days));
    codes := codes || (substr(raw, 1, 4) || '-' || substr(raw, 5, 4) || '-' || substr(raw, 9, 4));
  end loop;
  return codes;
end $$;

create function public.admin_remove_student(p_class uuid, p_student uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update public.class_students set left_at = now() where class_id = p_class and student_id = p_student and left_at is null;
end $$;

create function public.admin_grant_course(p_course text, p_class uuid default null, p_student uuid default null, p_expires_at timestamptz default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare created uuid; course uuid;
begin
  perform app.require_admin();
  select id into course from public.courses where code = p_course;
  if not found then perform app.fail(404, 'Không tìm thấy khóa học'); end if;
  if num_nonnulls(p_class, p_student) <> 1 then perform app.fail(400, 'Chọn một lớp hoặc một học sinh'); end if;
  delete from public.access_rules where course_id = course and class_id is not distinct from p_class and student_id is not distinct from p_student;
  insert into public.access_rules (course_id, class_id, student_id, expires_at) values (course, p_class, p_student, p_expires_at) returning id into created;
  return created;
end $$;

create function public.admin_revoke_access(p_rule uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  delete from public.access_rules where id = p_rule;
end $$;

create function public.admin_assign_teacher(p_class uuid, p_teacher uuid, p_subject text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if not exists (select 1 from public.user_roles where user_id = p_teacher and role = 'teacher') then perform app.fail(400, 'Người này chưa có vai trò giáo viên'); end if;
  insert into public.class_teachers (class_id, teacher_id, subject_id) select p_class, p_teacher, id from public.subjects where code = p_subject on conflict do nothing;
end $$;

create function public.admin_remove_teacher(p_assignment uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  delete from public.class_teachers where id = p_assignment;
end $$;

-- Giáo viên -----------------------------------------------------------------------------------------

create function public.teacher_classes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  if not app.is_staff() then perform app.fail(403, 'Trang này dành cho giáo viên'); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'year', y.code,
      'students', (select count(*) from public.class_students s where s.class_id = c.id and s.left_at is null)) order by y.code desc, c.name), '[]')
    from public.classes c join public.academic_years y on y.id = c.academic_year_id
    where c.status = 'active' and (app.teaches_class(c.id) or app.is_admin()));
end $$;

create function public.class_report(p_class uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); student uuid;
begin
  if not (app.teaches_class(p_class) or app.is_admin()) then perform app.fail(403, 'Bạn không phụ trách lớp này'); end if;
  for student in select student_id from public.class_students where class_id = p_class and left_at is null loop
    perform private.finalize_expired(student);
  end loop;
  return jsonb_build_object('name', (select name from public.classes where id = p_class),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.full_name,
        'attempts', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', coalesce(e.title, 'Luyện lại câu sai'), 'score', t.score,
            'max_score', t.max_score, 'status', t.status, 'submitted_at', t.submitted_at) order by t.started_at desc), '[]')
          from (select * from public.attempts a where a.student_id = p.user_id and not a.is_preview
              and (app.is_admin() or app.teaches_student(a.student_id, a.subject_id)) order by a.started_at desc limit 50) t
          left join public.exams e on e.id = t.exam_id)) order by p.full_name), '[]')
      from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = p_class and s.left_at is null));
end $$;

-- Import học liệu ---------------------------------------------------------------------------------------
-- Chỉ công cụ dùng khóa secret gọi được. Nhập lại nhiều lần cho cùng kết quả:
-- giống thì bỏ qua, khác thì tạo phiên bản mới hoặc báo xung đột, không bao giờ ghi đè bản đã duyệt.

create function public.import_content(p_kind text, p_rows jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare
  item jsonb; report jsonb := '[]'; action text; message text; item_code text;
  found_id uuid; subject uuid; parent uuid; topic uuid; document uuid; version_id uuid; section uuid;
  existing record; part jsonb; entry jsonb; actual jsonb;
begin
  for item in select value from jsonb_array_elements(p_rows) loop
    item_code := item ->> 'code'; action := 'insert'; message := null; found_id := null;
    case p_kind
    when 'source' then
      select * into existing from private.source_documents where external_id = item_code;
      if found then
        action := case when existing.sha256 = item ->> 'sha256' then 'skip' else 'error' end;
        message := case when action = 'error' then 'Đã có nguồn cùng mã nhưng khác tệp' end;
      elsif p_apply then
        insert into private.source_documents (external_id, subject_id, title, file_name, sha256, page_count, publisher, answer_availability, rights_note)
          select item_code, id, item ->> 'title', item ->> 'file_name', item ->> 'sha256', (item ->> 'page_count')::integer, item ->> 'author', 'none', item ->> 'rights_note'
          from public.subjects where subjects.code = item ->> 'subject';
      end if;
    when 'course' then
      select * into existing from public.courses c where c.code = item ->> 'code';
      if found then action := case when existing.title = item ->> 'title' and existing.kind = item ->> 'kind' then 'skip' else 'error' end;
        message := case when action = 'error' then 'Khóa đã có với tên hoặc loại khác' end;
      elsif p_apply then
        insert into public.courses (subject_id, code, title, kind, position)
          select id, item ->> 'code', item ->> 'title', item ->> 'kind', (item ->> 'position')::integer from public.subjects where subjects.code = item ->> 'subject';
      end if;
    when 'module' then
      select m.*, c.code as course into existing from public.course_modules m join public.courses c on c.id = m.course_id where m.code = item ->> 'code';
      if found then action := case when existing.course = item ->> 'course' then 'skip' else 'error' end;
        message := case when action = 'error' then 'Học phần đã thuộc khóa khác' end;
      elsif p_apply then
        select c.id, c.subject_id into strict parent, subject from public.courses c where c.code = item ->> 'course';
        topic := null;
        if (item ->> 'is_topic')::boolean then
          insert into public.topics (subject_id, code, title, position) values (subject, lower(item_code), item ->> 'title', (item ->> 'position')::integer) returning id into topic;
          insert into public.course_topics (course_id, topic_id, subject_id, position) values (parent, topic, subject, (item ->> 'position')::integer);
        end if;
        insert into public.course_modules (course_id, topic_id, code, title, position) values (parent, topic, item_code, item ->> 'title', (item ->> 'position')::integer);
      end if;
    when 'media' then
      select * into existing from private.media_assets where external_id = item_code;
      if found then
        action := case when existing.sha256 <> item ->> 'sha256' then 'error' when existing.verified_at is null and (item ->> 'verified')::boolean then 'update' else 'skip' end;
        message := case when action = 'error' then 'Ảnh cùng mã đã có nhưng khác nội dung' end;
        if action = 'update' and p_apply then update private.media_assets set verified_at = now() where id = existing.id; end if;
      elsif p_apply then
        insert into private.media_assets (external_id, subject_id, kind, file_name, mime_type, sha256, storage_path, width, height, alt_text, source_document_id, page_start, page_end, verified_at)
          select item_code, d.subject_id, 'image', item ->> 'file_name', item ->> 'mime_type', item ->> 'sha256', item ->> 'storage_path', (item ->> 'width')::integer,
            (item ->> 'height')::integer, item ->> 'alt', d.id, (item ->> 'page')::integer, (item ->> 'page')::integer, case when (item ->> 'verified')::boolean then now() end
          from private.source_documents d where d.external_id = item ->> 'source';
      end if;
    when 'lesson' then
      select l.*, k.content into existing from public.lessons l left join private.lesson_contents k on k.lesson_id = l.id where l.code = item ->> 'code';
      if found then action := case when existing.content = item -> 'content' then 'skip' else 'error' end;
        message := case when action = 'error' then 'Bài lý thuyết đã có với nội dung khác' end;
      elsif p_apply then
        insert into public.lessons (module_id, code, title, position)
          select m.id, item ->> 'code', item ->> 'title', (item ->> 'position')::integer from public.course_modules m where m.code = item ->> 'module' returning id into strict found_id;
        insert into private.lesson_contents (lesson_id, content, source_document_id, page_start, page_end)
          select found_id, item -> 'content', id, (item ->> 'page_start')::integer, (item ->> 'page_end')::integer from private.source_documents where external_id = item ->> 'source';
        insert into private.lesson_media (lesson_id, media_id) select distinct found_id, id from private.media_assets where external_id in (select private.media_ids(item -> 'content'));
        if (select count(*) from private.lesson_media where lesson_id = found_id) <> (select count(distinct x) from private.media_ids(item -> 'content') x) then
          raise exception 'Bài % thiếu ảnh', item_code;
        end if;
      end if;
    when 'question' then
      select * into existing from private.questions where external_id = item_code;
      if found then
        found_id := existing.id;
        if existing.type <> item ->> 'type' then action := 'error'; message := 'Câu đã có với dạng khác';
        elsif exists (select 1 from private.question_versions v where v.question_id = existing.id and v.content_hash = private.content_hash(item -> 'stem', item -> 'parts')) then action := 'skip';
        else action := 'update'; message := 'Nội dung khác bản đã nhập: tạo phiên bản mới, phải duyệt lại';
          if p_apply then
            version_id := private.add_version(existing.id, item -> 'stem', item -> 'parts', item ->> 'search_text');
            update private.questions set current_version_id = version_id, review_status = 'normalized' where id = existing.id;
            update private.exam_items i set question_version_id = version_id from public.exams e where i.question_id = existing.id and e.id = i.exam_id and e.status = 'draft';
          end if;
        end if;
      elsif p_apply then
        select d.id, d.subject_id into strict document, subject from private.source_documents d where d.external_id = item ->> 'source';
        insert into private.questions (external_id, subject_id, type) values (item_code, subject, item ->> 'type') returning id into found_id;
        insert into private.question_sources (question_id, source_document_id, page_start, page_end, label, unit, ordinal, regions)
          values (found_id, document, (item ->> 'page_start')::integer, (item ->> 'page_end')::integer, item ->> 'label', item ->> 'unit', (item ->> 'ordinal')::integer, item -> 'regions');
        version_id := private.add_version(found_id, item -> 'stem', item -> 'parts', item ->> 'search_text');
        update private.questions set current_version_id = version_id, review_status = item ->> 'status' where id = found_id;
        insert into private.question_topics (question_id, topic_id, subject_id, is_primary)
          select found_id, m.topic_id, subject, true from public.course_modules m where m.code = item ->> 'module' and m.topic_id is not null;
      end if;
    when 'issue' then
      if exists (select 1 from private.review_issues where external_id = item_code) then action := 'skip';
      elsif p_apply then
        insert into private.review_issues (external_id, question_id, code, detail)
          values (item_code, (private.find_question(item ->> 'question')).id, item ->> 'issue', item ->> 'detail');
      end if;
    when 'answer' then
      select q.type, q.current_version_id into existing from private.questions q where q.external_id = item ->> 'question';
      if not found then
        if p_apply then raise exception 'Không có câu %', item ->> 'question'; end if;
      elsif exists (select 1 from private.answer_proposals p where p.question_version_id = existing.current_version_id
          and p.answer = private.import_answer(existing.type, item -> 'answer') and p.explanation = item ->> 'explanation') then action := 'skip';
      elsif p_apply then
        perform private.add_proposal(existing.current_version_id, private.import_answer(existing.type, item -> 'answer'), item ->> 'explanation', item ->> 'provenance', null);
      end if;
    when 'exam' then
      select e.* into existing from public.exams e where e.code = item ->> 'code';
      if found then
        select jsonb_agg(jsonb_build_object('title', s.title, 'type', s.question_type, 'items', (
            select jsonb_agg(jsonb_build_array(q.external_id, i.position, i.included) order by i.position)
            from private.exam_items i join private.questions q on q.id = i.question_id where i.exam_section_id = s.id)) order by s.position)
          into actual from public.exam_sections s where s.exam_id = existing.id;
        if actual = (select jsonb_agg(value - 'scoring' order by ordinality) from jsonb_array_elements(item -> 'sections') with ordinality) then action := 'skip';
        else action := 'error'; message := 'Đề đã có với danh sách câu khác'; end if;
      elsif p_apply then
        insert into public.exams (subject_id, course_id, module_id, mode, kind, code, title, position, duration_seconds)
          select c.subject_id, c.id, m.id, 'fixed', item ->> 'kind', item ->> 'code', item ->> 'title', (item ->> 'position')::integer, (item ->> 'duration_seconds')::integer
          from public.course_modules m join public.courses c on c.id = m.course_id where m.code = item ->> 'module' returning id into strict found_id;
        for part, parent in select value, null::uuid from jsonb_array_elements(item -> 'sections') loop
          insert into public.exam_sections (exam_id, position, title, question_type, scoring)
            select found_id, coalesce(max(position), 0) + 1, part ->> 'title', part ->> 'type', part -> 'scoring' from public.exam_sections where exam_id = found_id
            returning id into section;
          for entry in select value from jsonb_array_elements(part -> 'items') loop
            insert into private.exam_items (exam_id, exam_section_id, question_id, question_version_id, position, included)
              select found_id, section, q.id, q.current_version_id, (entry ->> 1)::integer, (entry ->> 2)::boolean from private.find_question(entry ->> 0) q;
          end loop;
        end loop;
      end if;
    else raise exception 'Loại dữ liệu không hỗ trợ: %', p_kind;
    end case;
    report := report || jsonb_build_object('id', item_code, 'action', action, 'message', message);
  end loop;
  if p_apply and report @> '[{"action": "error"}]' then
    raise exception 'Có xung đột, chưa ghi gì: %', (select value from jsonb_array_elements(report) where value ->> 'action' = 'error' limit 1);
  end if;
  return report;
end $$;

create function public.import_start(p_subject text, p_apply boolean, p_summary jsonb) returns uuid
language sql security definer set search_path = '' as $$
  insert into private.import_batches (subject_id, mode, summary)
    select id, case when p_apply then 'apply' else 'dry_run' end, p_summary from public.subjects where code = p_subject returning id
$$;

create function public.import_finish(p_batch uuid, p_status text, p_summary jsonb) returns void
language sql security definer set search_path = '' as $$
  update private.import_batches set status = p_status, summary = summary || p_summary, finished_at = now() where id = p_batch
$$;

-- Đếm lại từ database, để so với số trong gói học liệu.
create function public.import_counts(p_source text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with doc as (select id from private.source_documents where external_id = p_source),
  bank as (select q.* from private.questions q join private.question_sources s on s.question_id = q.id where s.source_document_id = (select id from doc)),
  used as (select distinct e.* from public.exams e join private.exam_items i on i.exam_id = e.id join bank on bank.id = i.question_id where e.parent_exam_id is null)
  select jsonb_build_object(
    'courses', (select count(distinct course_id) from used),
    'modules', (select count(*) from public.course_modules where course_id in (select course_id from used)),
    'lessons', (select count(*) from private.lesson_contents where source_document_id = (select id from doc)),
    'exercises', (select count(*) from used),
    'sections', (select count(*) from public.exam_sections where exam_id in (select id from used)),
    'questions', (select count(*) from bank),
    'exercise_questions', (select count(*) from private.exam_items where exam_id in (select id from used)),
    'included', (select count(*) from private.exam_items where included and exam_id in (select id from used)),
    'answer_drafts', (select count(*) from private.answer_proposals p join bank on bank.current_version_id = p.question_version_id),
    'answer_keys', (select count(*) from private.answer_keys k join bank on bank.current_version_id = k.question_version_id where k.status <> 'missing'),
    'review_issues', (select count(*) from private.review_issues r join bank on bank.id = r.question_id where r.external_id is not null),
    'blocked', (select count(*) from bank where review_status = 'needs_review'),
    'approved', (select count(*) from bank where review_status = 'approved'),
    'media', (select count(*) from private.media_assets where source_document_id = (select id from doc)),
    'media_verified', (select count(*) from private.media_assets where source_document_id = (select id from doc) and verified_at is not null),
    'types', (select jsonb_object_agg(type, n) from (select type, count(*) n from bank group by type) t))
$$;

do $$
declare fn text;
begin
  for fn in select p.oid::regprocedure::text from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace and (p.proname like 'admin\_%' or p.proname in ('teacher_classes', 'class_report')) loop
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end $$;
grant execute on function public.import_content(text, jsonb, boolean), public.import_start(text, boolean, jsonb),
  public.import_finish(uuid, text, jsonb), public.import_counts(text) to service_role;
