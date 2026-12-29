-- Số liệu cho nhận xét sau bài làm: thời gian, ba bài gần nhất, điểm tối đa và độ khó từng câu. Chỉ trả khi đáp án đã được mở.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261229170000_remark_inputs.sql.

create or replace function public.result_review(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user(); s record; mine boolean; fix integer := 0; base text; next jsonb; time jsonb; past jsonb;
begin
  select * into s from private.review_source(p_attempt);
  mine := s.owner = me;
  if s.owner is null or not s.done or not mine and (s.is_preview or not (app.is_admin() or app.teaches_student(s.owner, s.subject_id))) then perform app.fail(404, 'Không tìm thấy kết quả'); end if;
  if not s.reveal then return jsonb_build_object('open', false, 'items', '[]'::jsonb); end if;
  if mine and not s.is_preview then
    base := private.review_base(s.resource_id);
    if private.study_access(base) ->> 'access_reason' in ('ok', 'no_attempts_left') then select count(*) into fix from private.unfixed_answers(me, p_attempt, s.subject_id); end if;
    if fix = 0 then next := private.next_study(me, s.subject_id, base); end if;
  end if;
  select jsonb_build_object('seconds', extract(epoch from a.submitted_at - a.started_at)::integer, 'seconds_limit', extract(epoch from a.ends_at - a.started_at)::integer, 'timed_out', a.timed_out) into time
    from (select b.started_at, b.submitted_at, b.expires_at as ends_at, b.status = 'expired' as timed_out from public.attempts b where b.id = p_attempt
      union all select b.started_at, b.submitted_at, b.deadline_at, coalesce(b.submitted_at >= b.deadline_at, false) from private.thpt_attempts b where b.id = p_attempt) a;
  -- Phần trăm điểm của tối đa ba bài trước đó, cùng môn, cùng loại, mới nhất trước.
  select coalesce(jsonb_agg(h.percent order by h.submitted_at desc), '[]') into past from (select round(o.score * 100 / o.max_score, 2) as percent, o.submitted_at
    from private.stat_attempts(s.owner) o join private.stat_attempts(s.owner) this on this.id = p_attempt and o.subject_id = this.subject_id and o.kind = this.kind and o.submitted_at < this.submitted_at
    where o.id <> p_attempt and o.state = 'graded' and o.max_score > 0 order by o.submitted_at desc limit 3) h;
  return time || jsonb_build_object('open', true, 'fix', fix, 'next', next, 'history', past, 'items', (select coalesce(jsonb_agg(jsonb_build_object('position', a.position, 'part', a.part, 'format', a.format, 'topic', a.topic, 'skill', a.skill,
    'difficulty', a.difficulty, 'points', a.points, 'max_points', a.max_points, 'correct', a.correct, 'blank', a.blank) order by a.position), '[]') from private.attempt_answers(p_attempt) a));
end $$;

create or replace function private.trial_payload(t private.trial_sets, p_answers jsonb default null) returns jsonb
language sql stable set search_path = '' as $$
  select case t.engine when 'reading' then jsonb_build_object('sections', (
    select jsonb_agg(jsonb_build_object('id', g.section_id, 'type', g.type, 'passage', g.passage, 'questions', g.items) order by g.ord) from (
      select s.id as section_id, s.type, min(u.ord) as ord,
        (select jsonb_build_object('id', p.id, 'genre', p.genre, 'title', p.title, 'blocks', p.blocks) || case when p_answers is null then '{}' else jsonb_build_object('translation', coalesce((select x.paragraphs from private.thpt_passage_translations x where x.passage_id = p.id), '[]')) end
          from private.thpt_passages p where p.id = s.passage_id) as passage,
        jsonb_agg(jsonb_build_object('id', q.id, 'number', q.number, 'position', u.ord, 'stem_html', q.stem_html, 'arrange', q.arrange,
            'content', q.content - 'img', 'options', q.options, 'topic', (select k.name_vi from private.thpt_skills k where k.id = q.skill), 'choice', p_answers ->> q.id)
          || case when p_answers is null then '{}' else (select jsonb_build_object('correct', a.correct, 'is_correct', coalesce(a.correct = p_answers ->> q.id, false), 'points', coalesce(private.thpt_points(s.type, a.correct, p_answers ->> q.id, m.scoring, 1), 0), 'max_points', private.thpt_max_points(s.type, m.scoring, 1), 'stem_vi', a.stem_vi, 'explanation', a.explanation) from private.thpt_answers a, private.thpt_subjects m where a.question_id = q.id and m.id = (select e.subject from private.thpt_exams e where e.id = q.exam_id)) end
          order by u.ord) as items
      from unnest(t.questions) with ordinality u(code, ord) join private.thpt_questions q on q.id = u.code join private.thpt_sections s on s.id = q.section_id
      group by s.id, s.type, s.passage_id) g))
  else jsonb_build_object('items', (
    select jsonb_agg(private.question_payload(v.id) || jsonb_build_object('id', q.external_id, 'position', u.ord, 'note', private.question_note(v.id, null, false),
        'topic', (select r.title from private.question_topics qt join public.topics r on r.code = private.topic_root(qt.topic_id) and r.subject_id = q.subject_id where qt.question_id = q.id and qt.is_primary limit 1),
        'response', coalesce(p_answers -> q.external_id, '{}'))
      || case when p_answers is null then '{}' else (select jsonb_build_object('answer', k.answer, 'is_correct', g.is_correct, 'points', g.points, 'max_points', private.max_points(q.type, '{"points_per_question": 1, "true_false_scale": [0.1, 0.25, 0.5, 1]}'), 'difficulty', q.difficulty, 'detail', g.detail,
          'solution', (select s.content from private.solutions s where s.question_version_id = v.id order by s.origin = 'teacher' desc limit 1))
        from private.answer_keys k cross join lateral private.grade_answer(q.type, k.answer, coalesce(p_answers -> q.external_id, '{}'), '{"points_per_question": 1, "true_false_scale": [0.1, 0.25, 0.5, 1]}') g
        where k.question_version_id = v.id and k.status <> 'missing' limit 1) end order by u.ord)
    from unnest(t.questions) with ordinality u(code, ord) join private.questions q on q.external_id = u.code join private.question_versions v on v.id = q.current_version_id)) end
$$;
