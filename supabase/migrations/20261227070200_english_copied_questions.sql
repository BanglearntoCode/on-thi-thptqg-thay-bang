-- Câu dùng lại từ đề khác để thay câu lỗi. Chạy lại nhiều lần vẫn an toàn.
-- Luyện theo dạng bỏ qua bản sao để học sinh không gặp một câu hai lần.
alter table private.thpt_questions add column if not exists copied_from text references private.thpt_questions(id) deferrable initially deferred;

create or replace function public.thpt_skill_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.thpt_uid();
begin
  return (select jsonb_agg(jsonb_build_object('id', s.id, 'type', s.type, 'name', s.name_vi,
      'question_count', (select count(*) from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id
                         where q.skill = s.id and e.status = 'published' and q.copied_from is null and private.thpt_can_access(u, e.id))) order by s.sort)
    from private.thpt_skills s);
end $$;

create or replace function public.thpt_start_practice(p_skill text, p_count integer, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); v uuid; ids text[]; n integer := least(greatest(coalesce(p_count, 10), 1), 40);
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select id into v from private.thpt_attempts where user_id = u and client_id = p_client_id;
  if v is not null then return private.thpt_render(v); end if;
  if p_skill like 'cloze\_%' then
    with s as (select s.id, s.last_no - s.first_no + 1 as size, random() as r from private.thpt_sections s
               join private.thpt_exams e on e.id = s.exam_id
               where s.type = p_skill and e.status = 'published'
                 and not exists (select 1 from private.thpt_questions c where c.section_id = s.id and c.copied_from is not null) and private.thpt_can_access(u, e.id)),
         c as (select id, r, sum(size) over (order by r, id) - size as before from s)
    select array_agg(q.id order by c.r, q.number) into ids from c join private.thpt_questions q on q.section_id = c.id where c.before < n;
  else
    select array_agg(id) into ids from (
      select q.id from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id
        join private.thpt_answers k on k.question_id = q.id
       where q.skill = p_skill and q.copied_from is null and e.status = 'published' and k.review_status = 'ok' and private.thpt_can_access(u, e.id)
       order by random() limit n) z;
  end if;
  if ids is null then raise exception 'KHONG_CO_CAU_HOI' using errcode = 'P0002'; end if;
  insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question)
  select u, p_client_id, 'practice', ids, jsonb_object_agg(k.question_id, k.correct), round(10.0 / cardinality(ids), 4)
    from private.thpt_answers k where k.question_id = any(ids)
  returning id into v;
  return private.thpt_render(v);
end $$;
