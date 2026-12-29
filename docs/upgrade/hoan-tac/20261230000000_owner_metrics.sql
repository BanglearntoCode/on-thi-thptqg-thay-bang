-- Hoàn tác 20261230000000_owner_metrics.sql: bỏ số liệu, việc cần xử lý mới, câu cần soát, phần cần quan tâm mới. Mất số đếm bài đầu vào theo thứ tự và nguồn tài khoản; bài làm không đổi.
begin;
drop function public.entry_step, public.save_signup_source, private.staff, private.active_days, public.admin_metrics, public.admin_attention, private.suspect_questions, public.admin_suspects, public.class_focus;
drop table private.entry_steps, private.signup_sources;

create or replace function public.admin_reports(p_subject text default null, p_state text default 'open', p_kind text default null, p_search text default '', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with cases as materialized (
      select c.id, c.code, c.kind, c.status, c.severity, c.blocking, c.reopened, c.created_at, s.code as subject, s.name as subject_name, (select p.full_name from public.profiles p where p.user_id = c.assignee) as assignee,
        c.status = 'fixed' and private.case_in_use(c.id) as returned, r.reports, r.students, r.last_at, x.places, x.open_places
      from private.error_cases c join public.subjects s on s.id = c.subject_id
      cross join lateral (select count(*) as reports, count(distinct e.reporter) as students, max(e.created_at) as last_at from private.error_reports e where e.case_id = c.id) r
      cross join lateral (select count(*) as places, count(*) filter (where p.status = 'published') as open_places from private.case_places(c.id) p where p.same) x
      where (p_subject is null or s.code = p_subject) and (p_kind is null or c.kind = p_kind) and position(app.fold(btrim(coalesce(p_search, ''))) in app.fold(c.code)) > 0),
    sorted as (select *, case when status in ('fixed', 'rejected') and not returned then 'closed' else 'open' end as place from cases),
    shown as (select * from sorted where p_state = 'all' or p_state in (place, status))
    select jsonb_build_object('counts', (select jsonb_build_object('open', count(*) filter (where place = 'open'), 'closed', count(*) filter (where place = 'closed')) from sorted),
      'total', (select count(*) from shown),
      'items', (select coalesce(jsonb_agg(to_jsonb(p) - 'place' order by p.place desc, p.severity = 'serious' desc, p.students desc, p.last_at desc, p.id), '[]')
        from (select * from shown order by place desc, severity = 'serious' desc, students desc, last_at desc, id offset greatest(p_offset, 0) limit 20) p)));
end $$;

commit;
