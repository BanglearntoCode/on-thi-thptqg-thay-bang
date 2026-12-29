-- Kho câu công khai: câu mà người chưa có mã học được làm. Đếm lượt bài kiểm tra đầu vào, không gắn với người dùng.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261229190000_public_pool.sql.

-- Lựa chọn tay của quản trị. Mặc định câu của bài đầu vào và đề miễn phí là công khai; is_public = false là gỡ ra.
create table private.public_choices (
  engine text not null check (engine in ('reading', 'standard')),
  question text not null,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  is_public boolean not null,
  updated_at timestamptz not null default now(),
  primary key (engine, question)
);
create index on private.public_choices (subject_id);

create table private.entry_counts (
  day date not null,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  event text not null check (event in ('start', 'submit')),
  hits integer not null default 1,
  primary key (day, subject_id, event)
);
create index on private.entry_counts (subject_id);

alter table private.public_choices enable row level security;
alter table private.entry_counts enable row level security;
revoke all on private.public_choices, private.entry_counts from public, anon, authenticated;

create or replace function private.trial_problems(p_subject uuid, p_engine text, p_questions text[]) returns table (question text, problem text)
language sql stable set search_path = '' as $$
  select u.code, x.problem from unnest(p_questions) u(code)
  left join private.thpt_questions q on p_engine = 'reading' and q.id = u.code
  left join private.thpt_exams e on e.id = q.exam_id left join public.courses c on c.id = e.course_id
  left join private.thpt_sections s on s.id = q.section_id left join private.thpt_passages p on p.id = s.passage_id
  left join private.thpt_answers k on k.question_id = q.id
  cross join lateral (values
    (q.id is null or c.subject_id is distinct from p_subject, 'Không có câu này trong môn'),
    (q.id is not null and (e.status <> 'published' or c.status <> 'active'), 'Câu thuộc đề chưa mở'),
    (q.id is not null and (k.correct is null or k.review_status <> 'ok'), 'Đáp án chưa được duyệt'),
    (q.id is not null and coalesce(k.explanation, '[]') = '[]', 'Chưa có lời giải'),
    (q.id is not null and coalesce(k.review_note, '') <> '', 'Đáp án còn ghi chú cần xem'),
    (q.id is not null and q.content is not null and q.content ->> 'format' is distinct from 'text', 'Câu còn là ảnh chụp'),
    (q.id is not null and jsonb_path_exists(jsonb_build_array(private.thpt_shown(q), k.explanation, p.blocks), 'strict $.**.path'), 'Câu có hình, khách không xem được'),
    (q.id is not null and exists (select 1 from private.error_cases r where r.engine = 'reading' and r.blocking and r.question = private.thpt_root(q.id) and r.version = private.thpt_mark(q.id)), 'Có lỗi đã xác nhận'),
    (exists (select 1 from private.public_choices h where h.engine = 'reading' and h.question = u.code and not h.is_public), 'Đã gỡ khỏi kho công khai')
  ) x(is_bad, problem) where p_engine = 'reading' and x.is_bad
  union all
  select u.code, x.problem from unnest(p_questions) u(code)
  left join private.questions q on p_engine = 'standard' and q.external_id = u.code
  left join private.question_versions v on v.id = q.current_version_id
  cross join lateral (values
    (q.id is null or q.subject_id is distinct from p_subject, 'Không có câu này trong môn'),
    (q.id is not null and not exists (select 1 from private.entry_questions n where n.question_id = q.id) and not exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id join public.courses c on c.id = e.course_id
      where i.question_id = q.id and i.question_version_id = q.current_version_id and i.included and e.status = 'published' and c.status = 'active'), 'Câu không nằm trong đề đang mở'),
    (exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id and e.restricted_at is not null), 'Câu thuộc đề chỉ quản trị viên'),
    (q.id is not null and (q.review_status <> 'approved' or v.sealed_at is null), 'Nội dung chưa duyệt'),
    (q.id is not null and q.type not in ('single_choice', 'true_false_group', 'short_answer'), 'Dạng câu chưa làm được trên website'),
    (q.id is not null and not exists (select 1 from private.answer_keys k where k.question_version_id = v.id and k.status <> 'missing'), 'Đáp án chưa được duyệt'),
    (q.id is not null and not exists (select 1 from private.solutions s where s.question_version_id = v.id), 'Chưa có lời giải'),
    (exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null), 'Còn cờ kiểm duyệt'),
    (q.id is not null and private.rights_pending(q.id), 'Chưa xác nhận quyền dùng tài liệu'),
    (exists (select 1 from private.exam_items i join private.exam_notes n on n.exam_id = i.exam_id where i.question_id = q.id and n.confirmed_at is null), 'Chưa xác nhận hằng số đầu đề'),
    (exists (select 1 from private.question_media m where m.question_version_id = v.id) or exists (select 1 from private.question_group_media m where m.group_version_id = v.group_version_id)
      or exists (select 1 from private.solutions s cross join lateral private.media_ids(s.content) where s.question_version_id = v.id), 'Câu có hình, khách không xem được'),
    (exists (select 1 from private.error_cases r where r.engine = 'standard' and r.blocking and r.question = q.id::text and r.version = private.bank_mark(v.id)), 'Có lỗi đã xác nhận'),
    (exists (select 1 from private.public_choices h where h.engine = 'standard' and h.question = u.code and not h.is_public), 'Đã gỡ khỏi kho công khai')
  ) x(is_bad, problem) where p_engine = 'standard' and x.is_bad
$$;

-- Mọi câu được chọn cho kho, kể cả câu đang có vấn đề. source: entry (bài đầu vào), free (đề miễn phí), added (quản trị thêm).
create function private.public_candidates(p_subject uuid) returns table (engine text, question text, source text)
language sql stable set search_path = '' as $$
  select distinct on (x.engine, x.question) x.engine, x.question, x.source from (
    select t.engine, unnest(t.questions) as question, 'entry' as source, 1 as rank from private.trial_sets t where t.subject_id = p_subject
    union all select 'reading', q.id, 'free', 2 from private.free_exams f join private.thpt_questions q on 'reading:exam:' || q.exam_id = f.resource_id where f.subject_id = p_subject
    union all select 'standard', q.external_id, 'free', 2 from private.free_exams f join public.exams e on 'standard:exam:' || e.code = f.resource_id
      join private.exam_items i on i.exam_id = e.id and i.included join private.questions q on q.id = i.question_id where f.subject_id = p_subject
    union all select c.engine, c.question, 'added', 3 from private.public_choices c where c.subject_id = p_subject) x
  order by x.engine, x.question, x.rank
$$;

-- Kho câu công khai của một môn: chỉ câu đủ mọi điều kiện của bài thử. Mọi chức năng cho người chưa có mã học lấy câu ở đây.
create function private.public_questions(p_subject uuid) returns table (engine text, question text)
language sql stable set search_path = '' as $$
  select c.engine, c.question from private.public_candidates(p_subject) c
  where not exists (select 1 from private.trial_problems(p_subject, c.engine, array[c.question]))
$$;

-- Chữ của một câu ở kho đọc hiểu, để quản trị nhận ra câu trong danh sách.
create function private.thpt_text(p_stem text, p_content jsonb) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(coalesce(nullif(p_stem, ''), nullif(p_content ->> 'text', ''), (select string_agg(b ->> 'text', ' ') from jsonb_path_query(p_content, '$.blocks[*]') b where b ->> 'text' is not null), ''), '<[^>]+>', ' ', 'g')
$$;

create or replace function public.admin_trial_set(p_subject text, p_track text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t private.trial_sets;
begin
  perform app.require_admin();
  select x.* into t from private.trial_sets x join public.subjects s on s.id = x.subject_id where s.code = p_subject and x.track = p_track;
  if not found then perform app.fail(404, 'Môn này chưa có bài thử'); end if;
  return jsonb_build_object('subject', p_subject, 'track', t.track, 'engine', t.engine, 'minutes', t.minutes, 'questions', (
    select jsonb_agg(jsonb_build_object('code', u.code, 'type', coalesce(q.type, case r.kind when 'true_false' then 'true_false_group' when 'short_answer' then 'short_answer' when null then null else 'single_choice' end),
        'exam', r.exam_id, 'topic', coalesce(r.topic, (select g.title from private.question_topics qt join public.topics g on g.id = qt.topic_id where qt.question_id = q.id and qt.is_primary)), 'difficulty', q.difficulty,
        'text', left(coalesce(btrim(v.search_text), r.text), 160), 'is_entry', exists (select 1 from private.entry_questions n where n.question_id = q.id),
        'problems', (select coalesce(jsonb_agg(p.problem), '[]') from private.trial_problems(t.subject_id, t.engine, array[u.code]) p)) order by u.ord)
      from unnest(t.questions) with ordinality u(code, ord)
      left join private.questions q on t.engine = 'standard' and q.external_id = u.code left join private.question_versions v on v.id = q.current_version_id
      left join lateral (select x.type as kind, y.exam_id, (select k.name_vi from private.thpt_skills k where k.id = y.skill) as topic, private.thpt_text(y.stem_html, y.content) as text
        from private.thpt_questions y join private.thpt_sections x on x.id = y.section_id where t.engine = 'reading' and y.id = u.code) r on true));
end $$;

create function public.admin_public_pool(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s uuid;
begin
  perform app.require_admin();
  select id into s from public.subjects where code = p_subject;
  if s is null then perform app.fail(404, 'Không có môn này'); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('engine', c.engine, 'code', c.question, 'source', c.source, 'exam', t.exam_id, 'text', left(coalesce(btrim(v.search_text), t.text), 160),
      'removed', coalesce(not h.is_public, false), 'problems', p.list) order by c.source <> 'added', c.source, c.question), '[]')
    from private.public_candidates(s) c
    left join private.public_choices h on h.engine = c.engine and h.question = c.question
    left join private.questions q on c.engine = 'standard' and q.external_id = c.question left join private.question_versions v on v.id = q.current_version_id
    left join lateral (select y.exam_id, private.thpt_text(y.stem_html, y.content) as text from private.thpt_questions y where c.engine = 'reading' and y.id = c.question) t on true
    cross join lateral (select coalesce(jsonb_agg(x.problem), '[]') as list from private.trial_problems(s, c.engine, array[c.question]) x) p);
end $$;

-- Thêm một câu vào kho hoặc gỡ ra. Thêm thì câu phải đủ điều kiện; câu công khai có thể bị sao chép ra ngoài.
create function public.admin_set_public(p_subject text, p_question text, p_public boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); s uuid; kind text; bad text;
begin
  select id into s from public.subjects where code = p_subject;
  if s is null then perform app.fail(404, 'Không có môn này'); end if;
  if p_public is null then perform app.fail(400, 'Thiếu lựa chọn thêm hay gỡ'); end if;
  kind := case when exists (select 1 from private.thpt_questions where id = p_question) then 'reading' when exists (select 1 from private.questions where external_id = p_question) then 'standard' end;
  if kind is null then perform app.fail(404, 'Không có câu này'); end if;
  if p_public then
    select problem into bad from private.trial_problems(s, kind, array[p_question]) where problem <> 'Đã gỡ khỏi kho công khai' limit 1;
    if bad is not null then perform app.fail(409, format('Chưa đưa câu này vào kho được: %s', bad)); end if;
  elsif not exists (select 1 from private.public_candidates(s) c where c.engine = kind and c.question = p_question) then
    perform app.fail(404, 'Câu này không nằm trong kho công khai của môn');
  end if;
  insert into private.public_choices as c (engine, question, subject_id, is_public) values (kind, p_question, s, p_public)
    on conflict (engine, question) do update set is_public = excluded.is_public, subject_id = excluded.subject_id, updated_at = now();
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'public_question', 'questions', p_question, jsonb_build_object('public', p_public));
end $$;

-- Đếm lượt bắt đầu và nộp bài kiểm tra đầu vào hoặc bài thử. Chỉ có ngày, môn và con số.
create function public.trial_count(p_subject text, p_event text) returns void
language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  perform private.trial_guard();
  if p_event is null or p_event not in ('start', 'submit') then perform app.fail(400, 'Sự kiện không hợp lệ'); end if;
  select t.subject_id into s from private.trial_sets t join public.subjects x on x.id = t.subject_id where x.code = p_subject limit 1;
  if s is null then perform app.fail(404, 'Môn này chưa có bài thử'); end if;
  insert into private.entry_counts as c (day, subject_id, event) values ((now() at time zone 'Asia/Ho_Chi_Minh')::date, s, p_event) on conflict (day, subject_id, event) do update set hits = c.hits + 1;
end $$;

create function public.admin_entry_counts(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'subject', x.code, 'start', x.started, 'submit', x.submitted) order by x.day desc, x.position), '[]') from (
    select c.day, s.code, s.position, coalesce(sum(c.hits) filter (where c.event = 'start'), 0) as started, coalesce(sum(c.hits) filter (where c.event = 'submit'), 0) as submitted
    from private.entry_counts c join public.subjects s on s.id = c.subject_id where c.day > (now() at time zone 'Asia/Ho_Chi_Minh')::date - least(greatest(coalesce(p_days, 30), 1), 365) group by c.day, s.code, s.position) x);
end $$;

revoke all on function public.admin_public_pool(text), public.admin_set_public(text, text, boolean), public.trial_count(text, text), public.admin_entry_counts(integer) from public, anon, authenticated;
revoke all on function private.public_candidates(uuid), private.public_questions(uuid), private.thpt_text(text, jsonb) from public, anon, authenticated;
grant execute on function public.trial_count(text, text) to anon, authenticated;
grant execute on function public.admin_public_pool(text), public.admin_set_public(text, text, boolean), public.admin_entry_counts(integer) to authenticated;
