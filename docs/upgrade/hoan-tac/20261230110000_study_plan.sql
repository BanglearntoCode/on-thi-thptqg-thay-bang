-- Hoàn tác 20261230110000_study_plan.sql: bỏ lộ trình và ngày thi trong database, nhiệm vụ chọn câu như trước. Mất các chuyên đề học sinh đã dời; bài làm và điểm không đổi.
-- Giao diện mới đọc ngày thi ở đây, nên phải đưa mã website về bản cũ trước.
begin;
do $patch$
declare p record; body text;
begin
  for p in select * from (values
    ('private.mission_pick(uuid,uuid,date,boolean)', 'then c.so_far > case when cardinality(this_week) > 0 then target - quota_due else quota_weak end', 'then c.so_far > quota_weak'),
    ('private.mission_pick(uuid,uuid,date,boolean)', $a$ this_week text[] := private.week_topics(p_user, p_subject);$a$, ''),
    ('private.mission_pick(uuid,uuid,date,boolean)', $a$when p.topic = any (this_week) then 2
          when cardinality(this_week) = 0 and p.skill in (select skill from weak) or cardinality(this_week) = 0 and$a$, $b$when p.skill in (select skill from weak) or$b$),
    ('private.mission_pick(uuid,uuid,date,boolean)', $a$or cardinality(this_week) = 0 and p.skill_title$a$, 'or p.skill_title'),
    ('private.today_mission(uuid,boolean)', $a$  perform private.ensure_plan(p_user);
$a$, '')
  ) x(target, old, new) loop
    body := pg_get_functiondef(p.target::regprocedure);
    if (length(body) - length(replace(body, p.old, ''))) <> length(p.old) then raise exception 'Không hoàn tác được %', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;
drop function public.study_plan(), public.move_plan_topic(text, date), public.exam_day(), public.admin_set_exam_day(date, date, boolean, text), private.week_topics(uuid, uuid), private.ensure_plan(uuid),
  private.plan_progress(uuid, jsonb, date), private.plan_input(date, jsonb, jsonb, jsonb), private.plan_basis(uuid, uuid), private.build_plan(jsonb), private.plan_rules();
drop table private.study_plans, private.topic_needs, private.exam_day;
commit;
