-- Trang quản lý học liệu: danh sách chung hai luồng, phát hành có kiểm tra lại, sửa và khôi phục câu của bộ thpt_*, thay câu trên trang quản trị.
-- Quay lại: đặt lại thpt_admin_set_status, thpt_keep_question theo migration trước, bỏ các hàm mới. Không có cột hay dữ liệu cũ nào bị đổi.

-- Mã đơn vị phát hành: reading:<kind>:<id> hoặc standard:exam:<code>. Khác mã trừ lượt ở chỗ mỗi bài luyện của một chuyên đề là một đơn vị riêng.
-- Dấu của một đơn vị lúc xem. Lúc ghi mà dấu khác thì phải xem lại.
create function private.release_mark(p_id text) returns text
language sql stable set search_path = '' as $$
  select md5(concat_ws('|', (private.resource_readiness(p_id)) ->> 'problems', case when p_id like 'reading:%' then
      (select e.status || ':' || e.version || ':' || e.updated_at from private.thpt_exams e where e.id = split_part(p_id, ':', 3))
    else (select e.status || ':' || e.version || ':' || e.updated_at from public.exams e where e.code = split_part(p_id, ':', 3)) end))
$$;

create function private.library_units(p_subject uuid, p_kind text) returns table (id text, code text, title text, status text, course text, course_open boolean, engine text, sort integer, version integer)
language sql stable set search_path = '' as $$
  select 'reading:' || e.kind || ':' || e.id, e.id, e.title, case when 'archived' in (e.status, c.status) then 'archived' else e.status end, c.title, c.status = 'active', 'reading', e.sort, e.version
    from private.thpt_exams e join public.courses c on c.id = e.course_id where c.subject_id = p_subject and e.kind = p_kind
  union all select 'standard:exam:' || e.code, e.code, coalesce(m.title || ': ', '') || e.title, case when 'archived' in (e.status, c.status) then 'archived' else e.status end, c.title, c.status = 'active', 'standard',
      1000000 + c.position * 10000 + coalesce(m.position, 0) * 100 + e.position, e.version
    from public.exams e join public.courses c on c.id = e.course_id left join public.course_modules m on m.id = e.module_id
    where c.subject_id = p_subject and e.code is not null and case when c.kind = 'topic' then 'topic' else 'exam' end = p_kind
$$;

create function private.unit_totals(p_id text) returns jsonb
language sql stable set search_path = '' as $$
  select case when p_id like 'reading:%' then
    (select jsonb_build_object('questions', count(*), 'figures', count(*) filter (where q.content -> 'img' is not null or private.thpt_shown(q)::text like '%"path"%'),
        'has_math', e.subject <> 'anh', 'is_generated', false) from private.thpt_exams e left join private.thpt_questions q on q.exam_id = e.id where e.id = split_part(p_id, ':', 3) group by e.subject)
  else (select jsonb_build_object('questions', count(i.id), 'figures', count(*) filter (where exists (select 1 from private.question_media qm where qm.question_version_id = i.question_version_id)),
        'has_math', true, 'is_generated', e.mode = 'generated') from public.exams e left join private.exam_items i on i.exam_id = e.id and i.included where e.code = split_part(p_id, ':', 3) group by e.mode) end
$$;

-- Bốn trạng thái loại trừ nhau: archived, released, ready (đủ điều kiện), todo (cần xử lý). p_state = null: mọi trạng thái.
create function public.admin_library(p_subject text, p_kind text, p_state text default 'todo', p_search text default '', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare subject uuid;
begin
  perform app.require_admin();
  select id into subject from public.subjects where code = p_subject;
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  return (with units as materialized (
      select u.*, case u.status when 'archived' then 'archived' when 'published' then 'released' else
          case when (private.resource_readiness(u.id) ->> 'release_ok')::boolean then 'ready' else 'todo' end end as state
      from private.library_units(subject, p_kind) u where position(app.fold(btrim(coalesce(p_search, ''))) in app.fold(u.code || ' ' || u.title)) > 0),
    page as (select * from units where p_state is null or state = p_state order by sort, code offset greatest(p_offset, 0) limit 20)
    select jsonb_build_object('counts', (select jsonb_build_object('todo', count(*) filter (where state = 'todo'), 'ready', count(*) filter (where state = 'ready'),
          'released', count(*) filter (where state = 'released'), 'archived', count(*) filter (where state = 'archived')) from units),
      'total', (select count(*) from units where p_state is null or state = p_state),
      'items', (select coalesce(jsonb_agg(to_jsonb(p) - 'sort' || private.unit_totals(p.id) || jsonb_build_object('mark', private.release_mark(p.id), 'technical_ok', r.v -> 'technical_ok', 'review_ok', r.v -> 'review_ok', 'release_ok', r.v -> 'release_ok',
          'problems', (select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'message', x.message, 'blocking', x.blocking, 'stage', x.stage, 'count', x.n, 'first', x.first) order by x.blocking desc, x.code), '[]')
            from (select f ->> 'code' as code, min(f ->> 'message') as message, bool_or((f ->> 'blocking')::boolean) as blocking, min(f ->> 'stage') as stage,
                count(distinct coalesce(f ->> 'question_id', '')) as n, min(f ->> 'question_id') as first from jsonb_array_elements(r.v -> 'problems') f group by 1) x)) order by p.sort, p.code), '[]')
        from page p cross join lateral (select private.resource_readiness(p.id) as v) r)));
end $$;

-- p_items: [{"id", "mark"}] như danh sách vừa xem. p_action: publish, close, archive, restore. p_apply = false: chỉ xem kết quả.
-- Từng đề một: đề không đạt thì bỏ qua kèm lý do, đề khác vẫn được ghi.
create function public.admin_release(p_items jsonb, p_action text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); item jsonb; unit text; key text; current text; ready jsonb; reason text; target text; report jsonb := '[]';
begin
  if p_action not in ('publish', 'close', 'archive', 'restore') then perform app.fail(400, 'Thao tác không hợp lệ'); end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then perform app.fail(400, 'Chọn từ 1 đến 50 đề mỗi lần'); end if;
  target := case p_action when 'publish' then 'published' when 'archive' then 'archived' else 'draft' end;
  for item in select value from jsonb_array_elements(p_items) loop
    unit := item ->> 'id'; key := split_part(unit, ':', 3); reason := null; current := null;
    if unit like 'reading:%' then select status into current from private.thpt_exams where id = key and unit = 'reading:' || kind || ':' || id for update;
    elsif unit like 'standard:exam:%' then select status into current from public.exams where code = key for update; end if;
    if current is null then reason := 'Không tìm thấy';
    elsif item ->> 'mark' is distinct from private.release_mark(unit) then reason := 'Nội dung đã đổi sau khi bạn xem, cần tải lại';
    elsif current = target then reason := 'Đã ở trạng thái này';
    elsif p_action = 'restore' and current <> 'archived' or p_action = 'close' and current <> 'published' then reason := 'Không áp dụng cho trạng thái hiện tại';
    elsif p_action = 'publish' and current = 'archived' then reason := 'Đang lưu trữ, cần khôi phục trước';
    elsif p_action = 'publish' then
      ready := private.resource_readiness(unit);
      if not (ready ->> 'release_ok')::boolean then
        select format('%s%s%s', coalesce(f.value ->> 'question_id' || ': ', ''), f.value ->> 'message', case when x.n > 1 then format(' và %s lỗi khác', x.n - 1) else '' end) into reason
          from jsonb_array_elements(ready -> 'problems') with ordinality f(value, n) cross join (select count(*) as n from jsonb_array_elements(ready -> 'problems') y where (y ->> 'blocking')::boolean) x
          where (f.value ->> 'blocking')::boolean order by f.n limit 1;
      end if;
    end if;
    if reason is null then
      begin
        if unit like 'reading:%' then update private.thpt_exams set status = target, updated_at = now() where id = key;
        else
          update public.exams set status = target, settings_confirmed_at = case when p_action = 'publish' then now() else settings_confirmed_at end,
            settings_confirmed_by = case when p_action = 'publish' then me else settings_confirmed_by end where code = key;
        end if;
        -- Chạy thử đi qua đúng các ràng buộc của database rồi trả lại.
        if not p_apply then raise exception 'chạy thử' using errcode = 'RB000'; end if;
      exception when sqlstate 'RB000' then null;
        when check_violation or restrict_violation then reason := sqlerrm;
      end;
    end if;
    report := report || jsonb_build_object('id', unit, 'ok', reason is null, 'reason', reason);
  end loop;
  return report;
end $$;

-- Nút mở đề trên trang cũ của bộ thpt_* cũng phải qua điều kiện phát hành.
create or replace function public.thpt_admin_set_status(p_exam_id text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare e private.thpt_exams; problem text;
begin
  perform private.thpt_staff_uid();
  select * into e from private.thpt_exams where id = p_exam_id for update;
  if not found then raise exception 'KHONG_TIM_THAY_DE' using errcode = 'P0002'; end if;
  if p_status = 'published' and e.status <> 'published' then
    select coalesce(f.question_code || ': ', '') || f.message into problem from private.thpt_findings(p_exam_id) f where f.blocking order by f.question_code nulls first limit 1;
    if found then perform app.fail(409, 'Chưa mở được. ' || problem); end if;
  end if;
  update private.thpt_exams set status = p_status, updated_at = now() where id = p_exam_id;
end $$;

-- Sửa một câu dạng chữ của bộ thpt_* ------------------------------------------------------------
-- Quản trị sửa thì luôn lưu bản cũ để khôi phục được; công cụ nhập vẫn chỉ lưu khi đã có bài làm.
create or replace function private.thpt_keep_question(p_id text) returns void
language sql set search_path = '' as $$
  insert into private.thpt_history (kind, target_id, data)
    select 'question', q.id, to_jsonb(q) || jsonb_build_object('answer', to_jsonb(k)) from private.thpt_questions q left join private.thpt_answers k on k.question_id = q.id
    where q.id = p_id and (current_setting('app.keep_history', true) = 'on' or exists (select 1 from private.thpt_attempts a where a.question_ids @> array[p_id]))
$$;

create function private.thpt_question_mark(p_id text) returns text
language sql stable set search_path = '' as $$ select md5(q.content::text || q.options::text) from private.thpt_questions q where q.id = p_id $$;

create function public.thpt_admin_question(p_question_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.thpt_staff_uid();
  return (select jsonb_build_object('id', q.id, 'exam_id', q.exam_id, 'number', q.number, 'type', s.type, 'content', q.content, 'options', q.options, 'mark', private.thpt_question_mark(q.id),
      'history', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'replaced_at', h.replaced_at, 'content', h.data -> 'content', 'options', h.data -> 'options') order by h.id desc), '[]')
        from (select * from private.thpt_history where kind = 'question' and target_id = q.id order by id desc limit 20) h))
    from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = p_question_id);
end $$;

create function private.block_paths(p_value jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(x #>> '{}' order by x #>> '{}'), '{}') from jsonb_path_query(coalesce(p_value, '[]'), 'strict $.**.path ? (@.type() == "string")') x
$$;

-- p_options: {"A": [khối], ...}, đủ mọi phương án đang có. Đáp án luôn về lại chờ duyệt.
create function private.thpt_write_question(p_question_id text, p_blocks jsonb, p_options jsonb, p_mark text) returns void
language plpgsql set search_path = '' as $$
declare q private.thpt_questions; plain text;
begin
  select * into q from private.thpt_questions where id = p_question_id for update;
  if not found then raise exception 'KHONG_TIM_THAY_CAU_HOI' using errcode = 'P0002'; end if;
  if q.content ->> 'format' is distinct from 'text' then perform app.fail(409, 'Chỉ sửa được câu đã chuyển thành chữ'); end if;
  if p_mark is distinct from private.thpt_question_mark(q.id) then perform app.fail(409, 'Câu này vừa có người sửa, bạn tải lại trang'); end if;
  if jsonb_typeof(p_blocks) is distinct from 'array' or p_blocks = '[]' then perform app.fail(400, 'Đề bài đang trống'); end if;
  if (select coalesce(array_agg(o ->> 'id' order by o ->> 'id'), '{}') from jsonb_array_elements(q.options) o) is distinct from
     (select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(coalesce(p_options, '{}')) k) then perform app.fail(400, 'Phải giữ đủ các phương án'); end if;
  if exists (select 1 from (select p_blocks as v union all select value from jsonb_each(p_options)) x cross join lateral jsonb_array_elements(x.v) b
      where b ->> 'kind' not in ('text', 'table', 'media') or b ->> 'kind' = 'text' and btrim(coalesce(b ->> 'text', '')) = '')
     or exists (select 1 from jsonb_each(p_options) where value = '[]') then perform app.fail(400, 'Có đoạn trống hoặc loại nội dung không dùng được'); end if;
  if private.broken_math(p_blocks) or private.broken_math(p_options) then perform app.fail(400, 'Công thức thiếu dấu $ đóng'); end if;
  if not private.block_paths(p_blocks || p_options) <@ private.block_paths(jsonb_build_array(q.content -> 'blocks', q.options)
       || (select coalesce(jsonb_agg(jsonb_build_array(h.data -> 'content' -> 'blocks', h.data -> 'options')), '[]') from private.thpt_history h where h.kind = 'question' and h.target_id = q.id)) then
    perform app.fail(400, 'Hình không thuộc câu này');
  end if;
  select string_agg(b ->> 'text', ' ') into plain from jsonb_array_elements(p_blocks) b where b ->> 'kind' = 'text';
  perform set_config('app.keep_history', 'on', true);
  update private.thpt_questions set content = content || jsonb_build_object('blocks', p_blocks, 'text', coalesce(plain, '')),
      options = (select jsonb_agg(o.value || jsonb_build_object('content', p_options -> (o.value ->> 'id'),
          'text', coalesce((select string_agg(b ->> 'text', ' ') from jsonb_array_elements(p_options -> (o.value ->> 'id')) b where b ->> 'kind' = 'text'), '')) order by o.ordinality) from jsonb_array_elements(q.options) with ordinality o)
    where id = q.id;
  perform set_config('app.keep_history', '', true);
  -- Trigger chỉ xét đáp án do người duyệt. Sửa tay thì đáp án nhập sẵn ở trạng thái "ok" cũng phải duyệt lại.
  update private.thpt_answers set review_status = 'can_duyet', reviewed_by = null, reviewed_at = null, review_note = 'Nội dung câu đã đổi sau khi duyệt' where question_id = q.id and correct is not null;
  update private.thpt_exams set version = version + 1, updated_at = now() where id = q.exam_id;
end $$;

create function public.thpt_admin_save_question(p_question_id text, p_blocks jsonb, p_options jsonb, p_mark text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.thpt_staff_uid();
begin
  perform private.thpt_write_question(p_question_id, p_blocks, p_options, p_mark);
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'update', 'thpt_questions', p_question_id, '{"content": "edited"}');
end $$;

create function public.thpt_admin_restore_question(p_question_id text, p_history bigint, p_mark text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.thpt_staff_uid(); old jsonb;
begin
  select data into old from private.thpt_history where id = p_history and kind = 'question' and target_id = p_question_id;
  if not found then perform app.fail(404, 'Không tìm thấy bản cũ này'); end if;
  if old #>> '{content,format}' is distinct from 'text' then perform app.fail(409, 'Bản này còn là ảnh chụp, không lấy lại từ trang này'); end if;
  perform private.thpt_write_question(p_question_id, old #> '{content,blocks}', (select coalesce(jsonb_object_agg(o ->> 'id', o -> 'content'), '{}') from jsonb_array_elements(old -> 'options') o), p_mark);
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'update', 'thpt_questions', p_question_id, jsonb_build_object('restored', p_history));
end $$;

-- Thay câu trong đề nháp của ngân hàng chung, trên trang quản trị --------------------------------

create function public.admin_replacement_options(p_exam text, p_question text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare slot private.exam_items; old_q private.questions;
begin
  perform app.require_admin();
  select i.* into slot from private.exam_items i join public.exams e on e.id = i.exam_id join private.questions q on q.id = i.question_id where e.code = p_exam and q.external_id = p_question and i.included;
  if not found then perform app.fail(404, 'Đề không có câu này'); end if;
  select * into old_q from private.questions where id = slot.question_id;
  return jsonb_build_object('slot', slot.position, 'old', old_q.external_id, 'old_version', (select content_hash from private.question_versions where id = slot.question_version_id),
    'options', (select coalesce(jsonb_agg(jsonb_build_object('code', x.external_id, 'version', x.content_hash, 'difficulty', x.difficulty, 'status', x.review_status, 'text', left(private.blocks_text(x.stem), 300)) order by x.gap, x.external_id), '[]')
      from (select q.external_id, v.content_hash, v.stem, q.difficulty, q.review_status, abs(coalesce(q.difficulty, 0) - coalesce(old_q.difficulty, 0)) as gap from private.questions q join private.question_versions v on v.id = q.current_version_id
          join private.question_topics t on t.question_id = q.id and t.is_primary
        where q.subject_id = old_q.subject_id and q.type = old_q.type and q.id <> old_q.id and t.topic_id = (select topic_id from private.question_topics where question_id = old_q.id and is_primary)
          and private.replacement_problem(slot.id, q.id) is null order by gap, q.external_id limit 20) x));
end $$;

create function public.admin_replace_question(p_exam text, p_row jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); report jsonb;
begin
  if btrim(coalesce(p_row ->> 'reason', '')) = '' then perform app.fail(400, 'Cần ghi lý do thay câu'); end if;
  report := public.import_replace_items(p_exam, jsonb_build_array(p_row), p_apply);
  if p_apply then insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'update', 'exam_item_replacements', p_exam, p_row); end if;
  return report -> 0;
end $$;

create function public.admin_undo_replacements(p_exam text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); report jsonb;
begin
  report := public.import_undo_replacements(p_exam, p_apply);
  if p_apply then insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'update', 'exam_item_replacements', p_exam, jsonb_build_object('undone', report)); end if;
  return report;
end $$;

-- Quyền học theo khóa, môn, chuyên đề hoặc đề: quản trị thấy đủ mọi quyền đã cấp để thu hồi được --
create function private.rule_title(r public.access_rules) returns text
language sql stable set search_path = '' as $$
  select coalesce((select title from public.courses where id = r.course_id), (select 'Cả môn ' || name from public.subjects where id = r.subject_id),
    (private.resource_info(coalesce(r.resource_id, (select 'standard:topic:' || code from public.topics where id = r.topic_id), (select 'standard:exam:' || code from public.exams where id = r.exam_id)))).title, 'Mục không còn')
$$;

create or replace function public.admin_classes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'year', y.code, 'status', c.status,
      'students', (select coalesce(jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.full_name) order by p.full_name), '[]')
        from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = c.id and s.left_at is null),
      'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'subject', s.name) order by p.full_name), '[]')
        from public.class_teachers t join public.profiles p on p.user_id = t.teacher_id join public.subjects s on s.id = t.subject_id where t.class_id = c.id),
      'access', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'course', private.rule_title(r), 'expires_at', r.expires_at) order by r.course_id is null, private.rule_title(r)), '[]')
        from public.access_rules r where r.class_id = c.id),
      'unused_codes', (select count(*) from private.activation_codes a where a.class_id = c.id and a.used_at is null and a.expires_at > now()))
    order by y.code desc, c.name), '[]')
  from public.classes c join public.academic_years y on y.id = c.academic_year_id);
end $$;

create or replace function public.admin_people(p_search text default '', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with matched as (
      select p.user_id, p.full_name, p.status, to_jsonb(u) ->> 'email' as email from public.profiles p join auth.users u on u.id = p.user_id
      where position(app.fold(btrim(p_search)) in app.fold(p.full_name || ' ' || coalesce(to_jsonb(u) ->> 'email', ''))) > 0)
    select jsonb_build_object('total', (select count(*) from matched), 'items', (select coalesce(jsonb_agg(to_jsonb(page) || jsonb_build_object(
        'roles', (select coalesce(jsonb_agg(role order by role), '[]') from public.user_roles r where r.user_id = page.user_id),
        'classes', (select coalesce(jsonb_agg(c.name order by c.name), '[]') from public.class_students s join public.classes c on c.id = s.class_id
                    where s.student_id = page.user_id and s.left_at is null),
        'access', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', private.rule_title(r), 'expires_at', r.expires_at) order by private.rule_title(r)), '[]') from public.access_rules r where r.student_id = page.user_id)) order by full_name, email), '[]')
      from (select * from matched order by full_name, email offset greatest(p_offset, 0) limit 25) page)));
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.admin_library(text, text, text, text, integer), public.admin_release(jsonb, text, boolean), public.thpt_admin_question(text), public.thpt_admin_save_question(text, jsonb, jsonb, text),
  public.thpt_admin_restore_question(text, bigint, text), public.admin_replacement_options(text, text), public.admin_replace_question(text, jsonb, boolean), public.admin_undo_replacements(text, boolean) from public, anon;
grant execute on function public.admin_library(text, text, text, text, integer), public.admin_release(jsonb, text, boolean), public.thpt_admin_question(text), public.thpt_admin_save_question(text, jsonb, jsonb, text),
  public.thpt_admin_restore_question(text, bigint, text), public.admin_replacement_options(text, text), public.admin_replace_question(text, jsonb, boolean), public.admin_undo_replacements(text, boolean) to authenticated;
