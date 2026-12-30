-- Hoàn tác 20261230150000_question_formats.sql: bỏ câu nhiều đáp án, kéo thả và thang tính theo cả câu.
-- Dừng lại nếu kho còn câu thuộc hai dạng mới: phải hoàn tác đợt nhập trước.
begin;
do $$ begin
  if exists (select 1 from private.questions where type in ('multiple_choice', 'drag_drop')) then raise exception 'Còn câu nhiều đáp án hoặc kéo thả trong kho'; end if;
end $$;

-- Các hàm trở về bản trước.
CREATE OR REPLACE FUNCTION public.admin_update_exam(p_exam text, p_duration_seconds integer, p_max_attempts integer, p_answer_policy text, p_scoring jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION private.answer_shape_problems(version_id uuid, a jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  q_type text;
  is_valid boolean;
  expected text[];
begin
  select q.type into strict q_type from private.question_versions v
    join private.questions q on q.id = v.question_id where v.id = version_id;
  if a is null then return '{}'; end if; -- thiếu đáp án không phải lỗi, chỉ không được phát hành
  if a ->> 'type' is distinct from q_type then return array['Đáp án không cùng dạng với câu hỏi']; end if;

  select coalesce(array_agg(key order by key), '{}') into expected from private.question_parts
    where question_version_id = version_id
      and kind = case q_type when 'single_choice' then 'option' when 'true_false_group' then 'statement' else 'blank' end;

  if q_type = 'single_choice' then
    is_valid := a ->> 'option' = any (expected);
  elsif q_type = 'true_false_group' then
    is_valid := jsonb_typeof(a -> 'statements') = 'object'
      and (select array_agg(key order by key) = expected and bool_and(jsonb_typeof(value) = 'boolean')
           from jsonb_each(case jsonb_typeof(a -> 'statements') when 'object' then a -> 'statements' else '{}' end));
  elsif q_type = 'fill_blank' then
    is_valid := jsonb_typeof(a -> 'blanks') = 'object'
      and (select array_agg(key order by key) = expected
             and bool_and(jsonb_typeof(value) = 'array' and value <> '[]')
           from jsonb_each(case jsonb_typeof(a -> 'blanks') when 'object' then a -> 'blanks' else '{}' end))
      -- Ô chọn: đáp án phải là một phương án của chính ô đó.
      and not exists (
        select 1 from jsonb_each(case jsonb_typeof(a -> 'blanks') when 'object' then a -> 'blanks' else '{}' end) b,
          jsonb_array_elements_text(case jsonb_typeof(b.value) when 'array' then b.value else '[]' end) accepted
        where exists (select 1 from private.question_parts o
                where o.question_version_id = version_id and o.kind = 'option' and o.parent_key = b.key)
          and not exists (select 1 from private.question_parts o
                where o.question_version_id = version_id and o.kind = 'option' and o.parent_key = b.key and o.key = accepted));
  elsif q_type = 'short_answer' then
    is_valid := jsonb_typeof(a -> 'accepted') = 'array' and a -> 'accepted' <> '[]'
      and not exists (
        select 1 from jsonb_array_elements(case jsonb_typeof(a -> 'accepted') when 'array' then a -> 'accepted' else '[]' end) item
        where jsonb_typeof(item) <> 'string' or btrim(item #>> '{}') = '' or length(item #>> '{}') > 100);
  else
    is_valid := jsonb_typeof(a -> 'value') = 'number' and jsonb_typeof(a -> 'tolerance') = 'number'
      and (a ->> 'tolerance')::numeric >= 0;
  end if;
  if not coalesce(is_valid, false) then return array['Đáp án không khớp với các phần của câu hỏi']; end if;
  return '{}';
end $function$;
CREATE OR REPLACE FUNCTION private.clean_response(q_type text, version_id uuid, answer jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  cleaned jsonb;
  field text := case q_type when 'single_choice' then 'option' when 'true_false_group' then 'statements' else 'text' end;
begin
  if answer is null or answer = 'null' or answer = '{}' then return '{}'; end if;
  if jsonb_typeof(answer) <> 'object' or answer - field <> '{}' then
    perform app.fail(400, 'Câu trả lời không hợp lệ');
  end if;
  if answer -> field = 'null' then return '{}'; end if;
  if q_type = 'single_choice' then
    if not exists (select 1 from private.question_parts p where p.question_version_id = version_id
        and p.kind = 'option' and to_jsonb(p.key) = answer -> 'option') then
      perform app.fail(400, 'Phương án không hợp lệ');
    end if;
    return answer;
  elsif q_type = 'true_false_group' then
    if jsonb_typeof(answer -> 'statements') <> 'object' then perform app.fail(400, 'Câu trả lời không hợp lệ'); end if;
    cleaned := jsonb_strip_nulls(answer -> 'statements');
    if exists (select 1 from jsonb_each(cleaned) e where jsonb_typeof(e.value) <> 'boolean' or not exists (
        select 1 from private.question_parts p where p.question_version_id = version_id and p.kind = 'statement' and p.key = e.key)) then
      perform app.fail(400, 'Câu trả lời không hợp lệ');
    end if;
    return case when cleaned = '{}' then '{}' else jsonb_build_object('statements', cleaned) end;
  end if;
  if jsonb_typeof(answer -> 'text') <> 'string' or length(answer ->> 'text') > 100 then
    perform app.fail(400, 'Câu trả lời quá dài hoặc không hợp lệ');
  end if;
  return case when btrim(answer ->> 'text') = '' then '{}' else answer end;
end $function$;
CREATE OR REPLACE FUNCTION private.exam_findings(target_exam uuid)
 RETURNS TABLE(question_code text, code text, message text, stage text, blocking boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
  union all select distinct i.code, 'reported_error', 'Lỗi đã được xác nhận từ báo lỗi, chưa sửa xong', 'review', true from items i join private.error_cases c on c.question = i.id::text
    where c.blocking and c.version = private.bank_mark(i.version_id)
  union all select i.code, 'not_approved', 'Nội dung chưa duyệt', case when review_status = 'needs_review' then 'review' else 'release' end, true from items i where review_status <> 'approved'
  union all select i.code, 'old_version', 'Đề đang dùng phiên bản cũ của câu', 'release', true from items i where current_version_id is distinct from version_id
  union all select i.code, 'not_sealed', 'Phiên bản câu chưa khóa', 'release', true from items i where sealed_at is null
  union all select i.code, 'answer_not_approved', 'Chưa có đáp án được duyệt', 'release', true from items i where key_id is null
  union all select null, 'note_pending', 'Chưa xác nhận các hằng số in ở đầu đề', 'release', true from private.exam_notes where exam_id = target_exam and confirmed_at is null
  union all select i.code, 'source_note_pending', 'Chưa xác nhận hằng số in ở đầu đề gốc của câu này', 'release', true from items i where private.source_note_pending(i.id, target_exam)
  union all select null, 'rights_pending', 'Chưa xác nhận quyền sử dụng tài liệu nguồn', 'release', true where exists (select 1 from items where private.rights_pending(items.id))
$function$;
CREATE OR REPLACE FUNCTION private.grade_answer(q_type text, answer_key jsonb, response jsonb, scoring jsonb, OUT is_correct boolean, OUT points numeric, OUT detail jsonb)
 RETURNS record
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare correct_count integer;
begin
  if q_type = 'single_choice' then
    is_correct := coalesce(response ->> 'option' = answer_key ->> 'option', false);
  elsif q_type = 'short_answer' then
    is_correct := coalesce(btrim(response ->> 'text') <> '' and exists (
      select 1 from jsonb_array_elements_text(answer_key -> 'accepted') accepted
      where private.same_short_answer(response ->> 'text', accepted)), false);
  elsif q_type = 'true_false_group' then
    select jsonb_object_agg(k.key, r.value = k.value), count(*) filter (where r.value = k.value), coalesce(bool_and(coalesce(r.value = k.value, false)), false)
      into detail, correct_count, is_correct
      from jsonb_each(answer_key -> 'statements') k
      left join jsonb_each(coalesce(response -> 'statements', '{}')) r on r.key = k.key;
    detail := jsonb_build_object('statements', detail);
    points := case when correct_count = 0 then 0 else (scoring -> 'true_false_scale' ->> (correct_count - 1))::numeric end;
    return;
  else
    raise exception 'Chưa có cách chấm dạng %', q_type;
  end if;
  points := case when is_correct then (scoring ->> 'points_per_question')::numeric else 0 end;
end $function$;
CREATE OR REPLACE FUNCTION private.import_answer(q_type text, value jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when q_type = 'single_choice' and jsonb_typeof(value) = 'string' then jsonb_build_object('type', q_type, 'option', value)
    when q_type = 'true_false_group' and jsonb_typeof(value) = 'object' then jsonb_build_object('type', q_type, 'statements', value)
    when q_type = 'short_answer' and jsonb_typeof(value) = 'string' then jsonb_build_object('type', q_type, 'accepted', jsonb_build_array(value))
    when q_type = 'short_answer' and jsonb_typeof(value) = 'array' then jsonb_build_object('type', q_type, 'accepted', value)
  end
$function$;
CREATE OR REPLACE FUNCTION private.max_points(q_type text, scoring jsonb)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when q_type = 'true_false_group' then (scoring -> 'true_false_scale' ->> -1)::numeric
    else (scoring ->> 'points_per_question')::numeric end
$function$;
CREATE OR REPLACE FUNCTION private.new_review_set(p_user uuid, p_subject uuid, p_engine text, p_picked jsonb, p_resource text, p_client_id uuid, p_title text, p_topic uuid, p_source uuid, p_origin text DEFAULT 'notebook'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare created uuid; ids text[]; w numeric;
begin
  if p_engine = 'reading' then
    -- Bài điền ô trống phải làm trọn cả đoạn, nên một câu kéo theo các ô còn lại của đoạn.
    select array_agg(z.id order by z.n, z.number) into ids from (select distinct on (m.id) m.id, m.number, (p ->> 'n')::integer as n
      from jsonb_array_elements(p_picked) p join private.thpt_questions q on q.id = p ->> 'pick' join private.thpt_sections s on s.id = q.section_id
      join private.thpt_questions m on m.id = q.id or (s.type like 'cloze\_%' and m.section_id = s.id) order by m.id, (p ->> 'n')::integer) z;
    w := round(10.0 / cardinality(ids), 4);
    insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question, scoring, resource_id, origin, origin_attempt)
      values (p_user, p_client_id, 'practice', ids, private.thpt_keys(ids), w,
        jsonb_build_object('single_choice', w, 'short_answer', w, 'true_false', jsonb_build_array(0, w / 4, w / 2, w * 3 / 4, w)), p_resource, p_origin, p_source) returning id into created;
  else
    insert into public.attempts (student_id, subject_id, kind, client_id, topic_id, title, resource_id, origin, origin_attempt)
      values (p_user, p_subject, 'practice', p_client_id, p_topic, p_title, p_resource, p_origin, p_source) returning id into created;
    insert into private.attempt_items (attempt_id, question_version_id, position, section_title, scoring, answer_key, answer_revision, note)
      select created, v.id, (p ->> 'n')::integer, case p_origin when 'mission' then 'Câu hỏi' else 'Câu trong sổ' end, '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}', k.answer, k.revision, private.question_note(v.id, null, false)
      from jsonb_array_elements(p_picked) p join private.question_versions v on v.id::text = p ->> 'pick' join private.answer_keys k on k.question_version_id = v.id;
  end if;
  insert into private.practice_picks (attempt_id, question, position, reason) select created, p ->> 'question', (p ->> 'n')::integer, p ->> 'reason' from jsonb_array_elements(p_picked) p;
  return created;
end $function$;
CREATE OR REPLACE FUNCTION private.practice_pool(target_course uuid, preview boolean)
 RETURNS TABLE(question_id uuid, version_id uuid, code text, type text, difficulty smallint, cluster text, unit text, unit_position integer, topic_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with course_tree as (
    select tree.id from public.course_topics ct cross join lateral private.topic_tree(ct.topic_id) as tree(id) where ct.course_id = target_course
  )
  select q.id, q.current_version_id, q.external_id, q.type, q.difficulty, coalesce(q.duplicate_cluster, q.external_id),
      coalesce(g.external_id, q.external_id), coalesce(q.group_position, 0), qt.topic_id
  from private.questions q
  join private.question_topics qt on qt.question_id = q.id and qt.is_primary
  left join private.question_groups g on g.id = q.group_id
  where qt.topic_id in (select id from course_tree)
    and not exists (select 1 from private.entry_questions n where n.question_id = q.id) -- câu soạn riêng cho bài đầu vào
    and q.type in ('single_choice', 'true_false_group', 'short_answer')
    and not exists (select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id
      where qm.question_version_id = q.current_version_id and m.verified_at is null)
    and case when preview then q.is_vetted and q.review_status in ('normalized', 'approved') and (
        exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing')
        or exists (select 1 from private.answer_proposals p where p.question_version_id = q.current_version_id and p.status <> 'rejected'))
      else q.review_status = 'approved'
        and exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing')
        and not exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null)
        and not exists (select 1 from private.exam_items i join private.exam_notes n on n.exam_id = i.exam_id where i.question_id = q.id and n.confirmed_at is null)
        -- Câu chỉ nằm trong đề dành cho quản trị viên thì học sinh không gặp khi luyện ngẫu nhiên.
        and (not exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id and e.restricted_at is not null)
          or exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id and e.status = 'published'))
        and not private.rights_pending(q.id) end
$function$;
CREATE OR REPLACE FUNCTION private.question_payload(version_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('type', q.type, 'stem', v.stem,
    'parts', (select coalesce(jsonb_agg(jsonb_build_object('kind', p.kind, 'key', p.key, 'content', p.content) order by p.position), '[]')
              from private.question_parts p where p.question_version_id = v.id),
    'context', (select jsonb_build_object('id', g.id, 'content', g.stimulus) from private.question_group_versions g where g.id = v.group_version_id),
    'media', private.media_payload(array(select media_id from private.question_media where question_version_id = v.id
      union select media_id from private.question_group_media where group_version_id = v.group_version_id)))
  from private.question_versions v join private.questions q on q.id = v.question_id where v.id = version_id
$function$;
CREATE OR REPLACE FUNCTION private.structure_problems(version_id uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  q record;
  problems text[] := '{}';
  part_kinds text[];
  top_options integer;
begin
  select questions.type, questions.group_id, versions.group_version_id, versions.stem into strict q
    from private.question_versions versions join private.questions on questions.id = versions.question_id
    where versions.id = version_id;
  select coalesce(array_agg(distinct kind order by kind), '{}'),
         count(*) filter (where kind = 'option' and parent_key is null)
    into part_kinds, top_options
    from private.question_parts where question_version_id = version_id;

  if q.type = 'single_choice' and (part_kinds <> '{option}' or top_options < 2
      or exists (select 1 from private.question_parts where question_version_id = version_id and parent_key is not null)) then
    problems := problems || 'Câu một đáp án cần ít nhất hai phương án và không có phần khác'::text;
  elsif q.type = 'true_false_group' and part_kinds <> '{statement}' then
    problems := problems || 'Câu đúng sai cần ít nhất một ý và không có phần khác'::text;
  elsif q.type in ('short_answer', 'numeric') and part_kinds <> '{}' then
    problems := problems || 'Câu trả lời ngắn và câu hỏi số không có phương án'::text;
  elsif q.type = 'fill_blank' and (not 'blank' = any (part_kinds) or 'statement' = any (part_kinds)
      or exists (
        select 1 from private.question_parts o
        where o.question_version_id = version_id and o.kind = 'option' and not exists (
          select 1 from private.question_parts b
          where b.question_version_id = version_id and b.kind = 'blank' and b.key = o.parent_key))) then
    problems := problems || 'Câu điền khuyết cần ô trống, và mọi phương án phải thuộc một ô'::text;
  end if;

  if (q.group_id is null) <> (q.group_version_id is null) or (q.group_id is not null and not exists (
      select 1 from private.question_group_versions g
      where g.id = q.group_version_id and g.group_id = q.group_id and g.sealed_at is not null)) then
    problems := problems || 'Phiên bản dữ kiện chung không khớp với nhóm câu, hoặc chưa khóa'::text;
  end if;

  if exists (
    select private.media_ids(q.stem)
    union select private.media_ids(p.content) from private.question_parts p
      where p.question_version_id = version_id and p.content is not null
    except select m.external_id from private.question_media qm join private.media_assets m on m.id = qm.media_id
      where qm.question_version_id = version_id
  ) then
    problems := problems || 'Nội dung nhắc tới media chưa được gắn vào câu'::text;
  end if;
  return problems;
end $function$;
CREATE OR REPLACE FUNCTION public.start_mistake_practice(p_subject text, p_client_id uuid, p_topic text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := app.require_user(); subject uuid; created uuid; found_topics text[]; chosen public.topics;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select id into subject from public.subjects where code = p_subject;
  select id into created from public.attempts where student_id = me and (client_id = p_client_id
    or (subject_id = subject and kind = 'practice' and settings is null and status = 'in_progress' and (p_topic is null or resource_id = 'standard:topic:' || p_topic))) limit 1;
  if found then return created; end if;

  select array_agg(distinct topic) into found_topics from private.mistake_rows(me, subject) where p_topic is null or topic = p_topic;
  if found_topics is null then perform app.fail(409, 'Bạn không còn câu sai nào cần luyện lại'); end if;
  if cardinality(found_topics) > 1 then perform app.fail(400, 'Câu sai nằm ở nhiều chuyên đề, bạn chọn một chuyên đề để luyện'); end if;
  select * into chosen from public.topics where subject_id = subject and code = found_topics[1];
  if not (private.study_access('standard:topic:' || found_topics[1]) ->> 'access_reason' in ('ok', 'no_attempts_left')) then
    perform app.fail(403, 'Bạn chưa được cấp quyền học chuyên đề này');
  end if;
  insert into public.attempts (student_id, subject_id, kind, client_id, topic_id, title) values (me, subject, 'practice', p_client_id, chosen.id, 'Luyện lại câu sai' || coalesce(': ' || chosen.title, '')) returning id into created;
  insert into private.attempt_items (attempt_id, question_version_id, position, section_title, scoring, answer_key, answer_revision, note)
    select created, r.version_id, row_number() over (order by r.last_wrong_at desc, r.external_id), 'Câu đã làm sai',
      '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}', k.answer, k.revision, private.question_note(r.version_id, null, false)
    from private.mistake_rows(me, subject) r join private.answer_keys k on k.question_version_id = r.version_id and k.status <> 'missing'
    where r.topic = found_topics[1] order by r.last_wrong_at desc, r.external_id limit 20;
  return created;
end $function$;
CREATE OR REPLACE FUNCTION public.start_practice(p_course text, p_client_id uuid, p_filter jsonb, p_seed text DEFAULT NULL::text, p_preview boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := app.require_user(); c public.courses; created uuid; rules jsonb; seed text := coalesce(nullif(btrim(p_seed), ''), left(replace(gen_random_uuid()::text, '-', ''), 8)); topic_title text;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into c from public.courses where code = p_course and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy khóa học'); end if;
  select id into created from public.attempts where student_id = me and client_id = p_client_id;
  if found then return created; end if;
  if p_preview and not app.is_admin() then perform app.fail(403, 'Chỉ quản trị được làm thử'); end if;
  if not p_preview and not private.has_course_access(c) then
    perform app.fail(403, case when c.status = 'active' then 'Bạn chưa được cấp quyền học khóa này' else 'Khóa học chưa mở' end);
  end if;
  if exists (select 1 from public.attempts t where t.student_id = me and t.kind = 'practice' and t.status = 'in_progress' and t.settings ->> 'course' = c.code) then
    perform app.fail(409, 'Bạn còn một lượt luyện chưa nộp của khóa này, hãy làm tiếp hoặc nộp lượt đó trước');
  end if;
  if jsonb_typeof(p_filter) is distinct from 'object' or coalesce(p_filter ->> 'count', '') !~ '^[0-9]{1,2}$' or (p_filter ->> 'count')::integer not between 1 and 50
     or jsonb_typeof(coalesce(nullif(p_filter -> 'difficulty', 'null'), '[]')) <> 'array' or coalesce(p_filter ->> 'mistakes', 'false') not in ('true', 'false')
     or length(seed) > 64 then
    perform app.fail(400, 'Bộ lọc không hợp lệ. Mỗi lượt luyện từ 1 đến 50 câu');
  end if;
  select title into topic_title from public.topics where subject_id = c.subject_id and code = p_filter ->> 'topic';
  rules := jsonb_build_array(p_filter);
  insert into public.attempts (student_id, subject_id, kind, client_id, is_preview, title, settings)
    values (me, c.subject_id, 'practice', p_client_id, p_preview, 'Luyện chuyên đề' || coalesce(': ' || topic_title, ''),
      jsonb_build_object('course', c.code, 'seed', seed, 'rules', rules)) returning id into created;
  perform private.add_attempt_item(created, null, x.version_id, x.n::integer, x.title, x.scoring, private.question_note(x.version_id, null, p_preview), p_preview)
    from (select p.version_id, k.title, coalesce(s.scoring, '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}') as scoring,
        row_number() over (order by k.n, p.n) as n
      from (select version_id, row_number() over () as n from private.pick_questions(c.id, rules, seed, p_preview, me)) p
      join private.question_versions v on v.id = p.version_id join private.questions q on q.id = v.question_id
      join (values (1, 'single_choice', 'Trắc nghiệm'), (2, 'true_false_group', 'Đúng sai'), (3, 'short_answer', 'Trả lời ngắn')) k(n, type, title) on k.type = q.type
      -- Điểm mỗi câu giống trong đề thi của khóa.
      left join lateral (select s.scoring from public.exam_sections s join public.exams e on e.id = s.exam_id
        where e.course_id = c.id and s.question_type = q.type and e.status <> 'archived' order by e.position, e.code limit 1) s on true) x;
  return created;
end $function$;
drop function if exists private.default_scoring(uuid);
drop function if exists private.same_blank(text,text);

alter table private.questions drop constraint questions_type_check, add constraint questions_type_check
  check (type in ('single_choice', 'true_false_group', 'short_answer', 'numeric', 'fill_blank'));
comment on column public.exam_sections.scoring is 'points_per_question: điểm mỗi câu; true_false_scale: điểm khi đúng 1, 2, 3, 4 ý, ví dụ [0.1, 0.25, 0.5, 1]';
comment on column private.question_versions.answer_input is null;

commit;
