-- Chuyên đề Vật lý: khóa riêng gồm bài lý thuyết dạng chữ, câu soạn thêm và bài kiểm tra lấy câu từ các đề đã chuẩn hóa.
-- Câu rời khỏi đề gốc vẫn mang đúng hằng số in ở đầu đề của nó.
-- Quay lại: chạy restore_release cho bản chuyên đề, rồi đặt lại các hàm bên dưới theo 20261227090000 và 20261228030000.

-- Đề gốc của câu: đề có cùng mã với tài liệu nguồn.
create function private.source_exam(target_question uuid) returns uuid
language sql stable set search_path = '' as $$
  select e.id from private.question_sources s join private.source_documents d on d.id = s.source_document_id
  join public.exams e on e.code = d.external_id where s.question_id = target_question order by s.ordinal, e.id limit 1
$$;

-- Hằng số của đề gốc luôn đứng trước, kể cả khi câu nằm trong bài khác. Hai câu từ hai đề có thể dùng hai giá trị g khác nhau.
-- Đề gốc không in hằng số thì chỉ lấy của chính bài đang làm, không mượn của đề khác.
create or replace function private.question_note(target_version uuid, target_exam uuid, preview boolean) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(n.content, case when preview then private.text_blocks(n.source_text) end)
  from private.question_versions v cross join lateral (select private.source_exam(v.question_id) as id) origin
  join private.exam_items i on i.question_id = v.question_id join private.exam_notes n on n.exam_id = i.exam_id
  where v.id = target_version and (i.exam_id in (origin.id, target_exam) or target_exam is null and origin.id is null) and (preview or n.confirmed_at is not null)
  order by (i.exam_id = origin.id) desc nulls last, i.exam_id limit 1
$$;

create function private.source_note_pending(target_question uuid, target_exam uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.exam_notes n where n.exam_id = private.source_exam(target_question) and n.exam_id <> target_exam and n.confirmed_at is null)
$$;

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
  union all select code, 'Chưa xác nhận hằng số in ở đầu đề gốc của câu này' from items i where private.source_note_pending(i.id, target_exam)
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

-- topic_module: học phần gắn với chuyên đề cấp một đã có. topic_lesson: bài lý thuyết dạng chữ, bài đã mở thì giữ nguyên.
-- topic_label: gán lại dạng bài cho câu mà quản trị chưa duyệt và chưa tự phân loại.
create function private.import_topic_row(p_kind text, item jsonb, p_apply boolean, out action text, out message text)
language plpgsql set search_path = '' as $$
declare row_code text := item ->> 'code'; c public.courses; t public.topics; m public.course_modules; existing record; q private.questions; doc uuid; created uuid;
begin
  action := 'insert';
  case p_kind
  when 'topic_module' then
    select * into c from public.courses where code = item ->> 'course';
    select * into t from public.topics where code = item ->> 'topic' and subject_id = c.subject_id;
    select * into m from public.course_modules where code = row_code;
    if found then
      if m.course_id is distinct from c.id or m.topic_id is distinct from t.id then action := 'error'; message := 'Học phần đã có với khóa hoặc chuyên đề khác'; return; end if;
      action := case when exists (select 1 from public.course_topics x where x.course_id = c.id and x.topic_id = t.id) then 'skip' else 'update' end;
    end if;
    if not p_apply or action = 'skip' then return; end if;
    if c.id is null or t.id is null then raise exception 'Học phần %: thiếu khóa hoặc chuyên đề', row_code; end if;
    if m.id is null then
      insert into public.course_modules (course_id, topic_id, code, title, position) values (c.id, t.id, row_code, item ->> 'title', (item ->> 'position')::integer);
    end if;
    insert into public.course_topics (course_id, topic_id, subject_id, position) values (c.id, t.id, t.subject_id, (item ->> 'position')::integer) on conflict do nothing;

  when 'topic_lesson' then
    select l.id, l.status, l.title, l.position, k.content into existing from public.lessons l left join private.lesson_contents k on k.lesson_id = l.id where l.code = row_code;
    if found then
      if existing.content = item -> 'content' and existing.title = item ->> 'title' and existing.position = (item ->> 'position')::integer then action := 'skip'; return; end if;
      if existing.status = 'published' then action := 'skip'; message := 'Bài đã mở cho học sinh, giữ nguyên'; return; end if;
      action := 'update';
      if p_apply then
        update public.lessons set title = item ->> 'title', position = (item ->> 'position')::integer where id = existing.id;
        update private.lesson_contents set content = item -> 'content', updated_at = now() where lesson_id = existing.id;
      end if;
      return;
    end if;
    if not p_apply then return; end if;
    select id into m.id from public.course_modules where code = item ->> 'module';
    select id into doc from private.source_documents where external_id = item ->> 'source';
    if m.id is null or doc is null then raise exception 'Bài %: thiếu học phần hoặc nguồn', row_code; end if;
    insert into public.lessons (module_id, code, title, position) values (m.id, row_code, item ->> 'title', (item ->> 'position')::integer) returning id into created;
    insert into private.lesson_contents (lesson_id, content, source_document_id, page_start, page_end) values (created, item -> 'content', doc, 1, 1);

  when 'topic_label' then
    select * into q from private.questions where external_id = row_code;
    if not found then
      if p_apply then raise exception 'Không có câu %', row_code; end if;
      return;
    end if;
    select * into t from public.topics where code = item ->> 'topic' and subject_id = q.subject_id;
    if exists (select 1 from private.question_topics x where x.question_id = q.id and x.is_primary and x.topic_id = t.id) then action := 'skip'; return; end if;
    if q.review_status = 'approved' or q.classified_by is distinct from 'tool' then action := 'skip'; message := 'Quản trị đã duyệt hoặc phân loại câu này, giữ nguyên'; return; end if;
    action := 'update';
    if not p_apply then return; end if;
    if t.id is null then raise exception 'Câu %: không có chuyên đề %', row_code, item ->> 'topic'; end if;
    delete from private.question_topics where question_id = q.id;
    insert into private.question_topics (question_id, topic_id, subject_id, is_primary) values (q.id, t.id, q.subject_id, true);
    -- Nhập lại gói đề thi không được đổi nhãn này về cách gán cũ.
    update private.questions set classified_by = 'source' where id = q.id;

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
    elsif p_kind like 'topic\_%' then select * into result from private.import_topic_row(p_kind, item, p_apply);
    else select * into result from private.import_row(p_kind, item, p_apply); end if;
    report := report || jsonb_build_object('id', item ->> 'code', 'action', result.action, 'message', result.message);
  end loop;
  if p_apply and report @> '[{"action": "error"}]' then
    raise exception 'Có xung đột, chưa ghi gì: %', (select value from jsonb_array_elements(report) where value ->> 'action' = 'error' limit 1);
  end if;
  return report;
end $$;

create or replace function public.release_report(p_release text) returns jsonb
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
    'lessons', (select count(*) from public.lessons l join public.course_modules m on m.id = l.module_id where m.course_id = (select course_id from r)),
    'topics', (select count(*) from public.course_topics where course_id = (select course_id from r)),
    'types', (select jsonb_object_agg(type, n) from (select type, count(*) as n from bank group by type) t))
$$;

-- Hoàn tác một bản: bài lý thuyết của khóa về nháp, khóa do chính bản đó dựng lên thì đóng lại.
-- Áp dụng lại: câu do bản đó thêm vào, không có cờ, trở về chờ duyệt.
create function private.follow_release_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'rolled_back' then
    update public.lessons l set status = 'draft' from public.course_modules m where m.id = l.module_id and m.course_id = new.course_id and l.status = 'published';
    if new.before -> 'topics' = '[]' and new.before -> 'exams' = '[]' then update public.courses set status = 'draft' where id = new.course_id and status = 'active'; end if;
  else
    update private.questions q set review_status = 'normalized' from private.content_release_questions x
      where x.release_code = new.code and x.question_id = q.id and x.before is null and q.review_status = 'needs_review'
        and not exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null);
  end if;
  return null;
end $$;
create trigger follow_release_status after update of status on private.content_releases
  for each row when (old.status is distinct from new.status) execute function private.follow_release_status();

revoke all on function private.source_exam(uuid), private.source_note_pending(uuid, uuid), private.import_topic_row(text, jsonb, boolean), private.follow_release_status() from public, anon, authenticated;
