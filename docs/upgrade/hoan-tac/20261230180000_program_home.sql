-- Hoàn tác 20261230180000_program_home.sql: bỏ trang TSA, HSA phía máy chủ và công tắc của quản trị. Quyền đã cấp vẫn còn ở access_rules.
begin;

-- Các hàm trở về bản trước.
drop function if exists public.admin_grant_program(text,uuid,uuid,timestamp with time zone);
drop function if exists public.admin_programs();
drop function if exists public.admin_revoke_program(text,uuid,uuid);
drop function if exists public.admin_set_exam_set_status(text,text);
drop function if exists public.admin_set_free_set(text,boolean);
drop function if exists public.admin_set_program_status(text,text);
drop function if exists private.program_of(text);
drop function if exists private.set_history(uuid,uuid);
drop function if exists private.set_of(text);
drop function if exists public.program_home(text);
drop function if exists public.program_list();


commit;
