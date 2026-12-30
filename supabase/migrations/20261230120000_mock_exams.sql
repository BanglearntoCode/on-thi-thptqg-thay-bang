-- Thi thử chung: cùng giờ, cùng đề, mỗi em một lượt, kết quả mở khi buổi thi đóng với tất cả.
-- Bài thi là một lượt làm bình thường với origin = 'mock', không gắn mã đề. Nộp sớm chỉ khóa bài; máy chủ chỉ chấm sau giờ đóng, nên trước đó không hàm nào có điểm hay đáp án để trả về.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230120000_mock_exams.sql.

alter table public.attempts drop constraint attempts_origin_check, add constraint attempts_origin_check check (origin in ('normal', 'notebook', 'mission', 'mock'));
alter table private.thpt_attempts drop constraint thpt_attempts_origin_check, add constraint thpt_attempts_origin_check check (origin in ('normal', 'notebook', 'mission', 'mock'));

create table private.mocks (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id),
  engine text not null check (engine in ('standard', 'reading')),
  exam_id uuid references public.exams (id),
  thpt_exam_id text references private.thpt_exams (id),
  opens_at timestamptz not null,
  entry_minutes smallint not null default 15 check (entry_minutes between 0 and 60),
  minutes smallint not null check (minutes between 10 and 240),
  audience text not null default 'all' check (audience in ('all', 'plan')), -- plan: có mã học của môn
  cancelled_at timestamptz,
  closed_at timestamptz, -- đã chấm xong mọi bài
  stats jsonb, -- tỉ lệ đúng từng câu, tính lúc chấm xong
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((engine = 'standard') = (exam_id is not null) and (engine = 'reading') = (thpt_exam_id is not null)),
  check (entry_minutes < minutes)
);
create index on private.mocks (subject_id);
create index on private.mocks (exam_id);
create index on private.mocks (thpt_exam_id);
create index on private.mocks (created_by);
create index on private.mocks (opens_at);
comment on table private.mocks is 'Buổi thi thử chung. Mọi bài kết thúc cùng lúc: opens_at + minutes';

create table private.mock_entries (
  mock_id uuid not null references private.mocks (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  attempt_id uuid not null, -- không khóa ngoại: lượt làm nằm ở một trong hai bảng
  nickname text not null,
  is_hidden boolean not null default false, -- không hiện trên bảng xếp hạng
  joined_at timestamptz not null default now(),
  submitted_at timestamptz,
  leaves smallint not null default 0,
  last_left_at timestamptz,
  last_event uuid,
  is_restored boolean not null default false, -- quản trị cho vào lại bảng xếp hạng
  answered smallint, -- ba cột này ghi lúc chấm
  score numeric(6, 3),
  max_score numeric(6, 3),
  primary key (mock_id, student_id)
);
create index on private.mock_entries (student_id);
create unique index on private.mock_entries (attempt_id);

create table private.mock_reminders (
  mock_id uuid not null references private.mocks (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (mock_id, student_id)
);
create index on private.mock_reminders (student_id);

alter table private.mocks enable row level security;
alter table private.mock_entries enable row level security;
alter table private.mock_reminders enable row level security;
revoke all on private.mocks, private.mock_entries, private.mock_reminders from public, anon, authenticated;

create function private.mock_ends(m private.mocks) returns timestamptz
language sql immutable set search_path = '' as $$ select m.opens_at + make_interval(mins => m.minutes) $$;

-- Kho Toán, Tiếng Anh nhận câu trả lời trễ 10 giây, nên chờ 15 giây rồi mới chấm bất kỳ bài nào.
create function private.mock_over(m private.mocks) returns boolean
language sql stable set search_path = '' as $$ select clock_timestamp() >= private.mock_ends(m) + interval '15 seconds' $$;

create function private.mock_leave_limit() returns integer language sql immutable set search_path = '' as $$ select 3 $$;

-- Bài được xếp hạng: có trả lời ít nhất một câu, và rời màn hình không quá 3 lần hoặc đã được quản trị gỡ.
create function private.mock_valid(e private.mock_entries) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(e.answered, 0) > 0 and (e.leaves <= private.mock_leave_limit() or e.is_restored) $$;

-- Nộp bài thi thử trước giờ đóng: chỉ ghi giờ nộp và khóa bài. Trả về true khi chưa được chấm.
create function private.hold_mock(p_attempt uuid) returns boolean
language plpgsql set search_path = '' as $$
declare m private.mocks;
begin
  select x.* into m from private.mocks x join private.mock_entries e on e.mock_id = x.id where e.attempt_id = p_attempt;
  if not found or private.mock_over(m) then return false; end if;
  update private.mock_entries set submitted_at = clock_timestamp() where attempt_id = p_attempt and submitted_at is null;
  return true;
end $$;

-- Giờ học sinh bấm nộp bài thi thử; rỗng khi chưa nộp hoặc không phải bài thi thử.
create function private.mock_sent(p_attempt uuid) returns timestamptz
language sql stable set search_path = '' as $$ select e.submitted_at from private.mock_entries e where e.attempt_id = p_attempt $$;

-- Chấm mọi bài của các buổi đã hết giờ. Mỗi lần chạy tối đa 3 giây, lần gọi sau chấm tiếp; hai người gọi cùng lúc thì chỉ một người chấm.
create function private.close_mocks() returns void
language plpgsql set search_path = '' as $$
declare m private.mocks; e private.mock_entries; stop_at timestamptz := clock_timestamp() + interval '3 seconds';
begin
  for m in select * from private.mocks x where x.closed_at is null and x.cancelled_at is null and private.mock_over(x) order by x.opens_at loop
    if not pg_try_advisory_xact_lock(hashtextextended('mock' || m.id::text, 0)) then continue; end if;
    if exists (select 1 from private.mocks x where x.id = m.id and x.closed_at is not null) then continue; end if;
    for e in select * from private.mock_entries x where x.mock_id = m.id and x.score is null loop
      if clock_timestamp() > stop_at then return; end if;
      if m.engine = 'standard' then
        perform private.finalize_attempt(e.attempt_id);
        update private.mock_entries x set score = coalesce(a.score, 0), max_score = a.max_score, answered = (select count(*) from public.responses r where r.attempt_id = a.id and not private.is_blank(r.answer))
          from public.attempts a where a.id = e.attempt_id and x.mock_id = m.id and x.student_id = e.student_id;
      else
        perform private.thpt_grade(e.attempt_id);
        update private.mock_entries x set score = coalesce(a.score, 0), max_score = 10, answered = (select count(*) from private.thpt_attempt_answers r where r.attempt_id = a.id and coalesce(r.choice, '') not in ('', '----'))
          from private.thpt_attempts a where a.id = e.attempt_id and x.mock_id = m.id and x.student_id = e.student_id;
      end if;
    end loop;
    update private.mocks set closed_at = clock_timestamp(), stats = (select coalesce(jsonb_agg(jsonb_build_object('position', q.position, 'right', q.ok, 'total', q.n) order by q.position), '[]') from (
      select i.position, count(*) as n, count(*) filter (where g.is_correct) as ok from private.mock_entries x join private.attempt_items i on i.attempt_id = x.attempt_id join public.response_grades g on g.attempt_item_id = i.id
        where m.engine = 'standard' and x.mock_id = m.id and x.answered > 0 group by i.position
      union all select u.n::integer, count(*), count(*) filter (where r.is_correct) from private.mock_entries x join private.thpt_attempts a on a.id = x.attempt_id cross join lateral unnest(a.question_ids) with ordinality u(id, n)
        left join private.thpt_attempt_answers r on r.attempt_id = a.id and r.question_id = u.id where m.engine = 'reading' and x.mock_id = m.id and x.answered > 0 group by u.n) q)
      where id = m.id;
  end loop;
end $$;

-- Thông tin công khai của một buổi. Không có tên đề, mã đề hay số câu có cờ.
create function private.mock_info(m private.mocks, p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'subject', (select s.code from public.subjects s where s.id = m.subject_id), 'opens_at', m.opens_at, 'entry_until', m.opens_at + make_interval(mins => m.entry_minutes),
    'closes_at', private.mock_ends(m), 'minutes', m.minutes, 'entry_minutes', m.entry_minutes, 'audience', m.audience, 'server_now', clock_timestamp(), 'leave_limit', private.mock_leave_limit(),
    'state', case when m.cancelled_at is not null then 'cancelled' when m.closed_at is not null then 'closed' when clock_timestamp() >= private.mock_ends(m) then 'grading' when clock_timestamp() >= m.opens_at then 'open' else 'waiting' end,
    'allowed', p_user is not null and (m.audience = 'all' or private.has_subject(p_user, m.subject_id)),
    'reminded', exists (select 1 from private.mock_reminders r where r.mock_id = m.id and r.student_id = p_user),
    'mine', (select jsonb_build_object('engine', m.engine, 'attempt', e.attempt_id, 'submitted_at', e.submitted_at, 'leaves', e.leaves, 'nickname', e.nickname, 'is_hidden', e.is_hidden) from private.mock_entries e where e.mock_id = m.id and e.student_id = p_user))
$$;

create function private.open_mock(p_id uuid) returns private.mocks
language plpgsql stable set search_path = '' as $$
declare m private.mocks;
begin
  select * into m from private.mocks x where x.id = p_id;
  if not found then perform app.fail(404, 'Không tìm thấy buổi thi này'); end if;
  return m;
end $$;

-- Dải ở trang chủ: buổi đang diễn ra hoặc gần nhất sắp tới; không có thì kết quả buổi em đã thi trong 3 ngày qua. Khách gọi được.
create function public.mock_next() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); m private.mocks;
begin
  perform private.close_mocks();
  select x.* into m from private.mocks x where x.cancelled_at is null and private.mock_ends(x) > now() order by x.opens_at limit 1;
  if not found then
    select x.* into m from private.mocks x join private.mock_entries e on e.mock_id = x.id and e.student_id = me where x.cancelled_at is null and x.opens_at > now() - interval '3 days' order by x.opens_at desc limit 1;
  end if;
  return case when m.id is not null then private.mock_info(m, me) end;
end $$;

create function public.mock_view(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.close_mocks();
  return private.mock_info(private.open_mock(p_id), auth.uid());
end $$;

-- Vào phòng thi. Đã vào rồi thì trả về đúng bài đó, kể cả khi hết hạn vào phòng. Giờ kết thúc giống nhau cho mọi người nên vào muộn không được bù.
create function public.mock_join(p_id uuid, p_client_id uuid, p_nickname text, p_hidden boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); m private.mocks := private.open_mock(p_id); e private.mock_entries; name text; created uuid; ids text[]; paper private.thpt_exams; label text := 'Thi thử chung ngày ' || to_char(private.local_day(m.opens_at), 'DD/MM');
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into e from private.mock_entries x where x.mock_id = m.id and x.student_id = me;
  if found then return jsonb_build_object('engine', m.engine, 'id', e.attempt_id); end if;
  if m.cancelled_at is not null then perform app.fail(409, 'Buổi thi này đã hủy'); end if;
  if clock_timestamp() < m.opens_at then perform app.fail(409, 'Chưa tới giờ thi'); end if;
  if clock_timestamp() > m.opens_at + make_interval(mins => m.entry_minutes) then perform app.fail(409, 'Đã hết hạn vào phòng thi'); end if;
  if m.audience = 'plan' and not private.has_subject(me, m.subject_id) then perform app.fail(403, 'Buổi thi này dành cho học sinh có mã học của môn'); end if;
  name := private.clean_nickname(p_nickname);
  if exists (select 1 from private.mock_entries x where x.mock_id = m.id and lower(x.nickname) = lower(name)) then perform app.fail(409, 'Biệt danh này đã có bạn dùng, bạn chọn tên khác nhé'); end if;
  if m.engine = 'standard' then
    insert into public.attempts (student_id, subject_id, kind, client_id, title, resource_id, origin, expires_at) values (me, m.subject_id, 'practice', p_client_id, label, 'standard:mock:' || m.id, 'mock', private.mock_ends(m)) returning id into created;
    perform private.add_attempt_item(created, s.id, i.question_version_id, (row_number() over (order by s.position, i.position))::integer, s.title, s.scoring, private.question_note(i.question_version_id, m.exam_id, false), false)
      from public.exam_sections s join private.exam_items i on i.exam_section_id = s.id and i.included where s.exam_id = m.exam_id;
  else
    select * into paper from private.thpt_exams x where x.id = m.thpt_exam_id;
    select array_agg(q.id order by q.number) into ids from private.thpt_questions q where q.exam_id = paper.id;
    insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question, scoring, resource_id, origin, deadline_at)
      values (me, p_client_id, 'practice', ids, private.thpt_keys(ids), paper.points_per_question, (select s.scoring from private.thpt_subjects s where s.id = paper.subject), 'reading:mock:' || m.id, 'mock', private.mock_ends(m)) returning id into created;
  end if;
  insert into private.mock_entries (mock_id, student_id, attempt_id, nickname, is_hidden) values (m.id, me, created, name, coalesce(p_hidden, false));
  return jsonb_build_object('engine', m.engine, 'id', created);
end $$;

-- Trình duyệt báo một lần rời màn hình, lúc học sinh quay lại. Dưới 3 giây không tính; hai sự kiện sát nhau (thoát toàn màn hình rồi chuyển tab) tính một lần. Chỉ dùng cho bảng xếp hạng.
create function public.mock_leave(p_id uuid, p_event uuid, p_seconds numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); m private.mocks := private.open_mock(p_id); e private.mock_entries;
begin
  select * into e from private.mock_entries x where x.mock_id = m.id and x.student_id = me for update;
  if not found then perform app.fail(404, 'Bạn chưa vào phòng thi này'); end if;
  if p_seconds >= 3 and e.submitted_at is null and clock_timestamp() < private.mock_ends(m) and e.last_event is distinct from p_event and (e.last_left_at is null or clock_timestamp() - make_interval(secs => least(p_seconds, 86400)::double precision) > e.last_left_at) then
    update private.mock_entries x set leaves = least(x.leaves + 1, 999), last_left_at = clock_timestamp(), last_event = p_event where x.mock_id = m.id and x.student_id = me returning * into e;
  end if;
  return jsonb_build_object('leaves', e.leaves, 'limit', private.mock_leave_limit());
end $$;

create function public.remind_mock(p_id uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); m private.mocks := private.open_mock(p_id);
begin
  if p_on then
    if m.cancelled_at is not null or m.opens_at <= now() then perform app.fail(409, 'Buổi thi này đã mở hoặc đã hủy'); end if;
    insert into private.mock_reminders (mock_id, student_id) values (m.id, me) on conflict do nothing;
  else delete from private.mock_reminders r where r.mock_id = m.id and r.student_id = me; end if;
  return p_on;
end $$;

-- Kết quả, chỉ sau khi mọi bài đã chấm. Bảng chỉ có biệt danh; bạn chọn ẩn thì không có dòng nào.
create function public.mock_result(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); m private.mocks; e private.mock_entries; valid integer;
begin
  perform private.close_mocks();
  m := private.open_mock(p_id);
  select * into e from private.mock_entries x where x.mock_id = m.id and x.student_id = me;
  if not found then perform app.fail(404, 'Bạn không dự buổi thi này'); end if;
  if m.closed_at is null then perform app.fail(409, 'Buổi thi chưa có kết quả'); end if;
  select count(*) into valid from private.mock_entries x where x.mock_id = m.id and private.mock_valid(x);
  return (with ranked as materialized (select x.student_id, x.nickname, x.is_hidden, x.score, rank() over (order by x.score desc) as place from private.mock_entries x where x.mock_id = m.id and private.mock_valid(x)),
    bins as (select b as low, (select count(*) from ranked r where least(9, floor(r.score * 10 / nullif(e.max_score, 0))) = b) as n from generate_series(0, 9) b)
    select private.mock_info(m, me) || jsonb_build_object('score', e.score, 'max_score', e.max_score, 'answered', e.answered, 'is_ranked', private.mock_valid(e), 'place', (select r.place from ranked r where r.student_id = me), 'ranked', valid,
      'spread', case when valid >= 20 then (select jsonb_agg(n order by low) from bins) end,
      'board', (select coalesce(jsonb_agg(jsonb_build_object('place', r.place, 'nickname', r.nickname, 'score', r.score, 'is_me', r.student_id = me) order by r.place, r.nickname), '[]') from (select * from ranked z where z.place <= 10 and not z.is_hidden order by z.place, z.nickname limit 10) r),
      'questions', m.stats));
end $$;

create function public.hide_in_mock(p_id uuid, p_hidden boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  update private.mock_entries x set is_hidden = p_hidden where x.mock_id = p_id and x.student_id = me;
  return public.mock_result(p_id);
end $$;

-- Quản trị --------------------------------------------------------------------------------------------

-- Lỗi của đề khiến không dùng thi chung được. Thiếu lời giải và câu trùng không chặn.
create function private.mock_problems(p_engine text, p_exam uuid, p_thpt text) returns text[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct x.message), '{}') from (
    select f.message, f.code, f.blocking from private.exam_findings(p_exam) f where p_engine = 'standard'
    union all select f.message, f.code, f.blocking from private.thpt_findings(p_thpt) f where p_engine = 'reading') x where x.blocking and x.code not in ('no_solution', 'duplicate')
$$;

-- Đề chọn được cho buổi thi: đề chưa mở cho học sinh luyện. Đề chưa ai làm và không còn cờ đứng trước.
create function public.admin_mock_exams(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare wanted uuid; bank text;
begin
  perform app.require_admin();
  wanted := private.stat_subject(p_subject);
  bank := private.subject_engine(wanted);
  return (with listed as materialized (
      select e.code, e.title, e.duration_seconds / 60 as minutes, e.status = 'admin_only' as is_kept, e.status = 'archived' as is_archived, e.id as standard, null::text as reading,
          (select count(*) from public.attempts a where a.exam_id = e.id and not a.is_preview) as used, exists (select 1 from private.mocks m where m.exam_id = e.id and m.cancelled_at is null) as in_mock
        from public.exams e where bank = 'standard' and e.subject_id = wanted and e.mode = 'fixed' and e.status in ('draft', 'admin_only', 'archived') and e.parent_exam_id is null
      union all select e.id, e.title, e.duration_minutes, false, e.status = 'archived', null, e.id, (select count(*) from private.thpt_attempts a where a.exam_id = e.id and not a.is_preview), exists (select 1 from private.mocks m where m.thpt_exam_id = e.id and m.cancelled_at is null)
        from private.thpt_exams e join public.courses c on c.id = e.course_id where bank = 'reading' and c.subject_id = wanted and e.kind = 'exam' and e.status in ('draft', 'archived')),
    short as (select * from listed order by in_mock, is_archived, used, is_kept desc, code limit 30)
    select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'title', s.title, 'minutes', s.minutes, 'used', s.used, 'in_mock', s.in_mock, 'is_kept', s.is_kept, 'is_archived', s.is_archived, 'problems', p.list) order by cardinality(p.list) > 0, s.in_mock, s.is_archived, s.used, s.is_kept desc, s.code), '[]')
      from short s cross join lateral (select private.mock_problems(bank, s.standard, s.reading) as list) p);
end $$;

create function public.admin_mocks() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  perform private.close_mocks();
  return (select coalesce(jsonb_agg(private.mock_info(m, null) || jsonb_build_object('exam', coalesce(e.code, t.id), 'exam_title', coalesce(e.title, t.title),
      'joined', (select count(*) from private.mock_entries x where x.mock_id = m.id), 'reminders', (select count(*) from private.mock_reminders r where r.mock_id = m.id)) order by m.opens_at desc), '[]')
    from private.mocks m left join public.exams e on e.id = m.exam_id left join private.thpt_exams t on t.id = m.thpt_exam_id);
end $$;

create function public.admin_save_mock(p_id uuid, p_mock jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); wanted uuid := private.stat_subject(p_mock ->> 'subject'); bank text := private.subject_engine(wanted); standard uuid; reading text; old private.mocks; faults text[]; saved uuid;
  opens timestamptz := (p_mock ->> 'opens_at')::timestamptz; mins integer := (p_mock ->> 'minutes')::integer; late integer := coalesce((p_mock ->> 'entry_minutes')::integer, 15);
begin
  if opens is null or opens <= now() then perform app.fail(400, 'Giờ mở phải ở tương lai'); end if;
  if mins is null or mins not between 10 and 240 then perform app.fail(400, 'Thời lượng từ 10 đến 240 phút'); end if;
  if late not between 0 and 60 or late >= mins then perform app.fail(400, 'Hạn vào phòng từ 0 đến 60 phút và ngắn hơn thời lượng'); end if;
  if coalesce(p_mock ->> 'audience', 'all') not in ('all', 'plan') then perform app.fail(400, 'Đối tượng dự thi không hợp lệ'); end if;
  if p_id is not null then
    select * into old from private.mocks x where x.id = p_id for update;
    if not found or old.cancelled_at is not null or old.opens_at <= now() then perform app.fail(409, 'Buổi thi đã mở hoặc đã hủy nên không sửa được'); end if;
  end if;
  if bank = 'standard' then select e.id into standard from public.exams e where e.code = p_mock ->> 'exam' and e.subject_id = wanted and e.mode = 'fixed' and e.status in ('draft', 'admin_only', 'archived');
  else select e.id into reading from private.thpt_exams e join public.courses c on c.id = e.course_id where e.id = p_mock ->> 'exam' and c.subject_id = wanted and e.kind = 'exam' and e.status in ('draft', 'archived'); end if;
  if standard is null and reading is null then perform app.fail(400, 'Chỉ chọn được đề của môn này đang chưa mở cho học sinh luyện'); end if;
  faults := private.mock_problems(bank, standard, reading);
  if cardinality(faults) > 0 then perform app.fail(409, 'Đề này còn lỗi: ' || array_to_string(faults[1:3], '; ')); end if;
  if exists (select 1 from private.mocks x where x.cancelled_at is null and x.id is distinct from p_id and x.opens_at < opens + make_interval(mins => mins) and private.mock_ends(x) > opens) then perform app.fail(409, 'Trùng giờ với một buổi thi khác'); end if;
  insert into private.mocks as x (id, subject_id, engine, exam_id, thpt_exam_id, opens_at, entry_minutes, minutes, audience, created_by) values (coalesce(p_id, gen_random_uuid()), wanted, bank, standard, reading, opens, late, mins, coalesce(p_mock ->> 'audience', 'all'), me)
    on conflict (id) do update set subject_id = excluded.subject_id, engine = excluded.engine, exam_id = excluded.exam_id, thpt_exam_id = excluded.thpt_exam_id, opens_at = excluded.opens_at, entry_minutes = excluded.entry_minutes, minutes = excluded.minutes, audience = excluded.audience
    returning x.id into saved;
  return saved;
end $$;

create function public.admin_cancel_mock(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update private.mocks set cancelled_at = now() where id = p_id and cancelled_at is null and opens_at > now();
  if not found then perform app.fail(409, 'Chỉ hủy được buổi chưa mở'); end if;
end $$;

-- Sau buổi thi: từng bài với tên thật cho thầy, và câu nhiều em sai nhất để chữa.
create function public.admin_mock_report(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m private.mocks;
begin
  perform app.require_admin();
  perform private.close_mocks();
  m := private.open_mock(p_id);
  return private.mock_info(m, null) || jsonb_build_object('entries', (select coalesce(jsonb_agg(jsonb_build_object('student', e.student_id, 'name', p.full_name, 'nickname', e.nickname, 'leaves', e.leaves, 'is_restored', e.is_restored, 'is_ranked', private.mock_valid(e),
        'score', e.score, 'max_score', e.max_score, 'answered', e.answered, 'submitted_at', e.submitted_at, 'joined_at', e.joined_at) order by e.score desc nulls last, e.joined_at), '[]') from private.mock_entries e left join public.profiles p on p.user_id = e.student_id where e.mock_id = m.id),
    'wrong', (select coalesce(jsonb_agg(jsonb_build_object('position', q.position, 'right', q.ok, 'total', q.n, 'code', q.code, 'topic', q.topic) order by q.ok::numeric / nullif(q.n, 0), q.position), '[]') from (
      select (s ->> 'position')::integer as position, (s ->> 'right')::integer as ok, (s ->> 'total')::integer as n, x.code, x.topic from jsonb_array_elements(coalesce(m.stats, '[]')) s
        left join lateral (select c.external_id as code, t.title as topic from (select i.question_id, row_number() over (order by z.position, i.position) as n from public.exam_sections z join private.exam_items i on i.exam_section_id = z.id and i.included where z.exam_id = m.exam_id) i
            join private.questions c on c.id = i.question_id left join private.question_topics qt on qt.question_id = c.id and qt.is_primary left join public.topics t on t.id = qt.topic_id where i.n = (s ->> 'position')::integer
          union all select c.id, k.name_vi from (select q.*, row_number() over (order by q.number) as n from private.thpt_questions q where q.exam_id = m.thpt_exam_id) c left join private.thpt_skills k on k.id = c.skill where c.n = (s ->> 'position')::integer) x on true
        where (s ->> 'total')::integer > 0 order by (s ->> 'right')::numeric / (s ->> 'total')::numeric, 1 limit 10) q));
end $$;

create function public.admin_restore_mock_entry(p_id uuid, p_student uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update private.mock_entries set is_restored = p_on where mock_id = p_id and student_id = p_student;
  if not found then perform app.fail(404, 'Không tìm thấy bài thi này'); end if;
end $$;

-- Đề đang dành cho một buổi thi chưa xong thì không mở cho luyện, để không ai xem trước.
create function private.guard_mock_exam() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and old.status <> 'published' and exists (select 1 from private.mocks m where m.cancelled_at is null and m.closed_at is null and new.id::text in (m.exam_id::text, m.thpt_exam_id)) then
    perform app.fail(409, 'Đề này đang dành cho một buổi thi thử chung chưa kết thúc');
  end if;
  return new;
end $$;
create trigger guard_mock_exam before update of status on public.exams for each row execute function private.guard_mock_exam();
create trigger guard_mock_exam before update of status on private.thpt_exams for each row execute function private.guard_mock_exam();

create or replace function private.set_title(p_origin text, p_resource text, p_source uuid, p_started timestamptz) returns text
language sql stable set search_path = '' as $$
  select case when p_origin = 'mission' then 'Nhiệm vụ ngày ' || to_char(private.local_day(p_started), 'DD/MM') when p_origin = 'mock' then 'Thi thử chung ngày ' || to_char(private.local_day(p_started), 'DD/MM') when p_resource like '%:review:due:%' then 'Ôn câu đến hạn' when p_source is not null then 'Sửa câu sai' end
$$;

-- Các hàm có sẵn: không chấm trước giờ đóng, không nhận câu trả lời sau khi đã nộp, không hiện bài thi thử trong danh sách khi chưa có kết quả.
do $patch$
declare p record; body text;
begin
  for p in select * from (values
    ('private.finalize_attempt(uuid)', $a$if t.status <> 'in_progress' then return; end if;$a$, $b$if t.status <> 'in_progress' then return; end if;
  if t.origin = 'mock' and private.hold_mock(t.id) then return; end if;$b$),
    ('private.finalize_attempt(uuid)', $a$case when clock_timestamp() > t.expires_at then$a$, $b$case when clock_timestamp() > t.expires_at and private.mock_sent(t.id) is null then$b$),
    ('private.finalize_attempt(uuid)', $a$submitted_at = least(clock_timestamp(), t.expires_at)$a$, $b$submitted_at = coalesce(private.mock_sent(t.id), least(clock_timestamp(), t.expires_at))$b$),
    ('private.thpt_grade(uuid)', $a$submitted_at = coalesce(a.submitted_at, least($a$, $b$submitted_at = coalesce(a.submitted_at, private.mock_sent(a.id), least($b$),
    ('private.thpt_grade(uuid)', $a$  k := private.thpt_keys(a.question_ids) || a.answer_key;$a$, $b$  if a.origin = 'mock' and a.submitted_at is null and private.hold_mock(a.id) then return; end if;
  k := private.thpt_keys(a.question_ids) || a.answer_key;$b$),
    ('public.save_response(uuid,uuid,jsonb,integer)', $a$if t.status <> 'in_progress' or clock_timestamp() > t.expires_at then$a$, $b$if t.status <> 'in_progress' or clock_timestamp() > t.expires_at or t.origin = 'mock' and private.mock_sent(t.id) is not null then$b$),
    ('public.thpt_save_answer(uuid,text,text,boolean)', $a$if a.submitted_at is not null then$a$, $b$if a.submitted_at is not null or a.origin = 'mock' and private.mock_sent(a.id) is not null then$b$),
    ('private.attempt_header(public.attempts)', $a$'origin', t.origin,$a$, $b$'origin', t.origin, 'mock', case when t.origin = 'mock' then split_part(t.resource_id, ':', 3) end, 'mock_sent', t.origin = 'mock' and private.mock_sent(t.id) is not null,$b$),
    ('private.thpt_render(uuid)', $a$'id', a.id, 'mode', a.mode,$a$, $b$'id', a.id, 'mode', case when a.origin = 'mock' then 'exam' else a.mode end, 'mock', case when a.origin = 'mock' then split_part(a.resource_id, ':', 3) end, 'mock_sent', a.origin = 'mock' and private.mock_sent(a.id) is not null,$b$),
    ('private.recent_attempts(uuid,integer)', $a$from public.attempts a where a.student_id = p_user and not a.is_preview$a$, $b$from public.attempts a where a.student_id = p_user and not a.is_preview and (a.origin <> 'mock' or a.submitted_at is not null)$b$),
    ('private.recent_attempts(uuid,integer)', $a$where a.user_id = p_user and not a.is_preview)$a$, $b$where a.user_id = p_user and not a.is_preview and (a.origin <> 'mock' or a.submitted_at is not null))$b$),
    ('public.result_review(uuid)', $a$if s.resource_id like '%:mission:%' or$a$, $b$if s.resource_id like '%:mission:%' or s.resource_id like '%:mock:%' or$b$)
  ) x(target, old, new) loop
    body := pg_get_functiondef(p.target::regprocedure);
    if (length(body) - length(replace(body, p.old, ''))) <> length(p.old) then raise exception 'Không vá được %', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;

do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and (p.proname like '%mock%') loop
    execute format('revoke all on routine %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.mock_next(), public.mock_view(uuid) to anon, authenticated;
grant execute on function public.mock_join(uuid, uuid, text, boolean), public.mock_leave(uuid, uuid, numeric), public.remind_mock(uuid, boolean), public.mock_result(uuid), public.hide_in_mock(uuid, boolean), public.admin_mock_exams(text), public.admin_mocks(),
  public.admin_save_mock(uuid, jsonb), public.admin_cancel_mock(uuid), public.admin_mock_report(uuid), public.admin_restore_mock_entry(uuid, uuid, boolean) to authenticated;
