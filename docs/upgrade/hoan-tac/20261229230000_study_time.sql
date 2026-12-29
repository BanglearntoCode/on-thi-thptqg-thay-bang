-- Hoàn tác 20261229230000_study_time.sql: bỏ lịch học và streak. Mất thời gian học đã ghi; bài làm và điểm không đổi.
begin;
drop function public.study_beat(), public.claim_streak(), public.study_calendar(), public.study_day(date), public.study_weeks(),
  private.add_study_beat(uuid, timestamptz), private.streak_chain(uuid, date), private.tonight(uuid, timestamptz), private.rule_view(date), private.streak_rule(date);
drop table private.study_days, private.study_sessions, private.streak_rules;
commit;
