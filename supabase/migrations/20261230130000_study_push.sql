-- Nhắc học bằng Web Push: mỗi em chọn giờ và ngày, tối đa một lần nhắc học mỗi ngày; nhắc buổi thi thử trước 30 phút.
-- Mỗi phút pg_cron chạy private.push_tick(); có việc mới gọi Edge Function nhac-hoc. Edge Function "nhận" từng thông báo bằng khóa duy nhất trước khi gửi, nên chạy trùng vẫn chỉ gửi một lần.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230130000_study_push.sql. Tắt khẩn cấp: update private.push_secrets set is_on = false.

create table private.study_reminders (
  student_id uuid primary key references auth.users (id) on delete cascade,
  is_on boolean not null default true,
  minute smallint not null default 1140 check (minute between 360 and 1290 and minute % 30 = 0), -- phút trong ngày, giờ Việt Nam
  days smallint[] not null default '{1,2,3,4,5,6,7}' check (cardinality(days) between 1 and 7 and days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]), -- 1 là thứ Hai
  updated_at timestamptz not null default now()
);

-- Tên bảng kết thúc bằng _secrets thì bản sao lưu không chép (private.backup_tables).
create table private.push_device_secrets (
  endpoint text primary key,
  student_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create index on private.push_device_secrets (student_id);
comment on table private.push_device_secrets is 'Địa chỉ nhận thông báo của từng trình duyệt. Hỏng, hết hạn hoặc đăng xuất thì xóa';

create table private.push_secrets (
  id boolean primary key default true check (id),
  is_on boolean not null default true,
  address text not null default 'https://xjiaogrnzhjfssmfkdhj.supabase.co/functions/v1/nhac-hoc',
  code text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  public_key text, -- khóa VAPID do Edge Function sinh ở lần chạy đầu
  private_key jsonb,
  last_run_at timestamptz,
  last_result text
);
insert into private.push_secrets default values;

create table private.push_log (
  id bigint generated always as identity primary key,
  student_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('daily', 'mock')),
  about text not null, -- ngày hoặc mã buổi thi
  status text not null default 'claimed' check (status in ('claimed', 'sent', 'skipped', 'failed')),
  created_at timestamptz not null default now(),
  unique (student_id, kind, about)
);
create index on private.push_log (created_at);
comment on table private.push_log is 'Khóa chống gửi trùng: mỗi em một dòng cho mỗi ngày và mỗi buổi thi. Giữ 90 ngày';

alter table private.study_reminders enable row level security;
alter table private.push_device_secrets enable row level security;
alter table private.push_secrets enable row level security;
alter table private.push_log enable row level security;
revoke all on private.study_reminders, private.push_device_secrets, private.push_secrets, private.push_log from public, anon, authenticated;

-- Học sinh ------------------------------------------------------------------------------------------

create function public.push_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); r private.study_reminders;
begin
  select * into r from private.study_reminders x where x.student_id = me;
  return jsonb_build_object('key', (select s.public_key from private.push_secrets s where s.is_on), 'is_on', coalesce(r.is_on, false), 'minute', coalesce(r.minute, 1140), 'days', to_jsonb(coalesce(r.days, '{1,2,3,4,5,6,7}')),
    'devices', (select count(*) from private.push_device_secrets d where d.student_id = me));
end $$;

-- Chỉ nhận địa chỉ của các dịch vụ thông báo của trình duyệt, để không ai dùng máy chủ gọi tới địa chỉ khác.
create function public.push_register(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  if p_endpoint is null or length(p_endpoint) > 1000 or p_endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[!-~]+$'
    or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{22}$' then perform app.fail(400, 'Trình duyệt này chưa nhận được thông báo'); end if;
  insert into private.push_device_secrets (endpoint, student_id, p256dh, auth) values (p_endpoint, me, p_p256dh, p_auth)
    on conflict (endpoint) do update set student_id = excluded.student_id, p256dh = excluded.p256dh, auth = excluded.auth, seen_at = now();
  delete from private.push_device_secrets d where d.endpoint in (select x.endpoint from private.push_device_secrets x where x.student_id = me order by x.seen_at desc offset 5);
end $$;

create function public.push_forget(p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  delete from private.push_device_secrets d where d.endpoint = p_endpoint and d.student_id = me;
end $$;

create function public.set_push(p_on boolean, p_minute integer, p_days jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); chosen smallint[];
begin
  select array_agg(distinct d::smallint order by d::smallint) into chosen from jsonb_array_elements_text(p_days) d where d ~ '^[1-7]$';
  if p_on is null or p_minute is null or p_minute not between 360 and 1290 or p_minute % 30 <> 0 then perform app.fail(400, 'Chọn giờ từ 6:00 đến 21:30'); end if;
  if chosen is null then perform app.fail(400, 'Chọn ít nhất một ngày trong tuần'); end if;
  insert into private.study_reminders (student_id, is_on, minute, days) values (me, p_on, p_minute, chosen)
    on conflict (student_id) do update set is_on = excluded.is_on, minute = excluded.minute, days = excluded.days, updated_at = now();
  return public.push_state();
end $$;

-- Ai cần nhắc ---------------------------------------------------------------------------------------

-- Hôm nay đã học đủ: xong nhiệm vụ, hoặc đủ số phút em tự đặt (chưa đặt thì theo mức của streak).
create function private.studied_enough(p_user uuid, p_day date) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.missions m join private.study_attempts a on a.id = m.attempt_id where m.student_id = p_user and m.day = p_day and a.submitted_at is not null)
    or exists (select 1 from private.study_days d where d.user_id = p_user and d.day = p_day
      and d.seconds >= coalesce((select c.minutes_per_day * 60 from private.study_choices c where c.student_id = p_user), (private.streak_rule(p_day)).goal_seconds))
$$;

-- Số lần nhắc học liên tiếp mà sau đó em chưa học và chưa mở web trên máy đã bật nhắc.
create function private.ignored_pushes(p_user uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from private.push_log l where l.student_id = p_user and l.kind = 'daily' and l.status = 'sent' and l.created_at > greatest(
    (select max(s.last_at) from private.study_sessions s where s.user_id = p_user), (select max(d.seen_at) from private.push_device_secrets d where d.student_id = p_user),
    (select r.updated_at from private.study_reminders r where r.student_id = p_user))
$$;

-- Thông báo tới giờ gửi mà chưa ai nhận. Lịch chậm quá một giờ thì bỏ, không nhắc muộn.
create function private.push_due(p_now timestamptz) returns table (student_id uuid, kind text, about text)
language sql stable set search_path = '' as $$
  with clock as (select t.v::date as day, extract(isodow from t.v)::smallint as dow, (extract(hour from t.v) * 60 + extract(minute from t.v))::integer as minute from (select p_now at time zone 'Asia/Ho_Chi_Minh' as v) t)
  select r.student_id, 'daily', c.day::text from private.study_reminders r cross join clock c
    where r.is_on and c.dow = any (r.days) and c.minute >= r.minute and c.minute < r.minute + 60
      and r.updated_at < (c.day + make_interval(mins => r.minute)) at time zone 'Asia/Ho_Chi_Minh' -- vừa đổi giờ thì bắt đầu từ lần sau
      and exists (select 1 from private.push_device_secrets d where d.student_id = r.student_id)
      and not exists (select 1 from private.push_log l where l.student_id = r.student_id and l.kind = 'daily' and l.about = c.day::text)
      and not private.studied_enough(r.student_id, c.day)
      and (private.ignored_pushes(r.student_id) < 7 or not exists (select 1 from private.push_log l where l.student_id = r.student_id and l.kind = 'daily' and l.status = 'sent' and l.about > (c.day - 7)::text))
  union all
  select r.student_id, 'mock', m.id::text from private.mocks m join private.mock_reminders r on r.mock_id = m.id
    where m.cancelled_at is null and p_now >= m.opens_at - interval '30 minutes' and p_now < m.opens_at
      and exists (select 1 from private.push_device_secrets d where d.student_id = r.student_id)
      and not exists (select 1 from private.push_log l where l.student_id = r.student_id and l.kind = 'mock' and l.about = m.id::text)
$$;

-- Nhận tối đa p_limit thông báo. Khóa duy nhất của push_log bảo đảm hai lần chạy cùng lúc không nhận trùng.
create function private.push_claim(p_limit integer) returns jsonb
language sql set search_path = '' as $$
  with taken as (insert into private.push_log (student_id, kind, about) select d.student_id, d.kind, d.about from private.push_due(now()) d order by d.kind desc, d.student_id limit p_limit on conflict do nothing returning id)
  select coalesce(jsonb_agg(t.id), '[]') from taken t
$$;

-- Nhiệm vụ em sẽ thấy khi mở web hôm nay, không tạo sẵn: em chưa mở thì môn đó chưa tính là đã giao.
create function private.mission_peek(p_user uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare m private.missions; s record; n integer;
begin
  -- Quyền theo mã học xét trên người đang gọi.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  select * into m from private.missions x where x.student_id = p_user and x.day = private.today();
  if found then return jsonb_build_object('subject', (select x.name from public.subjects x where x.id = m.subject_id), 'count', private.mission_size(m.picks), 'is_open', m.attempt_id is not null); end if;
  for s in select * from private.mission_subjects(p_user, private.today()) x order by x.n loop
    n := private.mission_size(private.mission_pick(p_user, s.subject_id, private.today(), private.has_subject(p_user, s.subject_id)));
    if n >= 3 then return jsonb_build_object('subject', (select x.name from public.subjects x where x.id = s.subject_id), 'count', n, 'is_open', false); end if;
  end loop;
  return null;
end $$;

-- Nội dung một thông báo và các máy nhận, máy dùng gần nhất trước. Hiện trên màn hình khóa nên không có tên hay điểm.
create function private.push_message(p_id bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare l private.push_log; m private.mocks; task jsonb; message jsonb; devices jsonb;
begin
  select * into l from private.push_log x where x.id = p_id and x.status = 'claimed';
  if not found then return null; end if;
  select jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth) order by d.seen_at desc) into devices from private.push_device_secrets d where d.student_id = l.student_id;
  if l.kind = 'mock' then
    select * into m from private.mocks x where x.id = l.about::uuid and x.cancelled_at is null;
    if found then message := jsonb_build_object('title', 'Sắp tới giờ thi thử', 'body', format('Môn %s mở phòng lúc %s.', (select s.name from public.subjects s where s.id = m.subject_id), to_char(m.opens_at at time zone 'Asia/Ho_Chi_Minh', 'FMHH24:MI')), 'url', 'thi-thu.html?buoi=' || m.id, 'tag', 'thi-thu'); end if;
  elsif not private.studied_enough(l.student_id, private.today()) then
    begin task := private.mission_peek(l.student_id); exception when others then task := null; end;
    message := jsonb_build_object('title', 'Đến giờ học rồi', 'body', case when task is null then 'Bạn chọn một bài ngắn để bắt đầu nhé.' when (task ->> 'is_open')::boolean then format('Bài %s hôm nay của bạn đang làm dở, mở ra là làm tiếp được.', task ->> 'subject')
      else format('Hôm nay có %s câu %s, khoảng %s phút.', task ->> 'count', task ->> 'subject', task ->> 'count') end, 'url', 'hoc-tap.html?tu=nhac#hom-nay', 'tag', 'nhac-hoc');
  end if;
  if message is null or devices is null then update private.push_log x set status = 'skipped' where x.id = p_id; return null; end if;
  return message || jsonb_build_object('devices', devices);
end $$;

create function private.push_done(p_id bigint, p_sent boolean, p_gone text[]) returns void
language sql set search_path = '' as $$
  delete from private.push_device_secrets d where d.endpoint = any (p_gone);
  update private.push_log set status = case when p_sent then 'sent' else 'failed' end where id = p_id;
$$;

-- Cấu hình cho Edge Function; sai mã thì rỗng.
create function private.push_check(p_code text) returns jsonb
language sql stable set search_path = '' as $$ select jsonb_build_object('public_key', s.public_key, 'private_key', s.private_key) from private.push_secrets s where s.is_on and s.code = p_code $$;

-- Chỉ ghi khóa lần đầu: đổi khóa thì mọi máy đã bật phải bật lại.
create function private.push_save_keys(p_public text, p_private jsonb) returns jsonb
language sql set search_path = '' as $$
  update private.push_secrets set public_key = coalesce(public_key, p_public), private_key = case when public_key is null then p_private else private_key end returning jsonb_build_object('public_key', public_key, 'private_key', private_key)
$$;

create function private.push_ran(p_result text) returns void
language sql set search_path = '' as $$ update private.push_secrets set last_run_at = now(), last_result = left(p_result, 300) $$;

-- Lịch mỗi phút. Không có gì để gửi thì không gọi Edge Function.
create function private.push_tick() returns boolean
language plpgsql set search_path = '' as $$
declare s private.push_secrets;
begin
  select * into s from private.push_secrets x where x.is_on;
  if not found or not (s.public_key is null or exists (select 1 from private.push_due(now()))) then return false; end if;
  delete from private.push_log l where l.created_at < now() - interval '90 days';
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2, timeout_milliseconds := 60000)' using s.address, jsonb_build_object('content-type', 'application/json', 'x-ma-nhac', s.code);
  return true;
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.proname ~ '^(push_|set_push$|studied_enough$|ignored_pushes$|mission_peek$)' loop
    execute format('revoke all on routine %s from public, anon, authenticated', f.name);
  end loop;
end $$;
grant execute on function public.push_state(), public.push_register(text, text, text), public.push_forget(text), public.set_push(boolean, integer, jsonb) to authenticated;

-- Máy kiểm thử không có pg_cron và pg_net thì bỏ qua phần lịch.
do $$
begin
  if (select count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net')) = 2 then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('nhac-hoc', '* * * * *', 'select private.push_tick()');
    perform cron.schedule('don-nhat-ky-lich', '17 19 * * *', 'delete from cron.job_run_details where end_time < now() - interval ''3 days''');
  end if;
end $$;
