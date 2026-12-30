-- Sao lưu mỗi đêm lên Google Drive của thầy. Edge Function sao-luu chỉ đọc dữ liệu qua các hàm private.backup_* bên dưới; không hàm nào trong số đó mở qua API.
-- Quay lại: drop các hàm và bảng backup_* của tệp này, xóa Edge Function sao-luu. Không đụng bảng nào đang có.

-- Mỗi thời điểm chỉ một khóa. code_hash là dấu băm mã truy cập; khóa mở (khóa riêng) không bao giờ lên máy chủ.
create table private.backup_key (
  id boolean primary key default true check (id),
  public_key text not null,
  mark text not null,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  code_at timestamptz not null default now()
);
-- content_mark: dấu của phần học liệu lúc chép trọn. Đêm chỉ chép phần học sinh thì base là bản trọn đi cùng.
create table private.backup_runs (
  id bigint generated always as identity primary key,
  kind text not null default 'day' check (kind in ('day', 'full')),
  base bigint references private.backup_runs (id) on delete set null,
  key_mark text not null,
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  content_mark text,
  migration text,
  counts jsonb,
  rows_total bigint not null default 0,
  bytes bigint not null default 0,
  message text not null default '',
  taken_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on private.backup_runs (status, finished_at desc);
create index on private.backup_runs (base);
create index on private.backup_key (created_by);
-- Bản chụp dữ liệu nằm chờ được lấy, xóa ngay khi bản sao xong. Một phần (part) gồm nhiều mảnh.
create table private.backup_chunks (
  run_id bigint not null references private.backup_runs (id) on delete cascade,
  seq integer not null,
  part integer not null,
  table_name text not null,
  columns jsonb not null,
  rows integer not null,
  data text not null,
  primary key (run_id, seq)
);
create table private.backup_parts (
  run_id bigint not null references private.backup_runs (id) on delete cascade,
  part integer not null,
  sha256 text not null,
  bytes bigint not null,
  sent_at timestamptz not null default now(),
  primary key (run_id, part)
);
-- Ảnh gom thành từng gói. confirmed_at có giá trị nghĩa là gói đã nằm trong Drive và đúng mã băm.
create table private.backup_packs (
  id bigint generated always as identity primary key,
  run_id bigint references private.backup_runs (id) on delete set null,
  key_mark text not null,
  items jsonb not null,
  sha256 text,
  bytes bigint not null default 0,
  confirmed_at timestamptz
);
create index on private.backup_packs (run_id);
create table private.backup_media (
  bucket text not null,
  name text not null,
  etag text not null,
  pack bigint not null references private.backup_packs (id) on delete cascade,
  primary key (bucket, name, etag)
);
create index on private.backup_media (pack);
create table private.backup_misses (slot timestamptz not null, network text not null, hits integer not null default 1, primary key (slot, network));

alter table private.backup_key enable row level security;
alter table private.backup_runs enable row level security;
alter table private.backup_chunks enable row level security;
alter table private.backup_parts enable row level security;
alter table private.backup_packs enable row level security;
alter table private.backup_media enable row level security;
alter table private.backup_misses enable row level security;
revoke all on private.backup_key, private.backup_runs, private.backup_chunks, private.backup_parts, private.backup_packs, private.backup_media, private.backup_misses from public, anon, authenticated;

-- ---------- Trang Quản trị ----------

-- Có khóa công khai: đổi cả khóa, ảnh được chép lại từ đầu vì gói cũ chỉ mở được bằng khóa cũ. Không có: chỉ đổi mã truy cập.
create function public.admin_backup_key(p_code_hash text, p_public_key text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); new_mark text;
begin
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then perform app.fail(400, 'Mã truy cập không hợp lệ'); end if;
  if p_public_key is null then
    update private.backup_key set code_hash = p_code_hash, code_at = now();
    if not found then perform app.fail(409, 'Chưa có khóa sao lưu, bạn tạo khóa trước'); end if;
    insert into public.audit_logs (actor_id, action, target_type, target_id) values (me, 'backup_code', 'backup', 'code');
  else
    if length(p_public_key) not between 500 and 1200 or p_public_key !~ '^[A-Za-z0-9+/]+=?=?$' then perform app.fail(400, 'Khóa không hợp lệ'); end if;
    new_mark := left(encode(sha256(decode(p_public_key, 'base64')), 'hex'), 16);
    insert into private.backup_key as k (public_key, mark, code_hash, created_by) values (p_public_key, new_mark, p_code_hash, me)
      on conflict (id) do update set public_key = excluded.public_key, mark = excluded.mark, code_hash = excluded.code_hash, created_by = excluded.created_by, created_at = now(), code_at = now();
    update private.backup_runs set status = 'failed', message = 'Khóa sao lưu đã đổi', finished_at = now() where status = 'running';
    delete from private.backup_chunks where true;
    delete from private.backup_packs where key_mark <> new_mark;
    insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'backup_key', 'backup', new_mark, jsonb_build_object('mark', new_mark));
  end if;
end $$;

create function public.admin_backup_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return jsonb_build_object(
    'key', (select jsonb_build_object('mark', k.mark, 'created_at', k.created_at, 'code_at', k.code_at) from private.backup_key k),
    'last_done', (select max(r.finished_at) from private.backup_runs r join private.backup_key k on k.mark = r.key_mark where r.status = 'done'),
    'media', (select jsonb_build_object('total', count(*), 'saved', count(m.pack)) from storage.objects o left join private.backup_media m on m.bucket = o.bucket_id and m.name = o.name and m.etag = coalesce(o.metadata ->> 'eTag', '') where o.metadata is not null),
    'runs', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'taken_at', r.taken_at, 'finished_at', r.finished_at, 'rows', r.rows_total, 'message', r.message,
        'bytes', r.bytes + (select coalesce(sum(p.bytes), 0) from private.backup_packs p where p.run_id = r.id and p.confirmed_at is not null)) order by r.id desc), '[]') from (select * from private.backup_runs order by id desc limit 10) r));
end $$;

-- ---------- Chỉ Edge Function gọi, bằng kết nối của chủ database ----------

-- Trả về khóa công khai khi mã đúng. Sai 10 lần trong 15 phút từ cùng một mạng thì mạng đó bị chặn, kể cả khi sau đó nhập đúng.
create function private.backup_check(p_code_hash text, p_network text) returns jsonb
language plpgsql set search_path = '' as $$
declare slot_now timestamptz := date_bin('15 minutes', now(), 'epoch'); k private.backup_key;
begin
  delete from private.backup_misses where slot < now() - interval '1 day';
  if exists (select 1 from private.backup_misses m where m.slot = slot_now and m.network = p_network and m.hits >= 10) then return jsonb_build_object('state', 'blocked'); end if;
  select * into k from private.backup_key where code_hash = p_code_hash;
  if not found then
    insert into private.backup_misses as m (slot, network) values (slot_now, p_network) on conflict (slot, network) do update set hits = m.hits + 1;
    return jsonb_build_object('state', 'wrong');
  end if;
  return jsonb_build_object('state', 'ok', 'public_key', k.public_key, 'mark', k.mark);
end $$;

-- Phần học liệu: nặng, ít đổi, không chứa dữ liệu học sinh. Mọi bảng khác, kể cả bảng thêm sau này, được chép mỗi đêm.
create function private.backup_content_tables() returns text[]
language sql immutable set search_path = '' as $$
  select array['private.questions', 'private.question_versions', 'private.question_parts', 'private.question_sources', 'private.question_references', 'private.question_topics', 'private.question_media', 'private.question_groups',
    'private.question_group_versions', 'private.question_group_media', 'private.answer_keys', 'private.answer_key_revisions', 'private.answer_proposals', 'private.solutions', 'private.media_assets', 'private.exam_items', 'private.review_issues',
    'private.review_events', 'private.approval_batch_items', 'private.content_release_questions', 'private.duplicate_candidates', 'private.source_documents', 'private.import_batches', 'private.thpt_questions', 'private.thpt_answers',
    'private.thpt_passages', 'private.thpt_passage_translations']
$$;

-- Bảng nào được chép và câu lệnh đọc từng cột. Cột sinh tự động bỏ qua; mã xác nhận và mật khẩu của tài khoản để trống.
-- Không chép: bảng của chính việc sao lưu, muối băm mạng, phiên đăng nhập, khóa xác thực hai lớp. Bảng tên *_secrets không bao giờ được chép.
create function private.backup_tables() returns table (table_name text, is_content boolean, columns jsonb, picks text)
language sql stable set search_path = '' as $$
  select n.nspname || '.' || c.relname, n.nspname || '.' || c.relname = any (private.backup_content_tables()),
    jsonb_agg(jsonb_build_array(a.attname, format_type(a.atttypid, a.atttypmod)) order by a.attnum),
    string_agg(case when n.nspname = 'auth' and (a.attname ~ 'token' or a.attname = 'encrypted_password') and a.atttypid in ('text'::regtype, 'varchar'::regtype) then format('''''::text as %I', a.attname) else format('t.%I', a.attname) end, ', ' order by a.attnum)
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
  where c.relkind = 'r' and (n.nspname in ('public', 'private') and c.relname !~ '^backup_|_secrets$|^trial_(salts|hits)$' or n.nspname = 'auth' and c.relname in ('users', 'identities'))
  group by n.nspname, c.relname
$$;

-- STABLE nên mọi câu lệnh bên trong nhìn cùng một thời điểm dữ liệu với câu lệnh gọi nó: các bảng không lệch nhau dù học sinh đang làm bài.
-- Dòng đầu (table_name rỗng) mang dấu học liệu và loại bản sao thật sự: học liệu khác bản trọn gần nhất thì đêm đó chép trọn.
create function private.backup_read(p_full boolean, p_base_mark text) returns table (table_name text, columns jsonb, rows integer, data text)
language plpgsql stable set search_path = '' as $$
declare t record; is_full boolean; content_mark text := ''; piece text;
begin
  for t in select b.table_name as name from private.backup_tables() b where b.is_content order by 1 loop
    execute format('select concat_ws('':'', count(*), sum(x.xmin::text::bigint), max(x.xmin::text::bigint)) from %s x', t.name) into piece;
    content_mark := content_mark || t.name || '=' || piece || ';';
  end loop;
  content_mark := encode(sha256(convert_to(content_mark, 'UTF8')), 'hex');
  is_full := p_full or p_base_mark is distinct from content_mark;
  return query select '', jsonb_build_object('full', is_full, 'mark', content_mark), 0, '';
  -- Tài khoản đi trước để người đọc bản sao thấy ngay; thứ tự không quan trọng khi khôi phục.
  for t in select b.* from private.backup_tables() b where is_full or not b.is_content order by b.table_name loop
    return query execute format($q$
      select %L::text, %L::jsonb, count(*)::integer, json_agg(s.line)::text from (
        select l.line, sum(octet_length(l.line)) over (rows unbounded preceding) / 2000000 as piece from (select (select r from (select %s) r)::text as line from %s t) l) s group by s.piece$q$, t.table_name, t.columns, t.picks, t.table_name);
  end loop;
  return query select 'storage.objects', '[]'::jsonb, count(*)::integer, coalesce(json_agg(json_build_object('bucket', o.bucket_id, 'name', o.name, 'size', (o.metadata ->> 'size')::bigint, 'etag', coalesce(o.metadata ->> 'eTag', ''),
      'type', o.metadata ->> 'mimetype', 'cache', o.metadata ->> 'cacheControl') order by o.bucket_id, o.name), '[]')::text
    from storage.objects o where o.metadata is not null;
end $$;

-- Bắt đầu một bản, hoặc làm tiếp bản đang dở dưới 12 giờ của cùng khóa.
create function private.backup_begin(p_mark text, p_full boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare r private.backup_runs; last private.backup_runs; head jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('sao-luu', 0));
  select * into r from private.backup_runs where status = 'running' and key_mark = p_mark and taken_at > now() - interval '12 hours' order by id desc limit 1;
  if not found then
    update private.backup_runs set status = 'failed', message = case when message = '' then 'Dừng giữa chừng' else message end, finished_at = now() where status = 'running';
    truncate private.backup_chunks;
    delete from private.backup_packs where confirmed_at is null;
    select * into last from private.backup_runs where status = 'done' and kind = 'full' and key_mark = p_mark order by id desc limit 1;
    insert into private.backup_runs (key_mark) values (p_mark) returning * into r;
    insert into private.backup_chunks (run_id, seq, part, table_name, columns, rows, data)
      select r.id, x.n, (sum(octet_length(x.data)) over (order by x.n) / 6000000)::integer, x.table_name, x.columns, x.rows, x.data
      from (select row_number() over () as n, b.* from private.backup_read(p_full or last.id is null or last.taken_at < now() - interval '6 days 12 hours', last.content_mark) b) x;
    select c.columns into head from private.backup_chunks c where c.run_id = r.id and c.table_name = '';
    delete from private.backup_chunks c where c.run_id = r.id and c.table_name = '';
    update private.backup_runs x set kind = case when (head ->> 'full')::boolean then 'full' else 'day' end, base = case when (head ->> 'full')::boolean then null else last.id end, content_mark = head ->> 'mark',
        migration = private.backup_schema_mark(),
        counts = (select jsonb_object_agg(s.table_name, s.n) from (select c.table_name, sum(c.rows) as n from private.backup_chunks c where c.run_id = r.id group by 1) s),
        rows_total = (select coalesce(sum(c.rows), 0) from private.backup_chunks c where c.run_id = r.id and c.table_name <> 'storage.objects')
      where x.id = r.id returning * into r;
  end if;
  return jsonb_build_object('run', r.id, 'kind', r.kind, 'base', r.base, 'taken_at', r.taken_at, 'parts', (select jsonb_agg(p order by p) from (select distinct c.part as p from private.backup_chunks c where c.run_id = r.id) d));
end $$;

-- Dấu cấu trúc bảng: bản sao chỉ khôi phục được vào database có đúng các bảng và cột này. Không dùng số migration vì hệ thống thật ghi mốc giờ lúc áp dụng.
create function private.backup_schema_mark() returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(string_agg(b.table_name || b.columns::text, ';' order by b.table_name collate "C"), 'UTF8')), 'hex') from private.backup_tables() b where b.table_name not like 'auth.%'
$$;

create function private.backup_part(p_mark text, p_run bigint, p_part integer) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('table', c.table_name, 'columns', c.columns, 'rows', c.rows, 'data', c.data) order by c.seq)
    from private.backup_chunks c join private.backup_runs r on r.id = c.run_id where r.id = p_run and r.status = 'running' and r.key_mark = p_mark and c.part = p_part
$$;
create function private.backup_sent(p_run bigint, p_part integer, p_sha256 text, p_bytes bigint) returns void
language sql set search_path = '' as $$
  insert into private.backup_parts (run_id, part, sha256, bytes) values (p_run, p_part, p_sha256, p_bytes)
    on conflict (run_id, part) do update set sha256 = excluded.sha256, bytes = excluded.bytes, sent_at = now()
$$;

-- Gói ảnh kế tiếp của bản này, khoảng 5 MB, tối đa p_limit byte một đêm. Gói đã giao mà chưa xác nhận thì giao lại đúng gói đó. null: đêm nay đủ rồi hoặc hết ảnh mới.
create function private.backup_next_pack(p_mark text, p_run bigint, p_limit bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare k private.backup_packs; list jsonb;
begin
  if not exists (select 1 from private.backup_runs r where r.id = p_run and r.key_mark = p_mark and r.status = 'running') then return null; end if;
  select * into k from private.backup_packs where run_id = p_run and confirmed_at is null order by id limit 1;
  if not found then
    if (select coalesce(sum(p.bytes), 0) from private.backup_packs p where p.run_id = p_run) >= p_limit then return null; end if;
    select jsonb_agg(jsonb_build_object('bucket', x.bucket_id, 'name', x.name, 'etag', x.etag, 'size', x.size, 'type', x.type, 'cache', x.cache) order by x.n) into list from (
      select w.*, sum(w.size) over (order by w.n) as total from (
        select row_number() over (order by o.bucket_id, o.name) as n, o.bucket_id, o.name, coalesce(o.metadata ->> 'eTag', '') as etag, (o.metadata ->> 'size')::bigint as size, o.metadata ->> 'mimetype' as type, o.metadata ->> 'cacheControl' as cache
        from storage.objects o where o.metadata is not null and not exists (select 1 from private.backup_media m where m.bucket = o.bucket_id and m.name = o.name and m.etag = coalesce(o.metadata ->> 'eTag', ''))
        order by o.bucket_id, o.name limit 150) w) x where x.n = 1 or x.total <= 5000000;
    if list is null then return null; end if;
    insert into private.backup_packs (run_id, key_mark, items) values (p_run, p_mark, list) returning * into k;
  end if;
  return jsonb_build_object('pack', k.id, 'items', k.items);
end $$;
create function private.backup_pack_sent(p_pack bigint, p_sha256 text, p_bytes bigint) returns void
language sql set search_path = '' as $$ update private.backup_packs set sha256 = p_sha256, bytes = p_bytes where id = p_pack and confirmed_at is null $$;
create function private.backup_pack_saved(p_mark text, p_pack bigint, p_sha256 text) returns boolean
language plpgsql set search_path = '' as $$
begin
  update private.backup_packs set confirmed_at = coalesce(confirmed_at, now()) where id = p_pack and key_mark = p_mark and sha256 = p_sha256;
  if not found then return false; end if;
  insert into private.backup_media (bucket, name, etag, pack) select i ->> 'bucket', i ->> 'name', i ->> 'etag', p.id from private.backup_packs p, jsonb_array_elements(p.items) i where p.id = p_pack on conflict do nothing;
  return true;
end $$;

-- Gói ảnh không còn trong Drive (thầy lỡ xóa): bỏ dấu đã chép để các đêm sau chép lại.
create function private.backup_packs_lost(p_mark text, p_packs jsonb) returns integer
language sql set search_path = '' as $$
  with gone as (delete from private.backup_packs where key_mark = p_mark and confirmed_at is not null and id in (select x::bigint from jsonb_array_elements_text(p_packs) x) returning 1) select count(*)::integer from gone
$$;

-- Mục lục: chỉ có số dòng, mã băm và số thứ tự; không có dữ liệu của ai.
create function private.backup_index(p_mark text, p_run bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('format', 'on-thi-sao-luu-1', 'run', r.id, 'kind', r.kind, 'base', r.base, 'key', r.key_mark, 'schema', r.migration, 'taken_at', r.taken_at, 'counts', r.counts, 'content', to_jsonb(private.backup_content_tables()),
    'parts', (select jsonb_agg(jsonb_build_object('part', p.part, 'sha256', p.sha256, 'bytes', p.bytes) order by p.part) from private.backup_parts p where p.run_id = r.id),
    'packs', (select coalesce(jsonb_agg(jsonb_build_object('pack', k.id, 'sha256', k.sha256, 'bytes', k.bytes, 'images', jsonb_array_length(k.items)) order by k.id), '[]') from private.backup_packs k where k.key_mark = p_mark and k.confirmed_at is not null))
  from private.backup_runs r where r.id = p_run and r.key_mark = p_mark
    and (select count(distinct c.part) from private.backup_chunks c where c.run_id = r.id) = (select count(*) from private.backup_parts p where p.run_id = r.id)
$$;

-- p_parts: mã băm của từng phần đã đọc lại từ Drive. Chỉ khớp đủ mới ghi là thành công.
create function private.backup_finish(p_mark text, p_run bigint, p_parts jsonb) returns boolean
language plpgsql set search_path = '' as $$
declare wanted jsonb; parts integer;
begin
  if exists (select 1 from private.backup_runs r where r.id = p_run and r.key_mark = p_mark and r.status = 'done') then return true; end if;
  perform 1 from private.backup_runs r where r.id = p_run and r.key_mark = p_mark and r.status = 'running' for update;
  if not found then return false; end if;
  select jsonb_object_agg(p.part::text, p.sha256), count(*) into wanted, parts from private.backup_parts p where p.run_id = p_run;
  if wanted is null or wanted is distinct from p_parts or parts <> (select count(distinct c.part) from private.backup_chunks c where c.run_id = p_run) then return false; end if;
  update private.backup_runs set status = 'done', finished_at = now(), message = '', bytes = (select sum(p.bytes) from private.backup_parts p where p.run_id = p_run) where id = p_run;
  truncate private.backup_chunks;
  return true;
end $$;
-- Ghi lỗi để trang Quản trị thấy; bản vẫn ở trạng thái đang chạy để lần sau làm tiếp. p_stop: bỏ hẳn bản này.
create function private.backup_fail(p_mark text, p_run bigint, p_message text, p_stop boolean) returns void
language plpgsql set search_path = '' as $$
begin
  update private.backup_runs set message = left(coalesce(p_message, ''), 300), status = case when p_stop then 'failed' else status end, finished_at = case when p_stop then now() end where id = p_run and key_mark = p_mark and status = 'running';
  if p_stop and found then delete from private.backup_chunks where run_id = p_run; end if;
end $$;

revoke all on function public.admin_backup_key(text, text), public.admin_backup_state(), private.backup_check(text, text), private.backup_content_tables(), private.backup_tables(), private.backup_read(boolean, text),
  private.backup_begin(text, boolean), private.backup_schema_mark(), private.backup_part(text, bigint, integer), private.backup_sent(bigint, integer, text, bigint), private.backup_next_pack(text, bigint, bigint),
  private.backup_pack_sent(bigint, text, bigint), private.backup_pack_saved(text, bigint, text), private.backup_packs_lost(text, jsonb), private.backup_index(text, bigint), private.backup_finish(text, bigint, jsonb), private.backup_fail(text, bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_backup_key(text, text), public.admin_backup_state() to authenticated;
