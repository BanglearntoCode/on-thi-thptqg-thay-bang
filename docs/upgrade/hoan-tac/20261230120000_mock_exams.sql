-- Hoàn tác 20261230120000_mock_exams.sql: bỏ buổi thi thử chung. Xóa danh sách buổi thi, biệt danh, số lần rời và người đăng ký nhắc.
-- Bài đã làm và điểm giữ nguyên, thành bài luyện thường. Buổi thi chưa chấm xong thì chờ xong rồi mới hoàn tác, vì bài sẽ không được chấm chung nữa.
begin;
do $$ begin
  if exists (select 1 from private.mocks m where m.cancelled_at is null and m.closed_at is null and m.opens_at <= now()) then raise exception 'Còn buổi thi chưa chấm xong'; end if;
end $$;
do $patch$
declare p record; body text;
begin
  for p in select * from (values
    ('public.result_review(uuid)', $a$if s.resource_id like '%:mission:%' or s.resource_id like '%:mock:%' or$a$, $b$if s.resource_id like '%:mission:%' or$b$),
    ('private.recent_attempts(uuid,integer)', $a$where a.user_id = p_user and not a.is_preview and (a.origin <> 'mock' or a.submitted_at is not null))$a$, $b$where a.user_id = p_user and not a.is_preview)$b$),
    ('private.recent_attempts(uuid,integer)', $a$from public.attempts a where a.student_id = p_user and not a.is_preview and (a.origin <> 'mock' or a.submitted_at is not null)$a$, $b$from public.attempts a where a.student_id = p_user and not a.is_preview$b$),
    ('private.thpt_render(uuid)', $a$'id', a.id, 'mode', case when a.origin = 'mock' then 'exam' else a.mode end, 'mock', case when a.origin = 'mock' then split_part(a.resource_id, ':', 3) end, 'mock_sent', a.origin = 'mock' and private.mock_sent(a.id) is not null,$a$, $b$'id', a.id, 'mode', a.mode,$b$),
    ('private.attempt_header(public.attempts)', $a$'origin', t.origin, 'mock', case when t.origin = 'mock' then split_part(t.resource_id, ':', 3) end, 'mock_sent', t.origin = 'mock' and private.mock_sent(t.id) is not null,$a$, $b$'origin', t.origin,$b$),
    ('public.thpt_save_answer(uuid,text,text,boolean)', $a$if a.submitted_at is not null or a.origin = 'mock' and private.mock_sent(a.id) is not null then$a$, $b$if a.submitted_at is not null then$b$),
    ('public.save_response(uuid,uuid,jsonb,integer)', $a$if t.status <> 'in_progress' or clock_timestamp() > t.expires_at or t.origin = 'mock' and private.mock_sent(t.id) is not null then$a$, $b$if t.status <> 'in_progress' or clock_timestamp() > t.expires_at then$b$),
    ('private.thpt_grade(uuid)', $a$  if a.origin = 'mock' and a.submitted_at is null and private.hold_mock(a.id) then return; end if;
  k := private.thpt_keys(a.question_ids) || a.answer_key;$a$, $b$  k := private.thpt_keys(a.question_ids) || a.answer_key;$b$),
    ('private.thpt_grade(uuid)', $a$submitted_at = coalesce(a.submitted_at, private.mock_sent(a.id), least($a$, $b$submitted_at = coalesce(a.submitted_at, least($b$),
    ('private.finalize_attempt(uuid)', $a$submitted_at = coalesce(private.mock_sent(t.id), least(clock_timestamp(), t.expires_at))$a$, $b$submitted_at = least(clock_timestamp(), t.expires_at)$b$),
    ('private.finalize_attempt(uuid)', $a$case when clock_timestamp() > t.expires_at and private.mock_sent(t.id) is null then$a$, $b$case when clock_timestamp() > t.expires_at then$b$),
    ('private.finalize_attempt(uuid)', $a$if t.status <> 'in_progress' then return; end if;
  if t.origin = 'mock' and private.hold_mock(t.id) then return; end if;$a$, $b$if t.status <> 'in_progress' then return; end if;$b$)
  ) x(target, old, new) loop
    body := pg_get_functiondef(p.target::regprocedure);
    if (length(body) - length(replace(body, p.old, ''))) <> length(p.old) then raise exception 'Không hoàn tác được %', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;
create or replace function private.set_title(p_origin text, p_resource text, p_source uuid, p_started timestamptz) returns text
language sql stable set search_path = '' as $$
  select case when p_origin = 'mission' then 'Nhiệm vụ ngày ' || to_char(private.local_day(p_started), 'DD/MM') when p_resource like '%:review:due:%' then 'Ôn câu đến hạn' when p_source is not null then 'Sửa câu sai' end
$$;
update public.attempts set origin = 'normal' where origin = 'mock';
update private.thpt_attempts set origin = 'normal' where origin = 'mock';
alter table public.attempts drop constraint attempts_origin_check, add constraint attempts_origin_check check (origin in ('normal', 'notebook', 'mission'));
alter table private.thpt_attempts drop constraint thpt_attempts_origin_check, add constraint thpt_attempts_origin_check check (origin in ('normal', 'notebook', 'mission'));
drop trigger guard_mock_exam on public.exams;
drop trigger guard_mock_exam on private.thpt_exams;
do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.proname ~ 'mocks?(_|$)' loop execute format('drop function %s cascade', f); end loop;
end $$;
drop table private.mock_reminders, private.mock_entries, private.mocks;
commit;
