-- Mua khóa bằng chuyển khoản quét mã QR: lựa chọn mua, đơn, giao dịch ngân hàng báo về, mở quyền.
-- Chức năng TẮT sau khi chạy migration. Chỉ quản trị viên bật được, khi private.shop_checks() đạt hết.
-- Không sửa, không xóa dòng access_rules nào đang có: mua là thêm dòng mới, chỉ dài hơn hạn đang có.
-- Không có số tài khoản, khóa webhook trong tệp này. Quay lại: docs/upgrade/hoan-tac/20270102100000_shop.sql.

-- Lựa chọn mua -----------------------------------------------------------------------
-- kind: grant mở môn; service là dịch vụ thầy tự làm, không mở gì; free chỉ giới thiệu, không có đơn.
-- picks: số môn người mua tự chọn thêm trong các môn tốt nghiệp còn lại.
create table private.shop_items (
  code text primary key check (code ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'),
  position smallint not null,
  name text not null check (length(btrim(name)) between 2 and 80),
  kind text not null default 'grant' check (kind in ('grant', 'service', 'free')),
  subjects text[] not null default '{}',
  programs text[] not null default '{}',
  picks smallint not null default 0 check (picks between 0 and 5),
  price_month integer check (price_month between 1000 and 100000000),
  price_full integer check (price_full between 1000 and 100000000),
  full_until date,
  status text not null default 'selling' check (status in ('selling', 'hidden')),
  check (kind = 'grant' or (cardinality(subjects) = 0 and cardinality(programs) = 0 and picks = 0)),
  check (kind <> 'grant' or cardinality(subjects) + cardinality(programs) + picks > 0),
  check (kind <> 'free' or (price_month is null and price_full is null))
);

-- Một dòng duy nhất.
create table private.shop_settings (
  id boolean primary key default true check (id),
  is_on boolean not null default false,
  bank_bin text check (bank_bin ~ '^[0-9]{6}$'),
  bank_name text check (length(bank_name) between 2 and 60),
  account_number text check (account_number ~ '^[0-9A-Z]{4,19}$'),
  account_name text check (length(account_name) between 2 and 80),
  receiver_changed_at timestamptz,
  info jsonb not null default '{}',
  info_changed_at timestamptz,
  is_business_confirmed boolean not null default false,
  is_privacy_confirmed boolean not null default false
);
insert into private.shop_settings default values;

-- Lần gần nhất nhận một thông báo đúng chữ ký, riêng khóa thật và khóa thử.
create table private.payment_pings (mode text primary key check (mode in ('live', 'test')), first_at timestamptz not null default now(), last_at timestamptz not null default now());

-- Đơn ----------------------------------------------------------------------------------
create table private.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^TBKH[A-HJ-NP-Z2-9]{10}$'),
  share_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  buyer uuid references public.profiles (user_id) on delete set null,
  is_test boolean not null default false,
  selection text not null,
  total integer not null check (total > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'refunded')),
  received integer check (received >= 0),
  needs_contact boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  cancelled_at timestamptz,
  paid_at timestamptz,
  refunded_at timestamptz,
  check ((status = 'pending') = (paid_at is null))
);
create index on private.orders (buyer, created_at desc);
create index on private.orders (status, created_at desc);

create table private.order_items (
  order_id uuid not null references private.orders (id) on delete cascade,
  position smallint not null,
  item text not null,
  name text not null,
  kind text not null check (kind in ('grant', 'service')),
  term text not null check (term in ('month', 'full')),
  price integer not null check (price > 0),
  subjects text[] not null,
  until timestamptz,
  primary key (order_id, position),
  check ((term = 'full') = (until is not null))
);

-- Quyền đã mở cho từng đơn. rule_id trống: người mua đã có quyền dài hơn nên không thêm dòng nào. until trống: vô hạn.
create table private.order_grants (
  order_id uuid not null references private.orders (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  rule_id uuid references public.access_rules (id) on delete set null,
  old_until timestamptz,
  had_access boolean not null,
  until timestamptz,
  primary key (order_id, subject_id)
);
create index on private.order_grants (subject_id);
create index on private.order_grants (rule_id);

-- Giao dịch: không lưu số dư, tên, số tài khoản người chuyển, nội dung chuyển khoản. Giao dịch không có tiền tố TBKH chỉ lưu mã.
create table private.payments (
  mode text not null check (mode in ('live', 'test')),
  id bigint not null,
  status text not null check (status in ('other', 'done', 'review')),
  reason text check (reason in ('unknown_code', 'short', 'over', 'too_late', 'already_paid', 'term_over', 'no_account')),
  amount integer,
  code text,
  reference text,
  paid_at timestamptz,
  order_id uuid references private.orders (id) on delete set null,
  received_at timestamptz not null default now(),
  primary key (mode, id)
);
create index on private.payments (order_id);
create index on private.payments (received_at) where status = 'review';

-- Nhật ký việc quản trị làm với tiền và giá. Chỉ thêm.
create table private.shop_events (
  id bigint generated always as identity primary key,
  actor uuid references public.profiles (user_id) on delete set null,
  action text not null,
  order_id uuid references private.orders (id) on delete cascade,
  detail text not null default '',
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index on private.shop_events (actor);
create index on private.shop_events (order_id);

do $$
declare name text;
begin
  foreach name in array array['shop_items', 'shop_settings', 'payment_pings', 'orders', 'order_items', 'order_grants', 'payments', 'shop_events'] loop
    execute format('alter table private.%I enable row level security', name);
    execute format('revoke all on private.%I from public, anon, authenticated', name);
  end loop;
end $$;

insert into private.shop_items (code, position, name, kind, subjects, programs, picks, price_month, price_full, full_until) values
  ('TOAN', 1, 'Toán', 'grant', '{toan}', '{}', 0, 199000, 299000, '2027-06-30'),
  ('LY', 2, 'Vật lý', 'grant', '{vat-ly}', '{}', 0, 99000, 199000, '2027-06-30'),
  ('HOA', 3, 'Hóa học', 'grant', '{hoa-hoc}', '{}', 0, 99000, 199000, '2027-06-30'),
  ('SINH', 4, 'Sinh học', 'grant', '{sinh-hoc}', '{}', 0, 99000, 199000, '2027-06-30'),
  ('SU', 5, 'Lịch sử', 'grant', '{lich-su}', '{}', 0, 99000, 199000, '2027-06-30'),
  ('DIA', 6, 'Địa lý', 'grant', '{dia-ly}', '{}', 0, 99000, 199000, '2027-06-30'),
  ('ANH', 7, 'Tiếng Anh', 'grant', '{tieng-anh}', '{}', 0, 99000, 199000, '2027-06-30'),
  ('GDKTPL', 8, 'Giáo dục kinh tế và pháp luật', 'grant', '{gdktpl}', '{}', 0, 99000, 199000, '2027-06-30'),
  ('TIN', 9, 'Tin học', 'grant', '{tin-hoc}', '{}', 0, 99000, 199000, '2027-06-30'),
  ('CN', 10, 'Công nghệ', 'grant', '{cong-nghe}', '{}', 0, 99000, 199000, '2027-06-30'),
  ('TSA', 11, 'TSA, cả 3 phần', 'grant', '{}', '{tsa}', 0, 199000, 299000, '2027-06-30'),
  ('COMBO3', 12, 'Toán + 2 môn tự chọn', 'grant', '{toan}', '{}', 2, 149000, 249000, '2027-06-30'),
  ('ALL10', 13, 'Cả 10 môn', 'grant', '{toan,vat-ly,hoa-hoc,sinh-hoc,lich-su,dia-ly,tieng-anh,gdktpl,tin-hoc,cong-nghe}', '{}', 0, 499000, 799000, '2027-06-30'),
  ('TOAN-TSA', 14, 'Toán + TSA', 'grant', '{toan}', '{tsa}', 0, 199000, 299000, '2027-06-30'),
  ('ALL', 15, 'Cả 10 môn + TSA', 'grant', '{toan,vat-ly,hoa-hoc,sinh-hoc,lich-su,dia-ly,tieng-anh,gdktpl,tin-hoc,cong-nghe}', '{tsa}', 0, 499000, 799000, '2027-06-30'),
  ('NHOM', 16, 'Nhóm kèm', 'service', '{}', '{}', 0, 199000, 299000, '2027-06-30'),
  ('THITHU', 17, 'Thi thử có thầy chữa', 'free', '{}', '{}', 0, null, null, null);

-- Hàm dùng chung -----------------------------------------------------------------------
-- Hết ngày ghi trong bảng, theo giờ Việt Nam.
create function private.end_of_day(p_day date) returns timestamptz
language sql immutable set search_path = '' as $$
  select (p_day + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh'
$$;

-- Mã các môn một mục mở ra, gồm cả phần thi của kỳ thi riêng, chưa kể môn tự chọn.
create function private.item_subjects(i private.shop_items) returns text[]
language sql stable set search_path = '' as $$
  select i.subjects || coalesce((select array_agg(s.code order by s.position) from public.subjects s join public.programs p on p.id = s.program_id where p.code = any (i.programs) and s.status <> 'hidden'), '{}')
$$;

-- Môn tốt nghiệp được chọn thêm.
create function private.item_choices(i private.shop_items) returns text[]
language sql stable set search_path = '' as $$
  select case when i.picks = 0 then '{}' else coalesce((select array_agg(s.code order by s.position) from public.subjects s where s.program_id is null and s.status <> 'hidden' and s.code <> all (i.subjects)), '{}') end
$$;

-- Mục bán được lúc này. Kỳ thi riêng chưa mở thì mọi mục có kỳ thi đó tự ẩn.
create function private.item_on_sale(i private.shop_items) returns boolean
language sql stable set search_path = '' as $$
  select i.status = 'selling'
    and (i.kind = 'free' or i.price_month is not null or (i.price_full is not null and private.end_of_day(i.full_until) > now()))
    and (select count(*) from public.subjects s where s.code = any (i.subjects) and s.status <> 'hidden' and s.program_id is null) = cardinality(i.subjects)
    and (select count(*) from public.programs p where p.code = any (i.programs) and p.status = 'active' and exists (select 1 from public.subjects s where s.program_id = p.id and s.status <> 'hidden')) = cardinality(i.programs)
    and cardinality(private.item_choices(i)) >= i.picks
$$;

-- Hạn xa nhất đang có với cả môn, từ mã học, lớp hoặc đơn trước. Trống: chưa có; infinity: vô hạn.
create function private.subject_until(p_user uuid, p_subject uuid) returns timestamptz
language sql stable set search_path = '' as $$
  select max(coalesce(r.expires_at, 'infinity')) from private.user_rules(p_user) r where r.subject_id = p_subject
$$;

-- Hạn sau khi mua. Một tháng nối tiếp hạn cũ; trọn khóa lấy ngày xa hơn. Không bao giờ ngắn hơn hạn đang có.
create function private.next_until(p_current timestamptz, p_term text, p_until timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select case when p_current = 'infinity' then p_current when p_term = 'month' then greatest(p_current, now()) + interval '30 days' else greatest(p_current, p_until) end
$$;

-- 32 chữ và số, bỏ O, 0, I, 1. Lấy các byte ngẫu nhiên của uuid, bỏ byte 6 và 8 có bit cố định.
create function private.new_order_code() returns text
language sql volatile set search_path = '' as $$
  select 'TBKH' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(b.bytes, n) & 31) + 1, 1), '' order by n)
    from (select decode(replace(gen_random_uuid()::text, '-', ''), 'hex') as bytes) b, unnest(array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) n
$$;

create function private.shop_log(p_action text, p_order uuid, p_detail text, p_reason text) returns void
language sql set search_path = '' as $$
  insert into private.shop_events (actor, action, order_id, detail, reason) values (auth.uid(), p_action, p_order, coalesce(p_detail, ''), coalesce(btrim(p_reason), ''))
$$;

-- Điều kiện để bật. Trình duyệt chỉ hiện lại danh sách này.
create function private.shop_checks() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'items', exists (select 1 from private.shop_items i where i.kind <> 'free' and private.item_on_sale(i)),
    'receiver', num_nulls(s.bank_bin, s.bank_name, s.account_number, s.account_name) = 0,
    'webhook', exists (select 1 from private.payment_pings where mode = 'live'),
    'info', not exists (select 1 from unnest(array['seller', 'contact', 'terms', 'refund']) k where coalesce(btrim(s.info ->> k), '') = ''),
    'business', s.is_business_confirmed,
    'privacy', s.is_privacy_confirmed) from private.shop_settings s
$$;

-- Trạng thái hiện cho người mua.
create function private.order_state(o private.orders) returns text
language sql stable set search_path = '' as $$
  select case when o.status <> 'pending' then o.status when o.cancelled_at is not null then 'cancelled' when o.expires_at <= now() then 'expired' else 'pending' end
$$;

create function private.order_receiver() returns jsonb
language sql stable set search_path = '' as $$
  select case when s.account_number is null then null else jsonb_build_object('bin', s.bank_bin, 'bank', s.bank_name, 'account', s.account_number, 'name', s.account_name) end from private.shop_settings s
$$;

create function private.order_view(o private.orders) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', o.code, 'state', private.order_state(o), 'total', o.total, 'is_test', o.is_test, 'needs_contact', o.needs_contact, 'created_at', o.created_at, 'expires_at', o.expires_at, 'paid_at', o.paid_at,
    'is_checking', o.status = 'pending' and exists (select 1 from private.payments p where p.order_id = o.id and p.status = 'review'),
    'share', case when private.order_state(o) = 'pending' then o.share_token end,
    'receiver', case when private.order_state(o) = 'pending' then private.order_receiver() end,
    'items', (select jsonb_agg(jsonb_build_object('item', i.item, 'name', i.name, 'kind', i.kind, 'term', i.term, 'price', i.price, 'subjects', i.subjects, 'until', i.until) order by i.position) from private.order_items i where i.order_id = o.id),
    'grants', (select coalesce(jsonb_agg(jsonb_build_object('subject', s.code, 'until', g.until, 'is_longer', g.rule_id is null) order by s.position), '[]') from private.order_grants g join public.subjects s on s.id = g.subject_id where g.order_id = o.id))
$$;

-- Mở quyền cho một đơn đang bị khóa dòng (for update). Trả về lý do khi không mở được, trống khi đã mở.
create function private.open_order(p_order uuid, p_received integer) returns text
language plpgsql set search_path = '' as $$
declare o private.orders; item private.order_items; subject public.subjects; has timestamptz; next timestamptz; rule uuid;
begin
  select * into o from private.orders where id = p_order;
  if o.status <> 'pending' then return 'already_paid'; end if;
  if o.buyer is null then return 'no_account'; end if;
  if exists (select 1 from private.order_items i where i.order_id = o.id and i.kind = 'grant' and i.until <= now()) then return 'term_over'; end if;
  -- Hai đơn khác nhau của cùng một người được trả cùng lúc: nối hạn lần lượt.
  perform pg_advisory_xact_lock(hashtext('shop:' || o.buyer));
  for item in select * from private.order_items i where i.order_id = o.id order by i.position loop
    for subject in select * from public.subjects s where s.code = any (item.subjects) order by s.position loop
      has := private.subject_until(o.buyer, subject.id);
      next := private.next_until(has, item.term, item.until);
      rule := null;
      if has is null or next > has then
        insert into public.access_rules (student_id, subject_id, expires_at) values (o.buyer, subject.id, next) returning id into rule;
      end if;
      insert into private.order_grants (order_id, subject_id, rule_id, old_until, had_access, until) values (o.id, subject.id, rule, nullif(has, 'infinity'), has is not null, nullif(next, 'infinity'));
    end loop;
  end loop;
  update private.orders set status = 'paid', paid_at = now(), received = p_received,
    needs_contact = exists (select 1 from private.order_items i where i.order_id = o.id and i.kind = 'service') where id = o.id;
  return null;
end $$;

-- Hàm DUY NHẤT mà Edge Function nhận webhook được gọi, qua kết nối database riêng. Không cấp cho trình duyệt.
-- p_codes: các mã đơn tìm thấy trong nội dung. p_has_prefix: nội dung có tiền tố TBKH.
create function private.payment_receive(p_mode text, p_id bigint, p_is_in boolean, p_accounts jsonb, p_amount bigint, p_codes jsonb, p_has_prefix boolean, p_paid_at timestamptz, p_reference text) returns text
language plpgsql security definer set search_path = '' as $$
declare o private.orders; is_new boolean; paid timestamptz := least(coalesce(p_paid_at, now()), now()); problem text;
begin
  if p_mode is null or p_mode not in ('live', 'test') or p_id is null or p_is_in is null then raise exception 'Giao dịch thiếu dữ liệu'; end if;
  insert into private.payment_pings as g (mode) values (p_mode) on conflict (mode) do update set last_at = now() where g.last_at < now() - interval '1 minute';
  -- Tài khoản của môi trường thử là tài khoản giả nên không đối chiếu.
  if not p_is_in or (p_mode = 'live' and not exists (select 1 from private.shop_settings s where p_accounts ? s.account_number)) then return 'ignored'; end if;

  insert into private.payments (mode, id, status) values (p_mode, p_id, 'other') on conflict do nothing returning true into is_new;
  if is_new is null then return 'duplicate'; end if;
  if not p_has_prefix then
    delete from private.payments where status = 'other' and received_at < now() - interval '90 days';
    return 'other';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 2000000000 then raise exception 'Số tiền không hợp lệ'; end if;

  select * into o from private.orders x where p_codes ? x.code and x.is_test = (p_mode = 'test') order by (x.status = 'pending') desc, x.created_at limit 1 for update;
  if o.id is null then problem := 'unknown_code';
  elsif o.status <> 'pending' then problem := 'already_paid';
  elsif p_amount < o.total then problem := 'short';
  elsif paid >= o.expires_at + interval '7 days' then problem := 'too_late';
  else
    problem := private.open_order(o.id, p_amount::integer);
    if problem is null and p_amount > o.total then problem := 'over'; end if;
  end if;
  update private.payments set status = case when problem is null then 'done' else 'review' end, reason = problem, amount = p_amount, code = coalesce(o.code, p_codes ->> 0), reference = left(p_reference, 60), paid_at = paid, order_id = o.id
    where mode = p_mode and id = p_id;
  return coalesce(problem, 'opened');
end $$;

-- Khách và học sinh --------------------------------------------------------------------
-- p_preview: quản trị xem trước khi chức năng đang tắt. mine: hạn của từng môn người xem đang có.
create function public.shop_catalog(p_preview boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.current_user_id(); is_on boolean := (select s.is_on from private.shop_settings s);
begin
  if not is_on and not (coalesce(p_preview, false) and app.is_admin()) then return jsonb_build_object('is_on', false); end if;
  return jsonb_build_object('is_on', is_on, 'now', now(),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('code', i.code, 'name', i.name, 'kind', i.kind, 'subjects', private.item_subjects(i), 'programs', i.programs, 'picks', i.picks, 'choices', private.item_choices(i),
        'price_month', i.price_month, 'price_full', case when private.end_of_day(i.full_until) > now() then i.price_full end, 'full_until', i.full_until) order by i.position), '[]') from private.shop_items i where private.item_on_sale(i)),
    'mine', case when me is null then '{}'::jsonb else (select coalesce(jsonb_object_agg(s.code, jsonb_build_object('until', nullif(u.until, 'infinity'))), '{}') from public.subjects s cross join lateral (select private.subject_until(me, s.id) as until) u where u.until is not null) end);
end $$;

create function public.shop_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when s.is_on or app.is_admin() then s.info || jsonb_build_object('is_on', s.is_on, 'changed_at', s.info_changed_at) else jsonb_build_object('is_on', false) end from private.shop_settings s
$$;

-- p_items: [{ item, term, picks }]. Giá, thời hạn, quyền lấy từ database; trình duyệt gửi gì thêm cũng bị bỏ qua.
create function public.order_create(p_items jsonb, p_test boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); test boolean := coalesce(p_test, false); line jsonb; i private.shop_items; picked text[]; codes text[]; seen text[] := '{}'; used text[] := '{}'; lines jsonb := '[]'; price integer; term text; sum_total bigint := 0; key text; o private.orders; stop_at timestamptz; code text;
begin
  if test then perform app.require_admin();
  elsif not (select s.is_on from private.shop_settings s) then perform app.fail(409, 'Chức năng mua trên web đang tạm tắt. Bạn nhắn thầy để đăng ký nhé'); end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 12 then perform app.fail(400, 'Bạn chọn ít nhất một gói'); end if;
  for line in select * from jsonb_array_elements(p_items) loop
    i := null;
    select * into i from private.shop_items x where x.code = line ->> 'item';
    if i.code is null or i.kind = 'free' or not private.item_on_sale(i) then perform app.fail(409, 'Gói này hiện không bán. Bạn tải lại trang để xem gói đang có'); end if;
    term := line ->> 'term';
    if term is null or term not in ('month', 'full') then perform app.fail(400, 'Bạn chọn thời hạn cho từng gói'); end if;
    price := case term when 'month' then i.price_month else i.price_full end;
    stop_at := case term when 'full' then private.end_of_day(i.full_until) end;
    if price is null or stop_at <= now() or (term = 'full' and stop_at is null) then perform app.fail(409, format('%s không bán theo thời hạn này', i.name)); end if;
    if i.code = any (seen) then perform app.fail(409, format('%s bị chọn hai lần', i.name)); end if;
    seen := seen || i.code;
    picked := '{}';
    if jsonb_typeof(line -> 'picks') = 'array' then select coalesce(array_agg(value order by value), '{}') into picked from jsonb_array_elements_text(line -> 'picks'); end if;
    if cardinality(picked) <> i.picks or (select count(distinct x) from unnest(picked) x) <> i.picks or not picked <@ private.item_choices(i) then
      perform app.fail(400, case when i.picks = 0 then format('%s không có môn tự chọn', i.name) else format('%s: bạn chọn đúng %s môn khác nhau', i.name, i.picks) end);
    end if;
    codes := private.item_subjects(i) || picked;
    if codes && used then perform app.fail(409, format('%s có môn trùng với gói khác bạn đã chọn', i.name)); end if;
    used := used || codes;
    if i.kind = 'grant' and not exists (select 1 from public.subjects s cross join lateral (select private.subject_until(me, s.id) as has) h where s.code = any (codes) and (h.has is null or private.next_until(h.has, term, stop_at) > h.has)) then
      perform app.fail(409, format('Bạn đã có quyền học %s dài hơn gói này, không cần mua thêm', i.name));
    end if;
    sum_total := sum_total + price;
    lines := lines || jsonb_build_object('item', i.code, 'name', i.name, 'kind', i.kind, 'term', term, 'price', price, 'subjects', codes, 'until', stop_at);
  end loop;
  select encode(sha256(convert_to(string_agg(x.value::text, '|' order by x.value ->> 'item') || test::text, 'UTF8')), 'hex') into key from jsonb_array_elements(lines) x;

  perform pg_advisory_xact_lock(hashtext('shop-don:' || me));
  select * into o from private.orders x where x.buyer = me and x.selection = key and x.is_test = test and private.order_state(x) = 'pending' order by x.created_at desc limit 1;
  if o.id is not null then return o.code; end if;
  if (select count(*) from private.orders x where x.buyer = me and private.order_state(x) = 'pending') >= 3 then perform app.fail(409, 'Bạn đang có 3 đơn chờ chuyển khoản. Bạn trả hoặc hủy một đơn trước nhé'); end if;
  if (select count(*) from private.orders x where x.buyer = me and x.created_at > now() - interval '1 day') >= 20 then perform app.fail(429, 'Hôm nay bạn đã tạo quá nhiều đơn. Bạn nhắn thầy để được giúp nhé'); end if;
  -- Đơn không trả quá 90 ngày thì bỏ, trừ đơn có giao dịch.
  delete from private.orders x where x.status = 'pending' and x.created_at < now() - interval '90 days' and not exists (select 1 from private.payments p where p.order_id = x.id);
  loop
    code := private.new_order_code();
    insert into private.orders (code, buyer, is_test, selection, total) values (code, me, test, key, sum_total) on conflict do nothing returning * into o;
    exit when o.id is not null;
  end loop;
  insert into private.order_items (order_id, position, item, name, kind, term, price, subjects, until)
    select o.id, n, x ->> 'item', x ->> 'name', x ->> 'kind', x ->> 'term', (x ->> 'price')::integer, array(select jsonb_array_elements_text(x -> 'subjects')), (x ->> 'until')::timestamptz from jsonb_array_elements(lines) with ordinality l(x, n);
  return o.code;
end $$;

create function public.order_get(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); o private.orders;
begin
  select * into o from private.orders x where x.code = upper(btrim(p_code)) and x.buyer = me;
  if o.id is null then perform app.fail(404, 'Không tìm thấy đơn này trong tài khoản của bạn'); end if;
  return private.order_view(o);
end $$;

create function public.order_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  return (select coalesce(jsonb_agg(private.order_view(o) order by o.created_at desc), '[]') from (select * from private.orders x where x.buyer = me order by x.created_at desc limit 50) o);
end $$;

-- Hủy chỉ là thôi chờ: tiền lỡ chuyển sau đó vẫn được xử lý như đơn quá hạn.
create function public.order_cancel(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  update private.orders x set cancelled_at = now(), expires_at = now() where x.code = p_code and x.buyer = me and private.order_state(x) = 'pending';
  if not found then perform app.fail(409, 'Đơn này không còn chờ chuyển khoản'); end if;
end $$;

-- Link gửi bố mẹ: chỉ tên gói, số tiền, nơi nhận và trạng thái. Hết tác dụng khi đơn hết hạn.
create function public.order_share(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('state', case o.status when 'pending' then 'pending' else 'paid' end, 'code', o.code, 'total', o.total, 'expires_at', o.expires_at, 'is_test', o.is_test,
      'receiver', case when o.status = 'pending' then private.order_receiver() end,
      'items', (select jsonb_agg(jsonb_build_object('name', i.name, 'term', i.term, 'price', i.price, 'until', i.until) order by i.position) from private.order_items i where i.order_id = o.id))
    from private.orders o where o.share_token = p_token and o.expires_at > now() and o.status <> 'refunded'), jsonb_build_object('state', 'gone'))
$$;

-- Quản trị -------------------------------------------------------------------------------
create function public.admin_shop() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select jsonb_build_object('is_on', s.is_on, 'checks', private.shop_checks(), 'receiver', private.order_receiver(), 'receiver_changed_at', s.receiver_changed_at, 'info', s.info,
      'is_business_confirmed', s.is_business_confirmed, 'is_privacy_confirmed', s.is_privacy_confirmed,
      'pings', (select coalesce(jsonb_object_agg(g.mode, g.last_at), '{}') from private.payment_pings g),
      'items', (select jsonb_agg(to_jsonb(i) || jsonb_build_object('on_sale', private.item_on_sale(i), 'all_subjects', private.item_subjects(i), 'choices', private.item_choices(i)) order by i.position) from private.shop_items i),
      'events', (select coalesce(jsonb_agg(to_jsonb(e) order by e.id desc), '[]') from (select x.id, x.action, x.detail, x.reason, x.created_at, p.full_name as actor from private.shop_events x left join public.profiles p on p.user_id = x.actor where x.order_id is null order by x.id desc limit 20) e))
    from private.shop_settings s);
end $$;

-- p_change: name, price_month, price_full, full_until, status. Mã, loại và quyền mở ra không đổi được trên web.
create function public.admin_save_item(p_code text, p_change jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare old private.shop_items; new private.shop_items;
begin
  perform app.require_admin();
  select * into old from private.shop_items where code = p_code for update;
  if old.code is null then perform app.fail(404, 'Không tìm thấy gói này'); end if;
  if p_change is null or jsonb_typeof(p_change) <> 'object' or exists (select 1 from jsonb_object_keys(p_change) k where k not in ('name', 'price_month', 'price_full', 'full_until', 'status')) then perform app.fail(400, 'Nội dung sửa không hợp lệ'); end if;
  new := jsonb_populate_record(old, p_change);
  if new.kind = 'free' and num_nonnulls(new.price_month, new.price_full) > 0 then perform app.fail(400, 'Mục này miễn phí nên không có giá'); end if;
  if length(btrim(coalesce(new.name, ''))) not between 2 and 80 then perform app.fail(400, 'Tên gói cần từ 2 đến 80 ký tự'); end if;
  if new.price_month not between 1000 and 100000000 or new.price_full not between 1000 and 100000000 then perform app.fail(400, 'Giá cần từ 1.000 đến 100.000.000 đồng'); end if;
  if new.price_full is not null and new.full_until is null then perform app.fail(400, 'Giá trọn khóa cần có ngày hết hạn'); end if;
  if new.status is null or new.status not in ('selling', 'hidden') then perform app.fail(400, 'Trạng thái không hợp lệ'); end if;
  if new is not distinct from old then return; end if;
  update private.shop_items set name = btrim(new.name), price_month = new.price_month, price_full = new.price_full, full_until = new.full_until, status = new.status where code = p_code;
  perform private.shop_log('item', null, format('%s: 1 tháng %s, trọn khóa %s, đến %s, %s', p_code, coalesce(new.price_month::text, 'trống'), coalesce(new.price_full::text, 'trống'), coalesce(new.full_until::text, 'trống'), case new.status when 'selling' then 'đang bán' else 'ẩn' end), '');
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format then perform app.fail(400, 'Giá hoặc ngày không hợp lệ');
end $$;

-- app.require_admin đã đòi phiên xác thực hai lớp. Nhật ký chỉ ghi 4 số cuối.
create function public.admin_save_receiver(p_bin text, p_bank text, p_account text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare account text := upper(regexp_replace(coalesce(p_account, ''), '[\s.-]', '', 'g'));
begin
  perform app.require_admin();
  if coalesce(p_bin, '') !~ '^[0-9]{6}$' or length(btrim(coalesce(p_bank, ''))) not between 2 and 60 then perform app.fail(400, 'Bạn chọn ngân hàng nhận tiền'); end if;
  if account !~ '^[0-9A-Z]{4,19}$' then perform app.fail(400, 'Số tài khoản gồm 4 đến 19 chữ số hoặc chữ cái'); end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80 then perform app.fail(400, 'Bạn ghi tên chủ tài khoản'); end if;
  update private.shop_settings set bank_bin = p_bin, bank_name = btrim(p_bank), account_number = account, account_name = upper(btrim(p_name)), receiver_changed_at = now()
    where (bank_bin, account_number, account_name) is distinct from (p_bin, account, upper(btrim(p_name)));
  if found then perform private.shop_log('receiver', null, format('%s, tài khoản đuôi %s', btrim(p_bank), right(account, 4)), ''); end if;
end $$;

-- p_info: seller, address, tax, contact, terms, refund. Đang bật mà làm trống phần bắt buộc thì không lưu.
create function public.admin_save_shop_info(p_info jsonb, p_business boolean, p_privacy boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if p_info is null or jsonb_typeof(p_info) <> 'object' or exists (select 1 from jsonb_each(p_info) e where e.key not in ('seller', 'address', 'tax', 'contact', 'terms', 'refund') or jsonb_typeof(e.value) <> 'string' or length(e.value #>> '{}') > 8000) then perform app.fail(400, 'Nội dung không hợp lệ hoặc dài quá 8.000 ký tự'); end if;
  update private.shop_settings set info = p_info, info_changed_at = now(), is_business_confirmed = coalesce(p_business, false), is_privacy_confirmed = coalesce(p_privacy, false);
  if (select s.is_on from private.shop_settings s) and exists (select 1 from jsonb_each_text(private.shop_checks()) c where c.value <> 'true') then perform app.fail(409, 'Chức năng mua đang bật nên không bỏ trống được phần này. Bạn tắt trước rồi sửa'); end if;
  perform private.shop_log('info', null, case when p_business then 'Đã xác nhận thủ tục kinh doanh' else 'Chưa xác nhận thủ tục kinh doanh' end, '');
end $$;

create function public.admin_set_shop(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if p_on is null then perform app.fail(400, 'Thiếu trạng thái'); end if;
  if p_on and exists (select 1 from jsonb_each_text(private.shop_checks()) c where c.value <> 'true') then perform app.fail(409, 'Chưa đủ điều kiện để bật. Bạn xem những mục còn thiếu trong danh sách'); end if;
  update private.shop_settings set is_on = p_on where is_on <> p_on;
  if found then perform private.shop_log('switch', null, case when p_on then 'Bật' else 'Tắt' end, ''); end if;
end $$;

create function private.admin_order_view(o private.orders) returns jsonb
language sql stable set search_path = '' as $$
  select private.order_view(o) - 'share' - 'receiver' || jsonb_build_object('id', o.id, 'buyer', p.full_name, 'email', to_jsonb(u) ->> 'email', 'received', o.received, 'refunded_at', o.refunded_at,
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('mode', y.mode, 'id', y.id, 'status', y.status, 'reason', y.reason, 'amount', y.amount, 'reference', y.reference, 'paid_at', y.paid_at) order by y.received_at), '[]') from private.payments y where y.order_id = o.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('action', e.action, 'detail', e.detail, 'reason', e.reason, 'created_at', e.created_at, 'actor', q.full_name) order by e.id), '[]') from private.shop_events e left join public.profiles q on q.user_id = e.actor where e.order_id = o.id))
    from (select 1) one left join public.profiles p on p.user_id = o.buyer left join auth.users u on u.id = o.buyer
$$;

-- p_view: review (giao dịch cần xem), contact, paid, pending, all.
create function public.admin_orders(p_view text default 'review', p_search text default null, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare word text := nullif(btrim(p_search), ''); page constant integer := 30;
begin
  perform app.require_admin();
  return jsonb_build_object('page', page,
    'counts', jsonb_build_object('review', (select count(*) from private.payments where status = 'review'), 'contact', (select count(*) from private.orders where needs_contact and status = 'paid'),
      'pending', (select count(*) from private.orders x where private.order_state(x) = 'pending'), 'paid', (select count(*) from private.orders where status = 'paid')),
    'payments', case when p_view = 'review' then (select coalesce(jsonb_agg(jsonb_build_object('mode', y.mode, 'id', y.id, 'reason', y.reason, 'amount', y.amount, 'code', y.code, 'reference', y.reference, 'paid_at', y.paid_at,
        'order', (select private.admin_order_view(o) from private.orders o where o.id = y.order_id)) order by y.received_at desc), '[]')
      from (select * from private.payments z where z.status = 'review' order by z.received_at desc limit page offset greatest(p_offset, 0)) y) end,
    'orders', case when p_view <> 'review' then (select coalesce(jsonb_agg(private.admin_order_view(o) order by o.created_at desc), '[]') from (select x.* from private.orders x
      where case p_view when 'contact' then x.needs_contact and x.status = 'paid' when 'paid' then x.status = 'paid' when 'pending' then private.order_state(x) = 'pending' else true end
        and (word is null or x.code like '%' || upper(word) || '%' or exists (select 1 from public.profiles p left join auth.users u on u.id = p.user_id where p.user_id = x.buyer and (app.fold(coalesce(p.full_name, '')) like '%' || app.fold(word) || '%' or lower(to_jsonb(u) ->> 'email') = lower(word))))
      order by x.created_at desc limit page offset greatest(p_offset, 0)) o) end);
end $$;

create function private.need_reason(p_reason text) returns void
language plpgsql set search_path = '' as $$
begin
  if length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then perform app.fail(400, 'Bạn ghi lý do, từ 3 đến 300 ký tự'); end if;
end $$;

create function private.open_problem(p_problem text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_problem is null then return; end if;
  perform app.fail(409, case p_problem when 'already_paid' then 'Đơn này đã trả hoặc đã hoàn tiền' when 'no_account' then 'Tài khoản người mua không còn' when 'term_over' then 'Ngày hết hạn trọn khóa của đơn đã qua' else 'Không mở được đơn này' end);
end $$;

-- Ghép tay một giao dịch cần xem vào đơn. Đơn chưa trả thì mở; đơn đã trả thì chỉ ghi lại.
create function public.admin_attach_payment(p_mode text, p_payment bigint, p_order text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare y private.payments; o private.orders;
begin
  perform app.require_admin();
  perform private.need_reason(p_reason);
  -- Khóa đơn trước, giao dịch sau: cùng thứ tự với lúc nhận webhook.
  select * into o from private.orders x where x.code = upper(btrim(p_order)) and x.is_test = (p_mode = 'test') for update;
  if o.id is null then perform app.fail(404, 'Không có đơn mang mã này'); end if;
  select * into y from private.payments x where x.mode = p_mode and x.id = p_payment and x.status = 'review' for update;
  if y.id is null then perform app.fail(409, 'Giao dịch này đã được xử lý'); end if;
  if y.reason = 'over' then perform app.fail(409, 'Giao dịch này đã mở đơn của nó rồi'); end if;
  perform private.open_problem(private.open_order(o.id, y.amount));
  update private.payments set status = 'done', order_id = o.id where mode = p_mode and id = p_payment;
  perform private.shop_log('attach', o.id, format('Ghép giao dịch %s, %s đồng', p_payment, y.amount), p_reason);
end $$;

create function public.admin_close_payment(p_mode text, p_payment bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare y private.payments;
begin
  perform app.require_admin();
  perform private.need_reason(p_reason);
  update private.payments x set status = 'done' where x.mode = p_mode and x.id = p_payment and x.status = 'review' returning * into y;
  if y.id is null then perform app.fail(409, 'Giao dịch này đã được xử lý'); end if;
  perform private.shop_log('close', y.order_id, format('Đã xem giao dịch %s, %s đồng', p_payment, y.amount), p_reason);
end $$;

-- Mở tay khi nhận tiền cách khác. p_received: số tiền thật đã nhận, dùng cho doanh thu.
create function public.admin_open_order(p_order text, p_received integer, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare o private.orders;
begin
  perform app.require_admin();
  perform private.need_reason(p_reason);
  if p_received is null or p_received not between 0 and 2000000000 then perform app.fail(400, 'Bạn ghi số tiền đã nhận, chưa nhận thì ghi 0'); end if;
  select * into o from private.orders x where x.code = upper(btrim(p_order)) for update;
  if o.id is null then perform app.fail(404, 'Không có đơn mang mã này'); end if;
  perform private.open_problem(private.open_order(o.id, p_received));
  perform private.shop_log('open', o.id, format('Mở tay, đã nhận %s đồng', p_received), p_reason);
end $$;

-- Web không chuyển tiền: thầy hoàn ở ngân hàng rồi mới bấm. p_revoke: thu đúng những dòng quyền đơn này đã thêm, không đụng quyền khác.
create function public.admin_refund_order(p_order text, p_revoke boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare o private.orders; removed integer := 0;
begin
  perform app.require_admin();
  perform private.need_reason(p_reason);
  select * into o from private.orders x where x.code = upper(btrim(p_order)) for update;
  if o.id is null then perform app.fail(404, 'Không có đơn mang mã này'); end if;
  if o.status <> 'paid' then perform app.fail(409, 'Chỉ đánh dấu hoàn tiền cho đơn đã trả'); end if;
  if p_revoke is null then perform app.fail(400, 'Bạn chọn có thu quyền học hay không'); end if;
  if p_revoke then
    delete from public.access_rules r using private.order_grants g where g.order_id = o.id and r.id = g.rule_id;
    get diagnostics removed = row_count;
  end if;
  update private.orders set status = 'refunded', refunded_at = now(), needs_contact = false where id = o.id;
  perform private.shop_log('refund', o.id, case when p_revoke then format('Đã hoàn tiền, thu %s quyền', removed) else 'Đã hoàn tiền, giữ quyền học' end, p_reason);
end $$;

create function public.admin_contacted_order(p_order text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare found_id uuid;
begin
  perform app.require_admin();
  perform private.need_reason(p_reason);
  update private.orders x set needs_contact = false where x.code = upper(btrim(p_order)) and x.needs_contact returning x.id into found_id;
  if found_id is null then perform app.fail(409, 'Đơn này không còn cần liên hệ'); end if;
  perform private.shop_log('contact', found_id, 'Đã liên hệ', p_reason);
end $$;

-- Không tính đơn thử. Tháng theo giờ Việt Nam.
create function public.admin_revenue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with sold as (select o.*, (o.paid_at at time zone 'Asia/Ho_Chi_Minh') as day from private.orders o where not o.is_test and o.status <> 'pending')
    select jsonb_build_object(
      'months', (select coalesce(jsonb_agg(m order by m.month desc), '[]') from (select to_char(s.day, 'YYYY-MM') as month, count(*) filter (where s.status = 'paid') as orders, coalesce(sum(s.received) filter (where s.status = 'paid'), 0) as amount, coalesce(sum(s.received) filter (where s.status = 'refunded'), 0) as refunded from sold s group by 1) m),
      'rows', (select coalesce(jsonb_agg(jsonb_build_object('day', to_char(s.day, 'YYYY-MM-DD'), 'code', s.code, 'items', (select string_agg(i.name || case i.term when 'month' then ', 1 tháng' else ', trọn khóa' end, '; ' order by i.position) from private.order_items i where i.order_id = s.id), 'amount', s.received, 'state', s.status) order by s.paid_at), '[]') from sold s)));
end $$;

-- Cho "Việc cần xử lý". silent: có đơn chờ mà 48 giờ không nhận được thông báo thật nào.
create function public.admin_shop_attention() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return jsonb_build_object('review', (select count(*) from private.payments where status = 'review'), 'contact', (select count(*) from private.orders where needs_contact and status = 'paid' and not is_test),
    'silent', exists (select 1 from private.orders x where not x.is_test and private.order_state(x) = 'pending') and not exists (select 1 from private.payment_pings where mode = 'live' and last_at > now() - interval '48 hours'),
    'receiver_changed_at', (select s.receiver_changed_at from private.shop_settings s where s.receiver_changed_at > now() - interval '7 days'));
end $$;

-- Quyền gọi ------------------------------------------------------------------------------
do $$
declare fn record;
begin
  for fn in select p.oid::regprocedure as name, n.nspname as schema, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname in ('end_of_day', 'item_subjects', 'item_choices', 'item_on_sale', 'subject_until', 'next_until', 'new_order_code', 'shop_log', 'shop_checks', 'order_state', 'order_receiver', 'order_view', 'open_order', 'payment_receive', 'admin_order_view', 'need_reason', 'open_problem'))
      or (n.nspname = 'public' and p.proname in ('shop_catalog', 'shop_info', 'order_create', 'order_get', 'order_list', 'order_cancel', 'order_share', 'admin_shop', 'admin_save_item', 'admin_save_receiver', 'admin_save_shop_info', 'admin_set_shop', 'admin_orders', 'admin_attach_payment', 'admin_close_payment', 'admin_open_order', 'admin_refund_order', 'admin_contacted_order', 'admin_revenue', 'admin_shop_attention')) loop
    execute format('revoke all on function %s from public, anon, authenticated', fn.name);
    if fn.schema = 'public' then execute format('grant execute on function %s to authenticated', fn.name); end if;
    if fn.proname in ('shop_catalog', 'shop_info', 'order_share') then execute format('grant execute on function %s to anon', fn.name); end if;
  end loop;
end $$;
