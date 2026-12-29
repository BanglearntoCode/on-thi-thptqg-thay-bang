-- Link thách đấu 5 câu: người đã đăng nhập tạo, bạn bè mở link làm ngay, không cần đăng nhập.
-- Câu chỉ lấy từ kho công khai. Không lưu họ tên, email; bảng của link chỉ có biệt danh.

-- Kho công khai của một môn: kiểm tra cả danh sách một lần thay vì từng câu, nhanh hơn khoảng 8 lần, kết quả như cũ.
create or replace function private.public_questions(p_subject uuid) returns table (engine text, question text)
language sql stable set search_path = '' as $$
  select g.engine, l.question from (select c.engine, array_agg(c.question) as list from private.public_candidates(p_subject) c group by c.engine) g
  cross join lateral (select unnest(g.list) as question except select p.question from private.trial_problems(p_subject, g.engine, g.list) p) l
$$;

create table private.challenges (
  code text primary key check (code ~ '^[0-9a-f]{32}$'), -- 128 bit ngẫu nhiên
  creator_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid not null references public.subjects (id),
  engine text not null check (engine in ('standard', 'reading')),
  questions text[] not null check (cardinality(questions) = 5),
  topic text, -- tên chuyên đề, trống khi lấy cả môn
  nickname text not null check (length(nickname) between 2 and 20),
  secret uuid not null default gen_random_uuid(), -- để ký vé làm bài, không trả ra ngoài
  created_at timestamptz not null default now(),
  ready_at timestamptz, -- lúc người tạo nộp xong; trước đó link chưa mở cho người khác
  expires_at timestamptz,
  locked_at timestamptz,
  reports integer not null default 0,
  hit_slot timestamptz,
  hits integer not null default 0
);
comment on table private.challenges is 'Link thách đấu 5 câu. Xóa cả link và bảng điểm sau 30 ngày kể từ lúc tạo (private.sweep_challenges)';
create index challenges_creator_idx on private.challenges (creator_id, created_at desc);
create index challenges_subject_idx on private.challenges (subject_id);
create index challenges_created_idx on private.challenges (created_at);

create table private.challenge_results (
  id uuid primary key default gen_random_uuid(),
  code text not null references private.challenges (code) on delete cascade,
  ticket text not null,
  is_creator boolean not null default false,
  nickname text check (length(nickname) between 2 and 20), -- trống khi người làm không muốn vào bảng
  is_removed boolean not null default false, -- người tạo link đã gỡ khỏi bảng
  answers jsonb not null,
  correct text[] not null, -- mã các câu làm đúng; câu bị thu hồi sau này tự rơi khỏi điểm
  seconds integer not null check (seconds >= 0),
  created_at timestamptz not null default now(),
  unique (code, ticket)
);
create unique index challenge_results_creator_idx on private.challenge_results (code) where is_creator;

alter table private.challenges enable row level security;
alter table private.challenge_results enable row level security;
revoke all on private.challenges, private.challenge_results from public, anon, authenticated;

create function private.sweep_challenges() returns void
language sql set search_path = '' as $$ delete from private.challenges where created_at < now() - interval '30 days' $$;

-- Biệt danh: 2 đến 20 ký tự, chỉ chữ, số và dấu cách. Chặn liên kết, số điện thoại và từ tục cơ bản.
create function private.clean_nickname(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare name text := btrim(regexp_replace(normalize(left(coalesce(p_name, ''), 100), NFC), '\s+', ' ', 'g')); plain text := lower(name);
begin
  if length(name) not between 2 and 20 then perform app.fail(400, 'Biệt danh cần từ 2 đến 20 ký tự'); end if;
  if name !~ '^[0-9A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u01B0\u1EA0-\u1EF9 ]+$' then perform app.fail(400, 'Biệt danh chỉ dùng chữ, số và dấu cách'); end if;
  if length(regexp_replace(name, '\D', '', 'g')) > 4 or plain ~ '(https?|www|zalo|telegram|facebook|tiktok)' or plain ~ '(^| )(com|vn|net|fb)( |$)' then perform app.fail(400, 'Biệt danh không được chứa liên kết hay số điện thoại'); end if;
  if ' ' || plain || ' ' ~ ' (địt|đjt|lồn|cặc|buồi|đéo|đụ|đĩ|cứt|đái|đm|đmm|đcm|dcm|dkm|vcl|vkl|vcc|clgt|cmm|cmnr|cặk|lìn|óc chó|chó chết|con chó|mẹ mày|bố mày|súc vật|fuck|fucking|shit|bitch|dick|pussy|sex|porn) ' then
    perform app.fail(400, 'Biệt danh này không phù hợp, bạn chọn tên khác nhé'); end if;
  return name;
end $$;

-- Câu dùng được cho thách đấu. unit: câu trùng nội dung hoặc cùng đoạn điền. passage: bài đọc đi kèm.
create function private.challenge_pool(p_user uuid, p_subject uuid) returns table (question text, unit text, size integer, topic text, title text, format text, passage text, number integer)
language sql stable set search_path = '' as $$
  select coalesce(b.external_id, o.pick), o.unit, o.size, o.topic, o.topic_title, o.format, s.passage_id::text, coalesce(r.number, 0)::integer
    from private.open_questions(p_user, p_subject, false) o
    left join private.questions b on b.id::text = o.question
    left join private.thpt_questions r on r.id = o.pick left join private.thpt_sections s on s.id = r.section_id
    where o.size <= 5
$$;

-- Môn có từ 30 câu công khai trở lên. Chuyên đề chỉ được chọn riêng khi đủ 5 câu không phải đọc nhiều bài.
create function private.challenge_subjects(p_user uuid) returns table (id uuid, code text, topics jsonb)
language sql stable set search_path = '' as $$
  select s.id, s.code, (select coalesce(jsonb_agg(jsonb_build_object('id', t.topic, 'title', t.title) order by t.title), '[]') from (
      select p.topic, min(p.title) as title from private.challenge_pool(p_user, s.id) p where p.title is not null and (p.passage is null or p.size > 1)
        group by p.topic having count(distinct p.unit) >= 5 or max(p.size) = 5) t)
    from public.subjects s where s.status <> 'hidden' and (select count(*) from private.public_questions(s.id)) >= 30
$$;

-- Chọn 5 câu: ưu tiên trắc nghiệm, rải chuyên đề, và tối đa một bài đọc để vẫn làm xong trong khoảng 5 phút.
create function private.challenge_pick(p_user uuid, p_subject uuid, p_topic text) returns text[]
language plpgsql volatile set search_path = '' as $$
declare r record; picked text[]; units text[]; reading text; total integer;
begin
  for attempt in 1..2 loop
    picked := '{}'; units := '{}'; reading := null; total := 0;
    for r in with pool as materialized (select p.*, random() as dice, min(random()) over (partition by coalesce(p.passage, p.question)) as pack from private.challenge_pool(p_user, p_subject) p where p_topic is null or p.topic = p_topic),
        spread as (select p.*, row_number() over (partition by p.topic, p.format order by p.dice) as turn from pool p)
      select s.* from spread s order by s.format <> 'single_choice', case when s.passage is null then s.turn else 1 + 3 * s.pack end, s.dice loop
      exit when total >= 5;
      continue when r.unit = any (units) or total + r.size > 5 or (attempt = 1 and r.passage is not null and r.passage <> coalesce(reading, r.passage));
      reading := coalesce(r.passage, reading); units := units || r.unit; total := total + r.size;
      picked := picked || case when r.size = 1 then array[r.question] else (select array_agg(m.id order by m.number) from private.thpt_questions q join private.thpt_questions m on m.section_id = q.section_id where q.id = r.question) end;
    end loop;
    exit when total = 5;
  end loop;
  if total <> 5 then perform app.fail(409, 'Phần này chưa đủ câu để thách đấu, bạn chọn phần khác nhé'); end if;
  -- Các câu cùng một bài đọc đứng cạnh nhau, theo thứ tự trong bài.
  return (select array_agg(x.q order by x.at, x.number, x.n) from (
    select u.q, u.n, min(u.n) over (partition by coalesce(t.section_id::text, u.q)) as at, coalesce(t.number, 0) as number from unnest(picked) with ordinality u(q, n) left join private.thpt_questions t on t.id = u.q) x);
end $$;

-- Bộ câu còn dùng được của link: câu bị thu hồi thì rơi ra, các câu khác giữ thứ tự.
create function private.challenge_set(c private.challenges) returns private.trial_sets
language plpgsql stable set search_path = '' as $$
declare t private.trial_sets;
begin
  t.subject_id := c.subject_id; t.engine := c.engine; t.minutes := 5; t.track := ''; t.updated_at := c.created_at;
  select coalesce(array_agg(u.q order by u.n), '{}') into t.questions from unnest(c.questions) with ordinality u(q, n)
    where u.q not in (select p.question from private.trial_problems(c.subject_id, c.engine, c.questions) p);
  return t;
end $$;

create function private.challenge_state(c private.challenges) returns text
language sql stable set search_path = '' as $$
  select case when c.code is null then 'missing' when c.locked_at is not null then 'locked' when c.ready_at is null then 'draft' when c.expires_at < now() then 'expired'
    when (select count(*) from private.challenge_results r where r.code = c.code and not r.is_creator) >= 50 then 'full'
    when cardinality((private.challenge_set(c)).questions) = 0 then 'empty' else 'open' end
$$;

create function private.challenge_refuse(p_state text) returns void
language plpgsql set search_path = '' as $$
begin
  perform app.fail(case p_state when 'missing' then 404 else 409 end, case p_state when 'locked' then 'Link thách đấu này đã bị khóa' when 'expired' then 'Link thách đấu này đã hết hạn' when 'full' then 'Link thách đấu này đã đủ 50 người làm'
    when 'empty' then 'Các câu của link này đã được thu hồi' else 'Không tìm thấy link thách đấu này' end);
end $$;

-- Chống gọi dồn dập theo từng link và chung toàn hệ thống. Không tính theo địa chỉ mạng, vì cả lớp dùng chung mạng trường (Q83).
-- Trả về link đã khóa dòng, nên hai người nộp cùng lúc lần lượt từng người. Không có link thì mọi cột trống.
create function private.open_challenge(p_code text) returns private.challenges
language plpgsql set search_path = '' as $$
declare c private.challenges; slot_now timestamptz := date_bin('10 minutes', now(), 'epoch'); used integer;
begin
  insert into private.trial_hits as h (slot, network) values (slot_now, 'thach-dau') on conflict (slot, network) do update set hits = h.hits + 1 returning hits into used;
  if used = 1 then
    delete from private.trial_hits where slot < now() - interval '1 hour';
    perform private.sweep_challenges();
  end if;
  if (select sum(hits) from private.trial_hits where slot = slot_now) > 20000 then perform app.fail(429, 'Đang có quá nhiều lượt gọi. Bạn chờ vài phút rồi thử lại, bài đang làm vẫn còn trên máy này'); end if;
  if p_code is null or p_code !~ '^[0-9a-f]{32}$' then return null; end if;
  update private.challenges x set hits = case when x.hit_slot = slot_now then x.hits + 1 else 1 end, hit_slot = slot_now where x.code = p_code returning * into c;
  if c.hits > 600 then perform app.fail(429, 'Link này đang có quá nhiều lượt gọi. Bạn chờ vài phút rồi thử lại, bài đang làm vẫn còn trên máy này'); end if;
  return c;
end $$;

-- Vé làm bài: giờ bắt đầu, số ngẫu nhiên và chữ ký. Nhờ vậy giờ do máy chủ tính mà không phải lưu người chỉ mở xem.
create function private.challenge_seal(c private.challenges, p_at text, p_nonce text) returns text
language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(c.secret || '|' || p_at || '|' || p_nonce || '|' || c.secret, 'UTF8')), 'hex') $$;

create function private.challenge_time(c private.challenges, p_ticket text) returns timestamptz
language plpgsql stable set search_path = '' as $$
begin
  if p_ticket is null or p_ticket !~ '^[0-9]{10}\.[0-9a-f]{32}\.[0-9a-f]{64}$' or split_part(p_ticket, '.', 3) <> private.challenge_seal(c, split_part(p_ticket, '.', 1), split_part(p_ticket, '.', 2)) then
    perform app.fail(400, 'Lượt làm bài không hợp lệ, bạn mở lại link nhé'); end if;
  return to_timestamp(split_part(p_ticket, '.', 1)::bigint);
end $$;

-- Bảng của link: người thách, người có biệt danh và chính người đang xem. p_ids: kèm mã dòng để người tạo gỡ.
create function private.challenge_table(c private.challenges, p_live text[], p_ticket text, p_ids boolean) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('nickname', case when r.is_creator then c.nickname else r.nickname end, 'correct', r.score, 'seconds', r.seconds, 'is_creator', r.is_creator, 'is_me', r.ticket = coalesce(p_ticket, ''))
      || case when p_ids then jsonb_build_object('id', r.id) else '{}' end order by r.score desc, r.seconds, r.created_at), '[]')
    from (select x.*, (select count(*) from unnest(x.correct) q where q = any (p_live)) as score from private.challenge_results x where x.code = c.code) r
    where r.is_creator or r.nickname is not null or r.ticket = p_ticket
$$;

create function private.challenge_info(c private.challenges, p_state text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', c.code, 'state', p_state, 'subject', (select s.code from public.subjects s where s.id = c.subject_id), 'topic', c.topic, 'nickname', c.nickname, 'expires_at', c.expires_at, 'minutes', 5,
    'count', cardinality((private.challenge_set(c)).questions), 'people', (select count(*) from private.challenge_results r where r.code = c.code and not r.is_creator))
$$;

-- ---------- Khách và học sinh mở link ----------

create function public.challenge_view(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c private.challenges := private.open_challenge(p_code); state text := private.challenge_state(c); is_mine boolean := coalesce(c.creator_id = auth.uid(), false);
begin
  if state = 'missing' or (state = 'draft' and not is_mine) then return jsonb_build_object('state', 'missing'); end if;
  if state in ('locked', 'expired', 'full', 'empty') and not is_mine then return jsonb_build_object('state', state, 'subject', (select s.code from public.subjects s where s.id = c.subject_id)); end if;
  return private.challenge_info(c, state) || jsonb_build_object('is_mine', is_mine);
end $$;

create function public.challenge_start(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c private.challenges := private.open_challenge(p_code); state text := private.challenge_state(c); t private.trial_sets; at text := floor(extract(epoch from now()))::bigint::text; nonce text := replace(gen_random_uuid()::text, '-', '');
begin
  if state = 'draft' and c.creator_id is distinct from auth.uid() then state := 'missing'; end if;
  if state not in ('open', 'draft') then perform private.challenge_refuse(state); end if;
  if state = 'open' and c.creator_id = auth.uid() then perform app.fail(409, 'Bạn đã làm bài này lúc tạo link'); end if;
  t := private.challenge_set(c);
  if cardinality(t.questions) = 0 then perform private.challenge_refuse('empty'); end if;
  return jsonb_build_object('ticket', at || '.' || nonce || '.' || private.challenge_seal(c, at, nonce), 'subject', (select s.code from public.subjects s where s.id = c.subject_id), 'engine', t.engine, 'minutes', t.minutes, 'count', cardinality(t.questions), 'version', md5(array_to_string(t.questions, '|')))
    || private.trial_payload(t);
end $$;

-- Chấm và ghi kết quả. Gửi lại cùng một vé thì nhận lại đúng kết quả cũ, nên mất mạng lúc nộp không mất bài.
create function public.challenge_submit(p_code text, p_ticket text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c private.challenges; done private.challenge_results; t private.trial_sets; started timestamptz; result jsonb; answers jsonb; state text; is_saved boolean := true;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 4000 or length(p_ticket) > 200 then perform app.fail(400, 'Bài gửi lên không hợp lệ hoặc quá dài'); end if;
  c := private.open_challenge(p_code); state := private.challenge_state(c);
  if state in ('missing', 'locked') then perform private.challenge_refuse(state); end if;
  started := private.challenge_time(c, p_ticket);
  select * into done from private.challenge_results r where r.code = c.code and r.ticket = p_ticket;
  if done.id is null and exists (select 1 from jsonb_object_keys(p_answers) k where k <> all (c.questions)) then perform app.fail(400, 'Bài gửi lên có câu không thuộc link này'); end if;
  t := private.challenge_set(c);
  if cardinality(t.questions) = 0 then perform private.challenge_refuse('empty'); end if;
  select coalesce(jsonb_object_agg(a.key, a.value), '{}') into answers from jsonb_each(coalesce(done.answers, p_answers)) a where a.key = any (t.questions);
  result := private.grade_trial(t, answers);
  if done.id is null then
    if state = 'draft' and c.creator_id is distinct from auth.uid() then perform private.challenge_refuse('missing'); end if;
    if state <> 'draft' and c.creator_id = auth.uid() then perform app.fail(409, 'Bạn đã làm bài này lúc tạo link'); end if;
    if started < now() - interval '1 day' then perform app.fail(409, 'Lượt làm bài đã quá một ngày, bạn mở lại link nhé'); end if;
    done.correct := array(select q ->> 'id' from (select jsonb_path_query(result, 'strict $.sections[*].questions[*]') as q where t.engine = 'reading' union all select jsonb_path_query(result, 'strict $.items[*]') where t.engine = 'standard') x where (q ->> 'is_correct')::boolean);
    done.seconds := greatest(0, extract(epoch from now() - started))::integer;
    is_saved := state = 'draft' or (select count(*) from private.challenge_results r where r.code = c.code and not r.is_creator) < 50;
    if is_saved then insert into private.challenge_results (code, ticket, is_creator, answers, correct, seconds) values (c.code, p_ticket, state = 'draft', answers, done.correct, done.seconds); end if;
    if state = 'draft' then update private.challenges x set ready_at = now(), expires_at = now() + interval '7 days' where x.code = c.code returning * into c; end if;
  end if;
  return result || jsonb_build_object('challenge', private.challenge_info(c, private.challenge_state(c)) || jsonb_build_object('is_mine', coalesce(c.creator_id = auth.uid(), false), 'is_saved', is_saved, 'seconds', done.seconds, 'my_name', done.nickname,
    'table', private.challenge_table(c, t.questions, p_ticket, false)));
end $$;

create function public.challenge_name(p_code text, p_ticket text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c private.challenges := private.open_challenge(p_code); name text;
begin
  if c.code is null or c.locked_at is not null then perform private.challenge_refuse(case when c.code is null then 'missing' else 'locked' end); end if;
  perform private.challenge_time(c, p_ticket);
  name := private.clean_nickname(p_nickname);
  update private.challenge_results r set nickname = name where r.code = c.code and r.ticket = p_ticket and not r.is_creator and not r.is_removed;
  if not found then perform app.fail(409, 'Lượt làm này không vào bảng được'); end if;
  return private.challenge_table(c, (private.challenge_set(c)).questions, p_ticket, false);
end $$;

-- Báo xấu chỉ tăng số đếm, không nhận chữ tự do và không ghi ai báo.
create function public.challenge_report(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare c private.challenges := private.open_challenge(p_code);
begin
  if c.code is null or c.ready_at is null then perform private.challenge_refuse('missing'); end if;
  update private.challenges x set reports = least(x.reports + 1, 1000000) where x.code = c.code;
end $$;

-- ---------- Người tạo ----------

create function public.challenge_home() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  perform private.sweep_challenges();
  return jsonb_build_object('subjects', (select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'topics', s.topics)), '[]') from private.challenge_subjects(me) s),
    'left', greatest(0, 10 - (select count(*) from private.challenges c where c.creator_id = me and private.local_day(c.created_at) = private.local_day(now()))),
    'mine', (select coalesce(jsonb_agg(private.challenge_info(c, private.challenge_state(c)) || jsonb_build_object('created_at', c.created_at) order by c.created_at desc), '[]') from private.challenges c where c.creator_id = me));
end $$;

create function public.challenge_create(p_subject text, p_topic text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); s record; name text := private.clean_nickname(p_nickname); made text := left(encode(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 'hex'), 32);
begin
  perform pg_advisory_xact_lock(hashtextextended('thach-dau:' || me, 0)); -- bấm dồn dập vẫn không vượt 10 link mỗi ngày
  if (select count(*) from private.challenges c where c.creator_id = me and private.local_day(c.created_at) = private.local_day(now())) >= 10 then perform app.fail(409, 'Hôm nay bạn đã tạo đủ 10 link. Mai bạn tạo tiếp nhé'); end if;
  select x.* into s from private.challenge_subjects(me) x where x.code = p_subject;
  if s.id is null then perform app.fail(409, 'Môn này chưa mở thách đấu, bạn chọn môn khác nhé'); end if;
  if p_topic is not null and not exists (select 1 from jsonb_array_elements(s.topics) t where t ->> 'id' = p_topic) then perform app.fail(409, 'Phần này chưa đủ câu để thách đấu, bạn chọn phần khác nhé'); end if;
  insert into private.challenges (code, creator_id, subject_id, engine, questions, topic, nickname)
    values (made, me, s.id, private.subject_engine(s.id), private.challenge_pick(me, s.id, p_topic), (select t ->> 'title' from jsonb_array_elements(s.topics) t where t ->> 'id' = p_topic), name);
  return jsonb_build_object('code', made);
end $$;

create function public.challenge_table(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); c private.challenges;
begin
  select * into c from private.challenges x where x.code = p_code and x.creator_id = me;
  if c.code is null then perform app.fail(404, 'Không tìm thấy link thách đấu này'); end if;
  return private.challenge_table(c, (private.challenge_set(c)).questions, null, true);
end $$;

-- p_result trống: xóa cả link. Có mã dòng: gỡ dòng đó khỏi bảng, người ấy không tự vào lại được.
create function public.challenge_remove(p_code text, p_result uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  if not exists (select 1 from private.challenges c where c.code = p_code and c.creator_id = me) then perform app.fail(404, 'Không tìm thấy link thách đấu này'); end if;
  if p_result is null then delete from private.challenges c where c.code = p_code;
  else update private.challenge_results r set nickname = null, is_removed = true where r.code = p_code and r.id = p_result and not r.is_creator; end if;
end $$;

-- ---------- Quản trị ----------

create function public.admin_challenges() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  perform private.sweep_challenges();
  return (select coalesce(jsonb_agg(private.challenge_info(c, private.challenge_state(c)) || jsonb_build_object('created_at', c.created_at, 'reports', c.reports, 'names', (select coalesce(jsonb_agg(r.nickname order by r.created_at), '[]') from private.challenge_results r where r.code = c.code and r.nickname is not null))
    order by c.reports > 0 and c.locked_at is null desc, c.created_at desc), '[]') from (select * from private.challenges x where x.ready_at is not null order by x.reports > 0 desc, x.created_at desc limit 200) c);
end $$;

create function public.admin_lock_challenge(p_code text, p_locked boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  -- Mở lại nghĩa là đã xem và thấy ổn, nên số lần báo về 0.
  update private.challenges c set locked_at = case when p_locked then now() end, reports = case when p_locked then c.reports else 0 end where c.code = p_code;
  if not found then perform app.fail(404, 'Không tìm thấy link thách đấu này'); end if;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as name, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname in ('sweep_challenges', 'clean_nickname', 'challenge_pool', 'challenge_subjects', 'challenge_pick', 'challenge_set', 'challenge_state', 'challenge_refuse', 'open_challenge', 'challenge_seal', 'challenge_time', 'challenge_table', 'challenge_info', 'public_questions'))
      or (n.nspname = 'public' and p.proname in ('challenge_view', 'challenge_start', 'challenge_submit', 'challenge_name', 'challenge_report', 'challenge_home', 'challenge_create', 'challenge_table', 'challenge_remove', 'admin_challenges', 'admin_lock_challenge')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.name);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.name); end if;
    if f.proname in ('challenge_view', 'challenge_start', 'challenge_submit', 'challenge_name', 'challenge_report') then execute format('grant execute on function %s to anon', f.name); end if;
  end loop;
end $$;
