-- Chăm học: thời gian học, lịch ngày học và streak. Quy tắc ở docs/STATISTICS.md. Hoàn tác: docs/upgrade/hoan-tac/20261229230000_study_time.sql.

create table private.streak_rules (
  from_day date primary key,
  start_time time not null,
  end_time time not null check (end_time > start_time),
  goal_seconds integer not null check (goal_seconds > 0),
  gap_seconds integer not null check (gap_seconds > 0), -- nghỉ lâu hơn thì phiên mới bắt đầu lại từ 0
  beat_seconds integer not null check (beat_seconds > 0), -- thời gian nhiều nhất một nhịp được cộng
  misses_per_week integer not null check (misses_per_week between 0 and 6)
);
comment on table private.streak_rules is 'Đổi quy tắc bằng cách thêm một dòng có from_day từ ngày mai trở đi, không sửa dòng cũ: ngày đã qua giữ quy tắc của ngày đó';
insert into private.streak_rules values ('2026-12-29', '19:00', '21:00', 3600, 300, 90, 1);

create table private.study_sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null,
  last_at timestamptz not null,
  seconds numeric(8, 2) not null default 0,
  evening_seconds numeric(8, 2) not null default 0, -- phần nằm trong khung giờ tính streak
  primary key (user_id, started_at)
);
comment on table private.study_sessions is 'Mỗi phiên học liên tục một dòng, không lưu từng nhịp';

create table private.study_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null, -- giờ Việt Nam
  seconds numeric(8, 2) not null default 0,
  is_streak boolean not null default false,
  celebrated_at timestamptz,
  primary key (user_id, day)
);

alter table private.streak_rules enable row level security;
alter table private.study_sessions enable row level security;
alter table private.study_days enable row level security;
revoke all on private.streak_rules, private.study_sessions, private.study_days from public, anon, authenticated;

create function private.streak_rule(p_day date) returns private.streak_rules
language sql stable set search_path = '' as $$
  select r from private.streak_rules r order by r.from_day <= p_day desc, case when r.from_day <= p_day then r.from_day end desc, r.from_day limit 1
$$;

create function private.rule_view(p_day date) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('start', to_char(r.start_time, 'HH24:MI'), 'end', to_char(r.end_time, 'HH24:MI'), 'minutes', r.goal_seconds / 60, 'gap', r.gap_seconds / 60, 'misses', r.misses_per_week) from private.streak_rule(p_day) r
$$;

-- Một nhịp học. Thời gian lấy từ đồng hồ máy chủ; p_now chỉ để kiểm thử.
create function private.add_study_beat(p_user uuid, p_now timestamptz) returns private.study_days
language plpgsql set search_path = '' as $$
declare
  today date := private.local_day(p_now); r private.streak_rules := private.streak_rule(today); s private.study_sessions; d private.study_days;
  added interval; inside numeric;
begin
  insert into private.study_days (user_id, day) values (p_user, today) on conflict do nothing;
  -- Khóa dòng của ngày: nhiều tab, nhiều máy gửi cùng lúc thì lần lượt từng nhịp, nên không cộng trùng.
  select * into d from private.study_days x where x.user_id = p_user and x.day = today for update;
  select * into s from private.study_sessions x where x.user_id = p_user order by x.started_at desc limit 1;
  if s.user_id is null or private.local_day(s.started_at) <> today or p_now - s.last_at > make_interval(secs => r.gap_seconds) then
    insert into private.study_sessions (user_id, started_at, last_at) values (p_user, p_now, p_now) on conflict do nothing;
    return d;
  end if;
  if p_now <= s.last_at then return d; end if;
  added := least(p_now - s.last_at, make_interval(secs => r.beat_seconds));
  inside := greatest(0, extract(epoch from least(p_now, (today + r.end_time) at time zone 'Asia/Ho_Chi_Minh') - greatest(p_now - added, (today + r.start_time) at time zone 'Asia/Ho_Chi_Minh')));
  update private.study_sessions x set last_at = p_now, seconds = x.seconds + extract(epoch from added), evening_seconds = x.evening_seconds + inside
    where x.user_id = p_user and x.started_at = s.started_at returning * into s;
  update private.study_days x set seconds = x.seconds + extract(epoch from added), is_streak = x.is_streak or s.evening_seconds >= r.goal_seconds
    where x.user_id = p_user and x.day = today returning * into d;
  return d;
end $$;

create function public.study_beat() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d private.study_days := private.add_study_beat(app.require_user(), now());
begin
  return jsonb_build_object('minutes', floor(d.seconds / 60), 'has_news', d.is_streak and d.celebrated_at is null);
end $$;

-- Chuỗi tính tới p_day. Hôm nay chưa đạt thì chưa tính là lỡ. Mất chuỗi thì chuỗi mới bắt đầu với đủ số ngày được lỡ.
create function private.streak_chain(p_user uuid, p_day date, out current integer, out longest integer, out misses_left integer)
language plpgsql stable set search_path = '' as $$
declare r record; missed integer := 0;
begin
  current := 0; longest := 0; misses_left := (private.streak_rule(p_day)).misses_per_week;
  for r in select g::date as day, coalesce(d.is_streak, false) as hit, (private.streak_rule(g::date)).misses_per_week as allowed
      from generate_series((select min(x.day) from private.study_days x where x.user_id = p_user and x.is_streak)::timestamp, p_day::timestamp, interval '1 day') g
      left join private.study_days d on d.user_id = p_user and d.day = g::date order by g loop
    if extract(isodow from r.day) = 1 then missed := 0; end if;
    if r.hit then current := current + 1; longest := greatest(longest, current);
    elsif r.day < p_day and current > 0 then
      missed := missed + 1;
      if missed > r.allowed then current := 0; missed := 0; end if;
    end if;
    misses_left := r.allowed - missed;
  end loop;
end $$;

-- Lời chúc mừng: chỉ một máy nhận được, các máy sau nhận null. Đạt sát nửa đêm thì hôm sau vẫn nhận.
create function public.claim_streak() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); won date;
begin
  with claimed as (update private.study_days d set celebrated_at = now() where d.user_id = me and d.is_streak and d.celebrated_at is null and d.day >= private.today() - 1 returning d.day)
    select max(c.day) into won from claimed c;
  return case when won is not null then (select jsonb_build_object('count', c.current, 'is_best', c.current = c.longest, 'rule', private.rule_view(won)) from private.streak_chain(me, won) c) end;
end $$;

-- state: before (chưa tới giờ), open (còn đủ giờ), late (không còn đủ giờ), closed (hết khung giờ), done (đã đạt).
create function private.tonight(p_user uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  with t as (select r.*, (private.local_day(p_now) + r.start_time) at time zone 'Asia/Ho_Chi_Minh' as opens, (private.local_day(p_now) + r.end_time) at time zone 'Asia/Ho_Chi_Minh' as closes from private.streak_rule(private.local_day(p_now)) r),
  run as (select coalesce((select s.evening_seconds from private.study_sessions s, t where s.user_id = p_user and private.local_day(s.started_at) = private.local_day(p_now) and p_now - s.last_at <= make_interval(secs => t.gap_seconds)
    order by s.started_at desc limit 1), 0) as seconds)
  select jsonb_build_object('minutes', floor(run.seconds / 60), 'state', case
    when exists (select 1 from private.study_days d where d.user_id = p_user and d.day = private.local_day(p_now) and d.is_streak) then 'done'
    when p_now < t.opens then 'before' when p_now >= t.closes then 'closed' when run.seconds + greatest(0, extract(epoch from t.closes - p_now)) >= t.goal_seconds then 'open' else 'late' end) from t, run
$$;

create function public.study_calendar() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  return jsonb_build_object('today', private.today(),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'minutes', floor(d.seconds / 60), 'streak', d.is_streak) order by d.day), '[]') from private.study_days d
      where d.user_id = me and d.day > private.today() - 366 and (d.seconds >= 60 or d.is_streak)),
    'chain', (select to_jsonb(c) from private.streak_chain(me, private.today()) c), 'tonight', private.tonight(me, now()),
    'rule', private.rule_view(private.today()));
end $$;

create function public.study_day(p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  return jsonb_build_object('day', p_day,
    'minutes', coalesce((select floor(d.seconds / 60) from private.study_days d where d.user_id = me and d.day = p_day), 0),
    'streak', exists (select 1 from private.study_days d where d.user_id = me and d.day = p_day and d.is_streak),
    'answers', (select count(*) from private.stat_answers(me) h where not h.blank and private.local_day(h.answered_at) = p_day),
    'subjects', (select coalesce(jsonb_agg(s.code order by s.position), '[]') from public.subjects s where s.id in (
      select a.subject_id from private.stat_attempts(me) a where p_day in (private.local_day(a.started_at), private.local_day(a.submitted_at))
      union all select c.subject_id from public.lesson_progress l join public.lessons x on x.id = l.lesson_id join public.course_modules m on m.id = x.module_id join public.courses c on c.id = m.course_id
        where l.student_id = me and private.local_day(l.completed_at) = p_day)));
end $$;

-- Bốn tuần gần nhất, tuần này đứng cuối. Tuần bắt đầu từ thứ Hai.
create function public.study_weeks() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); monday date := date_trunc('week', private.today()::timestamp)::date;
begin
  return (with weeks as (select monday - 7 * n as start from generate_series(0, 3) n),
    answers as materialized (select private.local_day(h.answered_at) as day, h.correct from private.stat_answers(me) h where not h.blank),
    exams as materialized (select private.local_day(a.submitted_at) as day, a.score * 10 / nullif(a.max_score, 0) as score from private.stat_attempts(me) a where a.kind = 'exam' and a.state = 'graded')
    select jsonb_agg(jsonb_build_object('start', w.start,
      'minutes', (select coalesce(floor(sum(d.seconds) / 60), 0) from private.study_days d where d.user_id = me and d.day between w.start and w.start + 6),
      'answers', (select count(*) from answers h where h.day between w.start and w.start + 6), 'correct', (select count(*) from answers h where h.correct and h.day between w.start and w.start + 6),
      'average', (select round(avg(e.score), 2) from exams e where e.day between w.start and w.start + 6)) order by w.start) from weeks w);
end $$;

revoke all on function private.streak_rule(date), private.rule_view(date), private.add_study_beat(uuid, timestamptz), private.streak_chain(uuid, date), private.tonight(uuid, timestamptz),
  public.study_beat(), public.claim_streak(), public.study_calendar(), public.study_day(date), public.study_weeks() from public, anon, authenticated;
grant execute on function public.study_beat(), public.claim_streak(), public.study_calendar(), public.study_day(date), public.study_weeks() to authenticated;
