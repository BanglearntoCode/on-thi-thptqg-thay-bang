-- Bổ sung cho ngân hàng câu hỏi chung: dữ kiện dùng chung, ảnh đối chiếu nguồn, phân loại theo độ khó,
-- hằng số in đầu đề, luyện theo chuyên đề và đề ngẫu nhiên theo ma trận. Môn đầu tiên dùng tới: Vật lý.

-- Bảng và cột ---------------------------------------------------------------------

alter table private.source_documents
  alter column sha256 drop not null,
  add column needs_rights_check boolean not null default false,
  add column rights_confirmed_at timestamptz,
  add column rights_confirmed_by uuid;
comment on column private.source_documents.sha256 is 'Null khi gói học liệu chỉ có dữ liệu đã tách, không kèm PDF gốc';
comment on column private.source_documents.needs_rights_check is 'true: chưa mở được cho học sinh tới khi quản trị xác nhận quyền sử dụng tài liệu';

alter table private.question_groups drop constraint question_groups_external_id_check;
alter table private.question_groups add constraint question_groups_external_id_check
  check (external_id ~ '^[A-Za-z0-9]+([.-][A-Za-z0-9]+)*$');

alter table private.questions
  add column difficulty smallint check (difficulty between 1 and 4),
  add column expected_seconds integer check (expected_seconds > 0),
  add column duplicate_cluster text,
  add column is_vetted boolean not null default false;
comment on column private.questions.duplicate_cluster is 'Các câu gần giống nhau có cùng giá trị. Một đề tự tạo chỉ lấy một câu mỗi nhóm.';
comment on column private.questions.is_vetted is 'Công cụ tạo gói đã biên tập và tính lại. Chỉ dùng cho phòng thi thử của quản trị, không phải là đã duyệt.';
create index on private.questions (subject_id, duplicate_cluster);

alter table private.question_versions add column origin text not null default 'import' check (origin in ('import', 'teacher'));

-- Ảnh cắt từ đề và từ lời giải, chữ trích thô: chỉ để đối chiếu.
create table private.question_references (
  question_id uuid not null references private.questions (id) on delete cascade,
  role text not null check (role in ('prompt', 'solution')),
  media_id uuid references private.media_assets (id),
  source_text text not null default '',
  position jsonb,
  primary key (question_id, role)
);
create index on private.question_references (media_id);
comment on column private.question_references.position is 'Vị trí trong PDF: page, y, end_page, end_y. Trang đếm từ 1, y là tỉ lệ chiều cao trang.';

-- Hằng số in ở đầu đề ("Cho biết: R = 8,31..."). Chưa xác nhận thì đề chưa mở được.
create table private.exam_notes (
  exam_id uuid primary key references public.exams (id) on delete cascade,
  source_text text not null,
  content jsonb check (app.is_content(content)),
  confirmed_at timestamptz,
  confirmed_by uuid,
  check (confirmed_at is null or confirmed_by is not null)
);

alter table private.exam_blueprints alter column topic_id drop not null;
comment on column private.exam_blueprints.topic_id is 'Null: lấy từ mọi chuyên đề của khóa';

alter table private.answer_proposals add column checked_parts text[] not null default '{}';
comment on column private.answer_proposals.checked_parts is 'Câu đúng sai: các ý quản trị đã đối chiếu. Đủ mọi ý mới duyệt được.';

alter table private.attempt_items add column note jsonb;
alter table public.attempts add column title text, add column settings jsonb;
comment on column public.attempts.settings is 'Khóa, bộ lọc và hạt giống ngẫu nhiên của lượt luyện hoặc đề tự tạo, để tạo lại đúng danh sách câu';

alter table private.question_references enable row level security;
alter table private.exam_notes enable row level security;
create trigger write_audit after insert or update or delete on private.exam_blueprints for each row execute function app.write_audit();

-- Nội dung ---------------------------------------------------------------------------

-- Lời giải viết dạng chữ; dòng "[ảnh MÃ]" là một ảnh.
create function private.text_blocks(value text) returns jsonb
language sql immutable set search_path = '' as $$
  with lines as (
    select n, line, (regexp_match(btrim(normalize(line, NFC)), '^\[ảnh ([A-Za-z0-9.-]+)\]$'))[1] as media
    from regexp_split_to_table(value, E'\n') with ordinality as t(line, n)
  ), grouped as (
    select *, count(media) over (order by n) * 2 + (media is null)::integer as part from lines
  ), blocks as (
    select min(n) as n, case when max(media) is not null then jsonb_build_object('kind', 'media', 'media_id', max(media))
      else jsonb_build_object('kind', 'text', 'text', btrim(string_agg(line, E'\n' order by n), E' \n\r')) end as block
    from grouped group by part
  )
  select jsonb_agg(block order by n) from blocks where block ->> 'kind' = 'media' or block ->> 'text' <> ''
$$;

create function private.blocks_text(content jsonb) returns text
language sql immutable set search_path = '' as $$
  select coalesce(string_agg(case value ->> 'kind' when 'text' then value ->> 'text' when 'formula' then '$' || (value ->> 'latex') || '$'
    when 'media' then '[ảnh ' || (value ->> 'media_id') || ']' end, E'\n' order by ordinality), '')
  from jsonb_array_elements(content) with ordinality
$$;

create or replace function private.question_payload(version_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('type', q.type, 'stem', v.stem,
    'parts', (select coalesce(jsonb_agg(jsonb_build_object('kind', p.kind, 'key', p.key, 'content', p.content) order by p.position), '[]')
              from private.question_parts p where p.question_version_id = v.id),
    'context', (select jsonb_build_object('id', g.id, 'content', g.stimulus) from private.question_group_versions g where g.id = v.group_version_id),
    'media', private.media_payload(array(select media_id from private.question_media where question_version_id = v.id
      union select media_id from private.question_group_media where group_version_id = v.group_version_id)))
  from private.question_versions v join private.questions q on q.id = v.question_id where v.id = version_id
$$;

-- Học sinh đọc được: ảnh trong câu và dữ kiện của lượt làm; ảnh lời giải khi đáp án của lượt đó đã mở.
create or replace function app.can_read_media(object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.media_assets m where m.storage_path = object_name and (
      app.is_admin() or app.teaches_subject(m.subject_id)
      or exists (select 1 from private.question_media qm
        join private.attempt_items i on i.question_version_id = qm.question_version_id
        join public.attempts t on t.id = i.attempt_id
        where qm.media_id = m.id and t.student_id = app.current_user_id())
      or exists (select 1 from private.question_group_media gm
        join private.question_versions v on v.group_version_id = gm.group_version_id
        join private.attempt_items i on i.question_version_id = v.id
        join public.attempts t on t.id = i.attempt_id
        where gm.media_id = m.id and t.student_id = app.current_user_id())
      or exists (select 1 from private.question_references r
        join private.question_versions v on v.question_id = r.question_id
        join private.solutions s on s.question_version_id = v.id
        join private.attempt_items i on i.question_version_id = v.id
        join public.attempts t on t.id = i.attempt_id
        where r.media_id = m.id and t.student_id = app.current_user_id()
          and m.external_id in (select private.media_ids(s.content)) and app.answers_open(t.id))
      or exists (select 1 from private.lesson_media lm join public.lessons l on l.id = lm.lesson_id
        where lm.media_id = m.id and l.status = 'published' and app.has_module_access(l.module_id))))
$$;

create function private.latest_group_version(target_group uuid) returns uuid
language sql stable set search_path = '' as $$
  select id from private.question_group_versions where group_id = target_group order by version desc limit 1
$$;

create function private.add_group_version(target_group uuid, new_content jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare created uuid;
begin
  insert into private.question_group_versions (group_id, version, stimulus, content_hash)
    select target_group, coalesce(max(version), 0) + 1, new_content, private.content_hash(new_content, '[]')
    from private.question_group_versions where group_id = target_group returning id into created;
  insert into private.question_group_media (group_version_id, media_id)
    select created, m.id from private.media_assets m join private.question_groups g on g.id = target_group and g.subject_id = m.subject_id
    where m.external_id in (select private.media_ids(new_content));
  if (select count(*) from private.question_group_media where group_version_id = created) <> (select count(distinct x) from private.media_ids(new_content) x) then
    raise exception 'Dữ kiện chung nhắc tới ảnh không có trong kho' using errcode = 'check_violation';
  end if;
  update private.question_group_versions set sealed_at = now() where id = created;
  return created;
end $$;

drop function private.add_version(uuid, jsonb, jsonb, text);
create function private.add_version(target_question uuid, new_stem jsonb, new_parts jsonb, new_search_text text, new_origin text default 'import') returns uuid
language plpgsql set search_path = '' as $$
declare created uuid;
begin
  insert into private.question_versions (question_id, version, stem, content_hash, search_text, origin, group_version_id)
    select q.id, (select coalesce(max(version), 0) + 1 from private.question_versions where question_id = q.id), new_stem,
      private.content_hash(new_stem, new_parts), coalesce(new_search_text, ''), new_origin, private.latest_group_version(q.group_id)
    from private.questions q where q.id = target_question returning id into created;
  insert into private.question_parts (question_version_id, kind, key, content, position)
    select created, value ->> 'kind', value ->> 'key', nullif(value -> 'content', 'null'), ordinality
    from jsonb_array_elements(new_parts) with ordinality;
  insert into private.question_media (question_version_id, media_id)
    select distinct created, m.id from private.media_assets m join private.questions q on q.id = target_question and q.subject_id = m.subject_id
    where m.external_id in (select private.media_ids(new_stem) union
      select private.media_ids(value -> 'content') from jsonb_array_elements(new_parts) where jsonb_typeof(value -> 'content') = 'array');
  update private.question_versions set sealed_at = now() where id = created;
  return created;
end $$;

-- Điều kiện mở đề -------------------------------------------------------------------------

create function private.section_size(target_section uuid) returns integer
language sql stable set search_path = '' as $$
  select coalesce(nullif((select count(*) from private.exam_items where exam_section_id = target_section and included), 0),
    (select sum(count) from private.exam_blueprints where exam_section_id = target_section), 0)::integer
$$;

create function private.topic_tree(root uuid) returns setof uuid
language sql stable set search_path = '' as $$
  with recursive tree as (select root as id union select t.id from public.topics t join tree on t.parent_id = tree.id)
  select id from tree
$$;

create function private.rights_pending(target_question uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.question_sources s join private.source_documents d on d.id = s.source_document_id
    where s.question_id = target_question and d.needs_rights_check and d.rights_confirmed_at is null)
$$;

-- Câu dùng được cho luyện chuyên đề và đề tự tạo. preview: nhóm câu gói đã kiểm tra, chỉ cho quản trị.
create function private.practice_pool(target_course uuid, preview boolean)
returns table (question_id uuid, version_id uuid, code text, type text, difficulty smallint, cluster text, unit text, unit_position integer, topic_id uuid)
language sql stable set search_path = '' as $$
  with course_tree as (
    select tree.id from public.course_topics ct cross join lateral private.topic_tree(ct.topic_id) as tree(id) where ct.course_id = target_course
  )
  select q.id, q.current_version_id, q.external_id, q.type, q.difficulty, coalesce(q.duplicate_cluster, q.external_id),
      coalesce(g.external_id, q.external_id), coalesce(q.group_position, 0), qt.topic_id
  from private.questions q
  join private.question_topics qt on qt.question_id = q.id and qt.is_primary
  left join private.question_groups g on g.id = q.group_id
  where qt.topic_id in (select id from course_tree)
    and q.type in ('single_choice', 'true_false_group', 'short_answer')
    and not exists (select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id
      where qm.question_version_id = q.current_version_id and m.verified_at is null)
    and case when preview then q.is_vetted and q.review_status in ('normalized', 'approved') and (
        exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing')
        or exists (select 1 from private.answer_proposals p where p.question_version_id = q.current_version_id and p.status <> 'rejected'))
      else q.review_status = 'approved'
        and exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing')
        and not exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null)
        and not exists (select 1 from private.exam_items i join private.exam_notes n on n.exam_id = i.exam_id where i.question_id = q.id and n.confirmed_at is null)
        and not private.rights_pending(q.id) end
$$;

-- Chọn câu theo từng dòng yêu cầu. Cùng hạt giống và cùng kho câu thì ra cùng danh sách.
-- Không lấy hai câu gần trùng; câu chung dữ kiện đi liền nhau. Thiếu câu thì báo rõ, không tự nới điều kiện.
-- rules: [{"section", "type", "topic", "difficulty": [..], "count", "mistakes"}]
create function private.pick_questions(target_course uuid, rules jsonb, seed text, preview boolean, student uuid)
returns table (rule integer, version_id uuid)
language plpgsql stable set search_path = '' as $$
declare
  item record; candidate record; wanted integer; taken integer;
  used_clusters text[] := '{}'; used_questions uuid[] := '{}'; picks uuid[]; problems text[] := '{}';
begin
  for item in select r.value as r, r.ordinality::integer as n, t.id as topic, t.title from jsonb_array_elements(rules) with ordinality r
      left join public.courses c on c.id = target_course
      left join public.topics t on t.subject_id = c.subject_id and t.code = r.value ->> 'topic' order by r.ordinality loop
    if item.r ->> 'topic' is not null and item.topic is null then perform app.fail(400, 'Không có chuyên đề này'); end if;
    wanted := (item.r ->> 'count')::integer; taken := 0; picks := '{}';
    for candidate in
      select array_agg(p.version_id order by p.unit_position) as versions, array_agg(p.question_id) as questions, array_agg(p.cluster) as clusters, count(*)::integer as size
      from private.practice_pool(target_course, preview) p
      where (item.r ->> 'type' is null or p.type = item.r ->> 'type')
        and (item.topic is null or p.topic_id in (select private.topic_tree(item.topic)))
        and (coalesce(jsonb_array_length(nullif(item.r -> 'difficulty', 'null')), 0) = 0 or item.r -> 'difficulty' @> to_jsonb(p.difficulty))
        and (not coalesce((item.r ->> 'mistakes')::boolean, false) or exists (
          select 1 from public.mistakes m where m.student_id = student and m.question_id = p.question_id and m.mastered_at is null))
      group by p.unit order by md5(seed || ':' || p.unit), p.unit
    loop
      exit when taken = wanted;
      continue when taken + candidate.size > wanted or candidate.clusters && used_clusters or candidate.questions && used_questions;
      picks := picks || candidate.versions; taken := taken + candidate.size;
      used_clusters := used_clusters || candidate.clusters; used_questions := used_questions || candidate.questions;
    end loop;
    if taken < wanted then
      problems := problems || format('%s%s: cần %s câu, chỉ chọn được %s', coalesce(item.r ->> 'section', 'Bộ câu này'),
        coalesce(', chuyên đề ' || item.title, ''), wanted, taken);
    end if;
    return query select item.n, v from unnest(picks) v;
  end loop;
  if cardinality(problems) > 0 then perform app.fail(409, 'Chưa đủ câu. ' || array_to_string(problems, '; ')); end if;
end $$;

create function private.blueprint_rules(target_exam uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('section', s.title, 'section_id', s.id, 'type', b.type, 'topic', t.code, 'count', b.count)
    order by s.position, t.id is null, t.position, t.code), '[]')
  from private.exam_blueprints b join public.exam_sections s on s.id = b.exam_section_id left join public.topics t on t.id = b.topic_id
  where s.exam_id = target_exam
$$;

create function private.blueprint_problem(target_exam uuid) returns text
language plpgsql stable set search_path = '' as $$
begin
  perform private.pick_questions(e.course_id, private.blueprint_rules(e.id), 'kiem-tra', false, null) from public.exams e where e.id = target_exam;
  return null;
exception when others then return sqlerrm;
end $$;

create or replace function private.exam_problems(target_exam uuid) returns table (question_code text, problem text)
language sql stable set search_path = '' as $$
  with items as (
    select q.id, q.external_id as code, q.type, q.review_status, q.current_version_id, i.question_version_id as version_id,
           v.sealed_at, s.question_type
    from private.exam_items i
    join private.questions q on q.id = i.question_id
    join private.question_versions v on v.id = i.question_version_id
    join public.exam_sections s on s.id = i.exam_section_id
    where i.exam_id = target_exam and i.included
  )
  select null, 'Phần "' || s.title || '" chưa có câu hỏi' from public.exam_sections s
    where s.exam_id = target_exam and private.section_size(s.id) = 0
  union all select null, 'Đề chưa có phần nào'
    where not exists (select 1 from public.exam_sections where exam_id = target_exam)
  union all select null, 'Phần "' || s.title || '" thiếu thang điểm cho câu đúng sai' from public.exam_sections s
    where s.exam_id = target_exam and s.question_type = 'true_false_group'
      and jsonb_array_length(coalesce(s.scoring -> 'true_false_scale', '[]')) = 0
  union all select null, 'Chưa xác nhận các hằng số in ở đầu đề' from private.exam_notes where exam_id = target_exam and confirmed_at is null
  union all select null, 'Chưa xác nhận quyền sử dụng tài liệu nguồn' where exists (select 1 from items where private.rights_pending(items.id))
  union all select null, p.problem from (select private.blueprint_problem(e.id) as problem from public.exams e where e.id = target_exam and e.mode = 'generated') p
    where p.problem is not null
  union all select code, 'Nội dung chưa duyệt' from items where review_status <> 'approved'
  union all select code, 'Đề đang dùng phiên bản cũ của câu' from items where current_version_id is distinct from version_id
  union all select code, 'Phiên bản câu chưa khóa' from items where sealed_at is null
  union all select code, 'Chưa có đáp án được duyệt' from items i where not exists (
    select 1 from private.answer_keys k where k.question_version_id = i.version_id and k.status <> 'missing')
  union all select code, 'Còn cờ kiểm duyệt chưa xử lý' from items i where exists (
    select 1 from private.review_issues r where r.question_id = i.id and r.resolved_at is null)
  union all select code, 'Thiếu ảnh' from items i where exists (
    select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id
    where qm.question_version_id = i.version_id and m.verified_at is null)
  union all select code, 'Dạng câu không khớp với phần' from items where question_type is not null and question_type <> type
  union all select code, 'Dạng câu này chưa làm được trên website' from items
    where type not in ('single_choice', 'true_false_group', 'short_answer')
$$;

-- Làm bài ---------------------------------------------------------------------------------

create or replace function private.exam_card(e public.exams) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', e.code, 'title', e.title, 'kind', e.kind, 'duration_seconds', e.duration_seconds,
    'state', case when e.status <> 'published' then 'draft' when app.has_exam_access(e.id) then 'open' else 'locked' end,
    'questions', (select coalesce(sum(private.section_size(id)), 0) from public.exam_sections where exam_id = e.id),
    'types', (select coalesce(jsonb_agg(jsonb_build_object('type', s.question_type, 'count', private.section_size(s.id)) order by s.position), '[]')
      from public.exam_sections s where s.exam_id = e.id),
    'open_attempt', (select t.id from public.attempts t where t.exam_id = e.id and t.student_id = app.current_user_id()
                     and t.status = 'in_progress' and (t.expires_at is null or t.expires_at > now()) limit 1),
    'attempts', count(t.id), 'best_score', max(t.score), 'max_score', max(t.max_score))
  from (select 1) one left join public.attempts t on t.exam_id = e.id and t.student_id = app.current_user_id()
    and t.status <> 'in_progress' and not t.is_preview
$$;

create or replace function public.exam_intro(p_exam text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.exams; me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  select * into e from public.exams where code = p_exam and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy bài'); end if;
  return private.exam_card(e) || jsonb_build_object(
    'can_preview', app.is_admin(), 'is_generated', e.mode = 'generated',
    'max_attempts', e.max_attempts, 'answer_policy', e.answer_policy,
    'total_points', (select sum(private.max_points(coalesce(s.question_type, 'single_choice'), s.scoring) * private.section_size(s.id))
      from public.exam_sections s where s.exam_id = e.id),
    'sections', (select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'type', s.question_type, 'scoring', s.scoring,
        'questions', private.section_size(s.id)) order by s.position), '[]')
      from public.exam_sections s where s.exam_id = e.id),
    'module', (select jsonb_build_object('code', code, 'title', title) from public.course_modules where id = e.module_id),
    'course', (select jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'subject', s.code)
               from public.courses c join public.subjects s on s.id = c.subject_id where c.id = e.course_id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'submitted_at', t.submitted_at, 'score', t.score,
        'max_score', t.max_score, 'status', t.status) order by t.submitted_at desc), '[]')
      from (select * from public.attempts where exam_id = e.id and student_id = me and status <> 'in_progress' and not is_preview
            order by submitted_at desc limit 10) t));
end $$;

-- Hằng số đầu đề mà câu cần tới, kể cả khi câu được luyện riêng. Bản chưa xác nhận chỉ hiện khi quản trị làm thử.
create function private.question_note(target_version uuid, target_exam uuid, preview boolean) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(n.content, case when preview then private.text_blocks(n.source_text) end)
  from private.exam_items i join private.exam_notes n on n.exam_id = i.exam_id
  join private.question_versions v on v.question_id = i.question_id
  where v.id = target_version and (target_exam is null or i.exam_id = target_exam) and (preview or n.confirmed_at is not null)
  order by i.exam_id limit 1
$$;

-- Thêm một câu vào lượt làm, chụp lại đáp án và thang điểm tại lúc này.
create function private.add_attempt_item(target uuid, target_section uuid, version_id uuid, item_position integer, title text, item_scoring jsonb, item_note jsonb, preview boolean)
returns void language sql set search_path = '' as $$
  insert into private.attempt_items (attempt_id, exam_section_id, question_version_id, position, section_title, scoring, answer_key, answer_revision, note)
  select target, target_section, version_id, item_position, title, item_scoring, coalesce(k.answer, d.answer), k.revision, item_note
  from (select 1) one
  left join private.answer_keys k on k.question_version_id = version_id and k.status <> 'missing'
  left join lateral (select p.answer from private.answer_proposals p where preview and p.question_version_id = version_id
    and p.status <> 'rejected' order by p.revision desc limit 1) d on true
$$;

create or replace function private.create_attempt_items(target uuid, preview boolean) returns void
language plpgsql set search_path = '' as $$
declare e public.exams; seed text;
begin
  select x.*  into e from public.exams x join public.attempts t on t.exam_id = x.id where t.id = target;
  if e.mode = 'generated' then
    seed := gen_random_uuid()::text;
    update public.attempts set settings = jsonb_build_object('seed', seed, 'rules', private.blueprint_rules(e.id)) where id = target;
    perform private.add_attempt_item(target, s.id, p.version_id, p.n::integer, s.title, s.scoring, private.question_note(p.version_id, null, preview), preview)
      from (select version_id, rule, row_number() over () as n from private.pick_questions(e.course_id, private.blueprint_rules(e.id), seed, preview, null)) p
      join public.exam_sections s on s.id = (private.blueprint_rules(e.id) -> (p.rule - 1) ->> 'section_id')::uuid;
  else
    perform private.add_attempt_item(target, s.id, i.question_version_id, (row_number() over (order by s.position, i.position))::integer, s.title, s.scoring,
        private.question_note(i.question_version_id, e.id, preview), preview)
      from public.exam_sections s join private.exam_items i on i.exam_section_id = s.id and i.included where s.exam_id = e.id;
  end if;
end $$;

create or replace function public.start_attempt(p_exam text, p_client_id uuid, p_preview boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  e public.exams;
  me uuid := app.require_user();
  existing public.attempts;
  created uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0)); -- bấm hai lần hoặc hai máy cùng lúc chỉ tạo một lượt
  perform private.finalize_expired(me);
  select * into e from public.exams where code = p_exam and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy bài'); end if;

  select * into existing from public.attempts where student_id = me and client_id = p_client_id;
  if found then
    if existing.exam_id is distinct from e.id then perform app.fail(409, 'Mã lượt làm đã được dùng'); end if;
    return existing.id;
  end if;
  select * into existing from public.attempts
    where student_id = me and exam_id = e.id and assignment_id is null and status = 'in_progress';
  if found then
    if existing.is_preview = p_preview then return existing.id; end if;
    perform app.fail(409, 'Bạn đang có một lượt làm dở của bài này, hãy nộp lượt đó trước');
  end if;

  if p_preview then
    if not app.is_admin() then perform app.fail(403, 'Chỉ quản trị được làm thử'); end if;
  else
    if not app.has_exam_access(e.id) then
      perform app.fail(403, case when e.status = 'published' then 'Bạn chưa được cấp quyền làm bài này' else 'Bài này chưa được mở' end);
    end if;
    -- Đề tự tạo báo thiếu câu ngay lúc chọn câu, không cần thử trước.
    if e.mode = 'fixed' and exists (select 1 from private.exam_problems(e.id)) then
      perform app.fail(409, 'Bài đang được chỉnh sửa, bạn quay lại sau nhé');
    end if;
    if e.max_attempts <= (select count(*) from public.attempts where student_id = me and exam_id = e.id and not is_preview) then
      perform app.fail(409, 'Bạn đã dùng hết số lượt làm bài này');
    end if;
  end if;

  insert into public.attempts (student_id, subject_id, kind, exam_id, client_id, expires_at, is_preview, exam_version)
    values (me, e.subject_id, 'exam', e.id, p_client_id, now() + make_interval(secs => e.duration_seconds), p_preview, e.version)
    returning id into created;
  perform private.create_attempt_items(created, p_preview);
  return created;
end $$;

create function private.has_course_access(c public.courses) returns boolean
language sql stable set search_path = '' as $$
  select c.status = 'active' and app.has_rule(c.subject_id, c.id, null, null)
$$;

-- has_practice: khóa luyện đề có kèm cây chuyên đề, nên có trang luyện chuyên đề.
create or replace function public.course_outline(p_course text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.courses;
begin
  perform app.require_user();
  select * into c from public.courses where code = p_course and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy khóa học'); end if;
  return jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind, 'is_open', c.status = 'active',
    'has_access', private.has_course_access(c),
    'has_practice', c.kind = 'exam' and exists (select 1 from public.course_topics where course_id = c.id),
    'subject', (select code from public.subjects where id = c.subject_id),
    'modules', (select coalesce(jsonb_agg(private.module_payload(m) order by m.position), '[]')
                from public.course_modules m where m.course_id = c.id));
end $$;

-- Trang luyện chuyên đề: cây chuyên đề và số câu dùng được theo dạng, độ khó. wrong: số câu người học đang sai.
create function public.practice_options(p_course text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); c public.courses; allowed boolean;
begin
  select * into c from public.courses where code = p_course and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy khóa học'); end if;
  allowed := private.has_course_access(c);
  return jsonb_build_object('code', c.code, 'title', c.title, 'subject', (select code from public.subjects where id = c.subject_id),
    'is_open', c.status = 'active', 'has_access', allowed, 'can_preview', app.is_admin(),
    'open_attempt', (select t.id from public.attempts t where t.student_id = me and t.kind = 'practice' and t.status = 'in_progress' and t.settings ->> 'course' = c.code limit 1),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'title', t.title, 'parent', parent.code) order by t.position, t.code), '[]')
      from public.course_topics ct cross join lateral private.topic_tree(ct.topic_id) as tree(id) join public.topics t on t.id = tree.id
      left join public.topics parent on parent.id = t.parent_id where ct.course_id = c.id),
    'pool', case when allowed then private.pool_counts(c.id, false, me) else '[]' end,
    'preview_pool', case when app.is_admin() then private.pool_counts(c.id, true, me) else '[]' end);
end $$;

create function private.pool_counts(target_course uuid, preview boolean, student uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(row), '[]') from (
    select jsonb_build_object('topic', t.code, 'type', p.type, 'difficulty', p.difficulty, 'count', count(*), 'wrong', count(m.question_id)) as row
    from private.practice_pool(target_course, preview) p join public.topics t on t.id = p.topic_id
    left join public.mistakes m on m.student_id = student and m.question_id = p.question_id and m.mastered_at is null
    group by t.code, p.type, p.difficulty order by t.code, p.type, p.difficulty) x
$$;

-- p_filter: {"topic", "type", "difficulty": [..], "count", "mistakes"}. p_seed để tạo lại đúng bộ câu.
create function public.start_practice(p_course text, p_client_id uuid, p_filter jsonb, p_seed text default null, p_preview boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); c public.courses; created uuid; rules jsonb; seed text := coalesce(nullif(btrim(p_seed), ''), left(replace(gen_random_uuid()::text, '-', ''), 8)); topic_title text;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into c from public.courses where code = p_course and status <> 'archived';
  if not found then perform app.fail(404, 'Không tìm thấy khóa học'); end if;
  select id into created from public.attempts where student_id = me and client_id = p_client_id;
  if found then return created; end if;
  if p_preview and not app.is_admin() then perform app.fail(403, 'Chỉ quản trị được làm thử'); end if;
  if not p_preview and not private.has_course_access(c) then
    perform app.fail(403, case when c.status = 'active' then 'Bạn chưa được cấp quyền học khóa này' else 'Khóa học chưa mở' end);
  end if;
  if exists (select 1 from public.attempts t where t.student_id = me and t.kind = 'practice' and t.status = 'in_progress' and t.settings ->> 'course' = c.code) then
    perform app.fail(409, 'Bạn còn một lượt luyện chưa nộp của khóa này, hãy làm tiếp hoặc nộp lượt đó trước');
  end if;
  if jsonb_typeof(p_filter) is distinct from 'object' or coalesce(p_filter ->> 'count', '') !~ '^[0-9]{1,2}$' or (p_filter ->> 'count')::integer not between 1 and 50
     or jsonb_typeof(coalesce(nullif(p_filter -> 'difficulty', 'null'), '[]')) <> 'array' or coalesce(p_filter ->> 'mistakes', 'false') not in ('true', 'false')
     or length(seed) > 64 then
    perform app.fail(400, 'Bộ lọc không hợp lệ. Mỗi lượt luyện từ 1 đến 50 câu');
  end if;
  select title into topic_title from public.topics where subject_id = c.subject_id and code = p_filter ->> 'topic';
  rules := jsonb_build_array(p_filter);
  insert into public.attempts (student_id, subject_id, kind, client_id, is_preview, title, settings)
    values (me, c.subject_id, 'practice', p_client_id, p_preview, 'Luyện chuyên đề' || coalesce(': ' || topic_title, ''),
      jsonb_build_object('course', c.code, 'seed', seed, 'rules', rules)) returning id into created;
  perform private.add_attempt_item(created, null, x.version_id, x.n::integer, x.title, x.scoring, private.question_note(x.version_id, null, p_preview), p_preview)
    from (select p.version_id, k.title, coalesce(s.scoring, '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}') as scoring,
        row_number() over (order by k.n, p.n) as n
      from (select version_id, row_number() over () as n from private.pick_questions(c.id, rules, seed, p_preview, me)) p
      join private.question_versions v on v.id = p.version_id join private.questions q on q.id = v.question_id
      join (values (1, 'single_choice', 'Trắc nghiệm'), (2, 'true_false_group', 'Đúng sai'), (3, 'short_answer', 'Trả lời ngắn')) k(n, type, title) on k.type = q.type
      -- Điểm mỗi câu giống trong đề thi của khóa.
      left join lateral (select s.scoring from public.exam_sections s join public.exams e on e.id = s.exam_id
        where e.course_id = c.id and s.question_type = q.type and e.status <> 'archived' order by e.position, e.code limit 1) s on true) x;
  return created;
end $$;

create or replace function public.start_mistake_practice(p_subject text, p_client_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); subject uuid; created uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select id into subject from public.subjects where code = p_subject;
  select id into created from public.attempts where student_id = me and (client_id = p_client_id
    or (subject_id = subject and kind = 'practice' and settings is null and status = 'in_progress')) limit 1;
  if found then return created; end if;

  insert into public.attempts (student_id, subject_id, kind, client_id) values (me, subject, 'practice', p_client_id) returning id into created;
  insert into private.attempt_items (attempt_id, question_version_id, position, section_title, scoring, answer_key, answer_revision, note)
    select created, q.current_version_id, row_number() over (order by m.last_wrong_at desc, q.external_id), 'Câu đã làm sai',
      '{"points_per_question": 1, "true_false_scale": [0.25, 0.5, 0.75, 1]}', k.answer, k.revision, private.question_note(q.current_version_id, null, false)
    from public.mistakes m join private.questions q on q.id = m.question_id
    join private.answer_keys k on k.question_version_id = q.current_version_id and k.status <> 'missing'
    where m.student_id = me and m.subject_id = subject and m.mastered_at is null and q.review_status = 'approved'
    order by m.last_wrong_at desc, q.external_id limit 20;
  if not found then perform app.fail(409, 'Bạn không còn câu sai nào cần luyện lại'); end if;
  return created;
end $$;

create or replace function private.attempt_header(t public.attempts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'status', t.status, 'is_preview', t.is_preview, 'started_at', t.started_at,
    'expires_at', t.expires_at, 'submitted_at', t.submitted_at, 'server_now', clock_timestamp(), 'exam_version', t.exam_version,
    'title', coalesce(e.title, t.title, 'Luyện lại câu sai'), 'kind', coalesce(e.kind, 'practice'), 'exam_code', e.code,
    'practice_course', t.settings ->> 'course', 'seed', t.settings ->> 'seed',
    'filter', case when t.settings ->> 'course' is not null then t.settings -> 'rules' -> 0 end,
    'module', case when m.id is not null then jsonb_build_object('code', m.code, 'title', m.title) end,
    'course', case when c.id is not null then jsonb_build_object('code', c.code, 'title', c.title, 'kind', c.kind) end,
    'subject', (select code from public.subjects where id = t.subject_id))
  from (select 1) one left join public.exams e on e.id = t.exam_id
  left join public.course_modules m on m.id = e.module_id left join public.courses c on c.id = e.course_id
$$;

create or replace function public.attempt_content(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.attempts; me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  select * into t from public.attempts where id = p_attempt and student_id = me;
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm bài'); end if;
  if t.status <> 'in_progress' then return private.attempt_header(t); end if;
  return private.attempt_header(t) || jsonb_build_object('items', (
    select jsonb_agg(private.question_payload(i.question_version_id) || jsonb_build_object('id', i.id, 'position', i.position,
        'section', i.section_title, 'note', i.note, 'answer', coalesce(r.answer, '{}'), 'revision', coalesce(r.revision, 0)) order by i.position)
    from private.attempt_items i left join public.responses r on r.attempt_item_id = i.id where i.attempt_id = t.id));
end $$;

create or replace function public.attempt_result(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.require_user();
  t public.attempts;
  staff boolean;
  reveal boolean;
begin
  select * into t from public.attempts where id = p_attempt;
  staff := app.is_admin() or app.teaches_student(t.student_id, t.subject_id);
  if t.id is null or (t.student_id <> me and not staff) then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  if t.status = 'in_progress' and t.expires_at < now() then
    perform private.finalize_attempt(t.id);
    select * into t from public.attempts where id = p_attempt;
  end if;
  if t.status = 'in_progress' then return private.attempt_header(t); end if;
  reveal := app.answers_open(t.id) or (staff and (t.student_id <> me or t.is_preview));
  return private.attempt_header(t) || jsonb_build_object('score', t.score, 'max_score', t.max_score, 'answers_open', reveal,
    'student', case when t.student_id <> me then (select full_name from public.profiles where user_id = t.student_id) end,
    'items', (select jsonb_agg(payload.value || jsonb_build_object(
          'position', i.position, 'section', i.section_title, 'note', i.note, 'response', coalesce(r.answer, '{}'))
        || case when not reveal then '{}' else jsonb_build_object('is_correct', g.is_correct, 'points', g.points, 'detail', g.detail,
          'max_points', private.max_points(q.type, i.scoring), 'answer', i.answer_key, 'solution', solution.content,
          'media', (payload.value -> 'media') || private.media_payload(array(select m.id from private.media_assets m
            where m.external_id in (select private.media_ids(solution.content)))))
        end order by i.position)
      from private.attempt_items i
      join private.question_versions v on v.id = i.question_version_id
      join private.questions q on q.id = v.question_id
      cross join lateral (select private.question_payload(v.id) as value) payload
      left join lateral (select coalesce(
          (select s.content from private.solutions s where s.question_version_id = v.id order by s.origin = 'teacher' desc limit 1),
          (select private.text_blocks(p.explanation) from private.answer_proposals p
            where t.is_preview and p.question_version_id = v.id and p.explanation <> '' and p.status <> 'rejected' order by p.revision desc limit 1)) as content
        where reveal) solution on true
      left join public.responses r on r.attempt_item_id = i.id
      left join public.response_grades g on g.attempt_item_id = i.id
      where i.attempt_id = t.id));
end $$;

-- Tỉ lệ đúng theo dạng bài, tính theo từng ý (câu đúng sai có bốn ý). Chỉ tính lượt đã mở đáp án và câu có trả lời.
create function public.my_skills(p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.correct_units::numeric / x.total_units, x.total_units desc), '[]') from (
    select t.code, t.title, p.title as topic, c.title as chapter, count(*) as questions, max(a.submitted_at) as last_at,
      sum(case when q.type = 'true_false_group' then (select count(*) from jsonb_each(g.detail -> 'statements') s where s.value = 'true') else g.is_correct::integer end)::integer as correct_units,
      sum(case when q.type = 'true_false_group' then (select count(*) from jsonb_each(g.detail -> 'statements')) else 1 end)::integer as total_units
    from public.attempts a
    join public.response_grades g on g.attempt_id = a.id
    join public.responses r on r.attempt_item_id = g.attempt_item_id and r.answer <> '{}'
    join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id
    join private.question_topics qt on qt.question_id = q.id and qt.is_primary
    join public.topics t on t.id = qt.topic_id left join public.topics p on p.id = t.parent_id left join public.topics c on c.id = p.parent_id
    where a.student_id = me and not a.is_preview and a.subject_id = (select id from public.subjects where code = p_subject)
      and a.status <> 'in_progress' and app.answers_open(a.id)
    group by t.code, t.title, p.title, c.title) x);
end $$;

grant execute on function public.practice_options(text), public.start_practice(text, uuid, jsonb, text, boolean), public.my_skills(text) to authenticated;
