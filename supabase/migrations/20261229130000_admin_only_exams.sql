-- Chế độ "Chỉ quản trị viên" cho đề ở ngân hàng chung: trạng thái admin_only giữa nháp và đã phát hành.
-- Đề phải đủ điều kiện như đề phát hành. Chỉ quản trị thấy, làm thử và mở cho học sinh; người khác nhận "không tìm thấy", kể cả khi có quyền học hoặc có mã đề.
-- restricted_at giữ lại khi đề bị đóng hoặc cất, nên đề và câu của nó vẫn ẩn cho tới khi được phát hành.
-- Quay lại: đưa mọi đề admin_only về nháp (private.undo_batch), chạy lại các hàm này theo migration trước, bỏ cột restricted_at.

alter table public.exams drop constraint exams_status_check;
alter table public.exams add constraint exams_status_check check (status in ('draft', 'admin_only', 'published', 'archived'));
alter table public.exams add column restricted_at timestamptz;
comment on column public.exams.restricted_at is 'Khác null: chỉ quản trị viên thấy đề. Đặt khi chuyển sang admin_only, xóa khi phát hành';

drop policy read_exams on public.exams;
create policy read_exams on public.exams for select to authenticated using (
  (select app.is_admin()) or (restricted_at is null and (app.teaches_subject(subject_id) or app.can_open_exam(id))));

create or replace function private.guard_exam() returns trigger
language plpgsql set search_path = '' as $$
declare problem record;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Đề mới phải ở trạng thái nháp' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if old.status <> 'draft' then
    if new.mode <> old.mode or new.subject_id <> old.subject_id then
      raise exception 'Đề đã phát hành, không đổi môn hay kiểu đề được' using errcode = 'restrict_violation';
    end if;
    if new.status = 'draft' and exists (select 1 from public.attempts where exam_id = old.id and not is_preview) then
      raise exception 'Đề đã có người làm, không đưa về nháp được' using errcode = 'restrict_violation';
    end if;
  end if;
  if new.status = 'admin_only' then new.restricted_at := coalesce(old.restricted_at, now());
  elsif new.status = 'published' then new.restricted_at := null; end if;
  if new.status in ('published', 'admin_only') and old.status <> new.status then
    if new.mode = 'generated' then
      if not exists (select 1 from public.exam_sections where exam_id = new.id) or exists (
        select 1 from public.exam_sections s where s.exam_id = new.id
          and not exists (select 1 from private.exam_blueprints b where b.exam_section_id = s.id)) then
        raise exception 'Mỗi phần của đề phải có câu hỏi hoặc ma trận trước khi phát hành' using errcode = 'check_violation';
      end if;
    else
      select * into problem from private.exam_problems(new.id) limit 1;
      if found then
        raise exception 'Chưa phát hành được: %', coalesce(problem.question_code || ': ', '') || problem.problem
          using errcode = 'check_violation';
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function private.practice_pool(target_course uuid, preview boolean)
returns table (question_id uuid, version_id uuid, code text, type text, difficulty smallint, cluster text, unit text, unit_position integer, topic_id uuid)
language sql stable set search_path = '' as $$
  with course_tree as (
    select tree.id from public.course_topics ct cross join lateral private.topic_tree(ct.topic_id) as tree(id) where ct.course_id = target_course
  )
  select q.id, q.current_version_id, q.external_id, q.type, q.difficulty, coalesce(q.duplicate_cluster, q.external_id),
      coalesce(g.external_id, q.external_id), coalesce(q.group_position, 0), qt.topic_id
  from private.questions q
  join private.question_topics qt on qt.question_id = q.id and qt.is_primary
  left join private.question_groups g on g.id = q.group_id
  where qt.topic_id in (select id from course_tree)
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
$$;

create or replace function public.course_catalog(p_subject text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'code', c.code, 'title', c.title, 'kind', c.kind, 'engine', c.engine, 'is_open', c.status = 'active',
      'has_access', c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null),
      'modules', case c.engine when 'reading' then b.topics else (select count(*) from public.course_modules m where m.course_id = c.id) end,
      'lessons', case c.engine when 'reading' then (select count(*) from private.thpt_lessons l join private.thpt_exams e on e.id = l.exam_id where e.course_id = c.id and e.status = 'published')
        else (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = c.id) end,
      'exams', case c.engine when 'reading' then b.exams
        else (select count(*) from public.exams e where e.course_id = c.id and e.parent_exam_id is null and e.status <> 'archived' and (e.restricted_at is null or app.is_admin())) end,
      'questions', case c.engine when 'reading' then b.questions
        else (select count(*) from private.exam_items i join public.exams e on e.id = i.exam_id
              where e.course_id = c.id and e.parent_exam_id is null and i.included and (e.restricted_at is null or app.is_admin())) end
    ) order by c.position, c.title), '[]')
  from public.courses c join public.subjects s on s.id = c.subject_id
  cross join lateral (select count(*) filter (where e.kind = 'topic') as topics, count(*) filter (where e.kind = 'exam') as exams, coalesce(sum(e.question_count), 0) as questions
    from private.thpt_exams e where e.course_id = c.id and e.status = 'published') b
  where s.code = p_subject and s.status <> 'hidden' and c.status <> 'archived'
$$;

create or replace function private.module_payload(m public.course_modules) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', m.code, 'title', m.title, 'position', m.position,
    'has_access', app.has_module_access(m.id),
    'lessons', (select count(*) from public.lessons where module_id = m.id),
    'open_lessons', (select count(*) from public.lessons where module_id = m.id and status = 'published'),
    'done_lessons', (select count(*) from public.lesson_progress p join public.lessons l on l.id = p.lesson_id
                     where l.module_id = m.id and l.status = 'published' and p.student_id = app.current_user_id()),
    'exams', (select count(*) from public.exams e where e.module_id = m.id and e.status <> 'archived' and e.parent_exam_id is null and (e.restricted_at is null or app.is_admin())),
    'open_exams', (select count(*) from public.exams where module_id = m.id and status = 'published'),
    'done_exams', (select count(*) from public.exams e where e.module_id = m.id and e.status = 'published' and exists (
      select 1 from public.attempts t where t.exam_id = e.id and t.student_id = app.current_user_id()
        and t.status <> 'in_progress' and not t.is_preview)))
$$;

create or replace function public.module_detail(p_module text) returns jsonb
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
    -- Luyện ngẫu nhiên trong chuyên đề: dùng khóa đang mở nào có kho câu của chuyên đề này.
    'practice', (select jsonb_build_object('course', x.code, 'topic', t.code, 'access', private.study_access('standard:topic:' || private.topic_root(t.id))) from public.course_topics ct
      join public.courses x on x.id = ct.course_id join public.topics t on t.id = m.topic_id where x.status = 'active' and ct.topic_id = m.topic_id order by x.id = c.id desc, x.position limit 1),
    'lesson_list', (select coalesce(jsonb_agg(jsonb_build_object('code', l.code, 'title', l.title,
        'state', case when l.status <> 'published' then 'draft' when app.has_module_access(m.id) then 'open' else 'locked' end,
        'is_done', exists (select 1 from public.lesson_progress p where p.lesson_id = l.id and p.student_id = app.current_user_id())
      ) order by l.position), '[]') from public.lessons l where l.module_id = m.id),
    -- Danh sách đề dài thì tải theo trang bằng list_exams.
    'exam_list', case when c.kind = 'topic' then (select coalesce(jsonb_agg(private.exam_card(e) order by e.position, e.code), '[]')
      from public.exams e where e.module_id = m.id and e.status <> 'archived' and (e.restricted_at is null or app.is_admin())
        and (e.parent_exam_id is null or e.status = 'published')) else '[]' end);
end $$;

create or replace function public.list_exams(p_module text, p_search text default '', p_progress text default 'all',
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
    where m.code = p_module and e.status <> 'archived' and (e.restricted_at is null or app.is_admin()) and (e.parent_exam_id is null or e.status = 'published')
      and position(app.fold(btrim(coalesce(p_search, ''))) in app.fold(e.title)) > 0
      and case p_progress when 'new' then not is_done and not is_doing when 'doing' then is_doing when 'done' then is_done else true end
  ), page as (
    select * from matched order by position, code offset greatest(p_offset, 0) limit least(greatest(p_limit, 1), 50)
  )
  select jsonb_build_object('total', (select count(*) from matched),
    'items', (select coalesce(jsonb_agg(private.exam_card(page.e) order by position, code), '[]') from page)) into result;
  return result;
end $$;

create or replace function public.exam_intro(p_exam text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.exams; me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  select * into e from public.exams where code = p_exam and status <> 'archived' and (restricted_at is null or app.is_admin());
  if not found then perform app.fail(404, 'Không tìm thấy bài'); end if;
  return private.exam_card(e) || jsonb_build_object(
    'can_preview', app.is_admin(), 'is_generated', e.mode = 'generated',
    'max_attempts', e.max_attempts, 'answer_policy', e.answer_policy,
    'total_points', (select sum(private.max_points(coalesce(s.question_type, 'single_choice'), s.scoring) * private.section_size(s.id))
      from public.exam_sections s where s.exam_id = e.id),
    'sections', (select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'type', s.question_type, 'scoring', s.scoring,
        'questions', private.section_size(s.id)) order by s.position), '[]')
      from public.exam_sections s where s.exam_id = e.id),
    'module', (select jsonb_build_object('code', code, 'title', title) from public.course_modules where id = e.module_id),
    'course', (select jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'subject', s.code)
               from public.courses c join public.subjects s on s.id = c.subject_id where c.id = e.course_id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'submitted_at', t.submitted_at, 'score', t.score,
        'max_score', t.max_score, 'status', t.status) order by t.submitted_at desc), '[]')
      from (select * from public.attempts where exam_id = e.id and student_id = me and status <> 'in_progress' and not is_preview
            order by submitted_at desc limit 10) t));
end $$;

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
  select * into e from public.exams where code = p_exam and status <> 'archived' and (restricted_at is null or app.is_admin());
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

create or replace function private.exam_card(e public.exams) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('access', private.study_access(private.exam_resource(e.id)), 'code', e.code, 'title', e.title, 'kind', e.kind, 'duration_seconds', e.duration_seconds,
    'admin_only', e.status = 'admin_only',
    'state', case when e.status <> 'published' then 'draft' when app.has_exam_access(e.id) then 'open' else 'locked' end,
    'questions', (select coalesce(sum(private.section_size(id)), 0) from public.exam_sections where exam_id = e.id),
    'types', (select coalesce(jsonb_agg(jsonb_build_object('type', s.question_type, 'count', private.section_size(s.id)) order by s.position), '[]')
      from public.exam_sections s where s.exam_id = e.id),
    'open_attempt', (select t.id from public.attempts t where t.exam_id = e.id and t.student_id = app.current_user_id()
                     and t.status = 'in_progress' and (t.expires_at is null or t.expires_at > now()) limit 1),
    'attempts', count(t.id), 'best_score', max(t.score), 'max_score', max(t.max_score))
  from (select 1) one left join public.attempts t on t.exam_id = e.id and t.student_id = app.current_user_id()
    and t.status <> 'in_progress' and not t.is_preview
$$;

create or replace function private.study_access(p_resource text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare me uuid := auth.uid(); info record; kind text := split_part(p_resource, ':', 2); key text := split_part(p_resource, ':', 3);
  allowed boolean := false; paused boolean := false; reason text; used integer; top integer; resume uuid; submitted boolean; missing jsonb := '[]'; actions jsonb := '[]'; e public.exams;
begin
  select * into info from private.resource_info(p_resource);
  -- Đề chỉ quản trị viên: với người khác thì như không có, không lộ cả tên đề.
  if p_resource like 'standard:exam:%' and not app.is_admin() and exists (select 1 from public.exams x where (x.code = key or x.code is null and x.id::text = key) and x.restricted_at is not null) then select * into info from private.resource_info(''); end if;
  used := private.attempts_used(me, p_resource);
  top := least(private.attempt_limit(), coalesce(info.max_attempts, private.attempt_limit()));
  select (array_agg(a.id order by a.started_at desc) filter (where a.is_open))[1], coalesce(bool_or(a.submitted_at is not null), false) into resume, submitted
    from private.study_attempts a where a.user_id = me and a.resource_id = p_resource and not a.is_preview;
  if info.release_state is null then reason := 'not_found';
  elsif info.release_state = 'archived' then reason := 'archived';
  elsif info.release_state = 'draft' then reason := 'not_released';
  else
    if p_resource like 'reading:%' then
      allowed := private.thpt_has_grant(p_resource);
    elsif kind = 'exam' then
      select * into e from public.exams x where x.code = key or x.code is null and x.id::text = key;
      allowed := app.has_exam_access(e.id);
      paused := e.mode = 'fixed' and private.exam_paused(e.id);
    else
      allowed := exists (select 1 from public.topics t cross join lateral private.topic_courses(t.id) c where t.code = key and c.status = 'active' and app.has_rule(c.subject_id, c.id, t.id, null))
        or exists (select 1 from public.subjects s join public.courses c on c.subject_id = s.id where s.code || '-khac' = key and c.engine = 'standard' and private.has_course_access(c));
    end if;
    if allowed and kind = 'exam' then missing := coalesce(private.missing_topics(me, info.subject_id), '[]'); end if;
    reason := case when not allowed then 'no_access' when paused then 'paused' when missing <> '[]' then 'locked' when used >= top then 'no_attempts_left' else 'ok' end;
  end if;
  if resume is not null then actions := actions || '["resume"]'; end if;
  if reason = 'ok' then actions := actions || '["start"]'; end if;
  if allowed and kind = 'topic' then actions := actions || '["study"]'; end if;
  if submitted then actions := actions || '["review"]'; end if;
  if app.is_admin() and info.release_state is not null then actions := actions || '["preview"]'; end if;
  return jsonb_build_object('resource_id', p_resource, 'title', info.title, 'release_state', info.release_state, 'access_reason', reason, 'allowed_actions', actions,
    'consumed', used, 'remaining', greatest(top - used, 0), 'limit', top, 'resume_attempt_id', resume, 'missing_topics', missing);
end $$;

create or replace function public.admin_library(p_subject text, p_kind text, p_state text default 'todo', p_search text default '', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare subject uuid;
begin
  perform app.require_admin();
  select id into subject from public.subjects where code = p_subject;
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  return (with units as materialized (
      select u.*, case u.status when 'archived' then 'archived' when 'published' then 'released' when 'admin_only' then 'admin_only' else
          case when (private.resource_readiness(u.id) ->> 'release_ok')::boolean then 'ready' else 'todo' end end as state
      from private.library_units(subject, p_kind) u where position(app.fold(btrim(coalesce(p_search, ''))) in app.fold(u.code || ' ' || u.title)) > 0),
    page as (select * from units where p_state is null or state = p_state order by sort, code offset greatest(p_offset, 0) limit 20)
    select jsonb_build_object('counts', (select jsonb_build_object('todo', count(*) filter (where state = 'todo'), 'ready', count(*) filter (where state = 'ready'),
          'released', count(*) filter (where state = 'released'), 'admin_only', count(*) filter (where state = 'admin_only'), 'archived', count(*) filter (where state = 'archived')) from units),
      'total', (select count(*) from units where p_state is null or state = p_state),
      'items', (select coalesce(jsonb_agg(to_jsonb(p) - 'sort' || private.unit_totals(p.id) || jsonb_build_object('mark', private.release_mark(p.id, r.v ->> 'problems'), 'technical_ok', r.v -> 'technical_ok', 'review_ok', r.v -> 'review_ok', 'release_ok', r.v -> 'release_ok',
          'problems', (select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'message', x.message, 'blocking', x.blocking, 'stage', x.stage, 'count', x.n, 'first', x.first) order by x.blocking desc, x.code), '[]')
            from (select f ->> 'code' as code, min(f ->> 'message') as message, bool_or((f ->> 'blocking')::boolean) as blocking, min(f ->> 'stage') as stage,
                count(distinct coalesce(f ->> 'question_id', '')) as n, min(f ->> 'question_id') as first from jsonb_array_elements(r.v -> 'problems') f group by 1) x)) order by p.sort, p.code), '[]')
        from page p cross join lateral (select private.resource_readiness(p.id) as v offset 0) r -- offset 0: chỉ kiểm tra mỗi đề một lần
        )));
end $$;

create or replace function public.admin_release(p_items jsonb, p_action text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); item jsonb; unit text; key text; current text; ready jsonb; reason text; target text; report jsonb := '[]';
begin
  if p_action not in ('publish', 'restrict', 'close', 'archive', 'restore') then perform app.fail(400, 'Thao tác không hợp lệ'); end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then perform app.fail(400, 'Chọn từ 1 đến 50 đề mỗi lần'); end if;
  target := case p_action when 'publish' then 'published' when 'restrict' then 'admin_only' when 'archive' then 'archived' else 'draft' end;
  for item in select value from jsonb_array_elements(p_items) loop
    unit := item ->> 'id'; key := split_part(unit, ':', 3); reason := null; current := null;
    if unit like 'reading:%' then select status into current from private.thpt_exams where id = key and unit = 'reading:' || kind || ':' || id for update;
    elsif unit like 'standard:exam:%' then select status into current from public.exams where code = key for update; end if;
    if current is null then reason := 'Không tìm thấy';
    elsif item ->> 'mark' is distinct from private.release_mark(unit) then reason := 'Nội dung đã đổi sau khi bạn xem, cần tải lại';
    elsif current = target then reason := 'Đã ở trạng thái này';
    elsif p_action = 'restore' and current <> 'archived' or p_action = 'close' and current not in ('published', 'admin_only') then reason := 'Không áp dụng cho trạng thái hiện tại';
    elsif p_action = 'restrict' and unit like 'reading:%' then reason := 'Bộ đề của môn này chưa có chế độ chỉ quản trị viên';
    elsif p_action in ('publish', 'restrict') and current = 'archived' then reason := 'Đang lưu trữ, cần khôi phục trước';
    elsif p_action in ('publish', 'restrict') then
      ready := private.resource_readiness(unit);
      if not (ready ->> 'release_ok')::boolean then
        select format('%s%s%s', coalesce(f.value ->> 'question_id' || ': ', ''), f.value ->> 'message', case when x.n > 1 then format(' và %s lỗi khác', x.n - 1) else '' end) into reason
          from jsonb_array_elements(ready -> 'problems') with ordinality f(value, n) cross join (select count(*) as n from jsonb_array_elements(ready -> 'problems') y where (y ->> 'blocking')::boolean) x
          where (f.value ->> 'blocking')::boolean order by f.n limit 1;
      end if;
    end if;
    if reason is null then
      begin
        if unit like 'reading:%' then update private.thpt_exams set status = target, updated_at = now() where id = key;
        else
          update public.exams set status = target, settings_confirmed_at = case when p_action = 'publish' then now() else settings_confirmed_at end,
            settings_confirmed_by = case when p_action = 'publish' then me else settings_confirmed_by end where code = key;
        end if;
        -- Chạy thử đi qua đúng các ràng buộc của database rồi trả lại.
        if not p_apply then raise exception 'chạy thử' using errcode = 'RB000'; end if;
      exception when sqlstate 'RB000' then null;
        when check_violation or restrict_violation then reason := sqlerrm;
      end;
    end if;
    report := report || jsonb_build_object('id', unit, 'ok', reason is null, 'reason', reason);
  end loop;
  return report;
end $$;

create or replace function private.library_questions(p_subject uuid)
returns table (id text, unit text, kind text, state text, form text, is_text boolean, has_answer boolean, approved boolean, approved_by text, needs_look boolean)
language sql stable set search_path = '' as $$
  with batch as materialized (select distinct i.kind, i.target from private.approval_batch_items i join private.approval_batches b on b.id = i.batch_id where b.undone_at is null and i.kind in ('reading_answer', 'question'))
  select q.id, e.id, e.kind, case when 'archived' in (e.status, c.status) then 'archived' when e.status = 'published' and c.status = 'active' then 'published' else 'draft' end, q.skill,
      q.content ->> 'format' = 'text' or q.content ->> 'img' is null, k.correct is not null, coalesce(k.review_status = 'ok', false),
      case when k.review_status = 'ok' then case when k.reviewed_by is not null then 'person' when b.target is not null then 'batch' else 'import' end end,
      coalesce(k.review_note like 'Cần thầy xác nhận%', false)
    from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id
      left join private.thpt_answers k on k.question_id = q.id left join batch b on b.kind = 'reading_answer' and b.target = q.id
    where c.subject_id = p_subject
  union all
  select q.external_id, null, 'exam', case when u.is_open then 'published' when u.is_admin_only then 'admin_only' when u.is_live then 'draft' else 'archived' end, null,
      q.conversion_status <> 'pending', coalesce(k.status <> 'missing', false), q.review_status = 'approved',
      case when q.review_status = 'approved' then case when b.target is not null then 'batch'
        when exists (select 1 from private.answer_proposals p where p.question_version_id = q.current_version_id and p.reviewed_by is not null) then 'person' else 'import' end end,
      exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null)
    from private.questions q left join private.answer_keys k on k.question_version_id = q.current_version_id left join batch b on b.kind = 'question' and b.target = q.external_id
      left join lateral (select bool_or(e.status = 'published' and c.status = 'active') as is_open, bool_or(e.status = 'admin_only' and c.status <> 'archived') as is_admin_only, bool_or(e.status <> 'archived' and c.status <> 'archived') as is_live
        from private.exam_items i join public.exams e on e.id = i.exam_id join public.courses c on c.id = e.course_id where i.question_id = q.id and i.included) u on true
    where q.subject_id = p_subject
$$;

create or replace function public.admin_library_report(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_subject uuid;
begin
  perform app.require_admin();
  select id into v_subject from public.subjects where code = p_subject;
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  return (with q as materialized (select * from private.library_questions(v_subject)),
    lesson as (
      select e.id as unit, e.status = 'published' and c.status = 'active' as is_open, not exists (select 1 from jsonb_array_elements(l.pages) p where not p ? 'blocks') as is_text
        from private.thpt_lessons l join private.thpt_exams e on e.id = l.exam_id join public.courses c on c.id = e.course_id where c.subject_id = v_subject and 'archived' not in (e.status, c.status)
      union all select m.id::text, l.status = 'published' and c.status = 'active', true
        from public.lessons l join public.course_modules m on m.id = l.module_id join public.courses c on c.id = m.course_id where c.subject_id = v_subject and 'archived' not in (l.status, c.status)),
    topic as (
      select e.id as unit, e.sort::bigint as sort, e.title, e.status = 'published' and c.status = 'active' as is_open from private.thpt_exams e join public.courses c on c.id = e.course_id
        where c.subject_id = v_subject and e.kind = 'topic' and 'archived' not in (e.status, c.status)
      union all select m.id::text, m.position, m.title, c.status = 'active' from public.course_modules m join public.courses c on c.id = m.course_id where c.subject_id = v_subject and c.kind = 'topic' and c.status <> 'archived'),
    event as (
      select b.created_at as at, 'approve' as kind, format('Duyệt cả loạt %s câu, mở %s mục%s', n.questions, n.units, case when b.undone_at is null then '' else ' (đã hoàn tác)' end) as title, b.note as detail, null::uuid as actor
        from private.approval_batches b cross join lateral (select count(*) filter (where i.kind in ('reading_answer', 'question')) as questions, count(*) filter (where i.kind in ('reading_exam', 'exam', 'lesson')) as units
          from private.approval_batch_items i where i.batch_id = b.id and (i.kind in ('reading_answer', 'question') and exists (select 1 from q where q.id = i.target)
            or i.kind = 'reading_exam' and exists (select 1 from private.thpt_exams e join public.courses c on c.id = e.course_id where e.id = i.target and c.subject_id = v_subject)
            or i.kind = 'exam' and exists (select 1 from public.exams e join public.courses c on c.id = e.course_id where e.code = i.target and c.subject_id = v_subject)
            or i.kind = 'lesson' and exists (select 1 from public.lessons l join public.course_modules m on m.id = l.module_id join public.courses c on c.id = m.course_id where l.code = i.target and c.subject_id = v_subject))) n
        where n.questions + n.units > 0
      union all select max(v.replaced_at), 'lesson', format('Thay hoặc thêm %s bài lý thuyết%s', count(*), case when bool_and(v.undone_at is not null) then ' (đã hoàn tác)' else '' end), v.batch, null
        from private.thpt_lesson_versions v where exists (select 1 from private.thpt_lessons l join private.thpt_exams e on e.id = l.exam_id join public.courses c on c.id = e.course_id where l.id = v.lesson_id and c.subject_id = v_subject) group by v.batch
      union all select max(r.applied_at), 'replace', format('Thay %s câu trong đề %s', count(*), e.code), string_agg(distinct r.reason, '; '), null
        from private.exam_item_replacements r join public.exams e on e.id = r.exam_id join public.courses c on c.id = e.course_id where c.subject_id = v_subject and r.reverted_at is null group by e.code, date_trunc('hour', r.applied_at)
      union all select max(h.replaced_at), 'edit', format('Sửa nội dung %s câu', count(distinct h.target_id)), null, null
        from private.thpt_history h where h.kind = 'question' and exists (select 1 from q where q.id = h.target_id) group by date_trunc('hour', h.replaced_at)
      union all select a.created_at, 'edit', 'Sửa câu ' || a.target_id, null, a.actor_id from public.audit_logs a where a.target_type = 'thpt_questions' and exists (select 1 from q where q.id = a.target_id))
    select jsonb_build_object(
      'questions', (select coalesce(jsonb_object_agg(state, n), '{}') from (select state, jsonb_build_object('total', count(*), 'text', count(*) filter (where is_text), 'answered', count(*) filter (where has_answer),
          'approved', count(*) filter (where approved), 'by_person', count(*) filter (where approved_by = 'person'), 'by_batch', count(*) filter (where approved_by = 'batch'), 'by_import', count(*) filter (where approved_by = 'import'),
          'needs_look', count(*) filter (where needs_look)) as n from q group by state) x),
      'units', (select jsonb_build_object('exams_open', count(*) filter (where u.kind = 'exam' and u.status = 'published' and u.course_open), 'exams_draft', count(*) filter (where u.kind = 'exam' and u.status not in ('archived', 'admin_only') and not (u.status = 'published' and u.course_open)),
          'exams_admin_only', count(*) filter (where u.kind = 'exam' and u.status = 'admin_only'),
          'exams_archived', count(*) filter (where u.kind = 'exam' and u.status = 'archived')) from (select 'exam' as kind, x.* from private.library_units(v_subject, 'exam') x) u),
      'lessons', (select jsonb_build_object('total', count(*), 'text', count(*) filter (where is_text), 'open', count(*) filter (where is_open)) from lesson),
      'topics', (select coalesce(jsonb_agg(jsonb_build_object('title', t.title, 'open', t.is_open, 'lessons', (select count(*) from lesson l where l.unit = t.unit), 'questions', n.total, 'approved', n.approved) order by t.sort), '[]')
        from topic t cross join lateral (select nullif(count(*), 0) as total, count(*) filter (where approved) as approved from q where q.unit = t.unit) n),
      'look', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'unit', unit) order by id), '[]') from (select id, unit from q where needs_look and state = 'published' order by id limit 100) x),
      'history', (select coalesce(jsonb_agg(jsonb_build_object('at', x.at, 'kind', x.kind, 'title', x.title, 'detail', x.detail, 'by', p.full_name) order by x.at desc), '[]')
        from (select * from event order by at desc limit 30) x left join public.profiles p on p.user_id = x.actor)));
end $$;

create or replace function public.admin_exam(p_exam text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e public.exams;
begin
  perform app.require_admin();
  select * into e from public.exams where code = p_exam;
  if not found then perform app.fail(404, 'Không tìm thấy đề'); end if;
  return jsonb_build_object('code', e.code, 'title', e.title, 'status', e.status, 'kind', e.kind, 'version', e.version, 'is_generated', e.mode = 'generated',
    'duration_seconds', e.duration_seconds, 'max_attempts', e.max_attempts, 'answer_policy', e.answer_policy,
    'answers_released_at', e.answers_released_at, 'settings_confirmed_at', e.settings_confirmed_at,
    'approval_note', (select b.note from private.approval_batch_items a join private.approval_batches b on b.id = a.batch_id
      where a.kind = 'exam' and a.target = e.code and b.undone_at is null order by b.created_at desc limit 1),
    'items', (select coalesce(jsonb_agg(q.external_id order by i.position), '[]') from private.exam_items i join private.questions q on q.id = i.question_id where i.exam_id = e.id and i.included),
    'note', (select jsonb_build_object('source_text', n.source_text, 'text', case when n.content is null then null else private.blocks_text(n.content) end, 'confirmed_at', n.confirmed_at)
      from private.exam_notes n where n.exam_id = e.id),
    'rights', (select jsonb_agg(distinct jsonb_build_object('title', d.title, 'file_name', d.file_name, 'note', d.rights_note, 'confirmed_at', d.rights_confirmed_at))
      from private.exam_items i join private.question_sources s on s.question_id = i.question_id join private.source_documents d on d.id = s.source_document_id
      where i.exam_id = e.id and d.needs_rights_check),
    'topics', case when e.mode = 'generated' then (select jsonb_agg(jsonb_build_object('code', t.code, 'title', concat_ws(' › ', p.title, t.title)) order by coalesce(p.position, t.position), p.id is not null, t.position)
      from public.course_topics ct cross join lateral private.topic_tree(ct.topic_id) as tree(id) join public.topics t on t.id = tree.id left join public.topics p on p.id = t.parent_id
      where ct.course_id = e.course_id and (p.id is null or p.parent_id is null)) end,
    'sections', (select jsonb_agg(jsonb_build_object('position', s.position, 'title', s.title, 'type', s.question_type, 'scoring', s.scoring,
        'questions', private.section_size(s.id),
        'blueprint', (select coalesce(jsonb_agg(jsonb_build_object('topic', t.code, 'count', b.count) order by t.id is null, t.position), '[]')
          from private.exam_blueprints b left join public.topics t on t.id = b.topic_id where b.exam_section_id = s.id)) order by s.position)
      from public.exam_sections s where s.exam_id = e.id),
    'problems', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question_code, 'problem', p.problem) order by p.question_code nulls first, p.problem), '[]')
      from private.exam_problems(e.id) p));
end $$;

create or replace function public.admin_question(p_question text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q private.questions; payload jsonb;
begin
  perform app.require_admin();
  q := private.find_question(p_question);
  payload := private.question_payload(q.current_version_id);
  return payload || jsonb_build_object('code', q.external_id, 'status', q.review_status, 'is_vetted', q.is_vetted,
    'approval_note', (select b.note from private.approval_batch_items a join private.approval_batches b on b.id = a.batch_id
      where a.kind = 'question' and a.target = q.external_id and b.undone_at is null order by b.created_at desc limit 1),
    'difficulty', q.difficulty, 'expected_seconds', q.expected_seconds,
    'topic', (select concat_ws(' › ', c.title, p.title, t.title) from private.question_topics qt join public.topics t on t.id = qt.topic_id
      left join public.topics p on p.id = t.parent_id left join public.topics c on c.id = p.parent_id where qt.question_id = q.id and qt.is_primary),
    'media', (payload -> 'media') || private.media_payload(array(
      select media_id from private.question_references where question_id = q.id and media_id is not null
      union select m.id from private.answer_proposals p cross join lateral private.media_ids(private.text_blocks(p.explanation)) x join private.media_assets m on m.external_id = x
        where p.question_version_id = q.current_version_id
      union select m.id from private.question_references r join private.media_assets m on m.id = r.media_id where r.question_id = q.id)),
    'references', (select coalesce(jsonb_object_agg(r.role, jsonb_build_object('media', m.external_id, 'text', r.source_text, 'position', r.position)), '{}')
      from private.question_references r left join private.media_assets m on m.id = r.media_id where r.question_id = q.id),
    'context_members', (select coalesce(jsonb_agg(external_id order by group_position), '[]') from private.questions where group_id = q.group_id),
    'duplicates', (select coalesce(jsonb_agg(jsonb_build_object('code', o.external_id, 'score', d.score, 'decision', d.decision) order by d.score desc, o.external_id), '[]')
      from private.duplicate_candidates d join private.questions o on o.id = case when d.question_id = q.id then d.other_question_id else d.question_id end
      where q.id in (d.question_id, d.other_question_id)),
    'version', (select version from private.question_versions where id = q.current_version_id),
    'search_text', (select search_text from private.question_versions where id = q.current_version_id),
    'sources', (select jsonb_agg(jsonb_build_object('title', d.title, 'author', d.publisher, 'file_name', d.file_name, 'label', s.label, 'unit', s.unit,
        'page_start', s.page_start, 'page_end', s.page_end, 'regions', s.regions))
      from private.question_sources s join private.source_documents d on d.id = s.source_document_id where s.question_id = q.id),
    'key', (select jsonb_build_object('answer', answer, 'revision', revision, 'status', status, 'updated_at', updated_at)
            from private.answer_keys where question_version_id = q.current_version_id),
    'solution', (select content from private.solutions where question_version_id = q.current_version_id order by origin = 'teacher' desc limit 1),
    'proposals', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'revision', revision, 'answer', answer, 'explanation', explanation,
        'explanation_blocks', private.text_blocks(explanation), 'checked_parts', to_jsonb(checked_parts),
        'provenance', provenance, 'status', status, 'created_at', created_at) order by revision desc), '[]')
      from private.answer_proposals where question_version_id = q.current_version_id),
    'issues', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'detail', detail, 'resolved_at', resolved_at, 'note', resolution_note) order by created_at, code), '[]')
      from private.review_issues where question_id = q.id),
    'versions', (select jsonb_agg(jsonb_build_object('version', version, 'created_at', created_at, 'origin', origin) order by version desc) from private.question_versions where question_id = q.id),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('code', e.code, 'title', e.title, 'status', e.status, 'included', i.included, 'position', i.position) order by e.code), '[]')
      from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('to', r.to_status, 'at', r.created_at, 'by', (select full_name from public.profiles where user_id = r.actor_id)) order by r.created_at desc), '[]')
      from private.review_events r where r.question_id = q.id));
end $$;

create or replace function public.restore_release(p_release text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare r private.content_releases; item record; old private.questions; saved jsonb; report jsonb;
begin
  select * into r from private.content_releases where code = p_release for update;
  if not found or r.status <> 'active' then perform app.fail(409, 'Không có bản phát hành đang dùng với mã này'); end if;
  report := jsonb_build_object('release', r.code, 'applied', p_apply,
    'questions', (select count(*) from private.content_release_questions where release_code = r.code and before is not null),
    'added', (select count(*) from private.content_release_questions where release_code = r.code and before is null),
    'exams', (select count(*) from jsonb_array_elements(r.before -> 'exams') b join public.exams e on e.id = (b ->> 'id')::uuid where e.status <> b ->> 'status'));
  if not p_apply then return report; end if;

  -- Đóng đề trước, để học sinh không gặp đề nửa cũ nửa mới.
  update public.exams set status = 'archived' where course_id = r.course_id and status in ('published', 'admin_only');
  for item in select * from private.content_release_questions where release_code = r.code loop
    update private.review_issues set resolved_at = now(), resolution_note = 'Hoàn tác ' || r.code
      where question_id = item.question_id and resolved_at is null and external_id is not null;
    if item.before is null then
      update private.questions set review_status = 'needs_review' where id = item.question_id;
      continue;
    end if;
    old := jsonb_populate_record(null::private.questions, item.before);
    update private.questions set review_status = 'normalized', current_version_id = old.current_version_id, group_id = null, group_position = null where id = item.question_id;
    update private.questions set group_id = old.group_id, group_position = old.group_position, difficulty = old.difficulty, expected_seconds = old.expected_seconds, level = old.level,
      duplicate_cluster = old.duplicate_cluster, is_vetted = old.is_vetted, classified_by = old.classified_by, conversion_status = old.conversion_status where id = item.question_id;
    delete from private.question_topics where question_id = item.question_id;
    insert into private.question_topics select t.* from jsonb_populate_recordset(null::private.question_topics, item.before -> 'topics') t;
    update private.review_issues set resolved_at = null, resolution_note = null
      where resolution_note = private.release_note(r.code) and item.before -> 'issues' @> to_jsonb(id);
    update private.exam_items i set question_version_id = (b ->> 'version')::uuid from jsonb_array_elements(item.before -> 'exams') b
      where i.question_id = item.question_id and i.exam_id = (b ->> 'exam')::uuid;
    update private.media_assets m set usage = 'display' where exists (select 1 from private.question_media qm where qm.media_id = m.id and qm.question_version_id = old.current_version_id);
  end loop;
  -- Trạng thái duyệt đặt sau cùng, khi phiên bản và cờ đã về như cũ.
  update private.questions q set review_status = b.before ->> 'review_status' from private.content_release_questions b
    where b.release_code = r.code and b.question_id = q.id and b.before is not null and q.review_status <> b.before ->> 'review_status';

  delete from public.course_topics where course_id = r.course_id;
  insert into public.course_topics select t.* from jsonb_populate_recordset(null::public.course_topics, r.before -> 'topics') t;
  -- Đề đã có học sinh làm thì không đưa về nháp được, để ở trạng thái đã cất.
  update public.exams e set status = b ->> 'status' from jsonb_array_elements(r.before -> 'exams') b
    where e.id = (b ->> 'id')::uuid and e.status <> b ->> 'status' and b ->> 'status' <> 'published'
      and not (b ->> 'status' = 'draft' and exists (select 1 from public.attempts a where a.exam_id = e.id and not a.is_preview));
  update private.exam_notes n set content = nullif(b -> 'content', 'null') from jsonb_array_elements(r.before -> 'notes') b
    where n.exam_id = (b ->> 'exam')::uuid and n.confirmed_at is null;
  update private.content_releases set status = 'rolled_back', rolled_back_at = now() where code = r.code;
  return report;
end $$;

create or replace function private.undo_batch(p_code text) returns jsonb
language plpgsql set search_path = '' as $$
declare b private.approval_batches; result jsonb;
begin
  select * into b from private.approval_batches where code = p_code and undone_at is null for update;
  if not found then perform app.fail(404, 'Không có đợt này hoặc đã hoàn tác'); end if;
  update private.thpt_exams e set status = i.before ->> 'status', updated_at = now() from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'reading_exam' and i.target = e.id and e.status = 'published';
  update private.thpt_answers k set review_status = i.before ->> 'review_status', reviewed_by = (i.before ->> 'reviewed_by')::uuid, reviewed_at = (i.before ->> 'reviewed_at')::timestamptz
    from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'reading_answer' and i.target = k.question_id and k.reviewed_by is null;
  update public.exams e set restricted_at = null, status = case when exists (select 1 from public.attempts a where a.exam_id = e.id and not a.is_preview) then 'archived' else i.before ->> 'status' end
    from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'exam' and i.target = e.code
      and (e.status in ('published', 'admin_only') or e.status = i.before ->> 'after');
  update public.lessons l set status = i.before ->> 'status' from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'lesson' and i.target = l.code and l.status = 'published';
  update private.questions q set review_status = i.before ->> 'review_status' from private.approval_batch_items i
    where i.batch_id = b.id and i.kind = 'question' and i.target = q.external_id and q.review_status = 'approved';
  update private.review_issues r set resolved_at = null, resolution_note = null from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'issue' and i.target = r.id::text;
  update private.approval_batches set undone_at = now() where id = b.id;
  select jsonb_object_agg(kind, n) into result from (select kind, count(*) as n from private.approval_batch_items where batch_id = b.id group by kind) x;
  return coalesce(result, '{}');
end $$;

-- Đưa cả loạt đề nháp sang chỉ quản trị viên, và cất những đề bị bỏ. Đề còn lỗi giữ nháp kèm lý do. Duyệt câu trước bằng batch_approve_standard.
create function private.batch_restrict_standard(p_code text, p_note text, p_exams text[], p_archive text[] default '{}') returns jsonb
language plpgsql set search_path = '' as $$
declare batch uuid := private.approval_batch(p_code, p_note); e record; problem text; opened text[] := '{}'; dropped text[] := '{}'; kept jsonb := '{}';
begin
  for e in select x.id, x.code, x.status, x.code = any (p_archive) as is_dropped from public.exams x where x.code = any (p_exams || p_archive) and x.status = 'draft' order by x.position, x.code for update loop
    problem := null;
    if not e.is_dropped then select coalesce(p.question_code || ': ', '') || p.problem into problem from private.exam_problems(e.id) p limit 1; end if;
    if problem is not null then kept := kept || jsonb_build_object(e.code, problem); continue; end if;
    insert into private.approval_batch_items values (batch, 'exam', e.code, jsonb_build_object('status', e.status, 'after', case when e.is_dropped then 'archived' else 'admin_only' end)) on conflict do nothing;
    update public.exams set status = case when e.is_dropped then 'archived' else 'admin_only' end where id = e.id;
    if e.is_dropped then dropped := dropped || e.code; else opened := opened || e.code; end if;
  end loop;
  return jsonb_build_object('admin_only', to_jsonb(opened), 'archived', to_jsonb(dropped), 'kept', kept);
end $$;
revoke all on function private.batch_restrict_standard(text, text, text[], text[]) from public, anon, authenticated;
