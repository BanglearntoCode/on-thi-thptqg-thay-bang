-- Kỹ năng là chủ đề phụ của câu hỏi, tách khỏi cây chuyên đề: không làm chủ đề chính, không gắn vào khóa học, nên không xuất hiện ở bản đồ chuyên đề.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230160000_program_topics.sql.

alter table public.topics add column kind text not null default 'topic' check (kind in ('topic', 'skill'));
comment on column public.topics.kind is 'skill: kỹ năng, chỉ gắn thêm vào câu (question_topics.is_primary = false)';

create function private.guard_skill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.topics t where t.id = new.topic_id and t.kind = 'skill') then
    raise exception 'Kỹ năng không làm chủ đề chính và không gắn vào khóa học' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function private.guard_skill() from public, anon, authenticated;
create trigger guard_skill before insert or update of topic_id, is_primary on private.question_topics for each row when (new.is_primary) execute function private.guard_skill();
create trigger guard_skill before insert or update on public.course_topics for each row execute function private.guard_skill();
