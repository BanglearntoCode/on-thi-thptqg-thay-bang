-- Xếp chuyên đề, dạng và độ khó cho câu của ngân hàng chung theo từng môn, ghi thành đợt để hoàn tác.
-- Chỉ đổi phân loại: không đụng nội dung câu, đáp án, trạng thái duyệt, trạng thái đề hay bài đã làm.
-- Chuyên đề là mục cha, dạng là mục con (mã "<chuyên đề>.<dạng>"). Quay lại dữ liệu: select private.undo_batch('<mã đợt>').

-- Phần định hướng của chuyên đề: để trống là phần chung cho mọi học sinh của môn.
alter table public.topics add column track text check (track in ('cs', 'ict', 'cong-nghiep', 'nong-nghiep'));

alter table private.approval_batch_items drop constraint approval_batch_items_kind_check;
alter table private.approval_batch_items add constraint approval_batch_items_kind_check
  check (kind in ('reading_answer', 'reading_exam', 'question', 'issue', 'exam', 'lesson', 'topic', 'course_topic', 'question_topic'));

-- p_topics: [{code, title, parent, position, track}], mục cha đứng trước mục con. p_questions: [{q, topic, difficulty}].
-- p_apply = false thì chỉ đếm. Chạy lại cùng mã đợt không ghi thêm gì.
create function private.batch_topics(p_code text, p_note text, p_subject text, p_topics jsonb, p_questions jsonb, p_apply boolean default false) returns jsonb
language plpgsql set search_path = '' as $$
declare s uuid; batch uuid; r record; bad text; result jsonb;
begin
  select id into s from public.subjects where code = p_subject;
  if s is null then perform app.fail(404, 'Không có môn này'); end if;
  if exists (select 1 from private.approval_batches b where b.code = p_code and b.undone_at is not null) then perform app.fail(409, 'Đợt này đã hoàn tác, hãy dùng mã đợt mới'); end if;
  select string_agg(x ->> 'code', ', ') into bad from jsonb_array_elements(p_topics) x
    where coalesce(btrim(x ->> 'title'), '') = '' or x ->> 'code' = 'chua-phan-loai' or x ->> 'code' not like p_subject || '-%'
      or x ->> 'parent' is not null and not exists (select 1 from jsonb_array_elements(p_topics) p where p ->> 'code' = x ->> 'parent' and p ->> 'parent' is null);
  if bad is not null then perform app.fail(400, 'Chuyên đề thiếu tên, sai mã hoặc sai mục cha: ' || left(bad, 200)); end if;
  select string_agg(x.q, ', ') into bad from jsonb_to_recordset(p_questions) as x(q text, topic text, difficulty smallint)
    where not exists (select 1 from private.questions q where q.external_id = x.q and q.subject_id = s) or x.difficulty not between 1 and 4
      or not exists (select 1 from jsonb_array_elements(p_topics) t where t ->> 'code' = x.topic) and not exists (select 1 from public.topics t where t.subject_id = s and t.code = x.topic);
  if bad is not null then perform app.fail(400, 'Câu không thuộc môn, chuyên đề lạ hoặc sai độ khó: ' || left(bad, 200)); end if;

  select jsonb_build_object(
      'topics_added', (select count(*) from jsonb_array_elements(p_topics) x where not exists (select 1 from public.topics t where t.subject_id = s and t.code = x ->> 'code')),
      'topics_changed', (select count(*) from jsonb_array_elements(p_topics) x join public.topics t on t.subject_id = s and t.code = x ->> 'code'
        where (t.title, t.position, t.track) is distinct from (x ->> 'title', (x ->> 'position')::integer, x ->> 'track')),
      'questions', count(*), 'moved', count(*) filter (where t.code is distinct from x.topic),
      'difficulty', count(*) filter (where q.difficulty is distinct from x.difficulty), 'same', count(*) filter (where t.code is not distinct from x.topic and q.difficulty is not distinct from x.difficulty),
      'left', (select count(*) from private.question_topics l join public.topics t on t.id = l.topic_id join private.questions q on q.id = l.question_id
        where l.subject_id = s and l.is_primary and t.code = 'chua-phan-loai' and not exists (select 1 from jsonb_array_elements(p_questions) x where x ->> 'q' = q.external_id)))
    into result from jsonb_to_recordset(p_questions) as x(q text, topic text, difficulty smallint) join private.questions q on q.external_id = x.q
    left join private.question_topics k on k.question_id = q.id and k.is_primary left join public.topics t on t.id = k.topic_id;
  if not p_apply then return result; end if;

  batch := private.approval_batch(p_code, p_note);
  for r in select x.*, t.id, t.title as old_title, t.position as old_position, t.track as old_track, (select p.id from public.topics p where p.subject_id = s and p.code = x.parent) as parent_id
      from jsonb_to_recordset(p_topics) as x(code text, title text, parent text, "position" integer, track text) left join public.topics t on t.subject_id = s and t.code = x.code order by x.parent nulls first, x.position loop
    if r.id is null then
      insert into public.topics (subject_id, parent_id, code, title, position, track)
        values (s, (select p.id from public.topics p where p.subject_id = s and p.code = r.parent), r.code, r.title, r.position, r.track);
      insert into private.approval_batch_items values (batch, 'topic', p_subject || ':' || r.code, '{"added": true}') on conflict do nothing;
    elsif (r.old_title, r.old_position, r.old_track) is distinct from (r.title, r.position, r.track) then
      insert into private.approval_batch_items values (batch, 'topic', p_subject || ':' || r.code, jsonb_build_object('title', r.old_title, 'position', r.old_position, 'track', r.old_track)) on conflict do nothing;
      update public.topics set title = r.title, position = r.position, track = r.track where id = r.id;
    end if;
  end loop;
  -- Khóa đang trỏ vào chỗ chờ xếp thì nhận thêm các chuyên đề của đợt.
  with added as (insert into public.course_topics (course_id, topic_id, subject_id, position)
      select c.course_id, t.id, s, t.position from public.course_topics c join public.topics w on w.id = c.topic_id and w.code = 'chua-phan-loai' and w.subject_id = s
        join public.topics t on t.subject_id = s and t.parent_id is null join jsonb_array_elements(p_topics) x on x ->> 'code' = t.code
      on conflict do nothing returning course_id, topic_id)
    insert into private.approval_batch_items select batch, 'course_topic', course_id || ':' || topic_id, '{"added": true}' from added on conflict do nothing;
  insert into private.approval_batch_items
    select batch, 'question_topic', q.external_id, jsonb_build_object('topic', t.code, 'difficulty', q.difficulty, 'to', x.topic, 'to_difficulty', x.difficulty)
    from jsonb_to_recordset(p_questions) as x(q text, topic text, difficulty smallint) join private.questions q on q.external_id = x.q
    left join private.question_topics k on k.question_id = q.id and k.is_primary left join public.topics t on t.id = k.topic_id
    where t.code is distinct from x.topic or q.difficulty is distinct from x.difficulty
    on conflict (batch_id, kind, target) do update set before = private.approval_batch_items.before || jsonb_build_object('to', excluded.before -> 'to', 'to_difficulty', excluded.before -> 'to_difficulty');
  perform private.set_question_topics(s, (select coalesce(jsonb_agg(jsonb_build_object('q', x ->> 'q', 'topic', x ->> 'topic', 'difficulty', x -> 'difficulty')), '[]') from jsonb_array_elements(p_questions) x));
  return result;
end $$;

-- Đặt chuyên đề chính và độ khó, chỉ ghi dòng thật sự khác.
create function private.set_question_topics(p_subject uuid, p_rows jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  update private.question_topics k set topic_id = t.id from jsonb_to_recordset(p_rows) as x(q text, topic text) join private.questions q on q.external_id = x.q and q.subject_id = p_subject
    join public.topics t on t.subject_id = p_subject and t.code = x.topic where k.question_id = q.id and k.is_primary and k.topic_id <> t.id;
  insert into private.question_topics (question_id, topic_id, subject_id, is_primary)
    select q.id, t.id, p_subject, true from jsonb_to_recordset(p_rows) as x(q text, topic text) join private.questions q on q.external_id = x.q and q.subject_id = p_subject
    join public.topics t on t.subject_id = p_subject and t.code = x.topic where not exists (select 1 from private.question_topics k where k.question_id = q.id and k.is_primary);
  update private.questions q set difficulty = x.difficulty from jsonb_to_recordset(p_rows) as x(q text, difficulty smallint)
    where q.external_id = x.q and q.subject_id = p_subject and q.difficulty is distinct from x.difficulty;
end $$;

-- Trả phân loại về như trước đợt. Câu đã được xếp lại sau đợt thì giữ nguyên. Chuyên đề đã có bài làm hay nơi khác dùng thì giữ lại, chỉ rời khỏi khóa.
create function private.undo_topics(p_batch uuid) returns void
language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in select q.subject_id, jsonb_agg(jsonb_build_object('q', q.external_id, 'topic', i.before ->> 'topic', 'difficulty', i.before -> 'difficulty')) as rows
      from private.approval_batch_items i join private.questions q on q.external_id = i.target
      left join private.question_topics k on k.question_id = q.id and k.is_primary left join public.topics t on t.id = k.topic_id
      where i.batch_id = p_batch and i.kind = 'question_topic' and t.code = i.before ->> 'to' and q.difficulty is not distinct from (i.before ->> 'to_difficulty')::smallint group by q.subject_id loop
    delete from private.question_topics k using private.questions q, jsonb_to_recordset(r.rows) as x(q text, topic text) where q.external_id = x.q and k.question_id = q.id and k.is_primary and x.topic is null;
    perform private.set_question_topics(r.subject_id, r.rows);
  end loop;
  delete from public.course_topics c using private.approval_batch_items i where i.batch_id = p_batch and i.kind = 'course_topic' and i.target = c.course_id || ':' || c.topic_id;
  update public.topics t set title = i.before ->> 'title', position = (i.before ->> 'position')::integer, track = i.before ->> 'track'
    from private.approval_batch_items i, public.subjects s where i.batch_id = p_batch and i.kind = 'topic' and not i.before ? 'added' and s.id = t.subject_id and i.target = s.code || ':' || t.code;
  for r in select t.id from private.approval_batch_items i join public.subjects s on s.code = split_part(i.target, ':', 1) join public.topics t on t.subject_id = s.id and t.code = split_part(i.target, ':', 2)
      where i.batch_id = p_batch and i.kind = 'topic' and i.before ? 'added' order by t.parent_id nulls last loop
    if not exists (select 1 from public.access_rules a where a.topic_id = r.id) and not exists (select 1 from public.topic_progress g where g.topic_id = r.id) then
      begin
        delete from public.topics where id = r.id;
      exception when foreign_key_violation then null;
      end;
    end if;
  end loop;
end $$;
create function public.import_topics(p_batch text, p_note text, p_subject text, p_topics jsonb, p_questions jsonb, p_apply boolean default false) returns jsonb
language sql security definer set search_path = '' as $$ select private.batch_topics(p_batch, p_note, p_subject, p_topics, p_questions, p_apply) $$;
revoke all on function public.import_topics(text, text, text, jsonb, jsonb, boolean), private.batch_topics(text, text, text, jsonb, jsonb, boolean), private.set_question_topics(uuid, jsonb), private.undo_topics(uuid) from public, anon, authenticated;
grant execute on function public.import_topics(text, text, text, jsonb, jsonb, boolean) to service_role;

create or replace function private.undo_batch(p_code text) returns jsonb
language plpgsql set search_path = '' as $$
declare b private.approval_batches; result jsonb;
begin
  select * into b from private.approval_batches where code = p_code and undone_at is null for update;
  if not found then perform app.fail(404, 'Không có đợt này hoặc đã hoàn tác'); end if;
  update private.thpt_exams e set status = i.before ->> 'status', updated_at = now() from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'reading_exam' and i.target = e.id and e.status = 'published';
  update private.thpt_answers k set review_status = i.before ->> 'review_status', reviewed_by = (i.before ->> 'reviewed_by')::uuid, reviewed_at = (i.before ->> 'reviewed_at')::timestamptz
    from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'reading_answer' and i.target = k.question_id and k.reviewed_by is null;
  update public.exams e set restricted_at = null, status = case when exists (select 1 from public.attempts a where a.exam_id = e.id and not a.is_preview) then 'archived' else i.before ->> 'status' end
    from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'exam' and not i.before ? 'mark' and i.target = e.code
      and (e.status in ('published', 'admin_only') or e.status = i.before ->> 'after');
  update public.lessons l set status = i.before ->> 'status' from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'lesson' and i.target = l.code and l.status = 'published';
  update private.questions q set review_status = i.before ->> 'review_status' from private.approval_batch_items i
    where i.batch_id = b.id and i.kind = 'question' and i.target = q.external_id and q.review_status = 'approved';
  delete from private.review_issues r using private.approval_batch_items i where i.batch_id = b.id and i.kind = 'issue' and i.before ? 'added' and i.target = r.id::text;
  update private.review_issues r set resolved_at = null, resolution_note = null from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'issue' and i.target = r.id::text;
  perform private.undo_topics(b.id);
  update private.approval_batches set undone_at = now() where id = b.id;
  select jsonb_object_agg(kind, n) into result from (select kind, count(*) as n from private.approval_batch_items where batch_id = b.id group by kind) x;
  return coalesce(result, '{}');
end $$;

