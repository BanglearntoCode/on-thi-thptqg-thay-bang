-- Phần quản trị và nhập học liệu đi cùng 20261227090000: duyệt câu cạnh ảnh gốc, duyệt từng ý đúng sai,
-- sửa dữ kiện chung, hoàn tác phiên bản, ma trận đề tự tạo, nhập gói có nhiều tài liệu nguồn.

-- Duyệt câu -----------------------------------------------------------------------------

-- Tạo phiên bản mới do quản trị sửa. Đáp án đã duyệt hoặc bản nháp mới nhất được chép sang thành bản nháp.
create function private.replace_version(target_question uuid, new_stem jsonb, new_parts jsonb, me uuid) returns uuid
language plpgsql set search_path = '' as $$
declare q private.questions; created uuid; previous record;
begin
  select * into strict q from private.questions where id = target_question for update;
  created := private.add_version(q.id, new_stem, new_parts, (select search_text from private.question_versions where id = q.current_version_id), 'teacher');
  select k.answer, coalesce((select private.blocks_text(s.content) from private.solutions s where s.question_version_id = q.current_version_id and s.origin = 'teacher'), '') as explanation,
      'Chép từ phiên bản trước, cần kiểm tra lại' as provenance
    into previous from private.answer_keys k where k.question_version_id = q.current_version_id and k.answer is not null;
  if not found then
    select p.answer, p.explanation, p.provenance into previous from private.answer_proposals p
      where p.question_version_id = q.current_version_id and p.status <> 'rejected' order by p.revision desc limit 1;
  end if;
  if found and cardinality(private.answer_shape_problems(created, previous.answer)) = 0 then
    perform private.add_proposal(created, previous.answer, previous.explanation, previous.provenance, me);
  end if;
  update private.questions set current_version_id = created, review_status = 'normalized' where id = q.id;
  -- Đề nháp dùng ngay bản mới; đề đang mở đợi tới khi câu được duyệt lại.
  update private.exam_items i set question_version_id = created from public.exams e
    where i.question_id = q.id and e.id = i.exam_id and e.status = 'draft';
  return created;
end $$;

create function private.version_parts(target_version uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'key', key, 'content', content) order by position), '[]')
  from private.question_parts where question_version_id = target_version
$$;

create or replace function public.admin_edit_question(p_question text, p_stem jsonb, p_parts jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); q private.questions := private.find_question(p_question); created uuid;
begin
  if exists (select 1 from private.question_versions where id = q.current_version_id and content_hash = private.content_hash(p_stem, p_parts)) then
    perform app.fail(409, 'Nội dung không thay đổi');
  end if;
  created := private.replace_version(q.id, p_stem, p_parts, me);
  return (select version from private.question_versions where id = created);
end $$;

-- Hoàn tác: lấy lại nội dung một phiên bản cũ thành phiên bản mới, nên lịch sử không mất.
create function public.admin_restore_version(p_question text, p_version integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); q private.questions := private.find_question(p_question); old_version private.question_versions; created uuid;
begin
  select * into old_version from private.question_versions where question_id = q.id and version = p_version;
  if not found or old_version.id = q.current_version_id then perform app.fail(404, 'Không có phiên bản cũ này'); end if;
  created := private.replace_version(q.id, old_version.stem, private.version_parts(old_version.id), me);
  return (select version from private.question_versions where id = created);
end $$;

-- Sửa dữ kiện chung thì mọi câu trong nhóm có phiên bản mới và phải duyệt lại.
create function public.admin_edit_context(p_question text, p_content jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); q private.questions := private.find_question(p_question); member record; total integer := 0;
begin
  if q.group_id is null then perform app.fail(400, 'Câu này không có dữ kiện chung'); end if;
  perform 1 from private.question_groups where id = q.group_id for update;
  if (select stimulus from private.question_group_versions where id = private.latest_group_version(q.group_id)) = p_content then
    perform app.fail(409, 'Nội dung không thay đổi');
  end if;
  perform private.add_group_version(q.group_id, p_content);
  for member in select m.id, v.id as version_id, v.stem from private.questions m join private.question_versions v on v.id = m.current_version_id
      where m.group_id = q.group_id order by m.group_position loop
    perform private.replace_version(member.id, member.stem, private.version_parts(member.version_id), me);
    total := total + 1;
  end loop;
  return total;
end $$;

create or replace function public.admin_question(p_question text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q private.questions; payload jsonb;
begin
  perform app.require_admin();
  q := private.find_question(p_question);
  payload := private.question_payload(q.current_version_id);
  return payload || jsonb_build_object('code', q.external_id, 'status', q.review_status, 'is_vetted', q.is_vetted,
    'difficulty', q.difficulty, 'expected_seconds', q.expected_seconds,
    'topic', (select concat_ws(' › ', c.title, p.title, t.title) from private.question_topics qt join public.topics t on t.id = qt.topic_id
      left join public.topics p on p.id = t.parent_id left join public.topics c on c.id = p.parent_id where qt.question_id = q.id and qt.is_primary),
    'media', (payload -> 'media') || private.media_payload(array(
      select media_id from private.question_references where question_id = q.id and media_id is not null
      union select m.id from private.answer_proposals p cross join lateral private.media_ids(private.text_blocks(p.explanation)) x join private.media_assets m on m.external_id = x
        where p.question_version_id = q.current_version_id
      union select m.id from private.question_references r join private.media_assets m on m.id = r.media_id where r.question_id = q.id)),
    'references', (select coalesce(jsonb_object_agg(r.role, jsonb_build_object('media', m.external_id, 'text', r.source_text, 'position', r.position)), '{}')
      from private.question_references r left join private.media_assets m on m.id = r.media_id where r.question_id = q.id),
    'context_members', (select coalesce(jsonb_agg(external_id order by group_position), '[]') from private.questions where group_id = q.group_id),
    'duplicates', (select coalesce(jsonb_agg(jsonb_build_object('code', o.external_id, 'score', d.score, 'decision', d.decision) order by d.score desc, o.external_id), '[]')
      from private.duplicate_candidates d join private.questions o on o.id = case when d.question_id = q.id then d.other_question_id else d.question_id end
      where q.id in (d.question_id, d.other_question_id)),
    'version', (select version from private.question_versions where id = q.current_version_id),
    'search_text', (select search_text from private.question_versions where id = q.current_version_id),
    'sources', (select jsonb_agg(jsonb_build_object('title', d.title, 'author', d.publisher, 'file_name', d.file_name, 'label', s.label, 'unit', s.unit,
        'page_start', s.page_start, 'page_end', s.page_end, 'regions', s.regions))
      from private.question_sources s join private.source_documents d on d.id = s.source_document_id where s.question_id = q.id),
    'key', (select jsonb_build_object('answer', answer, 'revision', revision, 'status', status, 'updated_at', updated_at)
            from private.answer_keys where question_version_id = q.current_version_id),
    'solution', (select content from private.solutions where question_version_id = q.current_version_id order by origin = 'teacher' desc limit 1),
    'proposals', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'revision', revision, 'answer', answer, 'explanation', explanation,
        'explanation_blocks', private.text_blocks(explanation), 'checked_parts', to_jsonb(checked_parts),
        'provenance', provenance, 'status', status, 'created_at', created_at) order by revision desc), '[]')
      from private.answer_proposals where question_version_id = q.current_version_id),
    'issues', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'detail', detail, 'resolved_at', resolved_at, 'note', resolution_note) order by created_at, code), '[]')
      from private.review_issues where question_id = q.id),
    'versions', (select jsonb_agg(jsonb_build_object('version', version, 'created_at', created_at, 'origin', origin) order by version desc) from private.question_versions where question_id = q.id),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('code', e.code, 'title', e.title, 'status', e.status, 'included', i.included, 'position', i.position) order by e.code), '[]')
      from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('to', r.to_status, 'at', r.created_at, 'by', (select full_name from public.profiles where user_id = r.actor_id)) order by r.created_at desc), '[]')
      from private.review_events r where r.question_id = q.id));
end $$;

-- p_sort = 'priority': câu có ghi chú, công thức, đồ thị, thiếu ảnh lên trước.
drop function public.admin_questions(text, text, text, text, text, text, text, text, integer, integer);
create function public.admin_questions(p_course text default null, p_module text default null, p_exam text default null, p_type text default null,
  p_status text default null, p_key text default null, p_issue text default null, p_search text default '',
  p_offset integer default 0, p_limit integer default 25, p_topic text default null, p_difficulty integer default null, p_sort text default 'code') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform app.require_admin();
  with matched as (
    select q.id, q.external_id, q.type, q.review_status, q.current_version_id, q.difficulty, s.label, s.page_start, s.page_end,
      exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing') as has_key,
      (select p.status from private.answer_proposals p where p.question_version_id = q.current_version_id order by p.revision desc limit 1) as proposal,
      i.issues, i.weight
    from private.questions q
    join private.question_versions v on v.id = q.current_version_id
    left join lateral (select * from private.question_sources where question_id = q.id order by page_start limit 1) s on true
    cross join lateral (select count(*) as issues, coalesce(sum(case r.code when 'package_note' then 64 when 'formula_check' then 32 when 'figure_check' then 16
        when 'figure_missing' then 8 when 'answer_unverified' then 4 when 'solution_unsplit' then 2 else 1 end), 0) as weight
      from private.review_issues r where r.question_id = q.id and r.resolved_at is null) i
    where (p_type is null or q.type = p_type) and (p_status is null or q.review_status = p_status) and (p_difficulty is null or q.difficulty = p_difficulty)
      and (p_topic is null or exists (select 1 from private.question_topics qt join public.topics t on t.code = p_topic and t.subject_id = q.subject_id
        where qt.question_id = q.id and qt.topic_id in (select private.topic_tree(t.id))))
      and (coalesce(p_course, p_module, p_exam) is null or exists (
        select 1 from private.exam_items i join public.exams e on e.id = i.exam_id
        join public.course_modules m on m.id = e.module_id join public.courses c on c.id = m.course_id
        where i.question_id = q.id and (p_course is null or c.code = p_course) and (p_module is null or m.code = p_module) and (p_exam is null or e.code = p_exam)))
      and (p_issue is null or exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null and (p_issue = 'any' or r.code = p_issue)))
      and (btrim(p_search) = '' or q.external_id ilike '%' || btrim(p_search) || '%' or v.search_text ilike '%' || btrim(p_search) || '%')
  ), filtered as (
    select *, row_number() over (order by case when p_sort = 'priority' then -weight end, external_id) as n
    from matched where case p_key when 'approved' then has_key when 'draft' then not has_key and proposal = 'draft'
      when 'verified' then not has_key and proposal = 'verified' when 'missing' then not has_key and coalesce(proposal, 'rejected') = 'rejected' else true end
  )
  select jsonb_build_object('total', (select count(*) from filtered), 'items', (select coalesce(jsonb_agg(jsonb_build_object(
      'code', external_id, 'type', type, 'status', review_status, 'difficulty', difficulty, 'label', label, 'page_start', page_start, 'page_end', page_end,
      'key', case when has_key then 'approved' when proposal in ('draft', 'verified') then proposal else 'missing' end, 'issues', issues) order by n), '[]')
    from (select * from filtered order by n offset greatest(p_offset, 0) limit least(greatest(p_limit, 1), 100)) page)) into result;
  return result;
end $$;

-- Duyệt đáp án: câu đúng sai phải có đủ các ý đã đối chiếu. Lời giải lưu thành khối chữ và ảnh.
create or replace function private.set_proposal_status(target uuid, new_status text, me uuid) returns void
language plpgsql set search_path = '' as $$
declare p private.answer_proposals; blocks jsonb;
begin
  select * into p from private.answer_proposals where id = target for update;
  if not found then perform app.fail(404, 'Không tìm thấy bản đáp án'); end if;
  if p.status = 'approved' or new_status not in ('verified', 'approved', 'rejected') then
    perform app.fail(409, 'Bản đáp án đã duyệt thì không đổi trạng thái, hãy nhập bản mới');
  end if;
  if new_status = 'approved' and p.answer ->> 'type' = 'true_false_group'
     and not p.checked_parts @> array(select jsonb_object_keys(p.answer -> 'statements')) then
    perform app.fail(409, 'Câu đúng sai cần đối chiếu và đánh dấu từng ý trước khi duyệt');
  end if;
  update private.answer_proposals set status = new_status, reviewed_by = me, reviewed_at = now() where id = p.id;
  if new_status <> 'approved' then return; end if;
  insert into private.answer_keys (question_version_id, status, answer, confirmed_by)
    values (p.question_version_id, 'teacher_confirmed', p.answer, me::text)
    on conflict (question_version_id) do update set status = excluded.status, answer = excluded.answer, confirmed_by = excluded.confirmed_by,
      source_document_id = null, page_start = null, page_end = null;
  blocks := private.text_blocks(p.explanation);
  if blocks is not null then
    if exists (select private.media_ids(blocks) except select m.external_id from private.question_references r join private.media_assets m on m.id = r.media_id
        join private.question_versions v on v.question_id = r.question_id where v.id = p.question_version_id and m.verified_at is not null) then
      perform app.fail(409, 'Lời giải nhắc tới ảnh không thuộc câu này hoặc chưa tải lên');
    end if;
    insert into private.solutions (question_version_id, origin, content) values (p.question_version_id, 'teacher', blocks)
      on conflict (question_version_id, origin) do update set content = excluded.content;
  else
    delete from private.solutions where question_version_id = p.question_version_id and origin = 'teacher'; -- lời giải cũ có thể trái đáp án mới
  end if;
end $$;

drop function public.admin_set_answer_status(uuid, text);
create function public.admin_set_answer_status(p_proposal uuid, p_status text, p_checked text[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin();
begin
  if p_checked is not null then update private.answer_proposals set checked_parts = p_checked where id = p_proposal and status <> 'approved'; end if;
  perform private.set_proposal_status(p_proposal, p_status, me);
end $$;

-- Duyệt trọn một câu sau khi đã so với ảnh gốc: bỏ cờ, duyệt nội dung, duyệt đáp án. Lỗi ở bước nào thì không ghi bước nào.
create function public.admin_finish_review(p_question text, p_proposal uuid default null, p_checked text[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); q private.questions := private.find_question(p_question);
begin
  if q.review_status = 'needs_review' then perform app.fail(409, 'Câu đang bị chặn. Bạn xử lý lý do chặn trước đã'); end if;
  if p_proposal is null and not exists (select 1 from private.answer_keys where question_version_id = q.current_version_id and status <> 'missing') then
    perform app.fail(409, 'Câu chưa có đáp án để duyệt');
  end if;
  if p_proposal is not null and not exists (select 1 from private.answer_proposals where id = p_proposal and question_version_id = q.current_version_id) then
    perform app.fail(409, 'Đáp án này thuộc phiên bản khác của câu');
  end if;
  update private.review_issues set resolved_at = now(), resolved_by = me, resolution_note = 'Đã đối chiếu với ảnh gốc' where question_id = q.id and resolved_at is null;
  if p_proposal is not null then perform public.admin_set_answer_status(p_proposal, 'approved', p_checked); end if;
  if q.review_status <> 'approved' then perform public.admin_review_question(p_question, 'approved'); end if;
end $$;

create or replace function public.admin_approve_answers(p_questions text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); target uuid; total integer := 0;
begin
  if cardinality(p_questions) > 100 then perform app.fail(400, 'Mỗi lần duyệt tối đa 100 câu'); end if;
  for target in select p.id from private.questions q cross join lateral (
      select id, status, answer, checked_parts from private.answer_proposals where question_version_id = q.current_version_id order by revision desc limit 1) p
    where q.external_id = any (p_questions) and p.status = 'verified'
      -- Câu đúng sai chưa đánh dấu đủ ý thì bỏ qua, quản trị mở từng câu để duyệt.
      and (p.answer ->> 'type' <> 'true_false_group' or p.checked_parts @> array(select jsonb_object_keys(p.answer -> 'statements'))) loop
    perform private.set_proposal_status(target, 'approved', me);
    total := total + 1;
  end loop;
  return total;
end $$;

-- Đề -------------------------------------------------------------------------------------

create or replace function public.admin_module(p_module text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.course_modules;
begin
  perform app.require_admin();
  select * into m from public.course_modules where code = p_module;
  if not found then perform app.fail(404, 'Không tìm thấy học phần'); end if;
  return jsonb_build_object('code', m.code, 'title', m.title,
    'lessons', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'title', title, 'status', status) order by position), '[]')
                from public.lessons where module_id = m.id),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('code', e.code, 'title', e.title, 'status', e.status, 'kind', e.kind, 'version', e.version, 'is_generated', e.mode = 'generated',
        'questions', (select coalesce(sum(private.section_size(id)), 0) from public.exam_sections where exam_id = e.id),
        'ready', (select count(*) from private.exam_items i where i.exam_id = e.id and i.included) - (select count(distinct question_code) from private.exam_problems(e.id)))
        order by e.position, e.code), '[]')
      from public.exams e where e.module_id = m.id and e.status <> 'archived'));
end $$;

create or replace function public.admin_exam(p_exam text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e public.exams;
begin
  perform app.require_admin();
  select * into e from public.exams where code = p_exam;
  if not found then perform app.fail(404, 'Không tìm thấy đề'); end if;
  return jsonb_build_object('code', e.code, 'title', e.title, 'status', e.status, 'kind', e.kind, 'version', e.version, 'is_generated', e.mode = 'generated',
    'duration_seconds', e.duration_seconds, 'max_attempts', e.max_attempts, 'answer_policy', e.answer_policy,
    'answers_released_at', e.answers_released_at, 'settings_confirmed_at', e.settings_confirmed_at,
    'items', (select coalesce(jsonb_agg(q.external_id order by i.position), '[]') from private.exam_items i join private.questions q on q.id = i.question_id where i.exam_id = e.id and i.included),
    'note', (select jsonb_build_object('source_text', n.source_text, 'text', case when n.content is null then null else private.blocks_text(n.content) end, 'confirmed_at', n.confirmed_at)
      from private.exam_notes n where n.exam_id = e.id),
    'rights', (select jsonb_agg(distinct jsonb_build_object('title', d.title, 'file_name', d.file_name, 'note', d.rights_note, 'confirmed_at', d.rights_confirmed_at))
      from private.exam_items i join private.question_sources s on s.question_id = i.question_id join private.source_documents d on d.id = s.source_document_id
      where i.exam_id = e.id and d.needs_rights_check),
    'topics', case when e.mode = 'generated' then (select jsonb_agg(jsonb_build_object('code', t.code, 'title', concat_ws(' › ', p.title, t.title)) order by coalesce(p.position, t.position), p.id is not null, t.position)
      from public.course_topics ct cross join lateral private.topic_tree(ct.topic_id) as tree(id) join public.topics t on t.id = tree.id left join public.topics p on p.id = t.parent_id
      where ct.course_id = e.course_id and (p.id is null or p.parent_id is null)) end,
    'sections', (select jsonb_agg(jsonb_build_object('position', s.position, 'title', s.title, 'type', s.question_type, 'scoring', s.scoring,
        'questions', private.section_size(s.id),
        'blueprint', (select coalesce(jsonb_agg(jsonb_build_object('topic', t.code, 'count', b.count) order by t.id is null, t.position), '[]')
          from private.exam_blueprints b left join public.topics t on t.id = b.topic_id where b.exam_section_id = s.id)) order by s.position)
      from public.exam_sections s where s.exam_id = e.id),
    'problems', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question_code, 'problem', p.problem) order by p.question_code nulls first, p.problem), '[]')
      from private.exam_problems(e.id) p));
end $$;

create or replace function public.admin_set_exam_status(p_exam text, p_status text, p_confirm_settings boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); found_problem text;
begin
  if p_status = 'published' and not p_confirm_settings then
    perform app.fail(400, 'Cần xác nhận thời gian và thang điểm trước khi mở');
  end if;
  if p_status = 'published' then
    select p.problem into found_problem from public.exams e cross join lateral private.exam_problems(e.id) p where e.code = p_exam and e.mode = 'generated' limit 1;
    if found then perform app.fail(409, found_problem); end if;
  end if;
  update public.exams set status = p_status,
      settings_confirmed_at = case when p_status = 'published' then now() else settings_confirmed_at end,
      settings_confirmed_by = case when p_status = 'published' then me else settings_confirmed_by end
    where code = p_exam;
  if not found then perform app.fail(404, 'Không tìm thấy đề'); end if;
end $$;

-- Hằng số đầu đề: quản trị sửa lại cho đúng rồi xác nhận. Lượt đã bắt đầu giữ bản cũ.
create function public.admin_confirm_exam_note(p_exam text, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin();
begin
  if private.text_blocks(p_text) is null then perform app.fail(400, 'Nội dung đang trống'); end if;
  update private.exam_notes n set content = private.text_blocks(p_text), confirmed_at = now(), confirmed_by = me
    from public.exams e where e.id = n.exam_id and e.code = p_exam;
  if not found then perform app.fail(404, 'Đề này không có hằng số đầu đề'); end if;
end $$;

create function public.admin_confirm_rights(p_exam text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin();
begin
  update private.source_documents d set rights_confirmed_at = now(), rights_confirmed_by = me
    where d.needs_rights_check and d.rights_confirmed_at is null and d.id in (
      select s.source_document_id from private.exam_items i join private.question_sources s on s.question_id = i.question_id
      join public.exams e on e.id = i.exam_id where e.code = p_exam);
end $$;

-- Lượt làm chụp lại câu, thang điểm và ma trận, nên ma trận đổi được cả khi đề đang mở.
drop trigger guard_structure on private.exam_blueprints;

-- p_rows: [{"topic": mã hoặc null, "count": n}]. Tổng số câu của phần phải giữ nguyên, để thang điểm không đổi.
create function public.admin_set_blueprint(p_exam text, p_section integer, p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); e public.exams; s public.exam_sections; expected integer;
begin
  select * into e from public.exams where code = p_exam for update;
  if not found or e.mode <> 'generated' then perform app.fail(404, 'Không tìm thấy đề tự tạo'); end if;
  select * into s from public.exam_sections where exam_id = e.id and position = p_section;
  if not found then perform app.fail(404, 'Không tìm thấy phần'); end if;
  expected := private.section_size(s.id);
  if jsonb_typeof(p_rows) is distinct from 'array' or exists (select 1 from jsonb_array_elements(p_rows) r where coalesce(r ->> 'count', '') !~ '^[1-9][0-9]?$')
     or (select sum((r ->> 'count')::integer) from jsonb_array_elements(p_rows) r) is distinct from expected then
    perform app.fail(400, 'Tổng số câu của phần này phải là ' || expected);
  end if;
  if (select count(distinct coalesce(r ->> 'topic', '')) from jsonb_array_elements(p_rows) r) <> jsonb_array_length(p_rows) then
    perform app.fail(400, 'Mỗi chuyên đề chỉ ghi một dòng');
  end if;
  delete from private.exam_blueprints where exam_section_id = s.id;
  insert into private.exam_blueprints (exam_section_id, topic_id, type, count)
    select s.id, t.id, s.question_type, (r ->> 'count')::integer from jsonb_array_elements(p_rows) r
    left join public.topics t on t.subject_id = e.subject_id and t.code = r ->> 'topic';
  if exists (select 1 from jsonb_array_elements(p_rows) r where r ->> 'topic' is not null
      and not exists (select 1 from public.topics t where t.subject_id = e.subject_id and t.code = r ->> 'topic')) then
    perform app.fail(400, 'Không có chuyên đề này');
  end if;
  -- Đề đang mở thì ma trận mới phải tạo được đề ngay. Lượt đã làm giữ nguyên bộ câu và điểm.
  if e.status = 'published' and private.blueprint_problem(e.id) is not null then perform app.fail(409, private.blueprint_problem(e.id)); end if;
end $$;

create or replace function public.class_report(p_class uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); student uuid;
begin
  if not (app.teaches_class(p_class) or app.is_admin()) then perform app.fail(403, 'Bạn không phụ trách lớp này'); end if;
  for student in select student_id from public.class_students where class_id = p_class and left_at is null loop
    perform private.finalize_expired(student);
  end loop;
  return jsonb_build_object('name', (select name from public.classes where id = p_class),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.full_name,
        'attempts', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', coalesce(e.title, t.title, 'Luyện lại câu sai'), 'score', t.score,
            'max_score', t.max_score, 'status', t.status, 'submitted_at', t.submitted_at) order by t.started_at desc), '[]')
          from (select * from public.attempts a where a.student_id = p.user_id and not a.is_preview
              and (app.is_admin() or app.teaches_student(a.student_id, a.subject_id)) order by a.started_at desc limit 50) t
          left join public.exams e on e.id = t.exam_id)) order by p.full_name), '[]')
      from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = p_class and s.left_at is null));
end $$;

-- Import -----------------------------------------------------------------------------------
-- Bản cũ xử lý các loại dữ liệu cũ. Hàm mới nhận thêm: topic, group, reference, duplicate, note, generated_exam.

alter function public.import_content(text, jsonb, boolean) rename to import_base;
alter function public.import_base(text, jsonb, boolean) set schema private;

create function private.import_row(p_kind text, item jsonb, p_apply boolean, out action text, out message text)
language plpgsql set search_path = '' as $$
declare
  row_code text := item ->> 'code'; subject uuid; parent uuid; document uuid; found_id uuid; version_id uuid; other uuid; section uuid;
  existing record; current_version private.question_versions; part jsonb; same_details boolean;
begin
  action := 'insert';
  case p_kind
  when 'source' then
    select * into existing from private.source_documents where external_id = row_code;
    if found then
      action := case when existing.sha256 is not distinct from item ->> 'sha256' and existing.file_name = item ->> 'file_name' then 'skip' else 'error' end;
      message := case when action = 'error' then 'Đã có nguồn cùng mã nhưng khác tệp' end;
    elsif p_apply then
      insert into private.source_documents (external_id, subject_id, title, file_name, sha256, page_count, publisher, answer_availability, rights_note, needs_rights_check)
        select row_code, s.id, item ->> 'title', item ->> 'file_name', item ->> 'sha256', (item ->> 'page_count')::integer, item ->> 'author',
          coalesce(item ->> 'answers', 'none'), item ->> 'rights_note', coalesce((item ->> 'needs_rights_check')::boolean, false)
        from public.subjects s where s.code = item ->> 'subject';
    end if;
  when 'topic' then
    select id into subject from public.subjects s where s.code = item ->> 'subject';
    select t.*, p.code as parent into existing from public.topics t left join public.topics p on p.id = t.parent_id where t.subject_id = subject and t.code = item ->> 'code';
    if found then
      action := case when existing.parent is not distinct from item ->> 'parent' then 'skip' else 'error' end;
      message := case when action = 'error' then 'Chuyên đề đã nằm ở nhánh khác' end;
    elsif p_apply then
      if item ->> 'parent' is not null then select t.id into strict parent from public.topics t where t.subject_id = subject and t.code = item ->> 'parent'; end if;
      insert into public.topics (subject_id, parent_id, code, title, position) values (subject, parent, row_code, item ->> 'title', (item ->> 'position')::integer) returning id into found_id;
      if parent is null then
        insert into public.course_topics (course_id, topic_id, subject_id, position)
          select c.id, found_id, subject, (item ->> 'position')::integer from public.courses c where c.code = item ->> 'course';
        if not found then raise exception 'Không có khóa học %', item ->> 'course'; end if;
      end if;
    end if;
  when 'group' then
    select g.id, v.content_hash into existing from private.question_groups g
      join private.question_group_versions v on v.group_id = g.id and v.version = 1 where g.external_id = row_code;
    if found then
      -- Bản đầu tiên là bản từ gói. Giống thì bỏ qua, kể cả khi quản trị đã sửa ở phiên bản sau.
      action := case when existing.content_hash = private.content_hash(item -> 'content', '[]') then 'skip' else 'error' end;
      message := case when action = 'error' then 'Dữ kiện chung khác bản đã nhập, hãy sửa ở trang duyệt câu' end;
    elsif p_apply then
      insert into private.question_groups (external_id, subject_id, kind, source_document_id, page_start, page_end)
        select row_code, d.subject_id, 'shared_context', d.id, (item ->> 'page')::integer, (item ->> 'page')::integer
        from private.source_documents d where d.external_id = item ->> 'source' returning id into strict found_id;
      perform private.add_group_version(found_id, item -> 'content');
    end if;
  when 'question' then
    select * into existing from private.questions where external_id = row_code;
    if found then
      select * into current_version from private.question_versions where id = existing.current_version_id;
      same_details := (existing.difficulty, existing.expected_seconds, existing.duplicate_cluster, existing.is_vetted) is not distinct from
        ((item ->> 'difficulty')::smallint, (item ->> 'seconds')::integer, item ->> 'cluster', coalesce((item ->> 'is_vetted')::boolean, false));
      if existing.type <> item ->> 'type' then action := 'error'; message := 'Câu đã có với dạng khác';
      elsif exists (select 1 from private.question_versions v where v.question_id = existing.id and v.content_hash = private.content_hash(item -> 'stem', item -> 'parts')) then
        action := case when same_details then 'skip' else 'update' end;
      elsif current_version.origin = 'teacher' then
        action := 'skip'; message := 'Quản trị đã sửa câu này, giữ bản sửa tay';
      else
        action := 'update'; message := 'Nội dung khác bản đã nhập: tạo phiên bản mới, phải duyệt lại';
        if p_apply then
          version_id := private.add_version(existing.id, item -> 'stem', item -> 'parts', item ->> 'search_text');
          update private.questions set current_version_id = version_id, review_status = 'normalized' where id = existing.id;
          update private.exam_items i set question_version_id = version_id from public.exams e where i.question_id = existing.id and e.id = i.exam_id and e.status = 'draft';
        end if;
      end if;
      if action = 'update' and p_apply then
        update private.questions set difficulty = (item ->> 'difficulty')::smallint, expected_seconds = (item ->> 'seconds')::integer,
          duplicate_cluster = item ->> 'cluster', is_vetted = coalesce((item ->> 'is_vetted')::boolean, false) where id = existing.id;
      end if;
    elsif p_apply then
      select d.id, d.subject_id into strict document, subject from private.source_documents d where d.external_id = item ->> 'source';
      if item ->> 'group' is not null then select id into strict parent from private.question_groups where external_id = item ->> 'group'; end if;
      insert into private.questions (external_id, subject_id, type, group_id, group_position, difficulty, expected_seconds, duplicate_cluster, is_vetted, classified_by)
        values (row_code, subject, item ->> 'type', parent, (item ->> 'group_position')::integer, (item ->> 'difficulty')::smallint, (item ->> 'seconds')::integer,
          item ->> 'cluster', coalesce((item ->> 'is_vetted')::boolean, false), case when item ->> 'topic' is not null then 'tool' end) returning id into found_id;
      insert into private.question_sources (question_id, source_document_id, page_start, page_end, label, unit, ordinal, regions)
        values (found_id, document, (item ->> 'page_start')::integer, (item ->> 'page_end')::integer, item ->> 'label', item ->> 'unit', (item ->> 'ordinal')::integer, nullif(item -> 'regions', 'null'));
      version_id := private.add_version(found_id, item -> 'stem', item -> 'parts', item ->> 'search_text');
      update private.questions set current_version_id = version_id, review_status = item ->> 'status' where id = found_id;
      insert into private.question_topics (question_id, topic_id, subject_id, is_primary)
        select found_id, m.topic_id, subject, true from public.course_modules m where item ->> 'topic' is null and m.code = item ->> 'module' and m.topic_id is not null
        union all select found_id, t.id, subject, true from public.topics t where t.subject_id = subject and t.code = item ->> 'topic';
    end if;
  when 'reference' then
    select q.id, r.role, r.source_text, m.external_id as media into existing from private.questions q
      left join private.question_references r on r.question_id = q.id and r.role = item ->> 'role' left join private.media_assets m on m.id = r.media_id
      where q.external_id = item ->> 'question';
    found_id := existing.id;
    select id into other from private.media_assets where external_id = item ->> 'media';
    if existing.role is not null then
      action := case when existing.source_text = item ->> 'text' and existing.media is not distinct from item ->> 'media' then 'skip' else 'update' end;
    end if;
    if p_apply and action <> 'skip' then
      if found_id is null or (item ->> 'media' is not null and other is null) then raise exception 'Ảnh đối chiếu %: thiếu câu hoặc ảnh', item ->> 'code'; end if;
      insert into private.question_references (question_id, role, media_id, source_text, position)
        values (found_id, item ->> 'role', other, item ->> 'text', item -> 'position')
        on conflict (question_id, role) do update set media_id = excluded.media_id, source_text = excluded.source_text, position = excluded.position;
    end if;
  when 'answer' then
    select q.id, q.type, q.current_version_id, v.origin into existing from private.questions q
      left join private.question_versions v on v.id = q.current_version_id where q.external_id = item ->> 'question';
    if not found then
      if p_apply then raise exception 'Không có câu %', item ->> 'question'; end if;
    -- Đã từng nhập cho bản đang dùng, hoặc quản trị đã sửa câu sau khi nhập.
    elsif exists (select 1 from private.answer_proposals p join private.question_versions v on v.id = p.question_version_id where v.question_id = existing.id
        and (v.id = existing.current_version_id or existing.origin = 'teacher') and p.answer = private.import_answer(existing.type, item -> 'answer') and p.explanation = item ->> 'explanation') then action := 'skip';
    elsif p_apply then
      perform private.add_proposal(existing.current_version_id, private.import_answer(existing.type, item -> 'answer'), item ->> 'explanation', item ->> 'provenance', null);
    end if;
  when 'duplicate' then
    select least(a.id, b.id), greatest(a.id, b.id) into found_id, other from private.questions a, private.questions b where a.external_id = item ->> 'a' and b.external_id = item ->> 'b';
    if exists (select 1 from private.duplicate_candidates where question_id = found_id and other_question_id = other) then action := 'skip';
    elsif p_apply then
      if found_id is null then raise exception 'Cặp trùng %: thiếu câu', row_code; end if;
      insert into private.duplicate_candidates (question_id, other_question_id, score) values (found_id, other, (item ->> 'score')::numeric);
    end if;
  when 'note' then
    select n.source_text into existing from private.exam_notes n join public.exams e on e.id = n.exam_id where e.code = item ->> 'code';
    if found then
      action := case when existing.source_text = item ->> 'text' then 'skip' else 'error' end;
      message := case when action = 'error' then 'Hằng số đầu đề khác bản đã nhập, hãy sửa ở trang của đề' end;
    elsif p_apply then
      insert into private.exam_notes (exam_id, source_text) select e.id, item ->> 'text' from public.exams e where e.code = item ->> 'code';
      if not found then raise exception 'Không có đề %', row_code; end if;
    end if;
  when 'generated_exam' then
    if exists (select 1 from public.exams e where e.code = item ->> 'code') then action := 'skip'; -- ma trận do quản trị chỉnh sau khi nhập
    elsif p_apply then
      insert into public.exams (subject_id, course_id, module_id, mode, kind, code, title, position, duration_seconds)
        select c.subject_id, c.id, m.id, 'generated', 'exam', item ->> 'code', item ->> 'title', (item ->> 'position')::integer, (item ->> 'duration_seconds')::integer
        from public.course_modules m join public.courses c on c.id = m.course_id where m.code = item ->> 'module' returning id into strict found_id;
      for part in select value || jsonb_build_object('position', ordinality) from jsonb_array_elements(item -> 'sections') with ordinality loop
        insert into public.exam_sections (exam_id, position, title, question_type, scoring)
          values (found_id, (part ->> 'position')::integer, part ->> 'title', part ->> 'type', part -> 'scoring') returning id into section;
        insert into private.exam_blueprints (exam_section_id, type, count) values (section, part ->> 'type', (part ->> 'count')::integer);
      end loop;
    end if;
  else raise exception 'Loại dữ liệu không hỗ trợ: %', p_kind;
  end case;
end $$;

create function public.import_content(p_kind text, p_rows jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare item jsonb; result record; report jsonb := '[]';
begin
  if p_kind in ('course', 'module', 'media', 'lesson', 'issue', 'exam') then return private.import_base(p_kind, p_rows, p_apply); end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    select * into result from private.import_row(p_kind, item, p_apply);
    report := report || jsonb_build_object('id', item ->> 'code', 'action', result.action, 'message', result.message);
  end loop;
  if p_apply and report @> '[{"action": "error"}]' then
    raise exception 'Có xung đột, chưa ghi gì: %', (select value from jsonb_array_elements(report) where value ->> 'action' = 'error' limit 1);
  end if;
  return report;
end $$;

-- Đếm lại theo khóa học, dùng khi một khóa có nhiều tài liệu nguồn.
create function public.import_course_counts(p_course text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with course as (select id, subject_id from public.courses where code = p_course),
  tree as (select t.id from public.course_topics ct cross join lateral private.topic_tree(ct.topic_id) as t(id) where ct.course_id = (select id from course)),
  bank as (select distinct q.* from private.questions q join private.question_topics qt on qt.question_id = q.id where qt.topic_id in (select id from tree)),
  docs as (select distinct s.source_document_id as id from private.question_sources s join bank on bank.id = s.question_id)
  select jsonb_build_object(
    'sources', (select count(*) from docs), 'topics', (select count(*) from tree),
    'exams', (select count(*) from public.exams where course_id = (select id from course) and mode = 'fixed'),
    'exam_items', (select count(*) from private.exam_items i join public.exams e on e.id = i.exam_id where e.course_id = (select id from course)),
    'questions', (select count(*) from bank), 'vetted', (select count(*) from bank where is_vetted), 'blocked', (select count(*) from bank where review_status = 'needs_review'),
    'approved', (select count(*) from bank where review_status = 'approved'),
    'parts', (select count(*) from private.question_parts p join bank on bank.current_version_id = p.question_version_id),
    'groups', (select count(distinct group_id) from bank),
    'answers', (select count(distinct v.question_id) from private.answer_proposals p join private.question_versions v on v.id = p.question_version_id join bank on bank.id = v.question_id),
    'issues', (select count(*) from private.review_issues r join bank on bank.id = r.question_id where r.external_id is not null),
    'references', (select count(*) from private.question_references r join bank on bank.id = r.question_id),
    'duplicates', (select count(*) from private.duplicate_candidates d join bank on bank.id = d.question_id),
    'notes', (select count(*) from private.exam_notes n join public.exams e on e.id = n.exam_id where e.course_id = (select id from course)),
    'media', (select count(*) from private.media_assets where source_document_id in (select id from docs)),
    'media_verified', (select count(*) from private.media_assets where source_document_id in (select id from docs) and verified_at is not null),
    'types', (select jsonb_object_agg(type, n) from (select type, count(*) n from bank group by type) t))
$$;

-- Supabase tự cấp quyền cho hàm mới trong public, nên thu hồi trước rồi mới cấp đúng vai trò.
revoke all on function public.import_content(text, jsonb, boolean), public.import_course_counts(text) from public, anon, authenticated;
grant execute on function public.import_content(text, jsonb, boolean), public.import_course_counts(text) to service_role;
do $$
declare fn text;
begin
  for fn in select p.oid::regprocedure::text from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace and (p.proname like 'admin\_%' or p.proname in ('class_report', 'practice_options', 'start_practice', 'my_skills')) loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end $$;
