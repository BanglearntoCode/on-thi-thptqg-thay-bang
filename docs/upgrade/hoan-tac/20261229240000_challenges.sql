-- Hoàn tác 20261229240000_challenges.sql: bỏ link thách đấu, kho công khai trở lại cách kiểm tra từng câu. Mất các link và bảng điểm của link; bài làm và điểm học không đổi.
begin;
drop function private.sweep_challenges, private.clean_nickname, private.challenge_pool, private.challenge_subjects, private.challenge_pick, private.challenge_set, private.challenge_state, private.challenge_refuse, private.open_challenge, private.challenge_seal, private.challenge_time, private.challenge_table, private.challenge_info, public.challenge_view, public.challenge_start, public.challenge_submit, public.challenge_name, public.challenge_report, public.challenge_home, public.challenge_create, public.challenge_table, public.challenge_remove, public.admin_challenges, public.admin_lock_challenge;
drop table private.challenge_results, private.challenges;

create or replace function private.public_questions(p_subject uuid) returns table (engine text, question text)
language sql stable set search_path = '' as $$
  select c.engine, c.question from private.public_candidates(p_subject) c
  where not exists (select 1 from private.trial_problems(p_subject, c.engine, array[c.question]))
$$;

commit;
