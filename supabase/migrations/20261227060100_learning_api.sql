-- Hàm cho học sinh: danh mục, lý thuyết, làm bài, chấm, xem kết quả.
-- Trình duyệt chỉ gọi hàm. Mỗi hàm tự lấy người gọi từ phiên đăng nhập và tự kiểm tra quyền.

create function app.fail(http_status integer, message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', message using errcode = 'PT' || http_status; -- PostgREST trả đúng mã HTTP này
end $$;

create function app.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare id uuid := app.current_user_id();
begin
  if auth.uid() is null then perform app.fail(401, 'Bạn cần đăng nhập'); end if;
  if id is null then perform app.fail(403, 'Tài khoản đang bị khóa'); end if;
  return id;
end $$;

-- Bỏ dấu để tìm "luong giac" ra "Lượng giác".
create function app.fold(value text) returns text
language sql immutable set search_path = '' as $$
  select replace(lower(regexp_replace(normalize(value, NFD), '[\u0300-\u036f]', '', 'g')), 'đ', 'd')
$$;

-- Quyền học -----------------------------------------------------------------------

create function app.has_rule(target_subject uuid, target_course uuid, target_topic uuid, target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.access_rules r
    where (r.student_id = app.current_user_id() or app.in_class(r.class_id))
      and now() >= r.starts_at and (r.expires_at is null or now() < r.expires_at)
      and (r.subject_id = target_subject or r.course_id = target_course or r.topic_id = target_topic or r.exam_id = target_exam))
$$;

create function app.has_module_access(target_module uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.course_modules m join public.courses c on c.id = m.course_id
    where m.id = target_module and c.status = 'active' and app.has_rule(c.subject_id, c.id, m.topic_id, null))
$$;

-- Được bắt đầu lượt mới: đề đã phát hành, khóa đang mở, còn quyền học hoặc được giao bài.
create function app.has_exam_access(target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exams e
    left join public.courses c on c.id = e.course_id
    left join public.course_modules m on m.id = e.module_id
    where e.id = target_exam and e.status = 'published' and (
      ((e.course_id is null or c.status = 'active') and app.has_rule(e.subject_id, e.course_id, m.topic_id, e.id))
      or exists (select 1 from public.assignments a
        where a.exam_id = e.id and a.status = 'published' and a.opens_at <= now() and app.is_assigned(a.id))))
$$;

create or replace function app.can_open_exam(target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attempts where exam_id = target_exam and student_id = app.current_user_id())
    or app.has_exam_access(target_exam)
$$;

-- Bài nộp trống ('{}' là ô đã xóa) không mở đáp án.
create or replace function app.answers_open(target_attempt uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.attempts t
    left join public.exams e on e.id = t.exam_id
    left join public.assignments a on a.id = t.assignment_id
    where t.id = target_attempt and t.status <> 'in_progress'
      and exists (select 1 from public.responses r where r.attempt_id = t.id and r.answer <> '{}')
      and (t.kind = 'practice' or e.answer_policy = 'after_submit'
        or (e.answer_policy = 'after_due' and a.due_at < now())
        or a.answers_released_at <= now() or e.answers_released_at <= now()))
$$;

create function app.can_read_media(object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.media_assets m where m.storage_path = object_name and (
      app.is_admin() or app.teaches_subject(m.subject_id)
      or exists (select 1 from private.question_media qm
        join private.attempt_items i on i.question_version_id = qm.question_version_id
        join public.attempts t on t.id = i.attempt_id
        where qm.media_id = m.id and t.student_id = app.current_user_id())
      or exists (select 1 from private.lesson_media lm join public.lessons l on l.id = lm.lesson_id
        where lm.media_id = m.id and l.status = 'published' and app.has_module_access(l.module_id))))
$$;

-- Ảnh: trình duyệt xin đường dẫn có chữ ký bằng phiên của chính học sinh, Storage hỏi lại policy này.
create policy read_question_media on storage.objects for select to authenticated
  using (bucket_id = 'question-media' and app.can_read_media(name));

create policy read_modules on public.course_modules for select to authenticated using (
  exists (select 1 from public.courses c where c.id = course_id));
create policy read_lessons on public.lessons for select to authenticated using (
  (select app.is_staff()) or (status = 'published' and app.has_module_access(module_id)));
create policy read_lesson_progress on public.lesson_progress for select to authenticated using (
  student_id = (select app.current_user_id()) or (select app.is_admin()) or app.teaches_student(student_id, null));

-- Chấm điểm: bộ chấm duy nhất ------------------------------------------------------------

-- Trả null khi không phải số. Nhận dấu phẩy hoặc chấm thập phân, dấu trừ Unicode. Không tính biểu thức.
create function private.parse_decimal(value text) returns numeric
language sql immutable set search_path = '' as $$
  select case when cleaned ~ '^[+-]?([0-9]{1,30}([.,][0-9]{1,30})?|[.,][0-9]{1,30})$' then replace(cleaned, ',', '.')::numeric end
  from (select regexp_replace(btrim(value), '^[−–]\s*', '-') as cleaned) t
$$;

create function private.same_short_answer(given text, accepted text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(private.parse_decimal(given) = private.parse_decimal(accepted),
    private.parse_decimal(given) is null and private.parse_decimal(accepted) is null
    and lower(regexp_replace(btrim(given), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(accepted), '\s+', ' ', 'g')))
$$;

create function private.max_points(q_type text, scoring jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select case when q_type = 'true_false_group' then (scoring -> 'true_false_scale' ->> -1)::numeric
    else (scoring ->> 'points_per_question')::numeric end
$$;

-- response '{}' hoặc null: chưa trả lời. Ý bỏ trống không được tính là đúng.
create function private.grade_answer(q_type text, answer_key jsonb, response jsonb, scoring jsonb,
  out is_correct boolean, out points numeric, out detail jsonb)
language plpgsql immutable set search_path = '' as $$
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
end $$;

-- Chuẩn hóa câu trả lời từ trình duyệt. '{}' là chưa trả lời; dữ liệu lạ bị từ chối.
create function private.clean_response(q_type text, version_id uuid, answer jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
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
end $$;

-- Dữ liệu hiển thị -------------------------------------------------------------------------

create function private.media_payload(asset_ids uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(m.external_id, jsonb_build_object(
      'path', m.storage_path, 'width', m.width, 'height', m.height, 'alt', m.alt_text)), '{}')
  from private.media_assets m where m.id = any (asset_ids)
$$;

create function private.question_payload(version_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('type', q.type, 'stem', v.stem,
    'parts', (select coalesce(jsonb_agg(jsonb_build_object('kind', p.kind, 'key', p.key, 'content', p.content) order by p.position), '[]')
              from private.question_parts p where p.question_version_id = v.id),
    'media', private.media_payload(array(select media_id from private.question_media where question_version_id = v.id)))
  from private.question_versions v join private.questions q on q.id = v.question_id where v.id = version_id
$$;

create function public.course_catalog(p_subject text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'code', c.code, 'title', c.title, 'kind', c.kind, 'is_open', c.status = 'active',
      'has_access', c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null),
      'modules', (select count(*) from public.course_modules m where m.course_id = c.id),
      'lessons', (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id),
      'exams', (select count(*) from public.exams e where e.course_id = c.id and e.parent_exam_id is null and e.status <> 'archived'),
      'questions', (select count(*) from private.exam_items i join public.exams e on e.id = i.exam_id
                    where e.course_id = c.id and e.parent_exam_id is null and i.included)
    ) order by c.position, c.title), '[]')
  from public.courses c join public.subjects s on s.id = c.subject_id
  where s.code = p_subject and s.status <> 'hidden' and c.status <> 'archived'
$$;

create function private.module_payload(m public.course_modules) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', m.code, 'title', m.title, 'position', m.position,
    'has_access', app.has_module_access(m.id),
    'lessons', (select count(*) from public.lessons where module_id = m.id),
    'open_lessons', (select count(*) from public.lessons where module_id = m.id and status = 'published'),
    'done_lessons', (select count(*) from public.lesson_progress p join public.lessons l on l.id = p.lesson_id
                     where l.module_id = m.id and l.status = 'published' and p.student_id = app.current_user_id()),
    'exams', (select count(*) from public.exams where module_id = m.id and status <> 'archived' and parent_exam_id is null),
    'open_exams', (select count(*) from public.exams where module_id = m.id and status = 'published'),
    'done_exams', (select count(*) from public.exams e where e.module_id = m.id and e.status = 'published' and exists (
      select 1 from public.attempts t where t.exam_id = e.id and t.student_id = app.current_user_id()
        and t.status <> 'in_progress' and not t.is_preview)))
$$;

create function public.course_outline(p_course text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.courses;
begin
  perform app.require_user();
  select * into c from public.courses where code = p_course and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy khóa học'); end if;
  return jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'is_open', c.status = 'active',
    'has_access', c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null),
    'subject', (select code from public.subjects where id = c.subject_id),
    'modules', (select coalesce(jsonb_agg(private.module_payload(m) order by m.position), '[]')
                from public.course_modules m where m.course_id = c.id));
end $$;

-- state: draft (học liệu chưa mở), locked (chưa có quyền), open.
create function private.exam_card(e public.exams) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', e.code, 'title', e.title, 'kind', e.kind, 'duration_seconds', e.duration_seconds,
    'state', case when e.status <> 'published' then 'draft' when app.has_exam_access(e.id) then 'open' else 'locked' end,
    'questions', (select count(*) from private.exam_items where exam_id = e.id and included),
    'types', (select coalesce(jsonb_agg(jsonb_build_object('type', s.question_type, 'count',
        (select count(*) from private.exam_items i where i.exam_section_id = s.id and i.included)) order by s.position), '[]')
      from public.exam_sections s where s.exam_id = e.id),
    'open_attempt', (select t.id from public.attempts t where t.exam_id = e.id and t.student_id = app.current_user_id()
                     and t.status = 'in_progress' and (t.expires_at is null or t.expires_at > now()) limit 1),
    'attempts', count(t.id), 'best_score', max(t.score), 'max_score', max(t.max_score))
  from (select 1) one left join public.attempts t on t.exam_id = e.id and t.student_id = app.current_user_id()
    and t.status <> 'in_progress' and not t.is_preview
$$;

create function public.module_detail(p_module text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.course_modules; c public.courses;
begin
  perform app.require_user();
  select * into m from public.course_modules where code = p_module;
  if not found then perform app.fail(404, 'Không tìm thấy chuyên đề'); end if;
  select * into c from public.courses where id = m.course_id;
  if c.status = 'archived' then perform app.fail(404, 'Không tìm thấy chuyên đề'); end if;
  return private.module_payload(m) || jsonb_build_object(
    'course', jsonb_build_object('code', c.code, 'title', c.title, 'is_open', c.status = 'active',
      'subject', (select code from public.subjects where id = c.subject_id)),
    'lesson_list', (select coalesce(jsonb_agg(jsonb_build_object('code', l.code, 'title', l.title,
        'state', case when l.status <> 'published' then 'draft' when app.has_module_access(m.id) then 'open' else 'locked' end,
        'is_done', exists (select 1 from public.lesson_progress p where p.lesson_id = l.id and p.student_id = app.current_user_id())
      ) order by l.position), '[]') from public.lessons l where l.module_id = m.id),
    -- Danh sách đề dài thì tải theo trang bằng list_exams.
    'exam_list', case when c.kind = 'topic' then (select coalesce(jsonb_agg(private.exam_card(e) order by e.position, e.code), '[]')
      from public.exams e where e.module_id = m.id and e.status <> 'archived'
        and (e.parent_exam_id is null or e.status = 'published')) else '[]' end);
end $$;

create function public.list_exams(p_module text, p_search text default '', p_progress text default 'all',
  p_offset integer default 0, p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := app.require_user();
  result jsonb;
begin
  with matched as (
    select e, e.position, e.code from public.exams e
    join public.course_modules m on m.id = e.module_id
    join public.courses c on c.id = m.course_id and c.status <> 'archived'
    cross join lateral (select
      exists (select 1 from public.attempts t where t.exam_id = e.id and t.student_id = me and not t.is_preview and t.status <> 'in_progress') as is_done,
      exists (select 1 from public.attempts t where t.exam_id = e.id and t.student_id = me and not t.is_preview and t.status = 'in_progress') as is_doing) s
    where m.code = p_module and e.status <> 'archived' and (e.parent_exam_id is null or e.status = 'published')
      and position(app.fold(btrim(coalesce(p_search, ''))) in app.fold(e.title)) > 0
      and case p_progress when 'new' then not is_done and not is_doing when 'doing' then is_doing when 'done' then is_done else true end
  ), page as (
    select * from matched order by position, code offset greatest(p_offset, 0) limit least(greatest(p_limit, 1), 50)
  )
  select jsonb_build_object('total', (select count(*) from matched),
    'items', (select coalesce(jsonb_agg(private.exam_card(page.e) order by position, code), '[]') from page)) into result;
  return result;
end $$;

create function public.lesson_detail(p_lesson text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.lessons; m public.course_modules; me uuid := app.require_user();
begin
  select * into l from public.lessons where code = p_lesson;
  if not found then perform app.fail(404, 'Không tìm thấy bài lý thuyết'); end if;
  select * into m from public.course_modules where id = l.module_id;
  if not app.is_admin() and not (l.status = 'published' and app.has_module_access(m.id)) then
    perform app.fail(403, case when l.status = 'published' then 'Bạn chưa được cấp quyền học khóa này' else 'Bài lý thuyết chưa được mở' end);
  end if;
  return jsonb_build_object('code', l.code, 'title', l.title, 'is_draft', l.status <> 'published',
    'module', jsonb_build_object('code', m.code, 'title', m.title),
    'course', (select jsonb_build_object('code', c.code, 'title', c.title, 'subject', s.code)
               from public.courses c join public.subjects s on s.id = c.subject_id where c.id = m.course_id),
    'content', (select content from private.lesson_contents where lesson_id = l.id),
    'media', private.media_payload(array(select media_id from private.lesson_media where lesson_id = l.id)),
    'is_done', exists (select 1 from public.lesson_progress where lesson_id = l.id and student_id = me),
    'previous', (select code from public.lessons where module_id = m.id and position < l.position
                 and (status = 'published' or app.is_admin()) order by position desc limit 1),
    'next', (select code from public.lessons where module_id = m.id and position > l.position
             and (status = 'published' or app.is_admin()) order by position limit 1));
end $$;

create function public.mark_lesson(p_lesson text, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.lessons; me uuid := app.require_user();
begin
  select * into l from public.lessons where code = p_lesson and status = 'published';
  if not found or not app.has_module_access(l.module_id) then perform app.fail(403, 'Bài lý thuyết chưa mở với bạn'); end if;
  if p_done then insert into public.lesson_progress (student_id, lesson_id) values (me, l.id) on conflict do nothing;
  else delete from public.lesson_progress where student_id = me and lesson_id = l.id; end if;
end $$;

-- Làm bài ------------------------------------------------------------------------------------

-- Chấm và chốt lượt làm. Gọi lại không đổi gì. Hết giờ thì giờ nộp là lúc hết giờ.
create function private.finalize_attempt(target uuid) returns void
language plpgsql set search_path = '' as $$
declare
  t public.attempts;
  totals record;
begin
  select * into t from public.attempts where id = target for update;
  if t.status <> 'in_progress' then return; end if;

  -- Câu chưa có đáp án chỉ có trong lượt làm thử của quản trị: không chấm, không tính vào điểm tối đa.
  insert into public.response_grades (attempt_item_id, attempt_id, is_correct, points, detail)
    select i.id, t.id, g.is_correct, g.points, g.detail
    from private.attempt_items i
    join private.question_versions v on v.id = i.question_version_id
    join private.questions q on q.id = v.question_id
    left join public.responses r on r.attempt_item_id = i.id
    cross join lateral private.grade_answer(q.type, i.answer_key, coalesce(r.answer, '{}'), i.scoring) g
    where i.attempt_id = t.id and i.answer_key is not null;

  select coalesce(sum(g.points), 0) as score, coalesce(sum(private.max_points(q.type, i.scoring)), 0) as max_score into totals
    from public.response_grades g
    join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    join private.questions q on q.id = v.question_id
    where g.attempt_id = t.id;

  update public.attempts set score = totals.score, max_score = totals.max_score,
      status = case when clock_timestamp() > t.expires_at then 'expired' else 'submitted' end,
      submitted_at = least(clock_timestamp(), t.expires_at)
    where id = t.id;

  -- Sổ câu sai và tiến độ cho biết câu nào sai, nên chỉ ghi khi đáp án của lượt này được mở.
  if t.is_preview or not app.answers_open(t.id) then return; end if;

  insert into public.mistakes as m (student_id, question_id, subject_id)
    select t.student_id, v.question_id, t.subject_id
    from public.response_grades g join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    where g.attempt_id = t.id and not g.is_correct
    on conflict (student_id, question_id) do update
      set wrong_count = m.wrong_count + 1, last_wrong_at = now(), mastered_at = null;
  update public.mistakes m set mastered_at = now()
    from public.response_grades g join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    where g.attempt_id = t.id and g.is_correct and m.student_id = t.student_id and m.question_id = v.question_id and m.mastered_at is null;

  insert into public.topic_progress as p (student_id, topic_id, subject_id, answered, correct)
    select t.student_id, qt.topic_id, t.subject_id, count(*), count(*) filter (where g.is_correct)
    from public.response_grades g join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    join public.responses r on r.attempt_item_id = i.id and r.answer <> '{}'
    join private.question_topics qt on qt.question_id = v.question_id and qt.is_primary
    where g.attempt_id = t.id group by qt.topic_id
    on conflict (student_id, topic_id) do update
      set answered = p.answered + excluded.answered, correct = p.correct + excluded.correct, last_activity_at = now();
end $$;

-- Không có tác vụ nền: bài hết giờ được chốt ngay khi có người xem tới nó.
create function private.finalize_expired(target_student uuid) returns void
language plpgsql set search_path = '' as $$
declare target uuid;
begin
  for target in select id from public.attempts
    where student_id = target_student and status = 'in_progress' and expires_at < now() loop
    perform private.finalize_attempt(target);
  end loop;
end $$;

create function public.exam_intro(p_exam text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.exams; me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  select * into e from public.exams where code = p_exam and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy bài'); end if;
  return private.exam_card(e) || jsonb_build_object(
    'can_preview', app.is_admin(),
    'max_attempts', e.max_attempts, 'answer_policy', e.answer_policy,
    'total_points', (select sum(private.max_points(coalesce(s.question_type, 'single_choice'), s.scoring)) from public.exam_sections s
      join private.exam_items i on i.exam_section_id = s.id where s.exam_id = e.id and i.included),
    'sections', (select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'type', s.question_type, 'scoring', s.scoring,
        'questions', (select count(*) from private.exam_items i where i.exam_section_id = s.id and i.included)) order by s.position), '[]')
      from public.exam_sections s where s.exam_id = e.id),
    'module', (select jsonb_build_object('code', code, 'title', title) from public.course_modules where id = e.module_id),
    'course', (select jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'subject', s.code)
               from public.courses c join public.subjects s on s.id = c.subject_id where c.id = e.course_id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'submitted_at', t.submitted_at, 'score', t.score,
        'max_score', t.max_score, 'status', t.status) order by t.submitted_at desc), '[]')
      from (select * from public.attempts where exam_id = e.id and student_id = me and status <> 'in_progress' and not is_preview
            order by submitted_at desc limit 10) t));
end $$;

create function private.create_attempt_items(target uuid, preview boolean) returns void
language sql set search_path = '' as $$
  insert into private.attempt_items (attempt_id, exam_section_id, question_version_id, position, section_title, scoring, answer_key, answer_revision)
  select t.id, s.id, i.question_version_id, row_number() over (order by s.position, i.position), s.title, s.scoring,
      coalesce(k.answer, d.answer), k.revision
    from public.attempts t
    join public.exam_sections s on s.exam_id = t.exam_id
    join private.exam_items i on i.exam_section_id = s.id and i.included
    left join private.answer_keys k on k.question_version_id = i.question_version_id and k.status <> 'missing'
    left join lateral (select p.answer from private.answer_proposals p where preview and p.question_version_id = i.question_version_id
      and p.status <> 'rejected' order by p.revision desc limit 1) d on true
    where t.id = target
$$;

create function public.start_attempt(p_exam text, p_client_id uuid, p_preview boolean default false) returns uuid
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
    if exists (select 1 from private.exam_problems(e.id)) then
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

-- Luyện lại câu sai: tối đa 20 câu sai gần nhất chưa làm đúng lại.
create function public.start_mistake_practice(p_subject text, p_client_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid; created uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select id into subject from public.subjects where code = p_subject;
  select id into created from public.attempts where student_id = me and (client_id = p_client_id
    or (subject_id = subject and kind = 'practice' and status = 'in_progress')) limit 1;
  if found then return created; end if;

  insert into public.attempts (student_id, subject_id, kind, client_id) values (me, subject, 'practice', p_client_id) returning id into created;
  insert into private.attempt_items (attempt_id, question_version_id, position, section_title, scoring, answer_key, answer_revision)
    select created, q.current_version_id, row_number() over (order by m.last_wrong_at desc, q.external_id), 'Câu đã làm sai',
      '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}', k.answer, k.revision
    from public.mistakes m join private.questions q on q.id = m.question_id
    join private.answer_keys k on k.question_version_id = q.current_version_id and k.status <> 'missing'
    where m.student_id = me and m.subject_id = subject and m.mastered_at is null and q.review_status = 'approved'
    order by m.last_wrong_at desc, q.external_id limit 20;
  if not found then perform app.fail(409, 'Bạn không còn câu sai nào cần luyện lại'); end if;
  return created;
end $$;

create function private.attempt_header(t public.attempts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'status', t.status, 'is_preview', t.is_preview, 'started_at', t.started_at,
    'expires_at', t.expires_at, 'submitted_at', t.submitted_at, 'server_now', clock_timestamp(), 'exam_version', t.exam_version,
    'title', coalesce(e.title, 'Luyện lại câu sai'), 'kind', coalesce(e.kind, 'practice'), 'exam_code', e.code,
    'module', case when m.id is not null then jsonb_build_object('code', m.code, 'title', m.title) end,
    'course', case when c.id is not null then jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind) end,
    'subject', (select code from public.subjects where id = t.subject_id))
  from (select 1) one left join public.exams e on e.id = t.exam_id
  left join public.course_modules m on m.id = e.module_id left join public.courses c on c.id = e.course_id
$$;

create function public.attempt_content(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.attempts; me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  select * into t from public.attempts where id = p_attempt and student_id = me;
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm bài'); end if;
  if t.status <> 'in_progress' then return private.attempt_header(t); end if;
  return private.attempt_header(t) || jsonb_build_object('items', (
    select jsonb_agg(private.question_payload(i.question_version_id) || jsonb_build_object('id', i.id, 'position', i.position,
        'section', i.section_title, 'answer', coalesce(r.answer, '{}'), 'revision', coalesce(r.revision, 0)) order by i.position)
    from private.attempt_items i left join public.responses r on r.attempt_item_id = i.id where i.attempt_id = t.id));
end $$;

-- p_revision: số phiên bản câu trả lời mà trình duyệt đang giữ. Khác với máy chủ nghĩa là máy khác đã lưu sau.
create function public.save_response(p_attempt uuid, p_item uuid, p_answer jsonb, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.require_user();
  t public.attempts;
  q record;
  saved public.responses;
  cleaned jsonb;
begin
  select * into t from public.attempts where id = p_attempt and student_id = me for update;
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm bài'); end if;
  if t.status <> 'in_progress' or clock_timestamp() > t.expires_at then
    return jsonb_build_object('status', 'closed');
  end if;
  select i.question_version_id as version_id, questions.type into q from private.attempt_items i
    join private.question_versions v on v.id = i.question_version_id join private.questions on questions.id = v.question_id
    where i.id = p_item and i.attempt_id = t.id;
  if not found then perform app.fail(400, 'Câu này không thuộc lượt làm bài'); end if;
  cleaned := private.clean_response(q.type, q.version_id, p_answer);

  select * into saved from public.responses where attempt_item_id = p_item;
  if coalesce(saved.revision, 0) <> p_revision and saved.answer is distinct from cleaned then
    return jsonb_build_object('status', 'conflict', 'answer', coalesce(saved.answer, '{}'), 'revision', coalesce(saved.revision, 0));
  end if;
  insert into public.responses as r (attempt_item_id, attempt_id, student_id, answer) values (p_item, t.id, me, cleaned)
    on conflict (attempt_item_id) do update set answer = excluded.answer,
      revision = r.revision + (r.answer <> excluded.answer)::integer
    returning * into saved;
  return jsonb_build_object('status', 'saved', 'revision', saved.revision, 'saved_at', saved.updated_at);
end $$;

create function public.submit_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.attempts where id = p_attempt and student_id = app.require_user()) then
    perform app.fail(404, 'Không tìm thấy lượt làm bài');
  end if;
  perform private.finalize_attempt(p_attempt);
end $$;

create function public.attempt_result(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.require_user();
  t public.attempts;
  staff boolean;
  reveal boolean;
begin
  select * into t from public.attempts where id = p_attempt;
  staff := app.is_admin() or app.teaches_student(t.student_id, t.subject_id);
  if t.id is null or (t.student_id <> me and not staff) then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  if t.status = 'in_progress' and t.expires_at < now() then
    perform private.finalize_attempt(t.id);
    select * into t from public.attempts where id = p_attempt;
  end if;
  if t.status = 'in_progress' then return private.attempt_header(t); end if;
  reveal := app.answers_open(t.id) or (staff and (t.student_id <> me or t.is_preview));
  return private.attempt_header(t) || jsonb_build_object('score', t.score, 'max_score', t.max_score, 'answers_open', reveal,
    'student', case when t.student_id <> me then (select full_name from public.profiles where user_id = t.student_id) end,
    'items', (select jsonb_agg(private.question_payload(i.question_version_id) || jsonb_build_object(
          'position', i.position, 'section', i.section_title, 'response', coalesce(r.answer, '{}'))
        || case when not reveal then '{}' else jsonb_build_object('is_correct', g.is_correct, 'points', g.points, 'detail', g.detail,
          'max_points', private.max_points(q.type, i.scoring), 'answer', i.answer_key,
          'solution', coalesce(
            (select s.content from private.solutions s where s.question_version_id = v.id order by s.origin = 'teacher' desc limit 1),
            (select jsonb_build_array(jsonb_build_object('kind', 'text', 'text', p.explanation)) from private.answer_proposals p
              where t.is_preview and p.question_version_id = v.id and p.explanation <> '' and p.status <> 'rejected' order by p.revision desc limit 1)))
        end order by i.position)
      from private.attempt_items i
      join private.question_versions v on v.id = i.question_version_id
      join private.questions q on q.id = v.question_id
      left join public.responses r on r.attempt_item_id = i.id
      left join public.response_grades g on g.attempt_item_id = i.id
      where i.attempt_id = t.id));
end $$;

-- Góc học tập ------------------------------------------------------------------------------------

create function public.my_learning() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  return jsonb_build_object(
    'name', (select full_name from public.profiles where user_id = me),
    'roles', (select jsonb_agg(role order by role) from public.user_roles where user_id = me),
    'classes', (select coalesce(jsonb_agg(c.name order by c.name), '[]') from public.class_students s
                join public.classes c on c.id = s.class_id where s.student_id = me and s.left_at is null),
    'attempts', (select coalesce(jsonb_agg(private.attempt_header(t) || jsonb_build_object('score', t.score, 'max_score', t.max_score)
        order by t.started_at desc), '[]')
      from (select * from public.attempts where student_id = me and not is_preview order by started_at desc limit 30) t),
    'mistakes', (select coalesce(jsonb_agg(m), '[]') from (
      select s.code as subject, s.name, count(*) filter (where m.mastered_at is null) as remaining, count(*) filter (where m.mastered_at is not null) as mastered
      from public.mistakes m join public.subjects s on s.id = m.subject_id where m.student_id = me group by s.code, s.name, s.position order by s.position) m),
    'topics', (select coalesce(jsonb_agg(p), '[]') from (
      select t.title, p.answered, p.correct from public.topic_progress p join public.topics t on t.id = p.topic_id
      where p.student_id = me order by t.position) p));
end $$;

create function private.code_hash(code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(upper(regexp_replace(code, '[^0-9A-Za-z]', '', 'g')), 'UTF8')), 'hex')
$$;

create function public.redeem_code(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); target private.activation_codes;
begin
  select * into target from private.activation_codes where code_hash = private.code_hash(p_code) for update;
  if not found or target.used_at is not null or target.expires_at < now() then
    perform app.fail(400, 'Mã không đúng, đã dùng hoặc đã hết hạn');
  end if;
  update private.activation_codes set used_by = me, used_at = now() where id = target.id;
  insert into public.class_students (class_id, student_id) values (target.class_id, me)
    on conflict (class_id, student_id) where left_at is null do nothing;
  return (select name from public.classes where id = target.class_id);
end $$;

grant execute on function
  app.has_rule(uuid, uuid, uuid, uuid), app.has_module_access(uuid), app.has_exam_access(uuid), app.can_read_media(text)
to authenticated;
grant execute on function
  public.course_outline(text), public.module_detail(text), public.list_exams(text, text, text, integer, integer),
  public.lesson_detail(text), public.mark_lesson(text, boolean), public.exam_intro(text),
  public.start_attempt(text, uuid, boolean), public.start_mistake_practice(text, uuid), public.attempt_content(uuid),
  public.save_response(uuid, uuid, jsonb, integer), public.submit_attempt(uuid), public.attempt_result(uuid),
  public.my_learning(), public.redeem_code(text)
to authenticated;
-- Khách xem được tên khóa và số lượng, không xem được gì khác.
grant execute on function public.course_catalog(text) to anon, authenticated;

revoke all on public.course_modules, public.lessons, public.lesson_progress from anon, authenticated;
grant select on public.course_modules, public.lessons, public.lesson_progress to authenticated;
