-- Tăng tốc các truy vấn chậm nhất đo được khi có 300 học sinh, 7.000 lượt làm (docs/upgrade/10-STATUS.md).
-- Không đổi bảng, không đổi kết quả trả về, thêm một hàm xem dung lượng. Các hàm cũ được viết lại để mỗi quyền, mỗi chuyên đề, mỗi đề tính một lần thay vì tính lại ở từng dòng.
-- Quay lại: chạy lại định nghĩa cũ của các hàm này trong 20261227060100, 20261228150000, 20261228160000, 20261228170000, 20261228180000, 20261228200000.

-- Quyền học: lấy danh sách lớp của người gọi một lần, thay vì tra lớp ở từng dòng quyền.
create or replace function app.has_rule(target_subject uuid, target_course uuid, target_topic uuid, target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.access_rules r
    where (r.subject_id = target_subject or r.course_id = target_course or r.topic_id = target_topic or r.exam_id = target_exam)
      and now() >= r.starts_at and (r.expires_at is null or now() < r.expires_at)
      and (r.student_id = app.current_user_id()
        or r.class_id in (select s.class_id from public.class_students s where s.student_id = app.current_user_id() and s.left_at is null)))
$$;

-- Mỗi câu đã trả lời trong bài đã nộp. p_subject để trống là mọi môn.
-- join_collapse_limit = 1: nối đúng thứ tự đã viết. Để tự chọn, máy chủ đoán thiếu số lượt và quét lại mọi phần đề cho từng câu.
drop function private.stat_answers(uuid);
create function private.stat_answers(p_user uuid, p_subject uuid default null) returns table (attempt_id uuid, subject_id uuid, question text, topic text, skill text, skill_title text, format text,
  points numeric, max_points numeric, correct boolean, blank boolean, answered_at timestamptz, "position" integer)
language sql stable set search_path = '' set join_collapse_limit = 1 as $$
  with attempts as materialized (select a.* from private.stat_attempts(p_user) a where a.submitted_at is not null and (p_subject is null or a.subject_id = p_subject)),
  opened as materialized (select a.* from attempts a where a.engine = 'standard' and app.answers_open(a.id)),
  topics as materialized (select t.id, t.code, t.title, 'standard:topic:' || private.topic_root(t.id) as resource from public.topics t),
  skills as materialized (select k.id, k.name_vi, private.skill_resource(k.id) as resource from private.thpt_skills k)
  select a.id, a.subject_id, q.id::text, t.resource, t.code, t.title, q.type, g.points, private.max_points(q.type, i.scoring), g.is_correct,
      private.is_blank(r.answer), a.submitted_at, i.position
    from opened a join private.attempt_items i on i.attempt_id = a.id
    join public.response_grades g on g.attempt_item_id = i.id left join public.responses r on r.attempt_item_id = i.id
    join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id
    left join private.question_topics qt on qt.question_id = q.id and qt.is_primary left join topics t on t.id = qt.topic_id
  union all
  select a.id, a.subject_id, coalesce(q.copied_from, q.id), k.resource, q.skill, k.name_vi,
      case s.type when 'true_false' then 'true_false_group' when 'short_answer' then 'short_answer' else 'single_choice' end,
      coalesce(x.points, 0), private.thpt_max_points(s.type, t.scoring, t.points_per_question), coalesce(x.is_correct, false), coalesce(x.choice, '') in ('', '----'), a.submitted_at, u.n::integer
    from attempts a join private.thpt_attempts t on t.id = a.id cross join lateral unnest(t.question_ids) with ordinality u(id, n)
    join private.thpt_questions q on q.id = u.id join private.thpt_sections s on s.id = q.section_id join skills k on k.id = q.skill
    left join private.thpt_attempt_answers x on x.attempt_id = t.id and x.question_id = q.id
    where a.engine = 'reading' and t.answer_key ? q.id
$$;

-- Thống kê: chỉ đọc câu trả lời của môn đang xem.
create or replace function private.study_stats(p_user uuid, p_subject uuid, p_from date, p_to date, p_topic text) returns jsonb
language sql stable set search_path = '' as $$
  with attempts as materialized (
    select a.*, private.local_day(coalesce(a.submitted_at, a.started_at)) as day from private.stat_attempts(p_user) a where a.subject_id = p_subject),
  picked as (select * from attempts where (p_from is null or day >= p_from) and (p_to is null or day <= p_to) and (p_topic is null or resource_id = p_topic)),
  history as materialized (
    -- Lần đầu tính trên toàn bộ lịch sử, trước khi lọc ngày.
    select x.*, private.local_day(x.answered_at) as day, not x.blank and row_number() over (partition by x.question, x.blank order by x.answered_at, x.attempt_id, x.position) = 1 as is_first
      from private.stat_answers(p_user, p_subject) x),
  answers as materialized (
    select h.*, row_number() over (partition by h.question, h.blank order by h.answered_at desc, h.attempt_id desc, h.position desc) = 1 as is_latest,
        row_number() over (partition by h.skill, h.blank order by h.answered_at desc, h.attempt_id desc, h.position desc) <= 10 as is_recent
      from history h where (p_from is null or h.day >= p_from) and (p_to is null or h.day <= p_to) and (p_topic is null or h.topic = p_topic))
  select jsonb_build_object(
    'attempts', (select jsonb_object_agg(k.kind, (select jsonb_build_object('created', count(*), 'submitted', count(*) filter (where p.state <> 'in_progress'), 'pending', count(*) filter (where p.state = 'pending'),
        'graded', count(*) filter (where p.state = 'graded'), 'average', round(avg(p.score * 10 / nullif(p.max_score, 0)) filter (where p.state = 'graded'), 2)) from picked p where p.kind = k.kind)) from (values ('exam'), ('topic')) k(kind)),
    'last_at', (select max(submitted_at) from picked),
    'answers', (select jsonb_build_object('answered', count(*) filter (where not blank), 'blank', count(*) filter (where blank), 'correct', count(*) filter (where not blank and correct),
        'points', coalesce(sum(points) filter (where not blank), 0), 'max_points', coalesce(sum(max_points) filter (where not blank), 0), 'unique', count(distinct question) filter (where not blank),
        'first', jsonb_build_object('answered', count(*) filter (where is_first), 'correct', count(*) filter (where is_first and correct)),
        'again', jsonb_build_object('answered', count(*) filter (where not blank and not is_first), 'correct', count(*) filter (where not blank and not is_first and correct)),
        'latest_correct', count(*) filter (where not blank and is_latest and correct)) from answers),
    'formats', (select coalesce(jsonb_agg(to_jsonb(f) order by f.format desc), '[]') from (
      select format, count(*) as answered, count(*) filter (where correct) as correct, sum(points) as points, sum(max_points) as max_points from answers where not blank group by format) f),
    'skills', (select coalesce(jsonb_agg(to_jsonb(s) order by s.points / nullif(s.max_points, 0), s.skill), '[]') from (
      select skill, skill_title as title, topic, count(*) as answered, count(distinct question) as unique, count(*) filter (where correct) as correct, count(*) filter (where is_latest and correct) as latest_correct,
        sum(points) as points, sum(max_points) as max_points, count(*) filter (where is_recent) as recent, count(*) filter (where is_recent and not correct) as recent_wrong, max(answered_at) as last_at
        from answers where not blank and skill is not null group by skill, skill_title, topic) s),
    'trend', (select coalesce(jsonb_agg(to_jsonb(d) order by d.day, d.kind), '[]') from (
      select day, kind, count(*) as graded, round(avg(score * 10 / nullif(max_score, 0)), 2) as average from picked where state = 'graded' group by day, kind order by day desc, kind limit 20) d),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('resource_id', t.resource_id, 'title', t.title, 'state', t.state,
        'last_at', (select max(a.submitted_at) from attempts a where a.resource_id = t.resource_id)) order by t.position), '[]') from private.topic_progress_list(p_user, p_subject) t),
    'required', private.path_of(p_user, p_subject) is not null)
$$;

-- Sổ câu sai: mỗi lần mở chỉ dựng danh sách một lần (trước đây ba lần).
create or replace function private.notebook_events(p_user uuid, p_subject uuid) returns table (question text, version text, engine text, attempt_id uuid, "position" integer, seen text, title text,
  topic text, skill text, skill_title text, format text, points numeric, max_points numeric, correct boolean, blank boolean, answered_at timestamptz)
language sql stable set search_path = '' as $$
  select x.question,
      case when i.id is not null then case when v.content_hash = c.content_hash then 'current' else v.content_hash end
        when o.data is null or private.same_content(o.data, to_jsonb(q)) then 'current' else md5(concat(o.data -> 'content', o.data -> 'options', o.data ->> 'stem_html', o.data -> 'arrange')) end,
      a.engine, x.attempt_id, x.position, coalesce(v.id::text, q.id), a.title,
      coalesce(x.topic, 'standard:topic:' || s.code || '-khac'), x.skill, x.skill_title, x.format, x.points, x.max_points, x.correct, x.blank, x.answered_at
    from private.stat_answers(p_user, p_subject) x join private.stat_attempts(p_user) a on a.id = x.attempt_id join public.subjects s on s.id = x.subject_id
    left join private.attempt_items i on a.engine = 'standard' and i.attempt_id = x.attempt_id and i.position = x.position
    left join private.question_versions v on v.id = i.question_version_id
    left join private.questions b on b.id = v.question_id left join private.question_versions c on c.id = b.current_version_id
    left join private.thpt_attempts t on a.engine = 'reading' and t.id = x.attempt_id
    left join private.thpt_questions q on q.id = t.question_ids[x.position]
    left join lateral (select private.thpt_old('question', q.id, t.started_at) as data where q.id is not null) o on true
$$;

drop function private.notebook_picks(uuid, uuid, text, boolean);
drop function private.notebook_rows(uuid, uuid);
create function private.notebook_rows(p_user uuid, p_subject uuid) returns table (question text, version text, engine text, state text, pinned boolean, withdrawn boolean, pick text, weak boolean,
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

create or replace function private.notebook_picks(p_user uuid, p_subject uuid, p_topic text, p_fixed boolean) returns table (topic text, question text, pick text, engine text, reason text, n bigint)
language sql stable set search_path = '' as $$
  select r.topic, r.question, r.pick, r.engine, r.reason,
      row_number() over (partition by r.topic order by (r.state in ('wrong', 'partial', 'blank')) desc, r.weak desc, r.last_at, r.question)
    from private.notebook_rows(p_user, p_subject) r where r.reason is not null and (p_fixed or r.reason <> 'review') and (p_topic is null or r.topic = p_topic)
$$;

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

-- Danh sách chủ đề: đếm một lần, xét quyền một lần cho mỗi đề.
create or replace function public.thpt_skill_list(p_subject text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return (with allowed as materialized (select e.id from private.thpt_exams e where e.status = 'published' and (p_subject is null or e.subject = p_subject) and private.thpt_can_access(u, e.id)),
    counted as (select q.skill, count(*) as n from allowed e join private.thpt_questions q on q.exam_id = e.id where q.copied_from is null and not q.skill_auto group by q.skill)
    select jsonb_agg(jsonb_build_object('id', s.id, 'subject', s.subject, 'type', s.type, 'name', s.name_vi, 'access', private.study_access(private.skill_resource(s.id)),
      'question_count', coalesce((select n from counted where counted.skill = s.id), 0)) order by s.sort)
    from private.thpt_skills s where p_subject is null or s.subject = p_subject);
end $$;

-- Kho học liệu: dấu chống ghi đè dùng lại kết quả kiểm tra vừa tính, không kiểm tra đề thêm lần nữa.
create function private.release_mark(p_id text, p_problems text) returns text
language sql stable set search_path = '' as $$
  select md5(concat_ws('|', p_problems, case when p_id like 'reading:%' then
      (select e.status || ':' || e.version || ':' || e.updated_at from private.thpt_exams e where e.id = split_part(p_id, ':', 3))
    else (select e.status || ':' || e.version || ':' || e.updated_at from public.exams e where e.code = split_part(p_id, ':', 3)) end))
$$;
create or replace function private.release_mark(p_id text) returns text
language sql stable set search_path = '' as $$ select private.release_mark(p_id, (private.resource_readiness(p_id)) ->> 'problems') $$;

create or replace function public.admin_library(p_subject text, p_kind text, p_state text default 'todo', p_search text default '', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare subject uuid;
begin
  perform app.require_admin();
  select id into subject from public.subjects where code = p_subject;
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  return (with units as materialized (
      select u.*, case u.status when 'archived' then 'archived' when 'published' then 'released' else
          case when (private.resource_readiness(u.id) ->> 'release_ok')::boolean then 'ready' else 'todo' end end as state
      from private.library_units(subject, p_kind) u where position(app.fold(btrim(coalesce(p_search, ''))) in app.fold(u.code || ' ' || u.title)) > 0),
    page as (select * from units where p_state is null or state = p_state order by sort, code offset greatest(p_offset, 0) limit 20)
    select jsonb_build_object('counts', (select jsonb_build_object('todo', count(*) filter (where state = 'todo'), 'ready', count(*) filter (where state = 'ready'),
          'released', count(*) filter (where state = 'released'), 'archived', count(*) filter (where state = 'archived')) from units),
      'total', (select count(*) from units where p_state is null or state = p_state),
      'items', (select coalesce(jsonb_agg(to_jsonb(p) - 'sort' || private.unit_totals(p.id) || jsonb_build_object('mark', private.release_mark(p.id, r.v ->> 'problems'), 'technical_ok', r.v -> 'technical_ok', 'review_ok', r.v -> 'review_ok', 'release_ok', r.v -> 'release_ok',
          'problems', (select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'message', x.message, 'blocking', x.blocking, 'stage', x.stage, 'count', x.n, 'first', x.first) order by x.blocking desc, x.code), '[]')
            from (select f ->> 'code' as code, min(f ->> 'message') as message, bool_or((f ->> 'blocking')::boolean) as blocking, min(f ->> 'stage') as stage,
                count(distinct coalesce(f ->> 'question_id', '')) as n, min(f ->> 'question_id') as first from jsonb_array_elements(r.v -> 'problems') f group by 1) x)) order by p.sort, p.code), '[]')
        from page p cross join lateral (select private.resource_readiness(p.id) as v offset 0) r -- offset 0: chỉ kiểm tra mỗi đề một lần
        )));
end $$;

-- Danh sách lượt làm: lấy tên mỗi đề một lần; chỉ dò lượt trùng ở những lượt không có câu trả lời.
create or replace function public.admin_attempts(p_search text default '', p_only text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with counted as (
      select a.user_id, a.resource_id, count(*) filter (where c.attempt_id is null) as consumed, count(*) as total, max(a.started_at) as last_at,
        bool_or(a.is_graded and a.has_answer) as done, count(*) filter (where c.attempt_id is null and case when a.has_answer then false else private.is_duplicate_attempt(a.id) end) as duplicates
      from private.study_attempts a left join private.attempt_corrections c on c.attempt_id = a.id and c.reverted_at is null where not a.is_preview group by a.user_id, a.resource_id),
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

revoke all on function private.stat_answers(uuid, uuid), private.notebook_rows(uuid, uuid), private.release_mark(text, text), private.notebook_picks(uuid, uuid, text, boolean) from public, anon, authenticated;

-- Dung lượng đang dùng, cho quản trị theo dõi mức gói. Bản chép cũ là các schema backup_* nằm ngay trong database.
create function public.admin_usage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return jsonb_build_object('database_bytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
    'copy_bytes', (select coalesce(sum(pg_catalog.pg_total_relation_size(c.oid)), 0) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname like 'backup\_%'),
    'media_bytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o), 'media_files', (select count(*) from storage.objects),
    'attempts', (select count(*) from public.attempts) + (select count(*) from private.thpt_attempts),
    'attempts_week', (select count(*) from public.attempts where started_at > now() - interval '7 days') + (select count(*) from private.thpt_attempts where started_at > now() - interval '7 days'));
end $$;
revoke all on function public.admin_usage() from public, anon, authenticated;
grant execute on function public.admin_usage() to authenticated;
