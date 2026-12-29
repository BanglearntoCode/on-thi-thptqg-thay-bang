-- Tin tuyển sinh trên trang chủ: quản trị viên soạn và đăng, ai cũng đọc được tin đã đăng.
-- Nội dung là chữ thuần do thầy viết lại, kèm liên kết nguồn https. Không tự lấy tin từ nơi khác.

create table private.news (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 5 and 160),
  summary text not null check (length(summary) between 20 and 1200),
  impact text not null check (length(impact) between 5 and 400),
  kind text not null check (kind in ('rules', 'admission', 'schedule', 'format')),
  certainty text not null check (certainty in ('official', 'draft', 'press')),
  source_name text not null check (length(source_name) between 2 and 160),
  source_url text not null check (source_url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]+)?(/[^[:space:]<>"]*)?$' and length(source_url) <= 1000),
  published_on date not null,
  checked_on date not null,
  show_until date,
  status text not null default 'draft' check (status in ('draft', 'published', 'withdrawn')),
  pinned boolean not null default false,
  replaced_by uuid references private.news (id),
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not pinned or status = 'published'),
  check (replaced_by <> id)
);
comment on column private.news.published_on is 'Ngày nguồn công bố, không phải ngày đăng lên website';
comment on column private.news.show_until is 'Qua ngày này thì tin tự vào mục Tin cũ. Để trống là không hết hạn';
create index on private.news (replaced_by);
alter table private.news enable row level security;
revoke all on private.news from public, anon, authenticated;

create function private.today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Ho_Chi_Minh')::date $$;

create function private.news_payload(n private.news) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'title', n.title, 'summary', n.summary, 'impact', n.impact, 'kind', n.kind, 'certainty', n.certainty, 'source_name', n.source_name, 'source_url', n.source_url,
    'published_on', n.published_on, 'checked_on', n.checked_on, 'show_until', n.show_until, 'pinned', n.pinned)
$$;

-- Khách gọi được. Chỉ trả tin đã đăng. p_old: tin quá hạn hoặc đã có tin thay thế.
create function public.news_list(p_kind text default null, p_old boolean default false, p_offset integer default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  with shown as (
    select n, r from private.news n left join private.news r on r.id = n.replaced_by and r.status = 'published'
      where n.status = 'published' and coalesce(r.id is not null or n.show_until < private.today(), false) = coalesce(p_old, false)
  ), page as (
    select s.n, s.r, row_number() over (order by (s.n).pinned desc, (s.n).published_on desc, (s.n).id) as place from shown s where p_kind is null or (s.n).kind = p_kind
      order by place offset greatest(coalesce(p_offset, 0), 0) limit 10
  )
  select jsonb_build_object('total', (select count(*) from shown s where p_kind is null or (s.n).kind = p_kind),
    'has_old', exists (select 1 from private.news n left join private.news r on r.id = n.replaced_by and r.status = 'published' where n.status = 'published' and (r.id is not null or n.show_until < private.today())),
    'items', coalesce((select jsonb_agg(private.news_payload(p.n) || jsonb_build_object('replaced_by', case when (p.r).id is not null then private.news_payload(p.r) end) order by p.place) from page p), '[]'))
$$;

create function public.admin_news() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return jsonb_build_object('today', private.today(), 'last_posted', (select max(n.posted_at) from private.news n where n.status = 'published'),
    'items', coalesce((select jsonb_agg(private.news_payload(n) || jsonb_build_object('status', n.status, 'replaced_by', n.replaced_by, 'updated_at', n.updated_at)
      order by array_position(array['draft', 'published', 'withdrawn'], n.status), n.pinned desc, n.published_on desc, n.id) from private.news n), '[]'));
end $$;

create function public.admin_save_news(p_id uuid, p_news jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); v private.news; saved uuid;
begin
  begin
    v := jsonb_populate_record(null::private.news, p_news - array['id', 'status', 'pinned', 'posted_at', 'created_at', 'updated_at']);
  exception when others then perform app.fail(400, 'Bạn xem lại ngày và các ô đã nhập'); end;
  v.title := btrim(v.title); v.summary := btrim(v.summary); v.impact := btrim(v.impact); v.source_name := btrim(v.source_name); v.source_url := btrim(v.source_url);
  if coalesce(v.source_url, '') !~ '^https://' then perform app.fail(400, 'Liên kết nguồn phải bắt đầu bằng https://'); end if;
  if v.published_on > private.today() or v.checked_on > private.today() then perform app.fail(400, 'Ngày công bố và ngày kiểm tra không được ở tương lai'); end if;
  if v.replaced_by is not null and exists (
    with recursive chain as (select v.replaced_by as id union select n.replaced_by from private.news n join chain c on c.id = n.id where n.replaced_by is not null)
    select 1 from chain c where c.id = p_id) then perform app.fail(400, 'Tin thay thế không được dẫn vòng về chính tin này'); end if;
  begin
    if p_id is null then
      insert into private.news (title, summary, impact, kind, certainty, source_name, source_url, published_on, checked_on, show_until, replaced_by)
        values (v.title, v.summary, v.impact, v.kind, v.certainty, v.source_name, v.source_url, v.published_on, v.checked_on, v.show_until, v.replaced_by) returning id into saved;
    else
      update private.news n set title = v.title, summary = v.summary, impact = v.impact, kind = v.kind, certainty = v.certainty, source_name = v.source_name, source_url = v.source_url,
        published_on = v.published_on, checked_on = v.checked_on, show_until = v.show_until, replaced_by = v.replaced_by, updated_at = now() where n.id = p_id returning n.id into saved;
      if saved is null then perform app.fail(404, 'Không tìm thấy tin này'); end if;
    end if;
  exception when check_violation or not_null_violation or foreign_key_violation then
    perform app.fail(400, 'Bạn điền đủ các ô: tiêu đề từ 5 chữ cái, tóm tắt từ 20 chữ cái, ảnh hưởng, loại tin, mức chắc chắn, tên và liên kết nguồn, hai ngày');
  end;
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'save_news', 'news', saved::text, jsonb_build_object('title', v.title, 'new', p_id is null));
  return saved;
end $$;

-- p_change: {"status"}, {"pinned"} hoặc {"checked": true}.
create function public.admin_set_news(p_id uuid, p_change jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); n private.news;
begin
  perform pg_advisory_xact_lock(hashtext('news'));
  select * into n from private.news x where x.id = p_id;
  if n.id is null then perform app.fail(404, 'Không tìm thấy tin này'); end if;
  if p_change ? 'status' then
    if p_change ->> 'status' is null or p_change ->> 'status' not in ('draft', 'published', 'withdrawn') then perform app.fail(400, 'Trạng thái không hợp lệ'); end if;
    n.posted_at := case when p_change ->> 'status' = 'published' and n.status <> 'published' then now() else n.posted_at end;
    n.status := p_change ->> 'status';
    if n.status <> 'published' then n.pinned := false; end if;
  end if;
  if p_change ? 'pinned' then
    n.pinned := coalesce((p_change ->> 'pinned')::boolean, false);
    if n.pinned and n.status <> 'published' then perform app.fail(409, 'Chỉ ghim được tin đã đăng'); end if;
    if n.pinned and (select count(*) from private.news x where x.pinned and x.id <> p_id) >= 2 then perform app.fail(409, 'Đã có 2 tin được ghim. Bạn bỏ ghim một tin trước nhé'); end if;
  end if;
  if p_change ->> 'checked' = 'true' then n.checked_on := private.today(); end if;
  update private.news x set status = n.status, posted_at = n.posted_at, pinned = n.pinned, checked_on = n.checked_on, updated_at = now() where x.id = p_id;
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'set_news', 'news', p_id::text, p_change);
end $$;

revoke all on function private.today(), private.news_payload(private.news), public.news_list(text, boolean, integer), public.admin_news(), public.admin_save_news(uuid, jsonb), public.admin_set_news(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.news_list(text, boolean, integer) to anon, authenticated;
grant execute on function public.admin_news(), public.admin_save_news(uuid, jsonb), public.admin_set_news(uuid, jsonb) to authenticated;
