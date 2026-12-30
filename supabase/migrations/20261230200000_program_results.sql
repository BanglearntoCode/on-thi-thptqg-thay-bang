-- Chấm chi tiết cho kỳ thi riêng: thời gian từng câu, câu mất vì thiếu một ý, thống kê theo chủ đề, kỹ năng, mức; so sánh giữa các đề.
-- Mọi số liệu chỉ trả về khi bài đã nộp và đáp án được phép mở (app.answers_open). Lượt trọn bộ thì phải xong cả bộ.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230200000_program_results.sql.

create table private.attempt_item_activity (
  attempt_item_id uuid primary key references private.attempt_items (id) on delete cascade,
  seconds integer not null default 0 check (seconds between 0 and 14400), -- tổng thời gian câu hiện trên màn hình
  visits smallint not null default 0 check (visits >= 0),
  changes smallint not null default 0 check (changes >= 0), -- số lần đổi đáp án
  is_flagged boolean not null default false,
  updated_at timestamptz not null default now()
);
-- Tính lại mỗi đêm từ bài đã nộp. Mỗi học sinh chỉ tính lượt đầu tiên với câu đó, bỏ trống thì không tính.
create table private.question_stats (
  question_version_id uuid primary key references private.question_versions (id) on delete cascade,
  answered integer not null check (answered >= 0),
  correct integer not null check (correct between 0 and answered),
  median_seconds integer check (median_seconds >= 0),
  updated_at timestamptz not null default now()
);
alter table private.attempt_item_activity enable row level security;
alter table private.question_stats enable row level security;
revoke all on private.attempt_item_activity, private.question_stats from public, anon, authenticated;

/* Trình duyệt gửi số cộng dồn của từng câu: gửi lại hay tới muộn đều không cộng hai lần. Thời gian của một câu không vượt quá thời gian đã trôi qua của bài. */
create function public.save_activity(p_attempt uuid, p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.attempts;
begin
  select a.* into t from public.attempts a join public.subjects s on s.id = a.subject_id where a.id = p_attempt and a.student_id = app.require_user() and s.program_id is not null;
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm bài'); end if;
  if t.status <> 'in_progress' then return; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 100
     or exists (select 1 from jsonb_array_elements(p_rows) x where jsonb_typeof(x) <> 'object' or coalesce(x ->> 'item', '') !~ '^[0-9a-f-]{36}$'
       or coalesce(x ->> 'seconds', '') !~ '^[0-9]{1,6}$' or coalesce(x ->> 'visits', '') !~ '^[0-9]{1,4}$' or coalesce(x ->> 'changes', '') !~ '^[0-9]{1,4}$' or jsonb_typeof(x -> 'flagged') is distinct from 'boolean') then
    perform app.fail(400, 'Số liệu không hợp lệ');
  end if;
  insert into private.attempt_item_activity as a (attempt_item_id, seconds, visits, changes, is_flagged)
    select distinct on (i.id) i.id, least((x ->> 'seconds')::integer, ceil(extract(epoch from clock_timestamp() - t.started_at))::integer, 14400), (x ->> 'visits')::smallint, (x ->> 'changes')::smallint, (x ->> 'flagged')::boolean
      from jsonb_array_elements(p_rows) x join private.attempt_items i on i.id = (x ->> 'item')::uuid and i.attempt_id = t.id order by i.id, (x ->> 'seconds')::integer desc
    on conflict (attempt_item_id) do update set seconds = greatest(a.seconds, excluded.seconds), visits = greatest(a.visits, excluded.visits), changes = greatest(a.changes, excluded.changes), is_flagged = excluded.is_flagged, updated_at = now();
end $$;

/* Câu có từ hai ý trở lên mà chỉ sai hoặc thiếu đúng một ý. Câu bỏ trống không tính. */
create function private.missed_by_one(p_correct boolean, p_detail jsonb, p_answer jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select not p_correct and not private.is_blank(p_answer) and coalesce((select count(*) >= 2 and count(*) filter (where e.value is distinct from 'true'::jsonb) = 1
    from jsonb_each(coalesce(nullif(p_detail -> 'statements', 'null'), nullif(p_detail -> 'blanks', 'null'), nullif(p_detail -> 'options', 'null'), '{}')) e), false)
$$;

/* Từng câu của một lượt, không kèm nội dung đề. */
create function private.program_items(p_attempt uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('position', i.position, 'type', q.type, 'level', q.level, 'correct', g.is_correct, 'blank', private.is_blank(r.answer), 'missed_one', private.missed_by_one(g.is_correct, g.detail, r.answer),
      'seconds', a.seconds, 'visits', a.visits, 'changes', a.changes, 'flagged', coalesce(a.is_flagged, false),
      'topic', (select jsonb_build_object('code', t.code, 'title', t.title) from private.question_topics x join public.topics t on t.code = private.topic_root(x.topic_id) where x.question_id = q.id and x.is_primary),
      'skills', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'title', t.title) order by t.position), '[]') from private.question_topics x join public.topics t on t.id = x.topic_id where x.question_id = q.id and t.kind = 'skill')) order by i.position), '[]')
    from private.attempt_items i join public.response_grades g on g.attempt_item_id = i.id
    join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id
    left join public.responses r on r.attempt_item_id = i.id left join private.attempt_item_activity a on a.attempt_item_id = i.id
    where i.attempt_id = p_attempt
$$;

create function private.program_part(t public.attempts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('slot', t.set_slot, 'attempt', t.id, 'subject', s.code, 'title', e.title, 'mode', t.mode, 'status', t.status, 'questions', (select count(*) from private.attempt_items i where i.attempt_id = t.id),
      'seconds', case when t.mode = 'timed' then ceil(extract(epoch from t.submitted_at - t.started_at))::integer end, 'seconds_limit', extract(epoch from t.expires_at - t.started_at)::integer,
      'can_practice', app.has_rule(t.subject_id, null, null, null), 'items', private.program_items(t.id))
    from public.subjects s left join public.exams e on e.id = t.exam_id where s.id = t.subject_id
$$;

/* Kết quả một lượt trọn bộ (p_set) hoặc một phần làm riêng (p_attempt). */
create function public.program_review(p_set uuid default null, p_attempt uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); s public.exam_set_attempts; t public.attempts; opened boolean;
begin
  if num_nonnulls(p_set, p_attempt) <> 1 then perform app.fail(400, 'Thiếu lượt làm bài'); end if;
  if p_set is not null then
    select * into s from public.exam_set_attempts x where x.id = p_set and (x.student_id = me or app.is_admin());
    if not found then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
    perform private.finalize_expired(s.student_id);
    select * into s from public.exam_set_attempts x where x.id = p_set;
    opened := s.status <> 'in_progress' and exists (select 1 from public.attempts a where a.set_attempt_id = s.id and app.answers_open(a.id));
    return (select jsonb_build_object('kind', 'set', 'id', s.id, 'status', s.status, 'open', opened, 'is_preview', s.is_preview, 'code', e.code, 'title', e.title, 'program', p.code, 'started_at', s.started_at, 'submitted_at', s.submitted_at, 'mine', s.student_id = me,
        'plan', (select jsonb_agg(jsonb_build_object('slot', x.slot, 'subject', x.subject, 'questions', x.questions) order by x.slot) from (select c.slot, min(b.code) as subject, max((select sum(private.section_size(k.id)) from public.exam_sections k where k.exam_id = q.id)) as questions
          from public.exam_set_parts c join public.exams q on q.id = c.exam_id join public.subjects b on b.id = q.subject_id where c.set_id = e.id group by c.slot) x),
        'parts', case when opened then (select jsonb_agg(private.program_part(a) order by a.set_slot) from public.attempts a where a.set_attempt_id = s.id) else '[]' end,
        -- Các lượt trọn bộ khác của cùng kỳ thi, cũ trước, để vẽ biểu đồ số câu đúng từng phần. Không quy đổi điểm.
        'history', case when opened and not s.is_preview then (select coalesce(jsonb_agg(h.row order by h.submitted_at), '[]') from (select o.submitted_at, jsonb_build_object('id', o.id, 'title', f.title, 'submitted_at', o.submitted_at,
              'parts', (select jsonb_agg(jsonb_build_object('slot', a.set_slot, 'correct', (select count(*) from public.response_grades g where g.attempt_id = a.id and g.is_correct), 'questions', (select count(*) from private.attempt_items i where i.attempt_id = a.id)) order by a.set_slot) from public.attempts a where a.set_attempt_id = o.id)) as row
            from public.exam_set_attempts o join public.exam_sets f on f.id = o.set_id where o.student_id = s.student_id and f.program_id = e.program_id and o.status = 'submitted' and not o.is_preview and o.submitted_at <= s.submitted_at order by o.submitted_at desc limit 12) h) else '[]' end)
      from public.exam_sets e join public.programs p on p.id = e.program_id where e.id = s.set_id);
  end if;
  select a.* into t from public.attempts a join public.subjects b on b.id = a.subject_id where a.id = p_attempt and (a.student_id = me or app.is_admin()) and b.program_id is not null and a.set_attempt_id is null;
  if not found then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  if t.status = 'in_progress' and t.expires_at < now() then
    perform private.finalize_attempt(t.id);
    select * into t from public.attempts a where a.id = p_attempt;
  end if;
  opened := t.status <> 'in_progress' and app.answers_open(t.id);
  return (select jsonb_build_object('kind', 'part', 'id', t.id, 'status', t.status, 'open', opened, 'is_preview', t.is_preview, 'title', coalesce(e.title, t.title, 'Luyện lại câu sai'), 'code', e.code, 'program', p.code, 'started_at', t.started_at, 'submitted_at', t.submitted_at, 'mine', t.student_id = me, 'mode', t.mode,
      'plan', jsonb_build_array(jsonb_build_object('slot', 1, 'subject', b.code, 'questions', (select count(*) from private.attempt_items i where i.attempt_id = t.id))),
      'parts', case when opened then jsonb_build_array(private.program_part(t)) else '[]' end, 'history', '[]'::jsonb)
    from public.subjects b join public.programs p on p.id = b.program_id left join public.exams e on e.id = t.exam_id where b.id = t.subject_id);
end $$;

/* Phần thêm vào từng câu ở trang xem lại, chỉ cho môn của kỳ thi riêng. */
create function private.program_item_extras(p_item uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case when s.program_id is null then '{}'::jsonb else jsonb_build_object('evidence', x.evidence, 'level', q.level, 'seconds', a.seconds, 'flagged', coalesce(a.is_flagged, false),
      'share', case when z.answered >= 30 then jsonb_build_object('answered', z.answered, 'correct', z.correct) end) end
    from private.attempt_items i join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id join public.subjects s on s.id = q.subject_id
    left join private.question_extras x on x.question_id = q.id left join private.attempt_item_activity a on a.attempt_item_id = i.id left join private.question_stats z on z.question_version_id = v.id where i.id = p_item
$$;

/* Luyện 10 câu của một chủ đề hoặc kỹ năng yếu. Chủ đề không đủ 10 câu thì lấy ít hơn, tối thiểu 3. */
create function public.start_program_practice(p_attempt uuid, p_topic text, p_client_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); t public.attempts; c public.courses; k public.topics; created uuid; wanted integer; picks uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select a.* into t from public.attempts a join public.subjects s on s.id = a.subject_id where a.id = p_attempt and a.student_id = me and s.program_id is not null;
  if not found then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  select a.id into created from public.attempts a where a.student_id = me and a.client_id = p_client_id;
  if found then return created; end if;
  select x.* into c from public.courses x where x.subject_id = t.subject_id and x.status = 'active' and x.engine = 'standard' and private.has_course_access(x) and exists (select 1 from public.course_topics y where y.course_id = x.id) order by x.position, x.code limit 1;
  if not found then perform app.fail(403, 'Bạn chưa được cấp quyền luyện phần này'); end if;
  select a.id into created from public.attempts a where a.student_id = me and a.kind = 'practice' and a.status = 'in_progress' and a.settings ->> 'course' = c.code;
  if found then return created; end if;
  select * into k from public.topics x where x.subject_id = t.subject_id and x.code = p_topic;
  if not found then perform app.fail(404, 'Không tìm thấy chủ đề'); end if;
  -- Câu chưa gặp đi trước, rồi tới câu còn sai. Câu theo bài đọc đi cả nhóm.
  select array_agg(z.version_id order by z.n) into picks from (
    select p.version_id, u.total, row_number() over (order by u.seen, u.lot, p.unit, p.unit_position) as n
      from private.practice_pool(c.id, false) p
      join (select o.unit, bool_or(exists (select 1 from private.attempt_items i join public.attempts a on a.id = i.attempt_id join private.question_versions v on v.id = i.question_version_id where a.student_id = me and v.question_id = o.question_id)) as seen, md5(p_client_id::text || o.unit) as lot, count(*) as total,
          bool_or(o.topic_id in (select private.topic_tree(k.id)) or exists (select 1 from private.question_topics q where q.question_id = o.question_id and q.topic_id = k.id)) as fits
        from private.practice_pool(c.id, false) o group by o.unit) u on u.unit = p.unit and u.fits) z where z.n <= 10;
  wanted := coalesce(cardinality(picks), 0);
  if wanted < 3 then perform app.fail(409, 'Chủ đề này chưa đủ câu để luyện'); end if;
  insert into public.attempts (student_id, subject_id, kind, client_id, title, settings)
    values (me, t.subject_id, 'practice', p_client_id, 'Luyện phần yếu: ' || k.title, jsonb_build_object('course', c.code, 'seed', left(md5(p_client_id::text), 8), 'rules', jsonb_build_array(jsonb_build_object('topic', k.code, 'count', wanted)))) returning id into created;
  perform private.add_attempt_item(created, null, x.id, x.n::integer, 'Luyện tập', private.default_scoring(t.subject_id), null, false) from unnest(picks) with ordinality x(id, n);
  return created;
end $$;

create function private.refresh_question_stats() returns void
language sql set search_path = '' as $$
  insert into private.question_stats as z (question_version_id, answered, correct, median_seconds, updated_at)
    select f.version, count(*), count(*) filter (where f.is_correct), percentile_cont(0.5) within group (order by f.seconds)::integer, now()
    from (select distinct on (t.student_id, i.question_version_id) i.question_version_id as version, g.is_correct, a.seconds, r.answer
        from public.attempts t join public.subjects s on s.id = t.subject_id and s.program_id is not null
        join private.attempt_items i on i.attempt_id = t.id join public.response_grades g on g.attempt_item_id = i.id
        left join public.responses r on r.attempt_item_id = i.id left join private.attempt_item_activity a on a.attempt_item_id = i.id
        where not t.is_preview and t.status <> 'in_progress' and not private.is_blank(r.answer) order by t.student_id, i.question_version_id, t.started_at) f
    group by f.version
    on conflict (question_version_id) do update set answered = excluded.answered, correct = excluded.correct, median_seconds = excluded.median_seconds, updated_at = excluded.updated_at
$$;

do $patch$
declare p record; body text;
begin
  for p in select * from (values
    ('public.attempt_result(uuid)', $a$'max_points', private.max_points(q.type, i.scoring), 'answer', i.answer_key,$a$, $b$'max_points', private.max_points(q.type, i.scoring)) || private.program_item_extras(i.id) || jsonb_build_object('answer', i.answer_key,$b$),
    ('public.attempt_content(uuid)', $a$|| case when i.revealed_at is null$a$, $b$|| coalesce((select jsonb_build_object('activity', jsonb_build_object('seconds', a.seconds, 'visits', a.visits, 'changes', a.changes, 'flagged', a.is_flagged)) from private.attempt_item_activity a where a.attempt_item_id = i.id), '{}')
        || case when i.revealed_at is null$b$)
  ) x(target, old, new) loop
    body := pg_get_functiondef(p.target::regprocedure);
    if length(body) - length(replace(body, p.old, '')) <> length(p.old) then raise exception 'Hàm % đã khác bản dự kiến', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;

revoke all on function private.missed_by_one(boolean, jsonb, jsonb), private.program_items(uuid), private.program_part(public.attempts), private.program_item_extras(uuid), private.refresh_question_stats(),
  public.save_activity(uuid, jsonb), public.program_review(uuid, uuid), public.start_program_practice(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.save_activity(uuid, jsonb), public.program_review(uuid, uuid), public.start_program_practice(uuid, text, uuid) to authenticated;

-- 3 giờ sáng giờ Việt Nam. Máy kiểm thử không có pg_cron thì bỏ qua phần lịch.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('thong-ke-cau-ky-thi', '0 20 * * *', 'select private.refresh_question_stats()');
  end if;
end $$;
