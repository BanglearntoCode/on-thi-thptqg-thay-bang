-- Nhập đề của kỳ thi riêng (gói thay-bang-ky-thi-1) qua import_content, hoàn tác theo đợt, chặn phát hành đề trùng nhau quá 20%.
-- Mỗi lần nội dung, đáp án hay lời giải đổi thì tạo một phiên bản mới của câu, nên hoàn tác chỉ cần trỏ về phiên bản cũ.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230170000_program_import.sql.

create table private.question_extras (
  question_id uuid primary key references private.questions (id) on delete cascade,
  payload_hash text not null,
  check_status text not null check (check_status in ('khop_hai_noi', 'theo_bang_dap_an', 'tu_giai', 'soan_moi')),
  level_draft boolean not null default false,
  original jsonb,
  evidence jsonb,
  review jsonb,
  updated_at timestamptz not null default now()
);
comment on table private.question_extras is 'Phần chỉ quản trị thấy của câu thuộc kỳ thi riêng: mức đối chiếu đáp án, bản trắc nghiệm gốc (original), nhật ký soát (review). evidence là đoạn căn cứ, chỉ trả cho học sinh cùng lời giải';

-- question_references chỉ giữ một ảnh lời giải cho mỗi câu; câu của kỳ thi riêng có thể có nhiều ảnh, và ảnh đi theo phiên bản.
create table private.solution_media (
  question_version_id uuid not null references private.question_versions (id) on delete cascade,
  media_id uuid not null references private.media_assets (id),
  primary key (question_version_id, media_id)
);
create index on private.solution_media (media_id);
alter table private.solution_media enable row level security;
revoke all on private.solution_media from public, anon, authenticated;

create table private.program_imports (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (btrim(code) <> ''),
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
create table private.program_import_items (
  import_id uuid not null references private.program_imports (id) on delete cascade,
  kind text not null check (kind in ('group', 'question', 'exam', 'set')),
  target text not null,
  before jsonb, -- null: dòng do đợt này thêm mới
  primary key (import_id, kind, target)
);
alter table private.question_extras enable row level security;
alter table private.program_imports enable row level security;
alter table private.program_import_items enable row level security;
revoke all on private.question_extras, private.program_imports, private.program_import_items from public, anon, authenticated;

create function private.log_program_import(p_batch text, p_kind text, p_target text, p_before jsonb) returns void
language plpgsql set search_path = '' as $$
declare b private.program_imports;
begin
  insert into private.program_imports (code) values (p_batch) on conflict (code) do nothing;
  select * into strict b from private.program_imports where code = p_batch;
  if b.undone_at is not null then raise exception 'Đợt % đã hoàn tác, hãy dùng mã đợt mới', p_batch; end if;
  insert into private.program_import_items values (b.id, p_kind, p_target, p_before) on conflict do nothing; -- giữ trạng thái trước lần sửa đầu tiên của đợt
end $$;

create function private.import_program_row(p_kind text, item jsonb, p_apply boolean, out action text, out message text)
language plpgsql set search_path = '' as $$
declare
  row_code text := item ->> 'code'; batch text := item ->> 'batch'; existing record; extras private.question_extras; subject uuid; document uuid; found_id uuid; grp uuid; ver uuid; section uuid; expected integer; part jsonb; old_items jsonb; new_status text;
begin
  action := 'insert';
  case p_kind
  when 'program_group' then
    select g.id, v.content_hash into existing from private.question_groups g join private.question_group_versions v on v.id = private.latest_group_version(g.id) where g.external_id = row_code;
    if found then
      if existing.content_hash = private.content_hash(item -> 'content', '[]') then action := 'skip'; return; end if;
      action := 'update';
      if p_apply then
        perform private.log_program_import(batch, 'group', row_code, jsonb_build_object('hash', existing.content_hash));
        perform private.add_group_version(existing.id, item -> 'content');
      end if;
    elsif p_apply then
      insert into private.question_groups (external_id, subject_id, kind, source_document_id, page_start, page_end)
        select row_code, d.subject_id, item ->> 'kind', d.id, (item ->> 'page')::integer, (item ->> 'page')::integer from private.source_documents d where d.external_id = item ->> 'source' returning id into strict found_id;
      perform private.add_group_version(found_id, item -> 'content');
      perform private.log_program_import(batch, 'group', row_code, null);
    end if;

  when 'program_question' then
    select q.* into existing from private.questions q where q.external_id = row_code;
    if found then
      select * into extras from private.question_extras x where x.question_id = existing.id;
      if extras.question_id is null then action := 'error'; message := 'Mã câu đã dùng cho câu không thuộc gói này'; return; end if;
      if extras.payload_hash = item ->> 'hash' then action := 'skip'; return; end if;
      if existing.type <> item ->> 'type' then action := 'error'; message := 'Câu đã nhập với dạng khác, hãy đặt mã câu mới'; return; end if;
      if exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = existing.id and e.status <> 'draft') then
        action := 'error'; message := 'Câu nằm trong đề đang mở, hãy đưa đề về nháp trước'; return;
      end if;
      action := 'update';
    end if;
    if not p_apply then return; end if;
    select d.id, d.subject_id into strict document, subject from private.source_documents d where d.external_id = item ->> 'source';
    if item ->> 'group' is not null then select id into strict grp from private.question_groups where external_id = item ->> 'group'; end if;
    new_status := item ->> 'status';
    if action = 'insert' then
      insert into private.questions (external_id, subject_id, type, group_id, group_position, level, classified_by, review_status, conversion_status)
        values (row_code, subject, item ->> 'type', grp, (item ->> 'group_position')::integer, item ->> 'level', 'tool', 'extracted', 'converted') returning id into found_id;
      perform private.log_program_import(batch, 'question', row_code, null);
    else
      found_id := existing.id;
      perform private.log_program_import(batch, 'question', row_code, jsonb_build_object('version', existing.current_version_id, 'level', existing.level, 'status', existing.review_status, 'group', existing.group_id, 'group_position', existing.group_position,
        'extras', to_jsonb(extras), 'topics', (select jsonb_object_agg(k.topic_id, k.is_primary) from private.question_topics k where k.question_id = existing.id)));
    end if;

    insert into private.question_versions (question_id, version, group_version_id, stem, answer_input, content_hash, search_text, origin)
      select found_id, coalesce(max(v.version), 0) + 1, private.latest_group_version(grp), item -> 'stem', nullif(item -> 'answer_input', 'null'), private.content_hash(item -> 'stem', item -> 'parts'), item ->> 'search_text', 'import'
      from private.question_versions v where v.question_id = found_id returning id into ver;
    insert into private.question_parts (question_version_id, kind, key, content, position)
      select ver, p.value ->> 'kind', p.value ->> 'key', nullif(p.value -> 'content', 'null'), row_number() over (partition by p.value ->> 'kind' order by p.ordinality) from jsonb_array_elements(item -> 'parts') with ordinality p;
    insert into private.question_media (question_version_id, media_id)
      select ver, m.id from private.media_assets m where m.subject_id = subject and m.external_id in (select private.media_ids(item -> 'stem') union select private.media_ids(p.value -> 'content') from jsonb_array_elements(item -> 'parts') p where jsonb_typeof(p.value -> 'content') = 'array');
    insert into private.answer_keys (question_version_id, status, answer, source_document_id, page_start, page_end)
      values (ver, 'from_source', (item -> 'answer') || jsonb_build_object('type', item ->> 'type'), document, (item ->> 'page')::integer, (item ->> 'page')::integer);
    insert into private.solutions (question_version_id, origin, content) values (ver, 'teacher', item -> 'solution');
    insert into private.solution_media (question_version_id, media_id) select ver, m.id from private.media_assets m where m.subject_id = subject and m.external_id in (select private.media_ids(item -> 'solution'));
    if (select count(distinct x) from private.media_ids(item -> 'solution') x) <> (select count(*) from private.solution_media r where r.question_version_id = ver) then raise exception 'Lời giải câu % thiếu ảnh', row_code; end if;
    delete from private.question_sources s where s.question_id = found_id;
    insert into private.question_sources (question_id, source_document_id, page_start, page_end, label) values (found_id, document, (item ->> 'page')::integer, (item ->> 'page')::integer, item ->> 'label');
    delete from private.question_topics k where k.question_id = found_id;
    insert into private.question_topics (question_id, topic_id, subject_id, is_primary)
      select found_id, t.id, subject, x.ordinality = 1 from jsonb_array_elements_text(item -> 'topics') with ordinality x join public.topics t on t.subject_id = subject and t.code = x.value;
    get diagnostics expected = row_count;
    if expected <> jsonb_array_length(item -> 'topics') then raise exception 'Câu % có chuyên đề không có trong danh mục', row_code; end if;
    insert into private.question_extras (question_id, payload_hash, check_status, level_draft, original, evidence, review)
      values (found_id, item ->> 'hash', item ->> 'check', (item ->> 'level_draft')::boolean, nullif(item -> 'original', 'null'), nullif(item -> 'evidence', 'null'), nullif(item -> 'review', 'null'))
      on conflict (question_id) do update set payload_hash = excluded.payload_hash, check_status = excluded.check_status, level_draft = excluded.level_draft, original = excluded.original, evidence = excluded.evidence, review = excluded.review, updated_at = now();
    update private.question_versions set sealed_at = now() where id = ver;
    update private.questions set current_version_id = ver, review_status = new_status, level = item ->> 'level', group_id = grp, group_position = (item ->> 'group_position')::integer where id = found_id;
    perform private.refresh_exam_versions(found_id);

  when 'program_exam' then
    select e.id, e.status, e.title, e.duration_seconds, (select jsonb_agg(q.external_id order by i.position) from private.exam_items i join private.questions q on q.id = i.question_id where i.exam_id = e.id) as items into existing
      from public.exams e where e.code = row_code;
    if found then
      if (existing.title, existing.duration_seconds, existing.items) is not distinct from (item ->> 'title', (item ->> 'seconds')::integer, item -> 'items') then action := 'skip'; return; end if;
      if existing.status <> 'draft' then action := 'error'; message := 'Đề đang mở, hãy đưa về nháp trước'; return; end if;
      action := 'update';
    end if;
    if not p_apply then return; end if;
    if action = 'insert' then
      insert into public.exams (subject_id, course_id, mode, title, duration_seconds, code, position, kind, settings_confirmed_at)
        select c.subject_id, c.id, 'fixed', item ->> 'title', (item ->> 'seconds')::integer, row_code, (item ->> 'position')::integer, 'exam', now() from public.courses c where c.code = item ->> 'course' returning id into strict found_id;
      insert into public.exam_sections (exam_id, position, title, scoring) values (found_id, 1, item ->> 'section', item -> 'scoring') returning id into section;
      perform private.log_program_import(batch, 'exam', row_code, null);
    else
      found_id := existing.id;
      perform private.log_program_import(batch, 'exam', row_code, jsonb_build_object('title', existing.title, 'seconds', existing.duration_seconds, 'items', existing.items));
      update public.exams set title = item ->> 'title', duration_seconds = (item ->> 'seconds')::integer, version = version + 1, settings_confirmed_at = now() where id = found_id;
      select id into strict section from public.exam_sections where exam_id = found_id;
      delete from private.exam_items where exam_id = found_id;
    end if;
    perform private.fill_program_exam(found_id, section, item -> 'items');

  when 'program_set' then
    select s.id, s.title into existing from public.exam_sets s where s.code = row_code;
    if found then action := case when existing.title = item ->> 'title' then 'skip' else 'update' end; end if;
    if not p_apply or action = 'skip' then return; end if;
    if action = 'update' then
      perform private.log_program_import(batch, 'set', row_code, jsonb_build_object('title', existing.title));
      update public.exam_sets set title = item ->> 'title' where id = existing.id;
    else
      insert into public.exam_sets (program_id, code, title, position) select p.id, row_code, item ->> 'title', (item ->> 'position')::integer from public.programs p where p.code = item ->> 'program' returning id into strict found_id;
      insert into public.exam_set_parts (set_id, slot, exam_id) select found_id, x.ordinality, e.id from jsonb_array_elements_text(item -> 'exams') with ordinality x join public.exams e on e.code = x.value;
      if (select count(*) from public.exam_set_parts p where p.set_id = found_id) <> jsonb_array_length(item -> 'exams') then raise exception 'Đề trọn bộ % thiếu đề con', row_code; end if;
      perform private.log_program_import(batch, 'set', row_code, null);
    end if;

  when 'program_duplicate' then
    -- Cặp đã có thì giữ nguyên quyết định của quản trị.
    if exists (select 1 from private.duplicate_candidates d join private.questions a on a.id in (d.question_id, d.other_question_id) and a.external_id = item ->> 'a' join private.questions b on b.id in (d.question_id, d.other_question_id) and b.external_id = item ->> 'b') then action := 'skip'; return; end if;
    if not p_apply then return; end if;
    insert into private.duplicate_candidates (question_id, other_question_id, score) select least(a.id, b.id), greatest(a.id, b.id), (item ->> 'score')::numeric from private.questions a, private.questions b where a.external_id = item ->> 'a' and b.external_id = item ->> 'b';
    if not found then raise exception 'Không có cặp câu %', row_code; end if;
  else raise exception 'Không có loại dữ liệu %', p_kind;
  end case;
exception when check_violation then
  if p_apply then raise; end if;
  action := 'error'; message := sqlerrm;
end $$;

create function private.fill_program_exam(target uuid, section uuid, items jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  insert into private.exam_items (exam_id, exam_section_id, question_id, question_version_id, position)
    select target, section, q.id, q.current_version_id, x.ordinality from jsonb_array_elements_text(items) with ordinality x join private.questions q on q.external_id = x.value;
  if (select count(*) from private.exam_items i where i.exam_id = target) <> jsonb_array_length(items) then raise exception 'Đề có câu chưa nhập' using errcode = 'check_violation'; end if;
end $$;

/* Hoàn tác một đợt nhập: câu, đề đợt này thêm thì xóa; phần đợt này sửa thì trả về bản trước. Đợt mới hơn phải hoàn tác trước. */
create function public.undo_program_import(p_batch text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b private.program_imports; r record; result jsonb;
begin
  select * into b from private.program_imports where code = p_batch and undone_at is null for update;
  if not found then perform app.fail(404, 'Không có đợt này hoặc đã hoàn tác'); end if;
  if exists (select 1 from private.program_import_items i join private.program_import_items n on n.kind = i.kind and n.target = i.target join private.program_imports later on later.id = n.import_id
      where i.import_id = b.id and later.undone_at is null and later.created_at > b.created_at) then perform app.fail(409, 'Có đợt nhập sau đã sửa cùng nội dung, hãy hoàn tác đợt đó trước'); end if;
  if exists (select 1 from private.program_import_items i join public.exams e on i.kind = 'exam' and e.code = i.target where i.import_id = b.id and (e.status <> 'draft' or exists (select 1 from public.attempts a where a.exam_id = e.id)))
     or exists (select 1 from private.program_import_items i join private.questions q on i.kind = 'question' and i.before is null and q.external_id = i.target join private.question_versions v on v.question_id = q.id join private.attempt_items a on a.question_version_id = v.id where i.import_id = b.id)
     or exists (select 1 from private.program_import_items i join private.questions q on i.kind = 'question' and q.external_id = i.target join private.exam_items x on x.question_id = q.id join public.exams e on e.id = x.exam_id and e.status <> 'draft' where i.import_id = b.id) then
    perform app.fail(409, 'Đề đang mở hoặc đã có người làm, không xóa được. Hãy đóng hoặc cất đề');
  end if;
  select jsonb_object_agg(x.kind, jsonb_build_object('added', x.added, 'changed', x.n - x.added)) into result from (select i.kind, count(*) as n, count(*) filter (where i.before is null) as added from private.program_import_items i where i.import_id = b.id group by i.kind) x;
  if not p_apply then return result; end if;
  for r in select i.*, case i.kind when 'set' then 1 when 'exam' then 2 when 'question' then 3 else 4 end as turn from private.program_import_items i where i.import_id = b.id order by turn, i.target loop
    if r.kind = 'set' then
      if r.before is null then delete from public.exam_sets where code = r.target; else update public.exam_sets set title = r.before ->> 'title' where code = r.target; end if;
    elsif r.kind = 'exam' and r.before is null then
      delete from private.exam_items i using public.exams e where e.code = r.target and i.exam_id = e.id;
      delete from public.exams where code = r.target;
    elsif r.kind = 'exam' then
      delete from private.exam_items i using public.exams e where e.code = r.target and i.exam_id = e.id;
    elsif r.kind = 'question' and r.before is null then
      delete from private.questions where external_id = r.target;
    elsif r.kind = 'question' then
      update private.questions q set current_version_id = (r.before ->> 'version')::uuid, review_status = 'normalized', level = r.before ->> 'level', group_id = (r.before ->> 'group')::uuid, group_position = (r.before ->> 'group_position')::integer where q.external_id = r.target;
      if r.before ->> 'status' <> 'normalized' then update private.questions set review_status = r.before ->> 'status' where external_id = r.target; end if;
      delete from private.question_topics k using private.questions q where q.external_id = r.target and k.question_id = q.id;
      insert into private.question_topics (question_id, topic_id, subject_id, is_primary) select q.id, t.key::uuid, q.subject_id, t.value::boolean from private.questions q, jsonb_each_text(r.before -> 'topics') t where q.external_id = r.target;
      update private.question_extras x set payload_hash = o.payload_hash, check_status = o.check_status, level_draft = o.level_draft, original = o.original, evidence = o.evidence, review = o.review, updated_at = now()
        from private.questions q, jsonb_populate_record(null::private.question_extras, r.before -> 'extras') o where q.external_id = r.target and x.question_id = q.id;
      perform private.refresh_exam_versions(q.id) from private.questions q where q.external_id = r.target;
    elsif r.before is null then
      delete from private.question_groups where external_id = r.target;
    else
      insert into private.question_group_versions (group_id, version, stimulus, content_hash)
        select g.id, private.next_group_version(g.id), v.stimulus, v.content_hash from private.question_groups g join private.question_group_versions v on v.group_id = g.id and v.content_hash = r.before ->> 'hash' where g.external_id = r.target order by v.version limit 1;
      insert into private.question_group_media (group_version_id, media_id) select private.latest_group_version(g.id), m.id from private.question_groups g join private.media_assets m on m.subject_id = g.subject_id
        where g.external_id = r.target and m.external_id in (select private.media_ids(v.stimulus) from private.question_group_versions v where v.id = private.latest_group_version(g.id));
      update private.question_group_versions v set sealed_at = now() from private.question_groups g where g.external_id = r.target and v.id = private.latest_group_version(g.id);
    end if;
  end loop;
  -- Đề bị sửa: xếp lại câu sau khi các câu đã về bản cũ.
  for r in select i.*, e.id as exam, s.id as section from private.program_import_items i join public.exams e on e.code = i.target join public.exam_sections s on s.exam_id = e.id where i.import_id = b.id and i.kind = 'exam' and i.before is not null loop
    update public.exams set title = r.before ->> 'title', duration_seconds = (r.before ->> 'seconds')::integer, version = version + 1 where id = r.exam;
    perform private.fill_program_exam(r.exam, r.section, r.before -> 'items');
  end loop;
  update private.program_imports set undone_at = now() where id = b.id;
  return result;
end $$;

create function private.next_group_version(target uuid) returns integer
language sql stable set search_path = '' as $$ select coalesce(max(v.version), 0) + 1 from private.question_group_versions v where v.group_id = target $$;

-- Đếm lại sau khi nhập, để công cụ so với gói.
create function public.program_report(p_program text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.code, jsonb_build_object('status', e.status, 'questions', x.n, 'answers', x.answers, 'solutions', x.solutions, 'approved', x.approved, 'waiting', x.waiting, 'media_missing', x.media_missing, 'types', x.types)), '{}')
  from public.exams e join public.subjects s on s.id = e.subject_id join public.programs p on p.id = s.program_id and p.code = p_program
  cross join lateral (select count(*) as n, count(k.id) as answers, count(l.id) as solutions, count(*) filter (where q.review_status = 'approved') as approved, count(*) filter (where q.review_status = 'needs_review') as waiting,
      count(*) filter (where exists (select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id where qm.question_version_id = i.question_version_id and m.verified_at is null)) as media_missing,
      (select jsonb_object_agg(t.type, t.n) from (select q2.type, count(*) as n from private.exam_items i2 join private.questions q2 on q2.id = i2.question_id where i2.exam_id = e.id group by q2.type) t) as types
    from private.exam_items i join private.questions q on q.id = i.question_id left join private.answer_keys k on k.question_version_id = i.question_version_id and k.status <> 'missing'
    left join private.solutions l on l.question_version_id = i.question_version_id and l.origin = 'teacher' where i.exam_id = e.id) x
$$;

/* Câu của kỳ thi giống câu của mười môn tốt nghiệp. Chỉ báo cáo và ghi cặp chờ duyệt; không dùng chung câu vì khác môn. */
create function public.program_bank_duplicates(p_exam text, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare found jsonb;
begin
  perform set_config('pg_trgm.similarity_threshold', '0.6', true);
  select coalesce(jsonb_agg(jsonb_build_object('a', x.a, 'b', x.b, 'score', x.score) order by x.score desc), '[]') into found from (
    select q.external_id as a, o.external_id as b, round(extensions.similarity(v.search_text, w.search_text)::numeric, 3) as score
    from public.exams e join private.exam_items i on i.exam_id = e.id join private.questions q on q.id = i.question_id join private.question_versions v on v.id = q.current_version_id and length(v.search_text) >= 40
    join private.question_versions w on w.search_text operator(extensions.%) v.search_text join private.questions o on o.current_version_id = w.id and o.subject_id <> q.subject_id
    join public.subjects s on s.id = o.subject_id and s.program_id is null where e.code = p_exam) x;
  if p_apply then
    insert into private.duplicate_candidates (question_id, other_question_id, score) select least(a.id, b.id), greatest(a.id, b.id), (d.value ->> 'score')::numeric from jsonb_array_elements(found) d
      join private.questions a on a.external_id = d.value ->> 'a' join private.questions b on b.external_id = d.value ->> 'b' on conflict do nothing;
  end if;
  return found;
end $$;

/* Đề giống đề này nhất: tỷ lệ câu dùng chung hoặc gần như trùng (điểm từ 0,9, trừ cặp quản trị đã xác nhận là khác nhau). */
create function private.exam_overlap(target_exam uuid) returns table (exam text, share numeric)
language sql stable set search_path = '' as $$
  with mine as (select i.question_id from private.exam_items i where i.exam_id = target_exam and i.included),
  twins as (select m.question_id, m.question_id as other from mine m union select m.question_id, case when d.question_id = m.question_id then d.other_question_id else d.question_id end from mine m
    join private.duplicate_candidates d on m.question_id in (d.question_id, d.other_question_id) and d.score >= 0.9 and d.decision <> 'distinct')
  select e.title, round(count(distinct t.question_id)::numeric / (select count(*) from mine), 3) from twins t join private.exam_items i on i.question_id = t.other and i.included and i.exam_id <> target_exam join public.exams e on e.id = i.exam_id and e.status <> 'archived'
    where e.subject_id = (select x.subject_id from public.exams x where x.id = target_exam) group by e.id, e.title order by 2 desc limit 1
$$;

do $patch$
declare p record; body text;
begin
  for p in select * from (values
    ('public.import_content(text,jsonb,boolean)', $a$    elsif p_kind like 'topic\_%' then$a$, $b$    elsif p_kind like 'program\_%' then select * into result from private.import_program_row(p_kind, item, p_apply);
    elsif p_kind like 'topic\_%' then$b$),
    ('private.exam_findings(uuid)', $a$  union all select i.code, 'not_text'$a$, $b$  union all select null, 'overlap', format('Trùng %s%% số câu với "%s", mức cho phép là 20%%', round(o.share * 100), o.exam), 'technical', true from private.exam_overlap(target_exam) o
    where o.share > 0.2 and exists (select 1 from public.exams e join public.subjects s on s.id = e.subject_id where e.id = target_exam and s.program_id is not null)
  union all select i.code, 'not_text'$b$),
    ('app.can_read_media(text)', $a$      or exists (select 1 from private.lesson_media lm$a$, $b$      or exists (select 1 from private.solution_media r
        join private.attempt_items i on i.question_version_id = r.question_version_id
        join public.attempts t on t.id = i.attempt_id
        where r.media_id = m.id and t.student_id = app.current_user_id() and app.answers_open(t.id))
      or exists (select 1 from private.lesson_media lm$b$),
    ('public.admin_question(text)', $a$where question_id = q.id and media_id is not null
$a$, $b$where question_id = q.id and media_id is not null
      union select r.media_id from private.solution_media r where r.question_version_id = q.current_version_id
$b$)
  ) x(target, old, new) loop
    body := pg_get_functiondef(p.target::regprocedure);
    if (length(body) - length(replace(body, p.old, ''))) <> length(p.old) then raise exception 'Hàm % đã khác bản dự kiến', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;

revoke all on function private.log_program_import(text, text, text, jsonb), private.import_program_row(text, jsonb, boolean), private.fill_program_exam(uuid, uuid, jsonb), private.next_group_version(uuid), private.exam_overlap(uuid),
  public.undo_program_import(text, boolean), public.program_report(text), public.program_bank_duplicates(text, boolean) from public, anon, authenticated;
grant execute on function public.undo_program_import(text, boolean), public.program_report(text), public.program_bank_duplicates(text, boolean) to service_role;
