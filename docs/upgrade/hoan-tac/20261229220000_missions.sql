-- Hoàn tác 20261229220000_missions.sql: bỏ lịch ôn, nhiệm vụ hôm nay và bản đồ chuyên đề. Mất lý do sai đã ghi và lịch sử nhiệm vụ; bài đã làm vẫn còn.
begin;
drop aggregate private.review_plan(boolean, date);
drop function private.review_step, private.subject_engine, private.subject_track, private.granted_roots, private.has_subject, private.open_questions, private.due_questions, public.set_mistake_reason, public.start_due_practice, private.mission_pick, private.mission_size, private.mission_subjects, private.today_mission, private.mission_open, private.mission_view, public.mission_today, public.switch_mission, public.start_mission, private.topic_level, public.topic_map, private.next_topic, private.set_title;
-- Lượt nhiệm vụ đã làm vẫn giữ, chuyển thành bộ luyện không trừ lượt.
alter table public.attempts disable trigger user;
update public.attempts set origin = 'notebook' where origin = 'mission';
alter table public.attempts enable trigger user;
alter table private.thpt_attempts disable trigger user;
update private.thpt_attempts set origin = 'notebook' where origin = 'mission';
alter table private.thpt_attempts enable trigger user;
update private.practice_picks set reason = 'review' where reason in ('due', 'weak', 'new', 'again');
alter table public.attempts drop constraint attempts_origin_check, add constraint attempts_origin_check check (origin in ('normal', 'notebook'));
alter table private.thpt_attempts drop constraint thpt_attempts_origin_check, add constraint thpt_attempts_origin_check check (origin in ('normal', 'notebook'));
alter table private.practice_picks drop constraint practice_picks_reason_check, add constraint practice_picks_reason_check check (reason in ('weak_skill', 'open', 'pinned', 'review'));
comment on column public.attempts.origin is 'notebook: bộ luyện câu sai, không trừ lượt';
comment on column private.thpt_attempts.origin is 'notebook: bộ luyện câu sai, không trừ lượt';
drop table private.missions, private.mistake_reasons;
drop function private.notebook_rows(uuid, uuid), private.new_review_set(uuid, uuid, text, jsonb, text, uuid, text, uuid, uuid, text);
-- private.stat_attempts @ 20261229160000_review_practice.sql
create or replace function private.stat_attempts(p_user uuid)
returns table (id uuid, engine text, subject_id uuid, resource_id text, kind text, title text, started_at timestamptz, submitted_at timestamptz, state text, score numeric, max_score numeric, pending integer)
language sql stable set search_path = '' as $$
  select x.id, x.engine, x.subject_id, x.resource_id, coalesce(split_part(x.resource_id, ':', 2), 'topic'), x.title, x.started_at, x.submitted_at,
    case when x.submitted_at is null then 'in_progress' when x.score is null then 'pending' else 'graded' end, x.score, x.max_score, x.pending
  from (
    select a.id, 'standard' as engine, a.subject_id, a.resource_id, coalesce(e.title, a.title, 'Luyện lại câu sai') as title, a.started_at,
      case when a.status <> 'in_progress' then coalesce(a.submitted_at, a.updated_at) end as submitted_at, case when a.status <> 'in_progress' then a.score end as score, a.max_score, 0 as pending
      from public.attempts a left join public.exams e on e.id = a.exam_id where a.student_id = p_user and not a.is_preview
    union all
    select a.id, 'reading', f.subject_id, a.resource_id, coalesce(e.title, case when a.origin_attempt is not null then 'Sửa câu sai' end, 'Luyện tập: ' || f.name_vi), a.started_at, a.submitted_at,
      case when a.submitted_at is not null and coalesce(a.pending_count, 0) = 0 then a.score end,
      -- Điểm mỗi câu của bộ luyện là 10 chia số câu, đã làm tròn, nên tổng có thể lệch vài phần nghìn.
      case when abs(m.total - 10) < 0.05 then 10 else m.total end, coalesce(a.pending_count, 0)
      from private.thpt_attempts a left join private.thpt_exams e on e.id = a.exam_id
      left join lateral (select s.name_vi, c.subject_id from private.thpt_questions q join private.thpt_skills s on s.id = q.skill
        join private.thpt_exams x on x.id = q.exam_id join public.courses c on c.id = x.course_id where q.id = a.question_ids[1]) f on true
      cross join lateral (select sum(private.thpt_max_points(s.type, a.scoring, a.points_per_question)) as total
        from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = any (a.question_ids)) m
      where a.user_id = p_user and not a.is_preview) x
  where not exists (select 1 from private.attempt_corrections c where c.attempt_id = x.id and c.reverted_at is null)
$$;

-- private.recent_attempts @ 20261228170000_student_home.sql
create or replace function private.recent_attempts(p_user uuid, p_limit integer) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(z.item order by z.started_at desc), '[]') from (
    select * from (
      select a.started_at, private.attempt_header(a) || jsonb_build_object('engine', 'standard', 'score', a.score, 'max_score', a.max_score, 'pending', 0) as item
        from public.attempts a where a.student_id = p_user and not a.is_preview
      union all
      select a.started_at, jsonb_build_object('engine', 'reading', 'id', a.id, 'title', coalesce(e.title, 'Luyện tập: ' || f.name_vi), 'kind', a.mode, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
          'status', case when a.submitted_at is null then 'in_progress' else 'submitted' end, 'score', a.score, 'max_score', 10, 'pending', coalesce(a.pending_count, 0),
          'subject', (select s.code from public.courses c join public.subjects s on s.id = c.subject_id where c.id = (select x.course_id from private.thpt_exams x where x.id = f.exam_id)))
        from private.thpt_attempts a left join private.thpt_exams e on e.id = a.exam_id
        left join lateral (select s.name_vi, q.exam_id from private.thpt_questions q join private.thpt_skills s on s.id = q.skill where q.id = a.question_ids[1]) f on true
        where a.user_id = p_user and not a.is_preview) y order by started_at desc limit p_limit) z
$$;

-- private.thpt_render @ 20261229160000_review_practice.sql
create or replace function private.thpt_render(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a private.thpt_attempts; done boolean; v jsonb;
begin
  select * into a from private.thpt_attempts where id = p_attempt;
  done := a.submitted_at is not null;
  select jsonb_build_object(
    'id', a.id, 'mode', a.mode, 'exam_id', a.exam_id, 'set_key', a.set_key,
    'title', coalesce((select title from private.thpt_exams where id = coalesce(a.exam_id, split_part(a.set_key, '-S', 1))), case when a.origin_attempt is not null then 'Sửa câu sai' end), 'origin', a.origin,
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

-- public.class_board @ 20261229160000_review_practice.sql
create or replace function public.class_board(p_class uuid, p_subject text, p_from date default null, p_to date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare subject uuid := private.stat_subject(p_subject);
begin
  perform private.require_class_subject(p_class, subject);
  perform private.close_class_attempts(p_class);
  return (with members as (select p.user_id as id, p.full_name as name from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = p_class and s.left_at is null),
    tries as materialized (select m.id as student, a.*, coalesce(a.resource_id, a.engine || ':topic:' || p_subject || '-khac') as resource, a.score * 10 / nullif(a.max_score, 0) as ten from members m cross join lateral private.stat_attempts(m.id) a
      where a.subject_id = subject and a.kind <> 'review' and (p_from is null or private.local_day(coalesce(a.submitted_at, a.started_at)) >= p_from) and (p_to is null or private.local_day(coalesce(a.submitted_at, a.started_at)) <= p_to)),
    cells as (select t.student, t.resource, count(*) as attempts, count(*) filter (where t.state = 'graded') as graded, count(*) filter (where t.state = 'pending') as pending, count(*) filter (where t.state = 'in_progress') as doing, round(max(t.ten), 2) as best,
        (array_agg(t.id order by t.submitted_at desc) filter (where t.submitted_at is not null))[1] as attempt_id, max(t.engine) as engine, max(t.submitted_at) as last_at,
        coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'at', t.submitted_at, 'score', round(t.ten, 2)) order by t.submitted_at) filter (where t.submitted_at is not null), '[]') as submitted from tries t group by t.student, t.resource),
    listed as (select r.resource_id, r.title, r.position from private.released_resources(subject) r
      union all select x.resource, coalesce((private.resource_info(x.resource)).title, 'Mục khác'), 2000000 from (select distinct resource from tries) x where not exists (select 1 from private.released_resources(subject) r where r.resource_id = x.resource))
    select jsonb_build_object('name', (select c.name from public.classes c where c.id = p_class), 'students', (select coalesce(jsonb_agg(to_jsonb(m) order by m.name, m.id), '[]') from members m),
      'resources', (select coalesce(jsonb_agg(jsonb_build_object('resource_id', l.resource_id, 'title', l.title) order by l.position, l.resource_id), '[]') from listed l), 'cells', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from cells c)));
end $$;

-- public.admin_attempts @ 20261229160000_review_practice.sql
create or replace function public.admin_attempts(p_search text default '', p_only text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with counted as (
      select a.user_id, a.resource_id, count(*) filter (where c.attempt_id is null and a.origin = 'normal') as consumed, count(*) as total, max(a.started_at) as last_at,
        bool_or(a.is_graded and a.has_answer) as done, count(*) filter (where c.attempt_id is null and case when a.has_answer then false else private.is_duplicate_attempt(a.id) end) as duplicates
      from private.study_attempts a left join private.attempt_corrections c on c.attempt_id = a.id and c.reverted_at is null where not a.is_preview and split_part(coalesce(a.resource_id, ''), ':', 2) <> 'review' group by a.user_id, a.resource_id),
    titles as materialized (select r.resource_id, (private.resource_info(r.resource_id)).title from (select distinct resource_id from counted) r),
    named as (select x.*, p.full_name as name, (select t.title from titles t where t.resource_id = x.resource_id) as title,
        array_remove(array[case when x.resource_id is null then 'unmapped' end, case when x.duplicates > 0 then 'duplicate' end, case when x.consumed > private.attempt_limit() then 'over_limit' end,
          case when x.consumed >= private.attempt_limit() and not x.done and x.resource_id like '%:topic:%' then 'exhausted_not_done' end], null) as flags
      from counted x join public.profiles p on p.user_id = x.user_id),
    matched as (select * from named where position(app.fold(btrim(p_search)) in app.fold(coalesce(name, '') || ' ' || coalesce(title, '') || ' ' || coalesce(resource_id, ''))) > 0
      and case p_only when 'problem' then flags <> '{}' when 'unmapped' then resource_id is null else true end)
    select jsonb_build_object('total', (select count(*) from matched), 'limit', private.attempt_limit(), 'items', (select coalesce(jsonb_agg(to_jsonb(x) order by x.last_at desc), '[]')
      from (select * from matched order by last_at desc offset greatest(p_offset, 0) limit 25) x)));
end $$;

-- public.attempt_content @ 20261227090000_shared_context_practice.sql
create or replace function public.attempt_content(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.attempts; me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  select * into t from public.attempts where id = p_attempt and student_id = me;
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm bài'); end if;
  if t.status <> 'in_progress' then return private.attempt_header(t); end if;
  return private.attempt_header(t) || jsonb_build_object('items', (
    select jsonb_agg(private.question_payload(i.question_version_id) || jsonb_build_object('id', i.id, 'position', i.position,
        'section', i.section_title, 'note', i.note, 'answer', coalesce(r.answer, '{}'), 'revision', coalesce(r.revision, 0)) order by i.position)
    from private.attempt_items i left join public.responses r on r.attempt_item_id = i.id where i.attempt_id = t.id));
end $$;

-- public.thpt_get_attempt @ 20261228210000_classes.sql
create or replace function public.thpt_get_attempt(p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); a private.thpt_attempts; info record;
begin
  select * into a from private.thpt_attempts where id = p_attempt_id;
  select e.subject, c.subject_id into info from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id where q.id = a.question_ids[1];
  if a.id is null or a.user_id <> u and not (a.submitted_at is not null and not a.is_preview and (app.is_admin() or app.teaches_student(a.user_id, info.subject_id))) then
    raise exception 'KHONG_TIM_THAY_BAI_LAM' using errcode = 'P0002';
  end if;
  perform private.thpt_close_expired(a.user_id);
  return private.thpt_render(a.id) || jsonb_build_object('subject', info.subject)
    || case when a.user_id <> u then jsonb_build_object('student', (select p.full_name from public.profiles p where p.user_id = a.user_id)) else '{}' end;
end $$;

-- public.result_review @ 20261229170000_remark_inputs.sql
create or replace function public.result_review(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); s record; mine boolean; fix integer := 0; base text; next jsonb; time jsonb; past jsonb;
begin
  select * into s from private.review_source(p_attempt);
  mine := s.owner = me;
  if s.owner is null or not s.done or not mine and (s.is_preview or not (app.is_admin() or app.teaches_student(s.owner, s.subject_id))) then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  if not s.reveal then return jsonb_build_object('open', false, 'items', '[]'::jsonb); end if;
  if mine and not s.is_preview then
    base := private.review_base(s.resource_id);
    if private.study_access(base) ->> 'access_reason' in ('ok', 'no_attempts_left') then select count(*) into fix from private.unfixed_answers(me, p_attempt, s.subject_id); end if;
    if fix = 0 then next := private.next_study(me, s.subject_id, base); end if;
  end if;
  select jsonb_build_object('seconds', extract(epoch from a.submitted_at - a.started_at)::integer, 'seconds_limit', extract(epoch from a.ends_at - a.started_at)::integer, 'timed_out', a.timed_out) into time
    from (select b.started_at, b.submitted_at, b.expires_at as ends_at, b.status = 'expired' as timed_out from public.attempts b where b.id = p_attempt
      union all select b.started_at, b.submitted_at, b.deadline_at, coalesce(b.submitted_at >= b.deadline_at, false) from private.thpt_attempts b where b.id = p_attempt) a;
  -- Phần trăm điểm của tối đa ba bài trước đó, cùng môn, cùng loại, mới nhất trước.
  select coalesce(jsonb_agg(h.percent order by h.submitted_at desc), '[]') into past from (select round(o.score * 100 / o.max_score, 2) as percent, o.submitted_at
    from private.stat_attempts(s.owner) o join private.stat_attempts(s.owner) this on this.id = p_attempt and o.subject_id = this.subject_id and o.kind = this.kind and o.submitted_at < this.submitted_at
    where o.id <> p_attempt and o.state = 'graded' and o.max_score > 0 order by o.submitted_at desc limit 3) h;
  return time || jsonb_build_object('open', true, 'fix', fix, 'next', next, 'history', past, 'items', (select coalesce(jsonb_agg(jsonb_build_object('position', a.position, 'part', a.part, 'format', a.format, 'topic', a.topic, 'skill', a.skill,
    'difficulty', a.difficulty, 'points', a.points, 'max_points', a.max_points, 'correct', a.correct, 'blank', a.blank) order by a.position), '[]') from private.attempt_answers(p_attempt) a));
end $$;

create or replace function private.notebook_rows(p_user uuid, p_subject uuid) returns table (question text, version text, engine text, state text, pinned boolean, withdrawn boolean, pick text, weak boolean,
  topic text, skill text, skill_title text, format text, wrong_count integer, last_wrong_at timestamptz, last_at timestamptz, attempt_id uuid, "position" integer, seen text, reason text, encounters jsonb)
language sql stable set search_path = '' as $$
  with events as materialized (select * from private.notebook_events(p_user, p_subject)),
  -- Dạng yếu: cùng ngưỡng với gợi ý ôn trong thống kê.
  weak as (select e.skill from events e where not e.blank and e.skill is not null group by e.skill having count(*) >= 10 and sum(e.points) < 0.7 * sum(e.max_points)),
  latest as (select distinct on (e.question, e.version) e.* from events e order by e.question, e.version, e.blank, e.answered_at desc, e.attempt_id desc, e.position desc),
  totals as (select e.question, e.version, min(e.answered_at) filter (where e.blank) as first_blank, count(*) filter (where not e.blank and not e.correct)::integer as wrong_count,
      max(e.answered_at) filter (where not e.blank and not e.correct) as last_wrong_at, max(e.answered_at) as last_at,
      jsonb_agg(jsonb_build_object('attempt_id', e.attempt_id, 'engine', e.engine, 'title', e.title, 'position', e.position, 'question_id', case when e.engine = 'reading' then e.seen end, 'at', e.answered_at,
        'result', case when e.blank then 'blank' when e.correct then 'right' when e.points > 0 then 'partial' else 'wrong' end) order by e.answered_at desc, e.attempt_id) as encounters from events e group by e.question, e.version),
  entries as (select l.*, t.wrong_count, t.last_wrong_at, t.last_at, t.encounters, p.question is not null as pinned,
      case
        -- Câu đã sửa nội dung và bản sau làm đúng thì bản cũ cũng coi là đã khắc phục.
        when not (l.correct and not l.blank) and exists (select 1 from latest n where n.question = l.question and n.answered_at > l.answered_at and n.correct and not n.blank) then 'fixed'
        when l.blank then 'blank' when l.correct and (t.wrong_count > 0 or t.first_blank < l.answered_at) then 'fixed' when l.correct then 'correct' when l.points > 0 then 'partial' else 'wrong' end as state
    from latest l join totals t using (question, version) left join private.question_pins p on p.user_id = p_user and p.question = l.question),
  -- Quyền xét một lần cho mỗi đề.
  open_exams as materialized (select x.id, x.subject, private.thpt_can_access(p_user, x.id) as allowed from private.thpt_exams x where x.status = 'published'),
  found as (select e.*, coalesce(r.withdrawn, s.withdrawn, true) as withdrawn, case when e.engine = 'reading' then r.pick else s.pick end as pick, e.skill is not null and e.skill in (select skill from weak) as weak
    from entries e
    left join lateral (select false as withdrawn, min(q.id) filter (where x.allowed) as pick
      from (select m.id, m.exam_id from private.thpt_questions m where m.id = e.question union all select m.id, m.exam_id from private.thpt_questions m where m.copied_from = e.question) q
      join open_exams x on x.id = q.exam_id join private.thpt_answers k on k.question_id = q.id
      where e.engine = 'reading' and k.correct is not null and (k.review_status = 'ok' or x.subject = 'anh') having count(*) > 0) r on true
    left join lateral (select false as withdrawn, q.current_version_id::text as pick from private.questions q
      where e.engine = 'standard' and q.id = case when e.engine = 'standard' then e.question::uuid end and q.review_status = 'approved'
        and exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing')) s on true)
  -- reason: lý do được chọn vào bộ luyện. Mỗi câu gốc chỉ có ở một dòng, dòng có nội dung làm gần nhất.
  select e.question, e.version, e.engine, e.state, e.pinned, e.withdrawn, e.pick, e.weak, e.topic, e.skill, e.skill_title, e.format, e.wrong_count, e.last_wrong_at, e.last_at, e.attempt_id, e.position, e.seen,
      case when e.pick is null or row_number() over (partition by e.question order by e.last_at desc, e.version) > 1 then null
        when e.state in ('wrong', 'partial', 'blank') then case when e.weak then 'weak_skill' else 'open' end when e.pinned then 'pinned' when e.state = 'fixed' then 'review' end, e.encounters
    from found e
$$;

create or replace function private.new_review_set(p_user uuid, p_subject uuid, p_engine text, p_picked jsonb, p_resource text, p_client_id uuid, p_title text, p_topic uuid, p_source uuid) returns uuid
language plpgsql set search_path = '' as $$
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
        jsonb_build_object('single_choice', w, 'short_answer', w, 'true_false', jsonb_build_array(0, w / 4, w / 2, w * 3 / 4, w)), p_resource, 'notebook', p_source) returning id into created;
  else
    insert into public.attempts (student_id, subject_id, kind, client_id, topic_id, title, resource_id, origin, origin_attempt)
      values (p_user, p_subject, 'practice', p_client_id, p_topic, p_title, p_resource, 'notebook', p_source) returning id into created;
    insert into private.attempt_items (attempt_id, question_version_id, position, section_title, scoring, answer_key, answer_revision, note)
      select created, v.id, (p ->> 'n')::integer, 'Câu trong sổ', '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}', k.answer, k.revision, private.question_note(v.id, null, false)
      from jsonb_array_elements(p_picked) p join private.question_versions v on v.id::text = p ->> 'pick' join private.answer_keys k on k.question_version_id = v.id;
  end if;
  insert into private.practice_picks (attempt_id, question, position, reason) select created, p ->> 'question', (p ->> 'n')::integer, p ->> 'reason' from jsonb_array_elements(p_picked) p;
  return created;
end $$;

create or replace function private.count_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.origin = 'normal' or new.resource_id is null then new.resource_id := private.attempt_resource(new); end if;
  if new.is_preview then return new; end if;
  if new.resource_id is null then perform app.fail(400, 'Chọn một chuyên đề trước khi luyện'); end if;
  if new.origin = 'notebook' then perform private.check_new_review(new.student_id);
  else perform private.check_new_attempt(new.student_id, new.resource_id); end if;
  return new;
end $$;

create or replace function private.count_thpt_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.resource_id := coalesce(new.resource_id, private.thpt_attempt_resource(new));
  new.is_preview := private.thpt_is_staff(new.user_id);
  if new.is_preview then return new; end if;
  if new.resource_id is null then perform app.fail(400, 'Chọn một chuyên đề trước khi luyện'); end if;
  if new.origin = 'notebook' then perform private.check_new_review(new.user_id);
  else perform private.check_new_attempt(new.user_id, new.resource_id); end if;
  return new;
end $$;

create or replace function public.notebook(p_subject text, p_topic text default null, p_skill text default null, p_state text default 'open', p_days integer default null, p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid := private.stat_subject(p_subject); result jsonb;
begin
  if p_state not in ('open', 'wrong', 'partial', 'blank', 'fixed', 'pinned', 'all') then perform app.fail(400, 'Bộ lọc không hợp lệ'); end if;
  perform private.finalize_expired(me);
  perform private.thpt_close_expired(me);
  with entries as materialized (select * from private.notebook_rows(me, subject) r where r.state <> 'correct' or r.pinned),
  shown as materialized (select e.* from entries e where (p_topic is null or e.topic = p_topic) and (p_skill is null or e.skill = p_skill)
    and (p_days is null or e.last_wrong_at >= now() - make_interval(days => p_days))
    and case p_state when 'all' then true when 'pinned' then e.pinned when 'open' then e.state in ('wrong', 'partial', 'blank') else e.state = p_state end),
  page as (select * from shown order by last_wrong_at desc nulls last, last_at desc, question, version limit 20 offset greatest(p_offset, 0))
  select jsonb_build_object(
    'counts', (select jsonb_build_object('wrong', count(*) filter (where state = 'wrong'), 'partial', count(*) filter (where state = 'partial'), 'blank', count(*) filter (where state = 'blank'),
        'fixed', count(*) filter (where state = 'fixed'), 'pinned', count(*) filter (where pinned)) from entries),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('resource_id', t.topic, 'title', (private.resource_info(t.topic)).title, 'entries', t.n, 'ready', t.ready, 'ready_all', t.ready_all, 'access', private.study_access(t.topic)) order by t.topic), '[]')
      from (select e.topic, count(*) as n, count(*) filter (where e.reason <> 'review') as ready, count(e.reason) as ready_all from entries e group by e.topic) t),
    'skills', (select coalesce(jsonb_agg(jsonb_build_object('skill', skill, 'title', skill_title, 'topic', topic) order by skill), '[]') from (select distinct skill, skill_title, topic from entries where skill is not null) k),
    'total', (select count(*) from shown),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question, 'state', p.state, 'pinned', p.pinned, 'withdrawn', p.withdrawn, 'changed', p.version <> 'current', 'topic', (private.resource_info(p.topic)).title,
        'skill', p.skill_title, 'format', p.format, 'wrong_count', p.wrong_count, 'last_wrong_at', p.last_wrong_at, 'attempt_id', p.attempt_id, 'position', p.position,
        'stem', case when p.engine = 'standard' then (select v.stem from private.question_versions v where v.id::text = p.seen)
          else (select coalesce(private.thpt_old('question', q.id, a.started_at) -> 'content' -> 'blocks', q.content -> 'blocks') from private.thpt_questions q join private.thpt_attempts a on a.id = p.attempt_id where q.id = p.seen) end,
        'stem_html', case when p.engine = 'reading' then (select q.stem_html from private.thpt_questions q where q.id = p.seen) end,
        'encounters', p.encounters) order by p.last_wrong_at desc nulls last, p.last_at desc, p.question, p.version), '[]') from page p))
  into result;
  return result;
end $$;

revoke all on function private.notebook_rows(uuid, uuid), private.new_review_set(uuid, uuid, text, jsonb, text, uuid, text, uuid, uuid) from public, anon, authenticated;

commit;
