-- Bài kiểm tra đầu vào: bộ câu cho cả 10 môn, bài thử theo định hướng, lựa chọn khối và môn, kết quả đầu vào.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261229180000_entry_test.sql.

-- Câu soạn riêng cho bài đầu vào. Không thuộc đề nào, không vào kho luyện.
create table private.entry_questions (
  question_id uuid primary key references private.questions (id) on delete cascade,
  batch text not null,
  created_at timestamptz not null default now()
);

-- Môn có hai định hướng thì mỗi định hướng một bộ câu và một đề miễn phí. Môn khác để trống.
alter table private.trial_sets add column track text not null default '' check (track ~ '^([a-z][a-z-]{0,30})?$');
alter table private.trial_sets drop constraint trial_sets_pkey, add primary key (subject_id, track);
alter table private.free_exams add column track text not null default '' check (track ~ '^([a-z][a-z-]{0,30})?$');
alter table private.free_exams drop constraint free_exams_pkey, add primary key (subject_id, track);

create table private.study_choices (
  student_id uuid primary key references auth.users (id) on delete cascade,
  block text check (block ~ '^[A-Z][A-Z0-9]{1,3}$'), -- khối xét tuyển, để trống khi chưa chọn
  subjects text[] not null check (cardinality(subjects) = 2),
  tracks jsonb not null default '{}',
  goals jsonb not null default '{}', -- điểm mục tiêu từng môn
  minutes_per_day smallint check (minutes_per_day between 10 and 300),
  updated_at timestamptz not null default now()
);

-- Kết quả đầu vào: không tính vào 15 lượt, điểm trung bình hay thống kê. items không có nội dung hay đáp án.
create table private.entry_results (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid not null references public.subjects (id),
  track text not null default '',
  client_id uuid not null,
  answers jsonb not null,
  correct smallint not null,
  total smallint not null check (total > 0),
  items jsonb not null,
  seconds integer not null check (seconds between 0 and 86400),
  seconds_limit integer not null,
  created_at timestamptz not null default now(),
  unique (student_id, client_id)
);
create index on private.entry_results (student_id, subject_id, created_at);

alter table private.entry_questions enable row level security;
alter table private.study_choices enable row level security;
alter table private.entry_results enable row level security;
revoke all on private.entry_questions, private.study_choices, private.entry_results from public, anon, authenticated;
create index on private.entry_results (subject_id);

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
    (q.id is not null and exists (select 1 from private.error_cases r where r.engine = 'reading' and r.blocking and r.question = private.thpt_root(q.id) and r.version = private.thpt_mark(q.id)), 'Có lỗi đã xác nhận')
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
    (exists (select 1 from private.error_cases r where r.engine = 'standard' and r.blocking and r.question = q.id::text and r.version = private.bank_mark(v.id)), 'Có lỗi đã xác nhận')
  ) x(is_bad, problem) where p_engine = 'standard' and x.is_bad
$$;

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
$$;

create or replace function private.trial_guard() returns void
language plpgsql set search_path = '' as $$
declare headers jsonb; address text; key text; slot_now timestamptz := date_bin('10 minutes', now(), 'epoch'); used integer; per_network constant integer := 1500; per_slot constant integer := 20000;
begin
  -- Một lớp 45 em làm đủ 3 môn, mỗi môn đọc đề, nộp và mở lại lời giải vài lần: khoảng 700 lượt trong 10 phút.
  headers := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  address := coalesce(headers ->> 'cf-connecting-ip', headers ->> 'x-real-ip', nullif(btrim(split_part(headers ->> 'x-forwarded-for', ',', 1)), ''));
  if address is not null then
    insert into private.trial_salts (day) values (current_date) on conflict do nothing;
    select encode(sha256(convert_to(salt || address, 'UTF8')), 'hex') into key from private.trial_salts where day = current_date;
  end if;
  insert into private.trial_hits as h (slot, network) values (slot_now, coalesce(key, 'khong-ro')) on conflict (slot, network) do update set hits = h.hits + 1 returning hits into used;
  if used = 1 then
    delete from private.trial_hits where slot < now() - interval '1 hour';
    delete from private.trial_salts where day < current_date;
  end if;
  -- Không biết địa chỉ mạng thì không gộp mọi khách vào một mức; chỉ còn mức chung.
  if key is not null and used > per_network or (select sum(hits) from private.trial_hits where slot = slot_now) > per_slot then
    perform app.fail(429, 'Đang có quá nhiều lượt gọi. Bạn chờ vài phút rồi thử lại, bài đang làm vẫn còn trên máy này');
  end if;
end $$;

drop function private.open_trial(text), public.trial_content(text), public.trial_submit(text, jsonb), public.admin_set_free_exam(text, text);

create function private.open_trial(p_subject text, p_track text default null) returns private.trial_sets
language plpgsql stable set search_path = '' as $$
declare t private.trial_sets;
begin
  select x.* into t from private.trial_sets x join public.subjects s on s.id = x.subject_id where s.code = p_subject and s.status <> 'hidden' and (x.track = '' or x.track = coalesce(nullif(p_track, ''), x.track))
    order by x.track limit 1;
  if not found then perform app.fail(404, 'Môn này chưa có bài thử'); end if;
  if exists (select 1 from private.trial_problems(t.subject_id, t.engine, t.questions)) then perform app.fail(409, 'Bài thử của môn này đang được cập nhật, bạn quay lại sau nhé'); end if;
  return t;
end $$;

create function public.trial_content(p_subject text, p_track text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t private.trial_sets;
begin
  perform private.trial_guard();
  t := private.open_trial(p_subject, p_track);
  return jsonb_build_object('subject', p_subject, 'track', t.track, 'engine', t.engine, 'minutes', t.minutes, 'count', cardinality(t.questions), 'version', md5(array_to_string(t.questions, '|'))) || private.trial_payload(t);
end $$;

-- Chấm một bài thử. Trả kết quả đầy đủ; không ghi gì.
create function private.grade_trial(t private.trial_sets, p_answers jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare cleaned jsonb := '{}'; item record; value jsonb; result jsonb;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 4000 then perform app.fail(400, 'Bài gửi lên không hợp lệ hoặc quá dài'); end if;
  if exists (select 1 from jsonb_object_keys(p_answers) k where k <> all (t.questions)) then perform app.fail(409, 'Bài thử vừa được đổi, bạn tải lại trang nhé'); end if;
  for item in select a.key, a.value from jsonb_each(p_answers) a loop
    value := null;
    if t.engine = 'reading' then
      if jsonb_typeof(item.value) not in ('string', 'null') then perform app.fail(400, 'Câu trả lời không hợp lệ'); end if;
      select to_jsonb(private.thpt_norm(case when s.type in ('true_false', 'short_answer') then s.type else 'single_choice' end, item.value #>> '{}')) into value
        from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = item.key;
    else
      select nullif(private.clean_response(q.type, q.current_version_id, item.value), '{}') into value from private.questions q where q.external_id = item.key;
    end if;
    if value is not null and value <> 'null' then cleaned := cleaned || jsonb_build_object(item.key, value); end if;
  end loop;
  if cleaned = '{}' then perform app.fail(400, 'Bạn trả lời ít nhất một câu rồi hãy nộp'); end if;
  result := private.trial_payload(t, cleaned);
  with answered as (
    select q -> 'topic' as topic, (q ->> 'is_correct')::boolean as ok, (q ->> 'position')::integer as position from jsonb_path_query(result, 'strict $.sections[*].questions[*]') q where t.engine = 'reading'
    union all select q -> 'topic', (q ->> 'is_correct')::boolean, (q ->> 'position')::integer from jsonb_path_query(result, 'strict $.items[*]') q where t.engine = 'standard'),
  topics as (select topic, count(*) as total, count(*) filter (where ok) as right_count, min(position) as first from answered where topic <> 'null' group by topic)
  select result || jsonb_build_object('correct', (select count(*) from answered where ok),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('title', topic, 'correct', right_count, 'total', total) order by right_count::numeric / total, first), '[]') from topics)) into result;
  return jsonb_build_object('subject', (select code from public.subjects where id = t.subject_id), 'track', t.track, 'engine', t.engine, 'count', cardinality(t.questions), 'answered', (select count(*) from jsonb_object_keys(cleaned))) || result;
end $$;

create function public.trial_submit(p_subject text, p_answers jsonb, p_track text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 4000 then perform app.fail(400, 'Bài gửi lên không hợp lệ hoặc quá dài'); end if;
  perform private.trial_guard();
  return private.grade_trial(private.open_trial(p_subject, p_track), p_answers);
end $$;

-- Đề miễn phí của một môn và định hướng, chỉ khi đề còn mở.
create function private.free_offer(p_subject uuid, p_track text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('engine', 'reading', 'code', e.id, 'title', e.title, 'questions', e.question_count, 'minutes', e.duration_minutes) || case when app.current_user_id() is null then '{}' else jsonb_build_object('access', private.study_access(f.resource_id)) end as value
    from private.free_exams f join private.thpt_exams e on 'reading:exam:' || e.id = f.resource_id join public.courses c on c.id = e.course_id
    where f.subject_id = p_subject and f.track = p_track and c.subject_id = p_subject and e.kind = 'exam' and e.status = 'published' and c.status = 'active'
  union all
  select jsonb_build_object('engine', 'standard', 'code', e.code, 'title', e.title, 'questions', (select coalesce(sum(private.section_size(x.id)), 0) from public.exam_sections x where x.exam_id = e.id), 'minutes', e.duration_seconds / 60)
      || case when app.current_user_id() is null then '{}' else jsonb_build_object('access', private.study_access(f.resource_id)) end
    from private.free_exams f join public.exams e on 'standard:exam:' || e.code = f.resource_id left join public.courses c on c.id = e.course_id
    where f.subject_id = p_subject and f.track = p_track and e.subject_id = p_subject and e.status = 'published' and e.restricted_at is null and coalesce(c.status, 'active') = 'active'
$$;

create or replace function public.trial_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  with tracks as (select subject_id, track from private.trial_sets union select subject_id, track from private.free_exams),
  offers as (select k.subject_id, k.track, private.free_offer(k.subject_id, k.track) as free,
      case when t.subject_id is not null and not exists (select 1 from private.trial_problems(t.subject_id, t.engine, t.questions)) then jsonb_build_object('questions', cardinality(t.questions), 'minutes', t.minutes) end as trial
    from tracks k left join private.trial_sets t on t.subject_id = k.subject_id and t.track = k.track)
  select coalesce(jsonb_agg(row order by position), '[]') from (
    -- trial, free: lối vào chung của môn. tracks: riêng từng định hướng, thiếu phần nào thì dùng phần chung.
    select s.position, jsonb_build_object('subject', s.code, 'trial', (array_agg(o.trial order by o.track) filter (where o.trial is not null))[1], 'free', (array_agg(o.free order by o.track) filter (where o.free is not null))[1])
        || case when bool_or(o.track <> '') then jsonb_build_object('tracks', jsonb_agg(jsonb_build_object('code', o.track, 'trial', o.trial, 'free', o.free) order by o.track) filter (where o.track <> '')) else '{}' end as row
      from public.subjects s join offers o on o.subject_id = s.id where s.status <> 'hidden' group by s.id, s.code, s.position
      having bool_or(o.trial is not null or o.free is not null) or bool_or(exists (select 1 from private.trial_sets t where t.subject_id = s.id))) x
$$;

create function public.admin_set_free_exam(p_subject text, p_resource text default null, p_track text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); subject uuid; problem text; old text;
begin
  select id into subject from public.subjects where code = p_subject and status <> 'hidden';
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  if p_track <> '' and p_track !~ '^[a-z][a-z-]{0,30}$' then perform app.fail(400, 'Định hướng không hợp lệ'); end if;
  select resource_id into old from private.free_exams where subject_id = subject and track = p_track for update;
  if p_resource is null then delete from private.free_exams where subject_id = subject and track = p_track;
  else
    problem := private.free_problem(subject, p_resource);
    if problem is not null then perform app.fail(409, 'Chưa đặt miễn phí được: ' || problem); end if;
    insert into private.free_exams (subject_id, track, resource_id, updated_by) values (subject, p_track, p_resource, me)
      on conflict (subject_id, track) do update set resource_id = excluded.resource_id, updated_by = excluded.updated_by, updated_at = now();
  end if;
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'free_exam', 'subjects', subject::text, jsonb_build_object('old', old, 'new', p_resource, 'track', p_track));
end $$;

create or replace function public.admin_free_exams() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('subject', s.code, 'track', k.track, 'current', f.resource_id, 'updated_at', f.updated_at,
      'problem', case when f.resource_id is not null then private.free_problem(s.id, f.resource_id) end, 'options', o.list,
      'trial', case when t.subject_id is not null then jsonb_build_object('questions', to_jsonb(t.questions), 'minutes', t.minutes,
        'problems', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question, 'problem', p.problem)), '[]') from private.trial_problems(t.subject_id, t.engine, t.questions) p)) end) order by s.position, k.track), '[]')
    from public.subjects s cross join lateral (select x.track from private.trial_sets x where x.subject_id = s.id union select x.track from private.free_exams x where x.subject_id = s.id union select '' where not exists (select 1 from private.trial_sets x where x.subject_id = s.id union all select 1 from private.free_exams x where x.subject_id = s.id)) k
    left join private.free_exams f on f.subject_id = s.id and f.track = k.track left join private.trial_sets t on t.subject_id = s.id and t.track = k.track
    cross join lateral (select jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'title', x.title) order by x.sort, x.code) as list from (
      select 'reading:exam:' || e.id as id, e.id as code, e.title, e.sort::integer as sort from private.thpt_exams e join public.courses c on c.id = e.course_id
        where c.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and c.status = 'active' and e.id not like '%-AN'
      union all select 'standard:exam:' || e.code, e.code, e.title, e.position from public.exams e left join public.courses c on c.id = e.course_id
        where e.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and e.mode = 'fixed' and e.parent_exam_id is null and coalesce(c.status, 'active') = 'active') x) o
    where s.status <> 'hidden' and (o.list is not null or f.resource_id is not null or t.subject_id is not null));
end $$;

-- Bộ câu của bài thử -------------------------------------------------------

create function public.admin_trial_set(p_subject text, p_track text default '') returns jsonb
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
      left join lateral (select x.type as kind, y.exam_id, (select k.name_vi from private.thpt_skills k where k.id = y.skill) as topic, regexp_replace(coalesce(y.stem_html, y.content ->> 'text', ''), '<[^>]+>', ' ', 'g') as text
        from private.thpt_questions y join private.thpt_sections x on x.id = y.section_id where t.engine = 'reading' and y.id = u.code) r on true));
end $$;

-- Đổi câu: mọi câu mới phải qua đủ điều kiện của bài thử. Khách tải lại là thấy bộ mới.
create function public.admin_set_trial(p_subject text, p_questions text[], p_track text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); t private.trial_sets; bad record;
begin
  select x.* into t from private.trial_sets x join public.subjects s on s.id = x.subject_id where s.code = p_subject and x.track = p_track for update of x;
  if not found then perform app.fail(404, 'Môn này chưa có bài thử'); end if;
  if p_questions is null or cardinality(p_questions) <> cardinality(t.questions) or exists (select 1 from unnest(p_questions) q group by q having count(*) > 1 or q is null) then
    perform app.fail(400, format('Bài thử cần đủ %s câu khác nhau', cardinality(t.questions)));
  end if;
  select * into bad from private.trial_problems(t.subject_id, t.engine, p_questions) limit 1;
  if found then perform app.fail(409, format('Chưa dùng được câu %s: %s', bad.question, bad.problem)); end if;
  update private.trial_sets set questions = p_questions, updated_at = now() where subject_id = t.subject_id and track = t.track;
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'trial_set', 'subjects', t.subject_id::text, jsonb_build_object('old', t.questions, 'new', p_questions, 'track', t.track));
end $$;

-- Nhập câu đầu vào do công cụ gửi. Câu đã có thì giữ nguyên, kể cả khi quản trị đã sửa. Trả về số câu mới và câu lệch.
create function private.import_entry_sets(p_batch text, p_note text, p_sets jsonb, p_apply boolean default false) returns jsonb
language plpgsql set search_path = '' as $$
declare batch uuid; s jsonb; q jsonb; subject uuid; document uuid; topic uuid; question uuid; made uuid; added integer := 0; same integer := 0; differ text[] := '{}'; topics_added integer := 0; sets_added integer := 0; found_hash text;
begin
  if p_apply then batch := private.approval_batch(p_batch, p_note); end if;
  for s in select value from jsonb_array_elements(p_sets) loop
    select id into subject from public.subjects where code = s ->> 'subject';
    if not found then perform app.fail(404, 'Không có môn ' || (s ->> 'subject')); end if;
    if p_apply then
      insert into private.source_documents (external_id, subject_id, title, file_name, sha256, page_count, answer_availability, rights_note)
        values (s ->> 'code', subject, s ->> 'title', s ->> 'code' || '.json', s ->> 'sha256', 1, 'in_document', 'Soạn cho website, không lấy từ tài liệu nào') on conflict (external_id) do nothing;
      select id into strict document from private.source_documents where external_id = s ->> 'code';
    end if;
    for q in select value from jsonb_array_elements(s -> 'questions') loop
      select v.content_hash into found_hash from private.questions x join private.question_versions v on v.id = x.current_version_id where x.external_id = q ->> 'code';
      if found then
        if found_hash = q ->> 'content_hash' then same := same + 1; else differ := differ || (q ->> 'code'); end if;
        continue;
      end if;
      added := added + 1;
      continue when not p_apply;
      select id into topic from public.topics where subject_id = subject and parent_id is null and lower(title) = lower(q ->> 'topic') order by position limit 1;
      if not found then
        insert into public.topics (subject_id, code, title, position) values (subject, q ->> 'topic_code', q ->> 'topic', (select coalesce(max(position), 0) + 1 from public.topics where subject_id = subject)) returning id into topic;
        topics_added := topics_added + 1;
      end if;
      insert into private.questions (external_id, subject_id, type, difficulty, classified_by, review_status) values (q ->> 'code', subject, q ->> 'type', (q ->> 'difficulty')::smallint, 'tool', 'normalized') returning id into question;
      insert into private.question_versions (question_id, version, stem, content_hash, search_text) values (question, 1, q -> 'stem', q ->> 'content_hash', q ->> 'search_text') returning id into made;
      insert into private.question_parts (question_version_id, kind, key, content, position)
        select made, p.value ->> 'kind', p.value ->> 'key', p.value -> 'content', p.ordinality from jsonb_array_elements(q -> 'parts') with ordinality p;
      insert into private.answer_keys (question_version_id, status, answer, confirmed_by) values (made, 'teacher_confirmed', q -> 'answer', 'dot:' || p_batch);
      insert into private.solutions (question_version_id, origin, content) values (made, 'teacher', q -> 'solution');
      insert into private.question_sources (question_id, source_document_id, page_start, page_end, label) values (question, document, 1, 1, q ->> 'code');
      insert into private.question_topics (question_id, topic_id, subject_id, is_primary) values (question, topic, subject, true);
      insert into private.entry_questions (question_id, batch) values (question, p_batch);
      update private.question_versions set sealed_at = now() where id = made;
      update private.questions set current_version_id = made, is_vetted = true, conversion_status = 'converted' where id = question;
      update private.questions set review_status = 'approved' where id = question;
      insert into private.approval_batch_items (batch_id, kind, target, before) values (batch, 'question', q ->> 'code', '{"review_status": "normalized", "has_key": true}');
    end loop;
    if p_apply then
      insert into private.trial_sets (subject_id, track, engine, questions) values (subject, coalesce(s ->> 'track', ''), 'standard', array(select value ->> 'code' from jsonb_array_elements(s -> 'questions'))) on conflict do nothing;
      if found then sets_added := sets_added + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('applied', p_apply, 'added', added, 'same', same, 'differ', to_jsonb(differ), 'topics_added', topics_added, 'sets_added', sets_added);
end $$;

create function public.import_entry_sets(p_batch text, p_note text, p_sets jsonb, p_apply boolean default false) returns jsonb
language sql security definer set search_path = '' as $$ select private.import_entry_sets(p_batch, p_note, p_sets, p_apply) $$;

-- Lựa chọn khối, môn và kết quả đầu vào ------------------------------------

create function public.entry_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  return jsonb_build_object(
    'is_staff', exists (select 1 from public.user_roles r where r.user_id = me and r.role in ('admin', 'teacher')), 'choice', (select jsonb_build_object('block', c.block, 'subjects', c.subjects, 'tracks', c.tracks, 'goals', c.goals, 'minutes_per_day', c.minutes_per_day) from private.study_choices c where c.student_id = me),
    'results', (select coalesce(jsonb_agg(jsonb_build_object('id', r.client_id, 'subject', s.code, 'track', r.track, 'answers', r.answers, 'correct', r.correct, 'count', r.total, 'items', r.items, 'seconds', r.seconds, 'seconds_limit', r.seconds_limit,
          'taken_at', r.created_at, 'retry_at', r.created_at + interval '14 days', 'first', case when f.id <> r.id then jsonb_build_object('correct', f.correct, 'count', f.total, 'taken_at', f.created_at) end) order by s.position), '[]')
      from (select distinct on (subject_id) * from private.entry_results where student_id = me order by subject_id, created_at desc, id) r join public.subjects s on s.id = r.subject_id
      cross join lateral (select x.* from private.entry_results x where x.student_id = me and x.subject_id = r.subject_id order by x.created_at, x.id desc limit 1) f));
end $$;

-- p_keep: lựa chọn làm trên máy trước khi đăng nhập, không ghi đè lựa chọn đã có của tài khoản.
create function public.save_study_choice(p_subjects text[], p_block text default null, p_tracks jsonb default '{}', p_keep boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  if p_subjects is null or cardinality(p_subjects) <> 2 or p_subjects[1] = p_subjects[2] or 'toan' = any (p_subjects)
    or (select count(*) from public.subjects where code = any (p_subjects) and status <> 'hidden') <> 2 then perform app.fail(400, 'Bạn chọn đúng hai môn khác nhau, ngoài Toán và Ngữ văn'); end if;
  if p_block is not null and p_block !~ '^[A-Z][A-Z0-9]{1,3}$' then perform app.fail(400, 'Khối không hợp lệ'); end if;
  if p_tracks is null or jsonb_typeof(p_tracks) <> 'object' or exists (select 1 from jsonb_each(p_tracks) t where t.key <> all (p_subjects) or jsonb_typeof(t.value) <> 'string' or t.value #>> '{}' !~ '^[a-z][a-z-]{0,30}$') then
    perform app.fail(400, 'Định hướng không hợp lệ');
  end if;
  insert into private.study_choices as c (student_id, block, subjects, tracks) values (me, p_block, p_subjects, p_tracks)
    on conflict (student_id) do update set block = excluded.block, subjects = excluded.subjects, tracks = excluded.tracks, updated_at = now() where not p_keep;
  return public.entry_state();
end $$;

create function public.save_study_goals(p_goals jsonb, p_minutes integer default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); allowed text[];
begin
  select subjects || array['toan'] into allowed from private.study_choices where student_id = me;
  if not found then perform app.fail(409, 'Bạn chọn môn thi trước đã'); end if;
  if p_goals is null or jsonb_typeof(p_goals) <> 'object' or exists (select 1 from jsonb_each(p_goals) g where g.key <> all (allowed) or jsonb_typeof(g.value) <> 'number') then perform app.fail(400, 'Điểm mục tiêu không hợp lệ'); end if;
  if exists (select 1 from jsonb_each_text(p_goals) g where g.value::numeric not between 1 and 10) then perform app.fail(400, 'Điểm mục tiêu từ 1 đến 10'); end if;
  if p_minutes not between 10 and 300 then perform app.fail(400, 'Số phút học mỗi ngày từ 10 đến 300'); end if;
  update private.study_choices set goals = p_goals, minutes_per_day = p_minutes, updated_at = now() where student_id = me;
end $$;

-- Trình duyệt chỉ gửi câu trả lời, máy chủ chấm lại. Gửi lại cùng client_id không tạo thêm. Mỗi môn cách nhau 14 ngày.
create function public.entry_save(p_results jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); r record; t private.trial_sets; graded jsonb; saved text[] := '{}'; skipped jsonb := '[]';
begin
  if p_results is null or jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) not between 1 and 3 or octet_length(p_results::text) > 16000 then perform app.fail(400, 'Kết quả gửi lên không hợp lệ'); end if;
  perform pg_advisory_xact_lock(hashtextextended('entry:' || me, 0));
  for r in select * from jsonb_to_recordset(p_results) x(client_id uuid, subject text, track text, answers jsonb, seconds integer) loop
    if r.client_id is null or r.subject is null then perform app.fail(400, 'Kết quả gửi lên không hợp lệ'); end if;
    if exists (select 1 from private.entry_results e where e.student_id = me and e.client_id = r.client_id) then saved := saved || r.subject; continue; end if;
    if exists (select 1 from private.entry_results e join public.subjects s on s.id = e.subject_id where e.student_id = me and s.code = r.subject and e.created_at > now() - interval '14 days') then
      skipped := skipped || jsonb_build_object('subject', r.subject, 'reason', 'too_soon'); continue;
    end if;
    begin
      t := private.open_trial(r.subject, r.track);
      graded := private.grade_trial(t, r.answers);
    exception when others then
      if sqlstate not like 'PT4%' then raise; end if;
      skipped := skipped || jsonb_build_object('subject', r.subject, 'reason', 'changed'); continue;
    end;
    insert into private.entry_results (student_id, subject_id, track, client_id, answers, correct, total, items, seconds, seconds_limit)
      select me, t.subject_id, t.track, r.client_id, r.answers, (graded ->> 'correct')::smallint, cardinality(t.questions), jsonb_agg(x.item order by x.pos), least(greatest(coalesce(r.seconds, 0), 0), 86400), t.minutes * 60
      from (
        select (q ->> 'position')::integer as pos, jsonb_build_object('topic', q -> 'topic', 'format', case sec ->> 'type' when 'true_false' then 'true_false_group' when 'short_answer' then 'short_answer' else 'single_choice' end, 'difficulty', null,
            'points', q -> 'points', 'max_points', q -> 'max_points', 'is_correct', q -> 'is_correct', 'blank', q ->> 'choice' is null) as item
          from jsonb_array_elements(case t.engine when 'reading' then graded -> 'sections' else '[]' end) sec cross join lateral jsonb_array_elements(sec -> 'questions') q
        union all select (q ->> 'position')::integer, jsonb_build_object('topic', q -> 'topic', 'format', q -> 'type', 'difficulty', q -> 'difficulty', 'points', q -> 'points', 'max_points', q -> 'max_points', 'is_correct', q -> 'is_correct', 'blank', q -> 'response' = '{}')
          from jsonb_array_elements(case t.engine when 'standard' then graded -> 'items' else '[]' end) q) x;
    saved := saved || r.subject;
  end loop;
  return public.entry_state() || jsonb_build_object('saved', to_jsonb(saved), 'skipped', skipped);
end $$;

revoke all on function public.trial_content(text, text), public.trial_submit(text, jsonb, text), public.admin_set_free_exam(text, text, text), public.admin_trial_set(text, text), public.admin_set_trial(text, text[], text),
  public.import_entry_sets(text, text, jsonb, boolean), public.entry_state(), public.save_study_choice(text[], text, jsonb, boolean), public.save_study_goals(jsonb, integer), public.entry_save(jsonb) from public, anon, authenticated;
revoke all on function private.open_trial(text, text), private.grade_trial(private.trial_sets, jsonb), private.free_offer(uuid, text), private.import_entry_sets(text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.trial_content(text, text), public.trial_submit(text, jsonb, text) to anon, authenticated;
grant execute on function public.admin_set_free_exam(text, text, text), public.admin_trial_set(text, text), public.admin_set_trial(text, text[], text), public.entry_state(), public.save_study_choice(text[], text, jsonb, boolean),
  public.save_study_goals(jsonb, integer), public.entry_save(jsonb) to authenticated;
grant execute on function public.import_entry_sets(text, text, jsonb, boolean) to service_role;
