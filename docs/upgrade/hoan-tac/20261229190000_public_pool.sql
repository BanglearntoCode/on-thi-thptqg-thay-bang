-- Hoàn tác 20261229190000_public_pool.sql: gỡ kho câu công khai và bảng đếm lượt đầu vào.
begin;
drop function private.public_candidates, private.public_questions, private.thpt_text, public.admin_public_pool, public.admin_set_public, public.trial_count, public.admin_entry_counts;
drop table private.public_choices, private.entry_counts;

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
    (q.id is not null and not exists (select 1 from private.entry_questions n where n.question_id = q.id) and not exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id join public.courses c on c.id = e.course_id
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

create or replace function public.admin_trial_set(p_subject text, p_track text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t private.trial_sets;
begin
  perform app.require_admin();
  select x.* into t from private.trial_sets x join public.subjects s on s.id = x.subject_id where s.code = p_subject and x.track = p_track;
  if not found then perform app.fail(404, 'Môn này chưa có bài thử'); end if;
  return jsonb_build_object('subject', p_subject, 'track', t.track, 'engine', t.engine, 'minutes', t.minutes, 'questions', (
    select jsonb_agg(jsonb_build_object('code', u.code, 'type', coalesce(q.type, case r.kind when 'true_false' then 'true_false_group' when 'short_answer' then 'short_answer' when null then null else 'single_choice' end),
        'exam', r.exam_id, 'topic', coalesce(r.topic, (select g.title from private.question_topics qt join public.topics g on g.id = qt.topic_id where qt.question_id = q.id and qt.is_primary)), 'difficulty', q.difficulty,
        'text', left(coalesce(btrim(v.search_text), r.text), 160), 'is_entry', exists (select 1 from private.entry_questions n where n.question_id = q.id),
        'problems', (select coalesce(jsonb_agg(p.problem), '[]') from private.trial_problems(t.subject_id, t.engine, array[u.code]) p)) order by u.ord)
      from unnest(t.questions) with ordinality u(code, ord)
      left join private.questions q on t.engine = 'standard' and q.external_id = u.code left join private.question_versions v on v.id = q.current_version_id
      left join lateral (select x.type as kind, y.exam_id, (select k.name_vi from private.thpt_skills k where k.id = y.skill) as topic, regexp_replace(coalesce(y.stem_html, y.content ->> 'text', ''), '<[^>]+>', ' ', 'g') as text
        from private.thpt_questions y join private.thpt_sections x on x.id = y.section_id where t.engine = 'reading' and y.id = u.code) r on true));
end $$;

commit;
