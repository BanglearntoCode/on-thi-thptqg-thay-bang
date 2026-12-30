-- Hoàn tác 20261230100000_drive_backup.sql: bỏ phần sao lưu lên Google Drive. Các bản đã nằm trong Drive vẫn mở được bằng tệp khóa. Xóa thêm Edge Function sao-luu trên trang Supabase.
begin;
drop function public.admin_backup_key, public.admin_backup_state, private.backup_check, private.backup_index, private.backup_finish, private.backup_fail, private.backup_packs_lost, private.backup_pack_saved, private.backup_pack_sent, private.backup_next_pack,
  private.backup_sent, private.backup_part, private.backup_begin, private.backup_schema_mark, private.backup_read, private.backup_tables, private.backup_content_tables;
drop table private.backup_media, private.backup_packs, private.backup_parts, private.backup_chunks, private.backup_runs, private.backup_key, private.backup_misses;
commit;
