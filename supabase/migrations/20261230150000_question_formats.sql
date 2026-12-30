-- Dạng câu của các kỳ thi riêng: nhiều đáp án, kéo thả, điền ô; thang "đúng hết mới có điểm" cho cả câu.
-- Đề tốt nghiệp giữ nguyên cách chấm: thang all_or_nothing chỉ có ở phần thi nào ghi rõ.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230150000_question_formats.sql.

alter table private.questions drop constraint questions_type_check, add constraint questions_type_check
  check (type in ('single_choice', 'true_false_group', 'short_answer', 'numeric', 'fill_blank', 'multiple_choice', 'drag_drop'));
comment on column public.exam_sections.scoring is
  '{"points_per_question": số điểm, "true_false_scale": [điểm khi đúng 1, 2, 3, 4 ý]}. "all_or_nothing": true thì mọi dạng câu chỉ có điểm khi đúng hết các ý';
comment on column private.question_versions.answer_input is 'Hướng dẫn trả lời. Câu kéo thả: {"reuse_options": true} khi một thẻ được dùng cho nhiều ô';

/* Thang điểm khi luyện ngoài đề: môn của kỳ thi riêng tính theo cả câu, môn tốt nghiệp giữ thang đúng sai từng ý. */
create function private.default_scoring(target_subject uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.subjects s where s.id = target_subject and s.program_id is not null) then '{"points_per_question": 1, "all_or_nothing": true}'::jsonb
    else '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}' end
$$;

-- Điền ô: không phân biệt hoa thường và khoảng trắng thừa, có phân biệt dấu tiếng Việt; số viết dấu phẩy hay dấu chấm như nhau.
-- normalize: bàn phím máy Mac gõ dấu thành ký tự rời, nhìn giống hệt nhưng khác mã.
create function private.same_blank(given text, accepted text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(btrim(given) <> '' and private.same_short_answer(normalize(given, NFC), normalize(accepted, NFC)), false)
$$;

/* detail: từng ý đúng hay sai. Câu nhiều đáp án ghi các phương án đã chọn hoặc phải chọn: true là chọn đúng, false là chọn thừa hoặc bỏ sót. */
create or replace function private.grade_answer(q_type text, answer_key jsonb, response jsonb, scoring jsonb, out is_correct boolean, out points numeric, out detail jsonb)
language plpgsql immutable set search_path = '' as $$
declare correct_count integer; whole boolean := coalesce((scoring ->> 'all_or_nothing')::boolean, false);
begin
  if q_type = 'single_choice' then
    is_correct := coalesce(response ->> 'option' = answer_key ->> 'option', false);
  elsif q_type = 'short_answer' then
    is_correct := coalesce(btrim(response ->> 'text') <> '' and exists (
      select 1 from jsonb_array_elements_text(answer_key -> 'accepted') accepted
      where private.same_short_answer(response ->> 'text', accepted)), false);
  elsif q_type = 'true_false_group' then
    select jsonb_object_agg(k.key, r.value = k.value), count(*) filter (where r.value = k.value), coalesce(bool_and(coalesce(r.value = k.value, false)), false)
      into detail, correct_count, is_correct
      from jsonb_each(answer_key -> 'statements') k
      left join jsonb_each(coalesce(response -> 'statements', '{}')) r on r.key = k.key;
    detail := jsonb_build_object('statements', detail);
    if not whole then
      points := case when correct_count = 0 then 0 else (scoring -> 'true_false_scale' ->> (correct_count - 1))::numeric end;
      return;
    end if;
  elsif q_type = 'multiple_choice' then
    select jsonb_build_object('options', jsonb_object_agg(x.key, x.needed and x.chosen)), bool_and(x.needed and x.chosen) into detail, is_correct
      from (select o.key, answer_key -> 'options' ? o.key as needed, coalesce(response -> 'options', '[]') ? o.key as chosen
        from jsonb_array_elements_text((answer_key -> 'options') || coalesce(response -> 'options', '[]')) o(key) group by o.key) x;
  elsif q_type in ('fill_blank', 'drag_drop') then
    select jsonb_build_object('blanks', jsonb_object_agg(x.key, x.ok)), bool_and(x.ok) into detail, is_correct
      from (select k.key, exists (select 1 from jsonb_array_elements_text(k.value) accepted
          where case when q_type = 'drag_drop' then response -> 'blanks' ->> k.key = accepted else private.same_blank(response -> 'blanks' ->> k.key, accepted) end) as ok
        from jsonb_each(answer_key -> 'blanks') k) x;
  else
    raise exception 'Chưa có cách chấm dạng %', q_type;
  end if;
  points := case when is_correct then (scoring ->> 'points_per_question')::numeric else 0 end;
end $$;

create or replace function private.max_points(q_type text, scoring jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select case when q_type = 'true_false_group' and not coalesce((scoring ->> 'all_or_nothing')::boolean, false) then (scoring -> 'true_false_scale' ->> -1)::numeric
    else (scoring ->> 'points_per_question')::numeric end
$$;

create or replace function private.clean_response(q_type text, version_id uuid, answer jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  cleaned jsonb;
  field text := case q_type when 'single_choice' then 'option' when 'multiple_choice' then 'options' when 'true_false_group' then 'statements'
    when 'fill_blank' then 'blanks' when 'drag_drop' then 'blanks' else 'text' end;
begin
  if answer is null or answer = 'null' or answer = '{}' then return '{}'; end if;
  if jsonb_typeof(answer) <> 'object' or answer - field <> '{}' then
    perform app.fail(400, 'Câu trả lời không hợp lệ');
  end if;
  if answer -> field = 'null' then return '{}'; end if;
  if q_type = 'single_choice' then
    if not exists (select 1 from private.question_parts p where p.question_version_id = version_id
        and p.kind = 'option' and to_jsonb(p.key) = answer -> 'option') then
      perform app.fail(400, 'Phương án không hợp lệ');
    end if;
    return answer;
  elsif q_type = 'multiple_choice' then
    if jsonb_typeof(answer -> 'options') <> 'array' then perform app.fail(400, 'Câu trả lời không hợp lệ'); end if;
    if exists (select 1 from jsonb_array_elements(answer -> 'options') e where not exists (
        select 1 from private.question_parts p where p.question_version_id = version_id and p.kind = 'option' and to_jsonb(p.key) = e.value)) then
      perform app.fail(400, 'Phương án không hợp lệ');
    end if;
    select jsonb_agg(distinct e.value order by e.value) into cleaned from jsonb_array_elements(answer -> 'options') e;
    return case when cleaned is null then '{}' else jsonb_build_object('options', cleaned) end;
  elsif q_type = 'true_false_group' then
    if jsonb_typeof(answer -> 'statements') <> 'object' then perform app.fail(400, 'Câu trả lời không hợp lệ'); end if;
    cleaned := jsonb_strip_nulls(answer -> 'statements');
    if exists (select 1 from jsonb_each(cleaned) e where jsonb_typeof(e.value) <> 'boolean' or not exists (
        select 1 from private.question_parts p where p.question_version_id = version_id and p.kind = 'statement' and p.key = e.key)) then
      perform app.fail(400, 'Câu trả lời không hợp lệ');
    end if;
    return case when cleaned = '{}' then '{}' else jsonb_build_object('statements', cleaned) end;
  elsif q_type in ('fill_blank', 'drag_drop') then
    if jsonb_typeof(answer -> 'blanks') <> 'object' then perform app.fail(400, 'Câu trả lời không hợp lệ'); end if;
    if exists (select 1 from jsonb_each(answer -> 'blanks') e where jsonb_typeof(e.value) not in ('string', 'null') or length(e.value #>> '{}') > 100
        or not exists (select 1 from private.question_parts p where p.question_version_id = version_id and p.kind = 'blank' and p.key = e.key)) then
      perform app.fail(400, 'Câu trả lời quá dài hoặc không hợp lệ');
    end if;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}') into cleaned from jsonb_each(answer -> 'blanks') e where btrim(e.value #>> '{}') <> '';
    -- Ô có phương án (thẻ dùng chung hoặc phương án riêng của ô) chỉ nhận mã phương án.
    if exists (select 1 from jsonb_each_text(cleaned) e
        where exists (select 1 from private.question_parts o where o.question_version_id = version_id and o.kind = 'option' and (o.parent_key is null or o.parent_key = e.key))
          and not exists (select 1 from private.question_parts o where o.question_version_id = version_id and o.kind = 'option' and (o.parent_key is null or o.parent_key = e.key) and o.key = e.value)) then
      perform app.fail(400, 'Phương án không hợp lệ');
    end if;
    if q_type = 'drag_drop' and (select count(*) <> count(distinct e.value) from jsonb_each_text(cleaned) e)
        and not exists (select 1 from private.question_versions v where v.id = version_id and v.answer_input -> 'reuse_options' = 'true') then
      perform app.fail(400, 'Mỗi thẻ chỉ dùng được một lần');
    end if;
    return case when cleaned = '{}' then '{}' else jsonb_build_object('blanks', cleaned) end;
  end if;
  if jsonb_typeof(answer -> 'text') <> 'string' or length(answer ->> 'text') > 100 then
    perform app.fail(400, 'Câu trả lời quá dài hoặc không hợp lệ');
  end if;
  return case when btrim(answer ->> 'text') = '' then '{}' else answer end;
end $$;

do $patch$
declare p record; body text;
begin
  for p in select * from (values
    ('private.structure_problems(uuid)', $a$  elsif q.type = 'true_false_group' and part_kinds$a$, $b$  elsif q.type = 'multiple_choice' and (part_kinds <> '{option}' or top_options < 2
      or exists (select 1 from private.question_parts where question_version_id = version_id and parent_key is not null)) then
    problems := problems || 'Câu nhiều đáp án cần ít nhất hai phương án và không có phần khác'::text;
  elsif q.type = 'drag_drop' and (part_kinds <> '{blank,option}'
      or exists (select 1 from private.question_parts where question_version_id = version_id and parent_key is not null)
      or top_options < (select count(*) from private.question_parts where question_version_id = version_id and kind = 'blank')
        and not exists (select 1 from private.question_versions v where v.id = version_id and v.answer_input -> 'reuse_options' = 'true')) then
    problems := problems || 'Câu kéo thả cần ô trống và các thẻ dùng chung, số thẻ không ít hơn số ô'::text;
  elsif q.type = 'true_false_group' and part_kinds$b$),
    ('private.answer_shape_problems(uuid,jsonb)', $a$case q_type when 'single_choice' then 'option' when$a$, $b$case q_type when 'single_choice' then 'option' when 'multiple_choice' then 'option' when$b$),
    ('private.answer_shape_problems(uuid,jsonb)', $a$  elsif q_type = 'fill_blank' then$a$, $b$  elsif q_type = 'multiple_choice' then
    is_valid := jsonb_typeof(a -> 'options') = 'array' and a -> 'options' <> '[]'
      and (select count(*) = count(distinct item) and bool_and(jsonb_typeof(item) = 'string' and item #>> '{}' = any (expected))
           from jsonb_array_elements(case jsonb_typeof(a -> 'options') when 'array' then a -> 'options' else '[]' end) item);
  elsif q_type = 'drag_drop' then
    is_valid := jsonb_typeof(a -> 'blanks') = 'object'
      and (select array_agg(key order by key) = expected and bool_and(jsonb_typeof(value) = 'array' and value <> '[]')
           from jsonb_each(case jsonb_typeof(a -> 'blanks') when 'object' then a -> 'blanks' else '{}' end))
      and not exists (
        select 1 from jsonb_each(case jsonb_typeof(a -> 'blanks') when 'object' then a -> 'blanks' else '{}' end) b,
          jsonb_array_elements_text(case jsonb_typeof(b.value) when 'array' then b.value else '[]' end) accepted
        where not exists (select 1 from private.question_parts o where o.question_version_id = version_id and o.kind = 'option' and o.key = accepted));
  elsif q_type = 'fill_blank' then$b$),
    ('private.question_payload(uuid)', $a$'content', p.content) order by$a$, $b$'content', p.content) || case when p.parent_key is null then '{}' else jsonb_build_object('parent', p.parent_key) end order by$b$),
    ('private.question_payload(uuid)', $a$v.group_version_id)))
  from$a$, $b$v.group_version_id))) || case when v.answer_input -> 'reuse_options' = 'true' then '{"reuse_options": true}' else '{}'::jsonb end
  from$b$),
    ('private.exam_findings(uuid)', $a$      and jsonb_array_length($a$, $b$      and not coalesce((s.scoring ->> 'all_or_nothing')::boolean, false) and jsonb_array_length($b$),
    ('private.exam_findings(uuid)', $a$where type not in ('single_choice', 'true_false_group', 'short_answer')$a$, $b$where type = 'numeric'$b$),
    ('private.practice_pool(uuid,boolean)', $a$and q.type in ('single_choice', 'true_false_group', 'short_answer')$a$, $b$and q.type <> 'numeric'$b$),
    ('private.import_answer(text,jsonb)', $a$'accepted', value)
$a$, $b$'accepted', value)
    when q_type = 'multiple_choice' and jsonb_typeof(value) = 'array' then jsonb_build_object('type', q_type, 'options', value)
    when q_type in ('fill_blank', 'drag_drop') and jsonb_typeof(value) = 'object' then jsonb_build_object('type', q_type, 'blanks', value)
$b$),
    ('private.new_review_set(uuid,uuid,text,jsonb,text,uuid,text,uuid,uuid,text)', $a$'{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}'$a$, $b$private.default_scoring(p_subject)$b$),
    ('public.start_mistake_practice(text,uuid,text)', $a$'{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}'$a$, $b$private.default_scoring(subject)$b$),
    ('public.start_practice(text,uuid,jsonb,text,boolean)', $a$'{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}'$a$, $b$private.default_scoring(c.subject_id)$b$),
    ('public.start_practice(text,uuid,jsonb,text,boolean)', $a$(3, 'short_answer', 'Trả lời ngắn')$a$, $b$(3, 'short_answer', 'Trả lời ngắn'), (4, 'multiple_choice', 'Nhiều đáp án'), (5, 'fill_blank', 'Điền vào ô trống'), (6, 'drag_drop', 'Kéo thả')$b$),
    ('public.admin_update_exam(text,integer,integer,text,jsonb)', $a$or (s.question_type = 'true_false_group' and (select$a$, $b$or coalesce(jsonb_typeof(item.value -> 'all_or_nothing'), 'boolean') <> 'boolean'
       or (s.question_type = 'true_false_group' and item.value -> 'all_or_nothing' is distinct from 'true' and (select$b$)
  ) x(target, old, new) loop
    body := pg_get_functiondef(p.target::regprocedure);
    if (length(body) - length(replace(body, p.old, ''))) <> length(p.old) then raise exception 'Hàm % đã khác bản dự kiến', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;

revoke all on function private.default_scoring(uuid), private.same_blank(text, text) from public, anon, authenticated;
