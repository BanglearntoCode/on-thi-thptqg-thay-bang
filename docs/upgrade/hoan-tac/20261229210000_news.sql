-- Hoàn tác 20261229210000_news.sql: bỏ tin tuyển sinh. Mọi tin đã soạn bị xóa theo
begin;
drop function private.today, private.news_payload, public.news_list, public.admin_news, public.admin_save_news, public.admin_set_news;
drop table private.news;



commit;
