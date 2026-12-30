-- Hoàn tác 20261230210000_notebook_topic_name.sql. Chỉ chạy khi hoàn tác luôn 20261230160000_program_topics.sql, vì còn cột topics.kind mà bỏ bản sửa này thì luyện từ sổ câu sai lại báo lỗi.
begin;
do $patch$
declare body text := pg_get_functiondef('public.start_notebook_practice(text,text,integer,uuid,boolean)'::regprocedure);
begin
  execute replace(body, $a$where split_part(p_topic, ':', 1) = 'standard'$a$, $b$where kind = 'standard'$b$);
end $patch$;
commit;
