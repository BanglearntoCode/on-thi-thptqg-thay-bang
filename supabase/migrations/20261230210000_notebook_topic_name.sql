-- Sửa lỗi do cột topics.kind (20261230160000): trong start_notebook_practice, tên "kind" vừa là biến vừa là cột nên luyện từ sổ câu sai báo lỗi.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230210000_notebook_topic_name.sql.

do $patch$
declare body text := pg_get_functiondef('public.start_notebook_practice(text,text,integer,uuid,boolean)'::regprocedure); old text := $a$public.topics t where kind = 'standard'$a$;
begin
  if length(body) - length(replace(body, old, '')) <> length(old) then raise exception 'Hàm start_notebook_practice đã khác bản dự kiến'; end if;
  execute replace(body, old, $b$public.topics t where split_part(p_topic, ':', 1) = 'standard'$b$);
end $patch$;
