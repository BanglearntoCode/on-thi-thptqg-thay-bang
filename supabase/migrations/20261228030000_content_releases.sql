-- Thay một phần học liệu bằng bản đã chuẩn hóa mà không xóa gì: mỗi lần thay là một "bản phát hành", trước khi đổi thì
-- ghi lại trạng thái cũ của khóa và từng câu, nên quay lại được. Chỉ ngân hàng câu hỏi chung dùng; bộ bảng thpt_* không đổi.

alter table private.questions
  add column conversion_status text not null default 'pending' check (conversion_status in ('pending', 'converted', 'needs_review'));
comment on column private.questions.conversion_status is 'Đã chuyển từ ảnh hoặc chữ thô sang nội dung chuẩn chưa. Tách khỏi review_status: chuyển xong không có nghĩa là đã duyệt.';

alter table private.media_assets
  add column usage text not null default 'display' check (usage in ('display', 'source_only', 'pending_review', 'rejected')),
  add column caption text,
  add column is_essential boolean not null default true;
comment on column private.media_assets.usage is 'display: hình của đề. source_only: ảnh chụp cả câu, chỉ để đối chiếu.';
update private.media_assets m set usage = 'source_only', is_essential = false
  where exists (select 1 from private.question_references r where r.media_id = m.id)
    and not exists (select 1 from private.question_media q where q.media_id = m.id);

create table private.content_releases (
  code text primary key check (code ~ '^[A-Za-z0-9]+([.-][A-Za-z0-9]+)*$'),
  course_id uuid not null references public.courses (id),
  title text not null,
  status text not null default 'active' check (status in ('active', 'rolled_back')),
  before jsonb not null,
  created_at timestamptz not null default now(),
  rolled_back_at timestamptz
);
create index on private.content_releases (course_id);

create table private.content_release_questions (
  release_code text not null references private.content_releases (code),
  question_id uuid not null references private.questions (id) on delete cascade,
  before jsonb, -- null: câu do chính bản này thêm vào
  primary key (release_code, question_id)
);
create index on private.content_release_questions (question_id);
alter table private.content_releases enable row level security;
alter table private.content_release_questions enable row level security;

create function private.release_note(p_release text) returns text
language sql immutable set search_path = '' as $$ select 'Thay bằng bản chuẩn hóa ' || p_release $$;

create function private.question_snapshot(target uuid) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(q) - array['created_at', 'updated_at'] || jsonb_build_object(
    'topics', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from private.question_topics t where t.question_id = q.id),
    'issues', (select coalesce(jsonb_agg(i.id), '[]') from private.review_issues i where i.question_id = q.id and i.resolved_at is null),
    'exams', (select coalesce(jsonb_agg(jsonb_build_object('exam', e.exam_id, 'version', e.question_version_id)), '[]') from private.exam_items e where e.question_id = q.id))
  from private.questions q where q.id = target
$$;

-- Các cờ của câu trong bản mới: thêm cờ mới, mở lại cờ từng bị hoàn tác. Cờ quản trị đã xử lý thì để yên.
create function private.set_release_issues(target uuid, p_issues jsonb) returns void
language sql set search_path = '' as $$
  insert into private.review_issues (external_id, question_id, code, detail, resolved_at, resolution_note)
    select i ->> 'code', target, i ->> 'issue', i ->> 'detail', case when (i ->> 'blocking')::boolean then null else now() end,
      case when (i ->> 'blocking')::boolean then null else 'Ghi chú tham khảo, không chặn duyệt' end
    from jsonb_array_elements(p_issues) i
  on conflict (external_id) do update set code = excluded.code, detail = excluded.detail, resolved_at = excluded.resolved_at, resolution_note = excluded.resolution_note
    where private.review_issues.resolved_by is null;
$$;

create function private.import_release_row(p_kind text, item jsonb, p_apply boolean, out action text, out message text)
language plpgsql set search_path = '' as $$
declare
  release text := item ->> 'release'; row_code text := item ->> 'code'; course uuid; existing record; q private.questions; v private.question_versions;
  wanted_group uuid; wanted_topic uuid; wanted_version uuid; wanted jsonb; hash text; hidden integer; removed integer; missing integer; inserted record;
begin
  action := 'insert';
  case p_kind
  when 'release' then
    select id into course from public.courses c where c.code = item ->> 'course';
    select * into existing from private.content_releases where content_releases.code = row_code;
    if found and existing.status = 'active' then action := 'skip'; return; end if;
    if found then action := 'update'; message := 'Áp dụng lại bản đã hoàn tác'; end if;
    if p_apply then
      if course is null then raise exception 'Không có khóa học %', item ->> 'course'; end if;
      insert into private.content_releases (code, course_id, title, before)
        select row_code, course, item ->> 'title', jsonb_build_object(
          'topics', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.course_topics t where t.course_id = course),
          'exams', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'status', e.status)), '[]') from public.exams e where e.course_id = course),
          'notes', (select coalesce(jsonb_agg(jsonb_build_object('exam', n.exam_id, 'content', n.content)), '[]') from private.exam_notes n join public.exams e on e.id = n.exam_id where e.course_id = course))
        on conflict (code) do update set status = 'active', rolled_back_at = null, before = excluded.before, title = excluded.title;
    end if;

  when 'release_media' then
    select * into existing from private.media_assets where external_id = row_code;
    if not found then
      if p_apply then raise exception 'Không có ảnh %', row_code; end if;
    elsif (existing.usage, existing.kind, existing.caption, existing.is_essential, existing.alt_text) is not distinct from
        (item ->> 'usage', item ->> 'kind', item ->> 'caption', (item ->> 'is_essential')::boolean, item ->> 'alt') then action := 'skip';
    else
      action := 'update';
      if p_apply then
        update private.media_assets set usage = item ->> 'usage', kind = item ->> 'kind', caption = item ->> 'caption', is_essential = (item ->> 'is_essential')::boolean,
          alt_text = item ->> 'alt' where id = existing.id;
      end if;
    end if;

  when 'release_question' then
    select * into q from private.questions where external_id = row_code;
    if not found then
      if p_apply then
        select * into inserted from private.import_row('question', item, true);
        select * into q from private.questions where external_id = row_code;
        update private.questions set level = item ->> 'level', conversion_status = item ->> 'conversion' where id = q.id;
        perform private.set_release_issues(q.id, item -> 'issues');
        insert into private.content_release_questions (release_code, question_id) values (release, q.id);
      end if;
      return;
    end if;
    if q.type <> item ->> 'type' then action := 'error'; message := 'Câu đã có với dạng khác'; return; end if;
    select * into v from private.question_versions where id = q.current_version_id;
    if v.origin = 'teacher' then action := 'skip'; message := 'Quản trị đã sửa câu này, giữ bản sửa tay'; return; end if;

    hash := private.content_hash(item -> 'stem', item -> 'parts');
    select id into wanted_group from private.question_groups where external_id = item ->> 'group';
    select id into wanted_topic from public.topics where subject_id = q.subject_id and topics.code = item ->> 'topic';
    if v.content_hash = hash and v.group_version_id is not distinct from private.latest_group_version(wanted_group)
       and (item ->> 'group' is null) = (wanted_group is null)
       and (q.review_status = 'approved' or q.classified_by <> 'tool') and exists (select 1 from private.content_release_questions x where x.release_code = release and x.question_id = q.id) then
      action := 'skip'; message := 'Quản trị đã duyệt hoặc phân loại câu này, giữ nguyên'; return;
    end if;
    if v.content_hash = hash and v.group_version_id is not distinct from private.latest_group_version(wanted_group)
       and (item ->> 'group' is null) = (wanted_group is null)
       and (q.level, q.conversion_status, q.is_vetted, q.duplicate_cluster) is not distinct from
         (item ->> 'level', item ->> 'conversion', (item ->> 'is_vetted')::boolean, item ->> 'cluster')
       and exists (select 1 from private.question_topics t where t.question_id = q.id and t.is_primary and t.topic_id = wanted_topic)
       and not exists (select 1 from jsonb_array_elements(item -> 'issues') i where not exists (
         select 1 from private.review_issues r where r.external_id = i ->> 'code' and r.detail = i ->> 'detail'
           and r.resolution_note is distinct from 'Hoàn tác ' || release)) then
      action := 'skip'; return;
    end if;
    action := 'update'; message := 'Thay bằng nội dung đã chuẩn hóa, phải duyệt lại';
    if not p_apply then return; end if;
    if wanted_topic is null or (item ->> 'group' is not null and wanted_group is null) then raise exception 'Câu %: thiếu chuyên đề hoặc dữ kiện chung', row_code; end if;

    insert into private.content_release_questions (release_code, question_id, before) values (release, q.id, private.question_snapshot(q.id)) on conflict do nothing;
    update private.questions set review_status = 'normalized', group_id = wanted_group, group_position = (item ->> 'group_position')::integer where id = q.id;
    -- Bản có đúng nội dung này từng được tạo (áp dụng lại sau khi hoàn tác) thì dùng lại, kèm đáp án của nó.
    select id into wanted_version from private.question_versions x where x.question_id = q.id and x.content_hash = hash
      and x.group_version_id is not distinct from private.latest_group_version(wanted_group) order by x.version desc limit 1;
    if wanted_version is null then wanted_version := private.add_version(q.id, item -> 'stem', item -> 'parts', item ->> 'search_text'); end if;
    update private.questions set current_version_id = wanted_version, review_status = item ->> 'status', level = item ->> 'level', conversion_status = item ->> 'conversion',
      difficulty = (item ->> 'difficulty')::smallint, expected_seconds = (item ->> 'seconds')::integer, duplicate_cluster = item ->> 'cluster',
      is_vetted = (item ->> 'is_vetted')::boolean, classified_by = 'tool' where id = q.id;
    update private.exam_items i set question_version_id = wanted_version from public.exams e where i.question_id = q.id and e.id = i.exam_id and e.status = 'draft';
    delete from private.question_topics where question_id = q.id;
    insert into private.question_topics (question_id, topic_id, subject_id, is_primary) values (q.id, wanted_topic, q.subject_id, true);
    -- Cờ của gói cũ nói về nội dung cũ. Cờ quản trị tự đặt thì giữ.
    update private.review_issues set resolved_at = now(), resolution_note = private.release_note(release)
      where question_id = q.id and resolved_at is null and external_id is not null
        and external_id not in (select i ->> 'code' from jsonb_array_elements(item -> 'issues') i);
    perform private.set_release_issues(q.id, item -> 'issues');
    -- Hình cũ chỉ còn dùng để đối chiếu.
    update private.media_assets m set usage = 'source_only' where m.usage = 'display' and exists (select 1 from private.question_media qm
        join private.question_versions x on x.id = qm.question_version_id where qm.media_id = m.id and x.question_id = q.id)
      and not exists (select 1 from private.question_media qm where qm.media_id = m.id and qm.question_version_id = wanted_version);

  -- Hằng số đầu đề viết lại bằng LaTeX, chờ quản trị xác nhận. Bản đã xác nhận thì để yên.
  when 'release_note' then
    wanted := private.text_blocks(item ->> 'text');
    select n.* into existing from private.exam_notes n join public.exams e on e.id = n.exam_id where e.code = row_code;
    if not found then
      if p_apply then raise exception 'Đề % không có hằng số đầu đề', row_code; end if;
    elsif existing.confirmed_at is not null or existing.content is not distinct from wanted then action := 'skip';
    else
      action := 'update';
      if p_apply then update private.exam_notes set content = wanted where exam_id = existing.exam_id; end if;
    end if;

  -- Ẩn phần còn lại của khóa: đề không nằm trong bản mới chuyển sang "đã cất", chuyên đề cũ rời khỏi khóa. Không xóa đề, câu hay ảnh.
  when 'release_hide' then
    select c.id into course from public.courses c where c.code = item ->> 'course';
    select count(*) into hidden from public.exams e where e.course_id = course and e.mode = 'fixed' and e.status <> 'archived'
      and e.code not in (select jsonb_array_elements_text(item -> 'exams'));
    select count(*) into removed from public.course_topics ct join public.topics t on t.id = ct.topic_id
      where ct.course_id = course and t.code not in (select jsonb_array_elements_text(item -> 'topics'));
    -- Áp dụng lại sau khi hoàn tác: chuyên đề đã có sẵn nhưng không còn trong khóa.
    select count(*) into missing from public.topics t where t.code in (select jsonb_array_elements_text(item -> 'topics'))
      and t.subject_id = (select subject_id from public.courses where id = course) and not exists (select 1 from public.course_topics ct where ct.course_id = course and ct.topic_id = t.id);
    action := case when hidden + removed + missing = 0 then 'skip' else 'update' end;
    message := format('Cất %s đề, gỡ %s chuyên đề cũ khỏi khóa', hidden, removed);
    if p_apply and action = 'update' then
      update public.exams e set status = 'archived' where e.course_id = course and e.mode = 'fixed' and e.status <> 'archived'
        and e.code not in (select jsonb_array_elements_text(item -> 'exams'));
      delete from public.course_topics ct using public.topics t where t.id = ct.topic_id and ct.course_id = course
        and t.code not in (select jsonb_array_elements_text(item -> 'topics'));
      insert into public.course_topics (course_id, topic_id, subject_id, position)
        select course, t.id, t.subject_id, t.position from public.topics t where t.code in (select jsonb_array_elements_text(item -> 'topics'))
          and t.subject_id = (select subject_id from public.courses where id = course) on conflict do nothing;
    end if;

  else raise exception 'Loại dữ liệu không hỗ trợ: %', p_kind;
  end case;
end $$;

create or replace function public.import_content(p_kind text, p_rows jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare item jsonb; result record; report jsonb := '[]';
begin
  if p_kind in ('course', 'module', 'media', 'lesson', 'issue', 'exam') then return private.import_base(p_kind, p_rows, p_apply); end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    if p_kind like 'release%' then select * into result from private.import_release_row(p_kind, item, p_apply);
    else select * into result from private.import_row(p_kind, item, p_apply); end if;
    report := report || jsonb_build_object('id', item ->> 'code', 'action', result.action, 'message', result.message);
  end loop;
  if p_apply and report @> '[{"action": "error"}]' then
    raise exception 'Có xung đột, chưa ghi gì: %', (select value from jsonb_array_elements(report) where value ->> 'action' = 'error' limit 1);
  end if;
  return report;
end $$;

-- Quay lại trạng thái trước bản này. Phiên bản, đáp án và bài làm mới vẫn còn trong database, chỉ không dùng nữa.
create function public.restore_release(p_release text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare r private.content_releases; item record; old private.questions; saved jsonb; report jsonb;
begin
  select * into r from private.content_releases where code = p_release for update;
  if not found or r.status <> 'active' then perform app.fail(409, 'Không có bản phát hành đang dùng với mã này'); end if;
  report := jsonb_build_object('release', r.code, 'applied', p_apply,
    'questions', (select count(*) from private.content_release_questions where release_code = r.code and before is not null),
    'added', (select count(*) from private.content_release_questions where release_code = r.code and before is null),
    'exams', (select count(*) from jsonb_array_elements(r.before -> 'exams') b join public.exams e on e.id = (b ->> 'id')::uuid where e.status <> b ->> 'status'));
  if not p_apply then return report; end if;

  -- Đóng đề trước, để học sinh không gặp đề nửa cũ nửa mới.
  update public.exams set status = 'archived' where course_id = r.course_id and status = 'published';
  for item in select * from private.content_release_questions where release_code = r.code loop
    update private.review_issues set resolved_at = now(), resolution_note = 'Hoàn tác ' || r.code
      where question_id = item.question_id and resolved_at is null and external_id is not null;
    if item.before is null then
      update private.questions set review_status = 'needs_review' where id = item.question_id;
      continue;
    end if;
    old := jsonb_populate_record(null::private.questions, item.before);
    update private.questions set review_status = 'normalized', current_version_id = old.current_version_id, group_id = null, group_position = null where id = item.question_id;
    update private.questions set group_id = old.group_id, group_position = old.group_position, difficulty = old.difficulty, expected_seconds = old.expected_seconds, level = old.level,
      duplicate_cluster = old.duplicate_cluster, is_vetted = old.is_vetted, classified_by = old.classified_by, conversion_status = old.conversion_status where id = item.question_id;
    delete from private.question_topics where question_id = item.question_id;
    insert into private.question_topics select t.* from jsonb_populate_recordset(null::private.question_topics, item.before -> 'topics') t;
    update private.review_issues set resolved_at = null, resolution_note = null
      where resolution_note = private.release_note(r.code) and item.before -> 'issues' @> to_jsonb(id);
    update private.exam_items i set question_version_id = (b ->> 'version')::uuid from jsonb_array_elements(item.before -> 'exams') b
      where i.question_id = item.question_id and i.exam_id = (b ->> 'exam')::uuid;
    update private.media_assets m set usage = 'display' where exists (select 1 from private.question_media qm where qm.media_id = m.id and qm.question_version_id = old.current_version_id);
  end loop;
  -- Trạng thái duyệt đặt sau cùng, khi phiên bản và cờ đã về như cũ.
  update private.questions q set review_status = b.before ->> 'review_status' from private.content_release_questions b
    where b.release_code = r.code and b.question_id = q.id and b.before is not null and q.review_status <> b.before ->> 'review_status';

  delete from public.course_topics where course_id = r.course_id;
  insert into public.course_topics select t.* from jsonb_populate_recordset(null::public.course_topics, r.before -> 'topics') t;
  -- Đề đã có học sinh làm thì không đưa về nháp được, để ở trạng thái đã cất.
  update public.exams e set status = b ->> 'status' from jsonb_array_elements(r.before -> 'exams') b
    where e.id = (b ->> 'id')::uuid and e.status <> b ->> 'status' and b ->> 'status' <> 'published'
      and not (b ->> 'status' = 'draft' and exists (select 1 from public.attempts a where a.exam_id = e.id and not a.is_preview));
  update private.exam_notes n set content = nullif(b -> 'content', 'null') from jsonb_array_elements(r.before -> 'notes') b
    where n.exam_id = (b ->> 'exam')::uuid and n.confirmed_at is null;
  update private.content_releases set status = 'rolled_back', rolled_back_at = now() where code = r.code;
  return report;
end $$;

-- Số liệu đếm lại trong database, để so với gói sau khi nhập.
create function public.release_report(p_release text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with r as (select * from private.content_releases where code = p_release),
  bank as (select q.* from private.questions q join private.content_release_questions x on x.question_id = q.id and x.release_code = p_release),
  shown as (select m.* from private.media_assets m where m.id in (
    select media_id from private.question_media where question_version_id in (select current_version_id from bank)
    union select gm.media_id from private.question_group_media gm join private.question_versions v on v.group_version_id = gm.group_version_id where v.id in (select current_version_id from bank)))
  select jsonb_build_object('status', (select status from r), 'questions', (select count(*) from bank), 'converted', (select count(*) from bank where conversion_status = 'converted'),
    'blocked', (select count(*) from bank where review_status = 'needs_review'), 'approved', (select count(*) from bank where review_status = 'approved'),
    'vetted', (select count(*) from bank where is_vetted), 'groups', (select count(distinct group_id) from bank),
    'answers', (select count(distinct p.question_version_id) from private.answer_proposals p where p.question_version_id in (select current_version_id from bank)),
    'open_issues', (select count(*) from private.review_issues i where i.question_id in (select id from bank) and i.resolved_at is null),
    'media', (select count(*) from shown), 'media_unverified', (select count(*) from shown where verified_at is null),
    'exams', (select count(*) from public.exams where course_id = (select course_id from r) and mode = 'fixed' and status <> 'archived'),
    'topics', (select count(*) from public.course_topics where course_id = (select course_id from r)),
    'types', (select jsonb_object_agg(type, n) from (select type, count(*) as n from bank group by type) t))
$$;

-- Thêm chú thích in dưới hình.
create or replace function private.media_payload(asset_ids uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(m.external_id, jsonb_strip_nulls(jsonb_build_object('caption', m.caption)) || jsonb_build_object(
      'path', m.storage_path, 'width', m.width, 'height', m.height, 'alt', m.alt_text)), '{}')
  from private.media_assets m where m.id = any (asset_ids)
$$;

-- Duyệt cả đề một lần, do quản trị bấm. Chỉ nhận câu không còn cờ nào và đáp án của hai nguồn trùng nhau (is_vetted);
-- câu bị chặn, câu có cờ hoặc câu lệch nguồn vẫn phải mở từng câu. p_apply = false: chỉ cho biết sẽ duyệt câu nào.
create function public.admin_approve_exam(p_exam text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); target record; codes text[] := '{}';
begin
  for target in select q.id, q.external_id, p.id as proposal, p.answer from public.exams e
      join private.exam_items i on i.exam_id = e.id and i.included join private.questions q on q.id = i.question_id
      cross join lateral (select * from private.answer_proposals where question_version_id = q.current_version_id order by revision desc limit 1) p
    where e.code = p_exam and q.is_vetted and q.review_status = 'normalized' and p.status in ('draft', 'verified')
      and not exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null)
      and not exists (select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id where qm.question_version_id = q.current_version_id and m.verified_at is null)
    order by i.position loop
    codes := codes || target.external_id;
    if p_apply then
      if target.answer ->> 'type' = 'true_false_group' then
        update private.answer_proposals set checked_parts = array(select jsonb_object_keys(target.answer -> 'statements')) where id = target.proposal;
      end if;
      perform private.set_proposal_status(target.proposal, 'approved', me);
      perform public.admin_review_question(target.external_id, 'approved');
    end if;
  end loop;
  return jsonb_build_object('count', cardinality(codes), 'questions', to_jsonb(codes));
end $$;

revoke all on function public.restore_release(text, boolean), public.release_report(text) from public, anon, authenticated;
grant execute on function public.restore_release(text, boolean), public.release_report(text) to service_role;
revoke all on function public.admin_approve_exam(text, boolean) from public, anon;
grant execute on function public.admin_approve_exam(text, boolean) to authenticated;
