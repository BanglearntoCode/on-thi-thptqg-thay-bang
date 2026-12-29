-- Danh sách câu của quản trị lọc được theo ghi chú của gói nhập: câu AI soạn thay, câu đã biên tập, đơn vị và làm tròn.
-- Ghi chú này được lưu ở trạng thái đã xử lý nên bộ lọc cờ cũ không thấy. Thêm bộ lọc answer_differs: đáp án chưa trùng với nguồn, phải duyệt từng câu.
-- Quay lại: chạy lại hàm admin_questions trong 20261227090100. Không đổi dữ liệu.
create or replace function public.admin_questions(p_course text default null, p_module text default null, p_exam text default null, p_type text default null,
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
      and (p_issue is null or case p_issue when 'answer_differs' then not q.is_vetted and q.conversion_status <> 'pending'
        else exists (select 1 from private.review_issues r where r.question_id = q.id
          and (r.resolved_at is null and p_issue = 'any' or r.code = p_issue and (r.resolved_at is null or p_issue in ('generated_replacement', 'editor_note', 'answer_format')))) end)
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
