-- Nền tảng: schema, quyền mặc định, hàm dùng chung.
-- Nguyên tắc: không ai có quyền gì cho tới khi migration cấp rõ ràng.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create schema private;
create schema app;

comment on schema private is 'Ngân hàng câu hỏi, đáp án, nguồn, import. Không mở qua API.';
comment on schema app is 'Hàm kiểm tra quyền và trigger. Không mở qua API.';

revoke all on schema private, app from public;
grant usage on schema private, app to service_role;
grant usage on schema app to authenticated; -- policy RLS gọi hàm trong schema này

-- Supabase có thể tự cấp quyền cho bảng và hàm mới; tắt hết để mọi quyền đều phải viết ra.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

alter default privileges in schema public, private grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public, private grant usage, select on sequences to service_role;
alter default privileges in schema app, private grant execute on functions to service_role;

create function app.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function app.reject_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Bảng %.% chỉ được thêm, không được sửa hay xóa', tg_table_schema, tg_table_name
    using errcode = 'restrict_violation';
end $$;

-- Nội dung là danh sách khối, khớp schemas/common.schema.json.
create function app.is_content(value jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when value is null then null
    when jsonb_typeof(value) <> 'array' then false
    when jsonb_array_length(value) = 0 then false
    else not exists (
      select 1 from jsonb_array_elements(value) as block
      where not coalesce(case block ->> 'kind'
        when 'text' then jsonb_typeof(block -> 'text') = 'string' and block ->> 'text' <> ''
        when 'formula' then jsonb_typeof(block -> 'latex') = 'string' and block ->> 'latex' <> ''
        when 'media' then jsonb_typeof(block -> 'media_id') = 'string'
        when 'table' then jsonb_typeof(block -> 'rows') = 'array'
        else false
      end, false)
    )
  end
$$;
