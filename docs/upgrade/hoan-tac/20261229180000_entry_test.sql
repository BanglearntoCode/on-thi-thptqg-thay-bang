-- Hoàn tác 20261229180000_entry_test.sql: trả bài thử về mỗi môn một bộ câu, xóa lựa chọn môn và kết quả đầu vào của học sinh. Sao lưu hai bảng đó trước nếu cần giữ. Câu đã nhập vẫn nằm trong ngân hàng nhưng bài thử của môn đó tự đóng.
begin;
drop function private.grade_trial, private.free_offer, public.admin_trial_set, public.admin_set_trial, private.import_entry_sets, public.import_entry_sets, public.entry_state, public.save_study_choice, public.save_study_goals, public.entry_save;
drop function public.trial_content(text, text), public.trial_submit(text, jsonb, text), public.admin_set_free_exam(text, text, text), private.open_trial(text, text);
delete from private.trial_sets where track <> '';
delete from private.free_exams where track <> '';
alter table private.trial_sets drop constraint trial_sets_pkey, drop column track;
alter table private.trial_sets add primary key (subject_id);
alter table private.free_exams drop constraint free_exams_pkey, drop column track;
alter table private.free_exams add primary key (subject_id);

create or replace function private.trial_problems(p_subject uuid, p_engine text, p_questions text[]) returns table (question text, problem text)
language sql stable set search_path = '' as $$
  select u.code, x.problem from unnest(p_questions) u(code)
  left join private.thpt_questions q on p_engine = 'reading' and q.id = u.code
  left join private.thpt_exams e on e.id = q.exam_id left join public.courses c on c.id = e.course_id
  left join private.thpt_sections s on s.id = q.section_id left join private.thpt_passages p on p.id = s.passage_id
  left join private.thpt_answers k on k.question_id = q.id
  cross join lateral (values
    (q.id is null or c.subject_id is distinct from p_subject, 'Không có câu này trong môn'),
    (q.id is not null and (e.status <> 'published' or c.status <> 'active'), 'Câu thuộc đề chưa mở'),
    (q.id is not null and (k.correct is null or k.review_status <> 'ok'), 'Đáp án chưa được duyệt'),
    (q.id is not null and coalesce(k.explanation, '[]') = '[]', 'Chưa có lời giải'),
    (q.id is not null and coalesce(k.review_note, '') <> '', 'Đáp án còn ghi chú cần xem'),
    (q.id is not null and q.content is not null and q.content ->> 'format' is distinct from 'text', 'Câu còn là ảnh chụp'),
    (q.id is not null and jsonb_path_exists(jsonb_build_array(private.thpt_shown(q), k.explanation, p.blocks), 'strict $.**.path'), 'Câu có hình, khách không xem được'),
    (q.id is not null and exists (select 1 from private.error_cases r where r.engine = 'reading' and r.blocking and r.question = private.thpt_root(q.id) and r.version = private.thpt_mark(q.id)), 'Có lỗi đã xác nhận')
  ) x(is_bad, problem) where p_engine = 'reading' and x.is_bad
  union all
  select u.code, x.problem from unnest(p_questions) u(code)
  left join private.questions q on p_engine = 'standard' and q.external_id = u.code
  left join private.question_versions v on v.id = q.current_version_id
  cross join lateral (values
    (q.id is null or q.subject_id is distinct from p_subject, 'Không có câu này trong môn'),
    (q.id is not null and not exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id join public.courses c on c.id = e.course_id
      where i.question_id = q.id and i.question_version_id = q.current_version_id and i.included and e.status = 'published' and c.status = 'active'), 'Câu không nằm trong đề đang mở'),
    (exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id and e.restricted_at is not null), 'Câu thuộc đề chỉ quản trị viên'),
    (q.id is not null and (q.review_status <> 'approved' or v.sealed_at is null), 'Nội dung chưa duyệt'),
    (q.id is not null and q.type not in ('single_choice', 'true_false_group', 'short_answer'), 'Dạng câu chưa làm được trên website'),
    (q.id is not null and not exists (select 1 from private.answer_keys k where k.question_version_id = v.id and k.status <> 'missing'), 'Đáp án chưa được duyệt'),
    (q.id is not null and not exists (select 1 from private.solutions s where s.question_version_id = v.id), 'Chưa có lời giải'),
    (exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null), 'Còn cờ kiểm duyệt'),
    (q.id is not null and private.rights_pending(q.id), 'Chưa xác nhận quyền dùng tài liệu'),
    (exists (select 1 from private.exam_items i join private.exam_notes n on n.exam_id = i.exam_id where i.question_id = q.id and n.confirmed_at is null), 'Chưa xác nhận hằng số đầu đề'),
    (exists (select 1 from private.question_media m where m.question_version_id = v.id) or exists (select 1 from private.question_group_media m where m.group_version_id = v.group_version_id)
      or exists (select 1 from private.solutions s cross join lateral private.media_ids(s.content) where s.question_version_id = v.id), 'Câu có hình, khách không xem được'),
    (exists (select 1 from private.error_cases r where r.engine = 'standard' and r.blocking and r.question = q.id::text and r.version = private.bank_mark(v.id)), 'Có lỗi đã xác nhận')
  ) x(is_bad, problem) where p_engine = 'standard' and x.is_bad
$$;

create or replace function private.practice_pool(target_course uuid, preview boolean)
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
        -- Câu chỉ nằm trong đề dành cho quản trị viên thì học sinh không gặp khi luyện ngẫu nhiên.
        and (not exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id and e.restricted_at is not null)
          or exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id and e.status = 'published'))
        and not private.rights_pending(q.id) end
$$;

create or replace function private.trial_guard() returns void
language plpgsql set search_path = '' as $$
declare headers jsonb; address text; key text; slot_now timestamptz := date_bin('10 minutes', now(), 'epoch'); used integer; per_network constant integer := 400; per_slot constant integer := 20000;
begin
  headers := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  address := coalesce(headers ->> 'cf-connecting-ip', headers ->> 'x-real-ip', nullif(btrim(split_part(headers ->> 'x-forwarded-for', ',', 1)), ''));
  if address is not null then
    insert into private.trial_salts (day) values (current_date) on conflict do nothing;
    select encode(sha256(convert_to(salt || address, 'UTF8')), 'hex') into key from private.trial_salts where day = current_date;
  end if;
  insert into private.trial_hits as h (slot, network) values (slot_now, coalesce(key, 'khong-ro')) on conflict (slot, network) do update set hits = h.hits + 1 returning hits into used;
  if used = 1 then
    delete from private.trial_hits where slot < now() - interval '1 hour';
    delete from private.trial_salts where day < current_date;
  end if;
  -- Không biết địa chỉ mạng thì không gộp mọi khách vào một mức; chỉ còn mức chung.
  if key is not null and used > per_network or (select sum(hits) from private.trial_hits where slot = slot_now) > per_slot then
    perform app.fail(429, 'Đang có quá nhiều lượt gọi. Bạn chờ vài phút rồi thử lại, bài đang làm vẫn còn trên máy này');
  end if;
end $$;

create or replace function private.open_trial(p_subject text) returns private.trial_sets
language plpgsql stable set search_path = '' as $$
declare t private.trial_sets;
begin
  select x.* into t from private.trial_sets x join public.subjects s on s.id = x.subject_id where s.code = p_subject and s.status <> 'hidden';
  if not found then perform app.fail(404, 'Môn này chưa có bài thử'); end if;
  if exists (select 1 from private.trial_problems(t.subject_id, t.engine, t.questions)) then perform app.fail(409, 'Bài thử của môn này đang được cập nhật, bạn quay lại sau nhé'); end if;
  return t;
end $$;

create or replace function public.trial_content(p_subject text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t private.trial_sets;
begin
  perform private.trial_guard();
  t := private.open_trial(p_subject);
  return jsonb_build_object('subject', p_subject, 'engine', t.engine, 'minutes', t.minutes, 'count', cardinality(t.questions), 'version', md5(array_to_string(t.questions, '|'))) || private.trial_payload(t);
end $$;

create or replace function public.trial_submit(p_subject text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t private.trial_sets; cleaned jsonb := '{}'; item record; value jsonb; result jsonb; correct integer;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 4000 then perform app.fail(400, 'Bài gửi lên không hợp lệ hoặc quá dài'); end if;
  perform private.trial_guard();
  t := private.open_trial(p_subject);
  if exists (select 1 from jsonb_object_keys(p_answers) k where k <> all (t.questions)) then perform app.fail(409, 'Bài thử vừa được đổi, bạn tải lại trang nhé'); end if;
  for item in select a.key, a.value from jsonb_each(p_answers) a loop
    value := null;
    if t.engine = 'reading' then
      if jsonb_typeof(item.value) not in ('string', 'null') then perform app.fail(400, 'Câu trả lời không hợp lệ'); end if;
      select to_jsonb(private.thpt_norm(case when s.type in ('true_false', 'short_answer') then s.type else 'single_choice' end, item.value #>> '{}')) into value
        from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id where q.id = item.key;
    else
      select nullif(private.clean_response(q.type, q.current_version_id, item.value), '{}') into value from private.questions q where q.external_id = item.key;
    end if;
    if value is not null and value <> 'null' then cleaned := cleaned || jsonb_build_object(item.key, value); end if;
  end loop;
  if cleaned = '{}' then perform app.fail(400, 'Bạn trả lời ít nhất một câu rồi hãy nộp'); end if;
  result := private.trial_payload(t, cleaned);
  with answered as (
    select q -> 'topic' as topic, (q ->> 'is_correct')::boolean as ok, (q ->> 'position')::integer as position from jsonb_path_query(result, 'strict $.sections[*].questions[*]') q where t.engine = 'reading'
    union all select q -> 'topic', (q ->> 'is_correct')::boolean, (q ->> 'position')::integer from jsonb_path_query(result, 'strict $.items[*]') q where t.engine = 'standard'),
  topics as (select topic, count(*) as total, count(*) filter (where ok) as right_count, min(position) as first from answered where topic <> 'null' group by topic)
  select result || jsonb_build_object('correct', (select count(*) from answered where ok),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('title', topic, 'correct', right_count, 'total', total) order by right_count::numeric / total, first), '[]') from topics)) into result;
  return jsonb_build_object('subject', p_subject, 'engine', t.engine, 'count', cardinality(t.questions), 'answered', (select count(*) from jsonb_object_keys(cleaned))) || result;
end $$;

create or replace function public.trial_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('subject', s.code,
      'trial', case when t.subject_id is not null and not exists (select 1 from private.trial_problems(t.subject_id, t.engine, t.questions)) then jsonb_build_object('questions', cardinality(t.questions), 'minutes', t.minutes) end,
      'free', free.value) order by s.position), '[]')
  from public.subjects s left join private.trial_sets t on t.subject_id = s.id
  left join lateral (
    select jsonb_build_object('engine', 'reading', 'code', e.id, 'title', e.title, 'questions', e.question_count, 'minutes', e.duration_minutes) || case when app.current_user_id() is null then '{}' else jsonb_build_object('access', private.study_access(f.resource_id)) end as value
      from private.free_exams f join private.thpt_exams e on 'reading:exam:' || e.id = f.resource_id join public.courses c on c.id = e.course_id
      where f.subject_id = s.id and c.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and c.status = 'active'
    union all
    select jsonb_build_object('engine', 'standard', 'code', e.code, 'title', e.title, 'questions', (select coalesce(sum(private.section_size(x.id)), 0) from public.exam_sections x where x.exam_id = e.id), 'minutes', e.duration_seconds / 60)
        || case when app.current_user_id() is null then '{}' else jsonb_build_object('access', private.study_access(f.resource_id)) end
      from private.free_exams f join public.exams e on 'standard:exam:' || e.code = f.resource_id left join public.courses c on c.id = e.course_id
      where f.subject_id = s.id and e.subject_id = s.id and e.status = 'published' and e.restricted_at is null and coalesce(c.status, 'active') = 'active') free on true
  where s.status <> 'hidden' and (t.subject_id is not null or free.value is not null)
$$;

create or replace function public.admin_set_free_exam(p_subject text, p_resource text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); subject uuid; problem text; old text;
begin
  select id into subject from public.subjects where code = p_subject and status <> 'hidden';
  if not found then perform app.fail(404, 'Không tìm thấy môn học'); end if;
  select resource_id into old from private.free_exams where subject_id = subject for update;
  if p_resource is null then delete from private.free_exams where subject_id = subject;
  else
    problem := private.free_problem(subject, p_resource);
    if problem is not null then perform app.fail(409, 'Chưa đặt miễn phí được: ' || problem); end if;
    insert into private.free_exams (subject_id, resource_id, updated_by) values (subject, p_resource, me)
      on conflict (subject_id) do update set resource_id = excluded.resource_id, updated_by = excluded.updated_by, updated_at = now();
  end if;
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'free_exam', 'subjects', subject::text, jsonb_build_object('old', old, 'new', p_resource));
end $$;

create or replace function public.admin_free_exams() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('subject', s.code, 'current', f.resource_id, 'updated_at', f.updated_at,
      'problem', case when f.resource_id is not null then private.free_problem(s.id, f.resource_id) end, 'options', o.list,
      'trial', case when t.subject_id is not null then jsonb_build_object('questions', to_jsonb(t.questions), 'minutes', t.minutes,
        'problems', (select coalesce(jsonb_agg(jsonb_build_object('question', p.question, 'problem', p.problem)), '[]') from private.trial_problems(t.subject_id, t.engine, t.questions) p)) end) order by s.position), '[]')
    from public.subjects s left join private.free_exams f on f.subject_id = s.id left join private.trial_sets t on t.subject_id = s.id
    cross join lateral (select jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'title', x.title) order by x.sort, x.code) as list from (
      select 'reading:exam:' || e.id as id, e.id as code, e.title, e.sort::integer as sort from private.thpt_exams e join public.courses c on c.id = e.course_id
        where c.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and c.status = 'active' and e.id not like '%-AN'
      union all select 'standard:exam:' || e.code, e.code, e.title, e.position from public.exams e left join public.courses c on c.id = e.course_id
        where e.subject_id = s.id and e.kind = 'exam' and e.status = 'published' and e.mode = 'fixed' and e.parent_exam_id is null and coalesce(c.status, 'active') = 'active') x) o
    where s.status <> 'hidden' and (o.list is not null or f.resource_id is not null or t.subject_id is not null));
end $$;

revoke all on function public.trial_content(text), public.trial_submit(text, jsonb), public.admin_set_free_exam(text, text), private.open_trial(text) from public, anon, authenticated;
grant execute on function public.trial_content(text), public.trial_submit(text, jsonb) to anon, authenticated;
grant execute on function public.admin_set_free_exam(text, text) to authenticated;
drop table private.entry_questions, private.study_choices, private.entry_results;
commit;
