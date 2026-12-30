-- Hoàn tác 20261230160000_program_topics.sql: bỏ kỹ năng. Kỹ năng đã gắn vào câu bị gỡ, chuyên đề chính giữ nguyên.
begin;
drop trigger guard_skill on private.question_topics;
drop trigger guard_skill on public.course_topics;
delete from private.question_topics k using public.topics t where t.id = k.topic_id and t.kind = 'skill';
delete from public.topics where kind = 'skill';
alter table public.topics drop column kind;

-- Các hàm trở về bản trước.


drop function if exists private.guard_skill();
commit;
