-- Khối mã nguồn cho môn Tin học: {"kind": "code", "language": "python", "text": "..."}. Chỉ nới kiểm tra, không đổi dữ liệu đang có.
create or replace function app.is_content(value jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when value is null then null
    when jsonb_typeof(value) <> 'array' then false
    when jsonb_array_length(value) = 0 then false
    else not exists (
      select 1 from jsonb_array_elements(value) as block
      where not coalesce(case block ->> 'kind'
        when 'text' then jsonb_typeof(block -> 'text') = 'string' and block ->> 'text' <> ''
        when 'code' then jsonb_typeof(block -> 'text') = 'string' and block ->> 'text' <> '' and block ->> 'language' ~ '^[a-z]+$'
        when 'formula' then jsonb_typeof(block -> 'latex') = 'string' and block ->> 'latex' <> ''
        when 'media' then jsonb_typeof(block -> 'media_id') = 'string'
        when 'table' then jsonb_typeof(block -> 'rows') = 'array'
        else false
      end, false)
    )
  end
$$;
