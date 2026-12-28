-- Chỉ dùng bộ đề mới của một môn, phần còn lại tạm ẩn (archived) để chuyển đổi và thêm đáp án sau. Không xóa câu nào.
-- Chuyên đề mới có một phần: câu chưa chuyển đổi dời sang đề ẩn "<mã>-AN", giữ nguyên mã câu, ảnh, đáp án và bài làm.
-- p_keep: {"mã đề": số câu của bộ mới}.
create function public.thpt_import_replace_set(p_subject text, p_keep jsonb, p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  extra text[];
begin
  if p_subject = 'anh' or p_keep is null or p_keep = '{}' then raise exception 'Không thay bộ đề này' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_object_keys(p_keep) k where not exists (select 1 from private.thpt_exams e where e.id = k and e.subject = p_subject)) and p_apply then
    raise exception 'Bộ mới chưa nhập đủ, chưa thể ẩn bộ cũ' using errcode = '22023';
  end if;
  select coalesce(array_agg(q.id order by q.id), '{}') into extra
    from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id
   where e.subject = p_subject and p_keep ? e.id and q.number > (p_keep ->> e.id)::integer;
  result := jsonb_build_object(
    'archived', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'status', status) order by id) from private.thpt_exams
                           where subject = p_subject and not p_keep ? id and status <> 'archived'), '[]'),
    'held', to_jsonb(extra));
  if not p_apply then return result; end if;

  update private.thpt_exams set status = 'archived', updated_at = now() where subject = p_subject and not p_keep ? id and status <> 'archived';

  -- sort phải khác nhau giữa các đề, nên đề ẩn dùng số âm. Không gắn khóa học để học sinh không thấy.
  insert into private.thpt_exams (id, sort, title, school, province, round, school_year, duration_minutes, question_count, points_per_question, status, source_files, subject, kind, collection, credit)
    select e.id || '-AN', -e.sort, e.title || ' (phần chờ chuyển đổi)', e.school, e.province, e.round, e.school_year, e.duration_minutes, 0, e.points_per_question, 'archived', e.source_files, e.subject, e.kind, e.collection, e.credit
      from private.thpt_exams e where exists (select 1 from private.thpt_questions q where q.exam_id = e.id and q.id = any(extra))
    on conflict (id) do nothing;
  insert into private.thpt_sections (id, exam_id, position, type, instruction, passage_id, first_no, last_no)
    select s.exam_id || '-AN' || substr(s.id, length(s.exam_id) + 1), s.exam_id || '-AN', s.position, s.type, s.instruction, null, min(q.number), max(q.number)
      from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = any(extra) group by s.id
    on conflict (id) do update set first_no = least(thpt_sections.first_no, excluded.first_no), last_no = greatest(thpt_sections.last_no, excluded.last_no);
  update private.thpt_questions q set section_id = q.exam_id || '-AN' || substr(q.section_id, length(q.exam_id) + 1), exam_id = q.exam_id || '-AN' where q.id = any(extra);
  delete from private.thpt_sections s using private.thpt_exams e
   where e.id = s.exam_id and e.subject = p_subject and p_keep ? e.id and not exists (select 1 from private.thpt_questions q where q.section_id = s.id);
  update private.thpt_exams e set question_count = (select count(*) from private.thpt_questions q where q.exam_id = e.id)
   where e.id in (select k || '-AN' from jsonb_object_keys(p_keep) k);
  return result;
end $$;

-- Đưa câu đang ẩn về lại chuyên đề của nó, dùng khi nhập phần đã chuyển đổi hoặc khi hoàn tác.
-- p_upto: {"mã chuyên đề": số câu}. Câu có số không quá mức đó được đưa về. Trả về số câu.
create function public.thpt_import_return_held(p_upto jsonb, p_apply boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare back text[];
begin
  select coalesce(array_agg(q.id), '{}') into back from private.thpt_questions q join jsonb_each_text(p_upto) u on q.exam_id = u.key || '-AN' and q.number <= u.value::integer;
  if not p_apply or back = '{}' then return cardinality(back); end if;
  insert into private.thpt_sections (id, exam_id, position, type, instruction, passage_id, first_no, last_no)
    select regexp_replace(s.id, '-AN(-S\d+)$', '\1'), regexp_replace(s.exam_id, '-AN$', ''), s.position, s.type, s.instruction, null, min(q.number), max(q.number)
      from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = any(back) group by s.id
    on conflict (id) do update set first_no = least(thpt_sections.first_no, excluded.first_no), last_no = greatest(thpt_sections.last_no, excluded.last_no);
  update private.thpt_questions q set section_id = regexp_replace(q.section_id, '-AN(-S\d+)$', '\1'), exam_id = regexp_replace(q.exam_id, '-AN$', '') where q.id = any(back);
  delete from private.thpt_sections s using jsonb_object_keys(p_upto) k where s.exam_id = k || '-AN' and not exists (select 1 from private.thpt_questions q where q.section_id = s.id);
  delete from private.thpt_exams e using jsonb_object_keys(p_upto) k where e.id = k || '-AN' and not exists (select 1 from private.thpt_questions q where q.exam_id = e.id);
  update private.thpt_exams e set question_count = (select count(*) from private.thpt_questions q where q.exam_id = e.id)
   where exists (select 1 from jsonb_object_keys(p_upto) k where e.id in (k, k || '-AN'));
  return cardinality(back);
end $$;

-- Bỏ ẩn: trả đề đang ẩn về trạng thái cho trước. p_status: {"mã đề": "draft"}.
create function public.thpt_import_restore_set(p_status jsonb, p_apply boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  select count(*) into n from private.thpt_exams e where p_status ? e.id and e.status = 'archived';
  if p_apply then
    update private.thpt_exams e set status = p_status ->> e.id, updated_at = now() where p_status ? e.id and e.status = 'archived';
  end if;
  return n;
end $$;

revoke all on function public.thpt_import_replace_set(text, jsonb, boolean), public.thpt_import_return_held(jsonb, boolean), public.thpt_import_restore_set(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.thpt_import_replace_set(text, jsonb, boolean), public.thpt_import_return_held(jsonb, boolean), public.thpt_import_restore_set(jsonb, boolean) to service_role;

-- Đề đang ẩn không còn nằm trong danh sách chờ duyệt.
create or replace function public.thpt_admin_review_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.thpt_staff_uid();
  return coalesce((select jsonb_agg(jsonb_build_object('question_id', q.id, 'exam_id', e.id, 'subject', e.subject, 'exam_title', e.title, 'number', q.number,
      'type', s.type, 'stem_html', q.stem_html, 'arrange', q.arrange, 'content', q.content, 'options', q.options, 'correct', k.correct,
      'key_source', k.key_source, 'explanation', k.explanation, 'review_note', k.review_note) order by e.sort, q.number)
    from private.thpt_answers k join private.thpt_questions q on q.id = k.question_id join private.thpt_sections s on s.id = q.section_id
    join private.thpt_exams e on e.id = q.exam_id
    where k.correct is not null and k.review_status = 'can_duyet' and e.status <> 'archived'), '[]');
end $$;
