-- Hoàn tác 20261230130000_study_push.sql: bỏ nhắc học, xóa giờ nhắc và địa chỉ nhận thông báo. Xóa thêm Edge Function nhac-hoc trên trang Supabase. Nút "Nhắc tôi" của buổi thi thử hết tác dụng.
begin;
do $$ begin if to_regnamespace('cron') is not null then perform cron.unschedule(j.jobid) from cron.job j where j.jobname in ('nhac-hoc', 'don-nhat-ky-lich'); end if; end $$;
drop function public.push_state, public.push_register, public.push_forget, public.set_push, private.push_tick, private.push_ran, private.push_save_keys, private.push_check, private.push_done, private.push_message, private.mission_peek,
  private.push_claim, private.push_due, private.ignored_pushes, private.studied_enough;
drop table private.push_log, private.push_secrets, private.push_device_secrets, private.study_reminders;
commit;
