-- Sổ câu sai chung cho hai kho câu. Mọi trạng thái suy ra từ bài đã nộp, không có bảng trạng thái riêng nên không ghi đè lịch sử.
-- Quy tắc: xét theo câu gốc và nội dung lúc làm. Lần trả lời cuối quyết định sai, đúng một phần hay đã khắc phục; bỏ trống không đổi trạng thái trừ khi chưa từng trả lời.

-- Dấu ghim độc lập với đúng sai.
create table private.question_pins (
  user_id uuid not null references auth.users (id) on delete cascade,
  question text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, question)
);
comment on column private.question_pins.question is 'Mã câu gốc như trong private.stat_answers: id câu ở ngân hàng chung, mã câu ở bộ thpt_*';
-- Lý do chọn từng câu của một bộ luyện từ sổ.
create table private.practice_picks (
  attempt_id uuid not null,
  question text not null,
  position integer not null,
  reason text not null check (reason in ('weak_skill', 'open', 'pinned', 'review')),
  primary key (attempt_id, question)
);
alter table private.question_pins enable row level security;
alter table private.practice_picks enable row level security;

create function private.same_content(a jsonb, b jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select (a -> 'content', a -> 'options', a -> 'stem_html', a -> 'arrange') is not distinct from (b -> 'content', b -> 'options', b -> 'stem_html', b -> 'arrange')
$$;

-- Mỗi dòng là một lần gặp câu trong bài đã nộp, đã chấm và đã được xem đáp án.
create function private.notebook_events(p_user uuid, p_subject uuid) returns table (question text, version text, engine text, attempt_id uuid, "position" integer, seen text, title text,
  topic text, skill text, skill_title text, format text, points numeric, max_points numeric, correct boolean, blank boolean, answered_at timestamptz)
language sql stable set search_path = '' as $$
  select x.question,
      case when i.id is not null then case when v.content_hash = c.content_hash then 'current' else v.content_hash end
        when o.data is null or private.same_content(o.data, to_jsonb(q)) then 'current' else md5(concat(o.data -> 'content', o.data -> 'options', o.data ->> 'stem_html', o.data -> 'arrange')) end,
      a.engine, x.attempt_id, x.position, coalesce(v.id::text, q.id), a.title,
      coalesce(x.topic, 'standard:topic:' || s.code || '-khac'), x.skill, x.skill_title, x.format, x.points, x.max_points, x.correct, x.blank, x.answered_at
    from private.stat_answers(p_user) x join private.stat_attempts(p_user) a on a.id = x.attempt_id join public.subjects s on s.id = x.subject_id
    left join private.attempt_items i on a.engine = 'standard' and i.attempt_id = x.attempt_id and i.position = x.position
    left join private.question_versions v on v.id = i.question_version_id
    left join private.questions b on b.id = v.question_id left join private.question_versions c on c.id = b.current_version_id
    left join private.thpt_attempts t on a.engine = 'reading' and t.id = x.attempt_id
    left join private.thpt_questions q on q.id = t.question_ids[x.position]
    left join lateral (select private.thpt_old('question', q.id, t.started_at) as data where q.id is not null) o on true
    where x.subject_id = p_subject
$$;

-- Mỗi dòng là một mục trong sổ: một câu gốc ở một nội dung. pick: câu lấy để luyện, trống nếu câu đang thu hồi hoặc học sinh không có quyền. Câu luôn đúng có state 'correct', chỉ thuộc sổ khi được ghim.
create function private.notebook_rows(p_user uuid, p_subject uuid) returns table (question text, version text, engine text, state text, pinned boolean, withdrawn boolean, pick text, weak boolean,
  topic text, skill text, skill_title text, format text, wrong_count integer, last_wrong_at timestamptz, last_at timestamptz, attempt_id uuid, "position" integer, seen text)
language sql stable set search_path = '' as $$
  with events as materialized (select * from private.notebook_events(p_user, p_subject)),
  -- Dạng yếu: cùng ngưỡng với gợi ý ôn trong thống kê.
  weak as (select e.skill from events e where not e.blank and e.skill is not null group by e.skill having count(*) >= 10 and sum(e.points) < 0.7 * sum(e.max_points)),
  latest as (select distinct on (e.question, e.version) e.* from events e order by e.question, e.version, e.blank, e.answered_at desc, e.attempt_id desc, e.position desc),
  totals as (select e.question, e.version, min(e.answered_at) filter (where e.blank) as first_blank, count(*) filter (where not e.blank and not e.correct)::integer as wrong_count,
      max(e.answered_at) filter (where not e.blank and not e.correct) as last_wrong_at, max(e.answered_at) as last_at from events e group by e.question, e.version),
  entries as (select l.*, t.wrong_count, t.last_wrong_at, t.last_at, p.question is not null as pinned,
      case
        -- Câu đã sửa nội dung và bản sau làm đúng thì bản cũ cũng coi là đã khắc phục.
        when not (l.correct and not l.blank) and exists (select 1 from latest n where n.question = l.question and n.answered_at > l.answered_at and n.correct and not n.blank) then 'fixed'
        when l.blank then 'blank' when l.correct and (t.wrong_count > 0 or t.first_blank < l.answered_at) then 'fixed' when l.correct then 'correct' when l.points > 0 then 'partial' else 'wrong' end as state
    from latest l join totals t using (question, version) left join private.question_pins p on p.user_id = p_user and p.question = l.question)
  select e.question, e.version, e.engine, e.state, e.pinned, coalesce(r.withdrawn, s.withdrawn, true), case when e.engine = 'reading' then r.pick else s.pick end, e.skill in (select skill from weak) and e.skill is not null,
      e.topic, e.skill, e.skill_title, e.format, e.wrong_count, e.last_wrong_at, e.last_at, e.attempt_id, e.position, e.seen
    from entries e
    left join lateral (select false as withdrawn, min(q.id) filter (where private.thpt_can_access(p_user, x.id)) as pick
      from private.thpt_questions q join private.thpt_exams x on x.id = q.exam_id join private.thpt_answers k on k.question_id = q.id
      where e.engine = 'reading' and (q.id = e.question or q.copied_from = e.question) and x.status = 'published' and k.correct is not null and (k.review_status = 'ok' or x.subject = 'anh') having count(*) > 0) r on true
    left join lateral (select false as withdrawn, q.current_version_id::text as pick from private.questions q
      where e.engine = 'standard' and q.id::text = e.question and q.review_status = 'approved'
        and exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing')) s on true
$$;

-- Câu đưa vào bộ luyện, theo thứ tự ưu tiên: chưa khắc phục trước, dạng yếu trước, lâu chưa ôn trước. Mỗi câu gốc một lần, xét theo nội dung làm gần nhất.
create function private.notebook_picks(p_user uuid, p_subject uuid, p_topic text, p_fixed boolean) returns table (topic text, question text, pick text, engine text, reason text, n bigint)
language sql stable set search_path = '' as $$
  select r.topic, r.question, r.pick, r.engine, case when r.state in ('wrong', 'partial', 'blank') then case when r.weak then 'weak_skill' else 'open' end when r.pinned then 'pinned' else 'review' end,
      row_number() over (partition by r.topic order by (r.state in ('wrong', 'partial', 'blank')) desc, r.weak desc, r.last_at, r.question)
    from (select distinct on (x.question) x.* from private.notebook_rows(p_user, p_subject) x order by x.question, x.last_at desc, x.version) r
    where r.pick is not null and (p_topic is null or r.topic = p_topic) and (r.state in ('wrong', 'partial', 'blank') or r.pinned or p_fixed and r.state = 'fixed')
$$;

create function public.notebook(p_subject text, p_topic text default null, p_skill text default null, p_state text default 'open', p_days integer default null, p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); result jsonb;
begin
  if p_state not in ('open', 'wrong', 'partial', 'blank', 'fixed', 'pinned', 'all') then perform app.fail(400, 'Bộ lọc không hợp lệ'); end if;
  perform private.finalize_expired(me);
  perform private.thpt_close_expired(me);
  with events as materialized (select * from private.notebook_events(me, subject)),
  entries as materialized (select * from private.notebook_rows(me, subject) r where r.state <> 'correct' or r.pinned),
  picks as materialized (select * from private.notebook_picks(me, subject, null, true)),
  shown as materialized (select e.* from entries e where (p_topic is null or e.topic = p_topic) and (p_skill is null or e.skill = p_skill)
    and (p_days is null or e.last_wrong_at >= now() - make_interval(days => p_days))
    and case p_state when 'all' then true when 'pinned' then e.pinned when 'open' then e.state in ('wrong', 'partial', 'blank') else e.state = p_state end),
  page as (select * from shown order by last_wrong_at desc nulls last, last_at desc, question, version limit 20 offset greatest(p_offset, 0))
  select jsonb_build_object(
    'counts', (select jsonb_build_object('wrong', count(*) filter (where state = 'wrong'), 'partial', count(*) filter (where state = 'partial'), 'blank', count(*) filter (where state = 'blank'),
        'fixed', count(*) filter (where state = 'fixed'), 'pinned', count(*) filter (where pinned)) from entries),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('resource_id', t.topic, 'title', (private.resource_info(t.topic)).title, 'entries', t.n, 'ready', t.ready, 'ready_all', t.ready_all, 'access', private.study_access(t.topic)) order by t.topic), '[]')
      from (select e.topic, count(*) as n, (select count(*) from picks p where p.topic = e.topic and p.reason <> 'review') as ready, (select count(*) from picks p where p.topic = e.topic) as ready_all from entries e group by e.topic) t),
    'skills', (select coalesce(jsonb_agg(jsonb_build_object('skill', skill, 'title', skill_title, 'topic', topic) order by skill), '[]') from (select distinct skill, skill_title, topic from entries where skill is not null) k),
    'total', (select count(*) from shown),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question, 'state', p.state, 'pinned', p.pinned, 'withdrawn', p.withdrawn, 'changed', p.version <> 'current', 'topic', (private.resource_info(p.topic)).title,
        'skill', p.skill_title, 'format', p.format, 'wrong_count', p.wrong_count, 'last_wrong_at', p.last_wrong_at, 'attempt_id', p.attempt_id, 'position', p.position,
        'stem', case when p.engine = 'standard' then (select v.stem from private.question_versions v where v.id::text = p.seen)
          else (select coalesce(private.thpt_old('question', q.id, a.started_at) -> 'content' -> 'blocks', q.content -> 'blocks') from private.thpt_questions q join private.thpt_attempts a on a.id = p.attempt_id where q.id = p.seen) end,
        'stem_html', case when p.engine = 'reading' then (select q.stem_html from private.thpt_questions q where q.id = p.seen) end,
        'encounters', (select jsonb_agg(jsonb_build_object('attempt_id', e.attempt_id, 'engine', e.engine, 'title', e.title, 'position', e.position, 'question_id', case when e.engine = 'reading' then e.seen end, 'at', e.answered_at,
            'result', case when e.blank then 'blank' when e.correct then 'right' when e.points > 0 then 'partial' else 'wrong' end) order by e.answered_at desc, e.attempt_id)
          from events e where e.question = p.question and e.version = p.version)) order by p.last_wrong_at desc nulls last, p.last_at desc, p.question, p.version), '[]') from page p))
  into result;
  return result;
end $$;

create function public.start_notebook_practice(p_subject text, p_topic text, p_count integer, p_client_id uuid, p_fixed boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); created uuid; kind text := split_part(p_topic, ':', 1); chosen public.topics; ids text[]; picked jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select a.id into created from public.attempts a where a.student_id = me and a.client_id = p_client_id;
  if not found then select a.id into created from private.thpt_attempts a where a.user_id = me and a.client_id = p_client_id; end if;
  -- Bộ luyện từ sổ đang làm dở của chuyên đề này: mở lại, không tạo thêm lượt.
  if created is null then
    select a.id into created from private.study_attempts a where a.user_id = me and a.resource_id = p_topic and a.is_open and exists (select 1 from private.practice_picks p where p.attempt_id = a.id) limit 1;
  end if;
  if created is not null then return jsonb_build_object('engine', kind, 'id', created); end if;
  if p_count is null or p_count not between 1 and 40 then perform app.fail(400, 'Mỗi bộ luyện từ 1 đến 40 câu'); end if;
  if not (private.study_access(p_topic) ->> 'access_reason' in ('ok', 'no_attempts_left')) then perform app.fail(403, 'Bạn chưa được cấp quyền học chuyên đề này'); end if;

  select jsonb_agg(jsonb_build_object('question', x.question, 'pick', x.pick, 'reason', x.reason, 'n', x.n) order by x.n) into picked from private.notebook_picks(me, subject, p_topic, coalesce(p_fixed, false)) x where x.n <= p_count;
  if picked is null then perform app.fail(409, 'Chuyên đề này không còn câu nào trong sổ để luyện'); end if;

  if kind = 'reading' then
    -- Bài điền ô trống phải làm trọn cả đoạn, nên một câu kéo theo các ô còn lại của đoạn.
    select array_agg(z.id order by z.n, z.number) into ids from (select distinct on (m.id) m.id, m.number, (p ->> 'n')::integer as n
      from jsonb_array_elements(picked) p join private.thpt_questions q on q.id = p ->> 'pick' join private.thpt_sections s on s.id = q.section_id
      join private.thpt_questions m on m.id = q.id or (s.type like 'cloze\_%' and m.section_id = s.id) order by m.id, (p ->> 'n')::integer) z;
    created := (private.thpt_new_practice(me, p_client_id, ids, null, p_topic) ->> 'id')::uuid;
  else
    select * into chosen from public.topics where subject_id = subject and code = split_part(p_topic, ':', 3);
    insert into public.attempts (student_id, subject_id, kind, client_id, topic_id, title) values (me, subject, 'practice', p_client_id, chosen.id, 'Luyện từ sổ câu sai' || coalesce(': ' || chosen.title, '')) returning id into created;
    insert into private.attempt_items (attempt_id, question_version_id, position, section_title, scoring, answer_key, answer_revision, note)
      select created, v.id, (p ->> 'n')::integer, 'Câu trong sổ', '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}', k.answer, k.revision, private.question_note(v.id, null, false)
      from jsonb_array_elements(picked) p join private.question_versions v on v.id::text = p ->> 'pick' join private.answer_keys k on k.question_version_id = v.id;
  end if;
  insert into private.practice_picks (attempt_id, question, position, reason) select created, p ->> 'question', (p ->> 'n')::integer, p ->> 'reason' from jsonb_array_elements(picked) p;
  return jsonb_build_object('engine', kind, 'id', created);
end $$;

-- Câu gốc ở một vị trí trong bài đã nộp của chính người gọi.
create function private.question_at(p_user uuid, p_attempt uuid, p_position integer) returns text
language sql stable set search_path = '' as $$
  select v.question_id::text from public.attempts a join private.attempt_items i on i.attempt_id = a.id join private.question_versions v on v.id = i.question_version_id
    where a.id = p_attempt and a.student_id = p_user and a.status <> 'in_progress' and i.position = p_position
  union all
  select coalesce(q.copied_from, q.id) from private.thpt_attempts a join private.thpt_questions q on q.id = a.question_ids[p_position] where a.id = p_attempt and a.user_id = p_user and a.submitted_at is not null
$$;
create function public.pin_question(p_attempt uuid, p_position integer, p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); target text := private.question_at(me, p_attempt, p_position);
begin
  if target is null then perform app.fail(404, 'Không tìm thấy câu này trong bài đã nộp của bạn'); end if;
  if p_on then insert into private.question_pins (user_id, question) values (me, target) on conflict do nothing;
  else delete from private.question_pins where user_id = me and question = target; end if;
  return p_on;
end $$;
create function public.pinned_positions(p_attempt uuid) returns integer[]
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  return (select coalesce(array_agg(x.n order by x.n), '{}') from (
    select i.position as n, v.question_id::text as question from public.attempts a join private.attempt_items i on i.attempt_id = a.id join private.question_versions v on v.id = i.question_version_id where a.id = p_attempt and a.student_id = me
    union all
    select u.n::integer, coalesce(q.copied_from, q.id) from private.thpt_attempts a cross join lateral unnest(a.question_ids) with ordinality u(id, n) join private.thpt_questions q on q.id = u.id where a.id = p_attempt and a.user_id = me) x
    join private.question_pins p on p.user_id = me and p.question = x.question);
end $$;

revoke all on private.question_pins, private.practice_picks from public, anon, authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.proname in ('notebook_events', 'same_content', 'notebook_rows', 'notebook_picks', 'notebook', 'start_notebook_practice', 'question_at', 'pin_question', 'pinned_positions') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.notebook(text, text, text, text, integer, integer), public.start_notebook_practice(text, text, integer, uuid, boolean), public.pin_question(uuid, integer, boolean), public.pinned_positions(uuid) to authenticated;
