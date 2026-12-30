-- Trang TSA, HSA: danh sách kỳ thi, trang của một kỳ thi, cấp quyền cả gói và công tắc của quản trị.
-- Một gói mở đủ mọi phần thi: mỗi phần một dòng access_rules, cùng ngày hết hạn. Gói tốt nghiệp không kéo theo kỳ thi riêng và ngược lại.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230180000_program_home.sql.

-- Khách gọi được. Kỳ thi đang ẩn chỉ quản trị viên thấy.
create function public.program_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'status', p.status, 'sets', (select count(*) from public.exam_sets s where s.program_id = p.id and s.status = 'published')) order by p.position), '[]')
    from public.programs p where p.status <> 'hidden' or app.is_admin()
$$;

/* Lượt trọn bộ đã xong của một học sinh. Mỗi câu một điểm nên điểm chính là số câu đúng. Câu của phần chưa vào vẫn tính vào tổng. */
create function private.set_history(p_user uuid, p_set uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'submitted_at', h.submitted_at, 'status', h.status, 'is_preview', h.is_preview, 'correct', h.correct) order by h.submitted_at desc), '[]')
    from (select a.id, a.submitted_at, a.status, a.is_preview, (select count(*) from public.attempts t join public.response_grades g on g.attempt_id = t.id where t.set_attempt_id = a.id and g.is_correct) as correct
      from public.exam_set_attempts a where a.student_id = p_user and a.set_id = p_set and a.status <> 'in_progress' order by a.submitted_at desc limit 5) h
$$;

create function public.program_home(p_program text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); p public.programs;
begin
  select * into p from public.programs x where x.code = p_program and (x.status = 'active' or app.is_admin());
  if not found then perform app.fail(404, 'Kỳ thi này chưa mở'); end if;
  perform private.finalize_expired(me);
  return jsonb_build_object('code', p.code, 'status', p.status, 'can_preview', app.is_admin(),
    'has_access', not exists (select 1 from public.subjects s where s.program_id = p.id and not app.has_rule(s.id, null, null, null)) and exists (select 1 from public.subjects s where s.program_id = p.id),
    'sets', (select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'title', s.title, 'status', s.status, 'refusal', private.set_refusal(me, s),
          'questions', (select sum(private.section_size(k.id)) from public.exam_set_parts x join public.exam_sections k on k.exam_id = x.exam_id where x.set_id = s.id),
          'remaining', greatest(private.attempt_limit() - (select count(*) from public.exam_set_attempts a where a.student_id = me and a.set_id = s.id and not a.is_preview), 0), 'limit', private.attempt_limit(),
          'free', not exists (select 1 from public.exam_set_parts x join public.exams e on e.id = x.exam_id where x.set_id = s.id and not private.is_free('standard:exam:' || e.code)),
          'open_attempt', (select a.id from public.exam_set_attempts a where a.student_id = me and a.set_id = s.id and a.status = 'in_progress'),
          'history', private.set_history(me, s.id)) order by s.position, s.code), '[]')
        from public.exam_sets s where s.program_id = p.id and s.status <> 'archived' and (s.status = 'published' or app.is_admin())),
    'parts', (select coalesce(jsonb_agg(jsonb_build_object('subject', b.code, 'exams', (select coalesce(jsonb_agg(private.exam_card(e) || jsonb_build_object('free', private.is_free('standard:exam:' || e.code)) order by e.position, e.code), '[]')
          from public.exams e where e.subject_id = b.id and e.kind = 'exam' and e.parent_exam_id is null and e.status <> 'archived' and (e.status = 'published' or app.is_admin()))) order by b.position), '[]')
        from public.subjects b where b.program_id = p.id and b.status <> 'hidden'));
end $$;

-- Quản trị --------------------------------------------------------------------------

create function private.program_of(p_program text) returns public.programs
language plpgsql stable set search_path = '' as $$
declare p public.programs;
begin
  select * into p from public.programs x where x.code = p_program;
  if not found then perform app.fail(404, 'Không tìm thấy kỳ thi'); end if;
  return p;
end $$;

create function public.admin_grant_program(p_program text, p_class uuid default null, p_student uuid default null, p_expires_at timestamptz default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare p public.programs; granted integer;
begin
  perform app.require_admin();
  p := private.program_of(p_program);
  if num_nonnulls(p_class, p_student) <> 1 then perform app.fail(400, 'Chọn một lớp hoặc một học sinh'); end if;
  delete from public.access_rules r using public.subjects s where s.program_id = p.id and r.subject_id = s.id and r.class_id is not distinct from p_class and r.student_id is not distinct from p_student;
  insert into public.access_rules (subject_id, class_id, student_id, expires_at) select s.id, p_class, p_student, p_expires_at from public.subjects s where s.program_id = p.id;
  get diagnostics granted = row_count;
  if granted = 0 then perform app.fail(409, 'Kỳ thi này chưa có phần thi nào'); end if;
  return granted;
end $$;

create function public.admin_revoke_program(p_program text, p_class uuid default null, p_student uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare p public.programs; revoked integer;
begin
  perform app.require_admin();
  p := private.program_of(p_program);
  if num_nonnulls(p_class, p_student) <> 1 then perform app.fail(400, 'Chọn một lớp hoặc một học sinh'); end if;
  delete from public.access_rules r using public.subjects s where s.program_id = p.id and r.subject_id = s.id and r.class_id is not distinct from p_class and r.student_id is not distinct from p_student;
  get diagnostics revoked = row_count;
  return revoked;
end $$;

create function public.admin_programs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'status', p.status,
      'parts', (select coalesce(jsonb_agg(jsonb_build_object('subject', b.code, 'name', b.name, 'open', (select count(*) from public.exams e where e.subject_id = b.id and e.kind = 'exam' and e.status = 'published'), 'total', (select count(*) from public.exams e where e.subject_id = b.id and e.kind = 'exam' and e.status <> 'archived')) order by b.position), '[]') from public.subjects b where b.program_id = p.id),
      'sets', (select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'title', s.title, 'status', s.status,
          'problems', case when s.status = 'published' then '[]'::jsonb else (select coalesce(jsonb_agg(x), '[]') from private.set_problems(s.id, true) x) end,
          'free', (select count(*) from public.exam_set_parts x join public.exams e on e.id = x.exam_id join private.free_exams f on f.resource_id = 'standard:exam:' || e.code where x.set_id = s.id) = (select count(*) from public.exam_set_parts x where x.set_id = s.id)) order by s.position, s.code), '[]')
        from public.exam_sets s where s.program_id = p.id)) order by p.position), '[]') from public.programs p);
end $$;

create function public.admin_set_program_status(p_program text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.programs;
begin
  perform app.require_admin();
  p := private.program_of(p_program);
  if p_status not in ('hidden', 'coming_soon', 'active') then perform app.fail(400, 'Trạng thái không hợp lệ'); end if;
  update public.programs x set status = p_status where x.id = p.id and x.status <> p_status;
end $$;

create function private.set_of(p_set text) returns public.exam_sets
language plpgsql stable set search_path = '' as $$
declare s public.exam_sets;
begin
  select * into s from public.exam_sets x where x.code = p_set;
  if not found then perform app.fail(404, 'Không tìm thấy đề trọn bộ'); end if;
  return s;
end $$;

create function public.admin_set_exam_set_status(p_set text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.exam_sets; problem text;
begin
  perform app.require_admin();
  s := private.set_of(p_set);
  if p_status not in ('draft', 'admin_only', 'published', 'archived') then perform app.fail(400, 'Trạng thái không hợp lệ'); end if;
  if p_status = s.status then return; end if;
  if p_status in ('admin_only', 'published') then
    select x into problem from private.set_problems(s.id, p_status = 'published') x limit 1;
    if found then perform app.fail(409, 'Chưa mở được: ' || problem); end if;
  end if;
  update public.exam_sets x set status = p_status where x.id = s.id;
end $$;

-- Đặt hoặc bỏ miễn phí cho cả đề trọn bộ: mỗi phần thi một dòng free_exams.
create function public.admin_set_free_set(p_set text, p_free boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); s public.exam_sets := private.set_of(p_set); part record; problem text;
begin
  for part in select e.subject_id, 'standard:exam:' || e.code as resource, e.status, e.title from public.exam_set_parts x join public.exams e on e.id = x.exam_id where x.set_id = s.id order by x.slot loop
    if not p_free then delete from private.free_exams f where f.subject_id = part.subject_id and f.resource_id = part.resource; continue; end if;
    -- Đặt được từ lúc kỳ thi còn ẩn: đề miễn phí chỉ có tác dụng khi kỳ thi mở.
    problem := private.free_problem(part.subject_id, part.resource);
    if problem is not null then perform app.fail(409, 'Chưa đặt miễn phí được "' || part.title || '": ' || problem); end if;
    insert into private.free_exams (subject_id, track, resource_id, updated_by) values (part.subject_id, '', part.resource, me)
      on conflict (subject_id, track) do update set resource_id = excluded.resource_id, updated_by = excluded.updated_by, updated_at = now();
  end loop;
  insert into public.audit_logs (actor_id, action, target_type, target_id, changes) values (me, 'free_exam', 'exam_sets', s.id::text, jsonb_build_object('new', p_free));
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('set_history', 'program_of', 'set_of')
      or p.pronamespace = 'public'::regnamespace and p.proname in ('program_list', 'program_home', 'admin_grant_program', 'admin_revoke_program', 'admin_programs', 'admin_set_program_status', 'admin_set_exam_set_status', 'admin_set_free_set') loop
    execute format('revoke all on routine %s from public, anon, authenticated', f.name);
  end loop;
end $$;
grant execute on function public.program_list() to anon, authenticated;
grant execute on function public.program_home(text), public.admin_grant_program(text, uuid, uuid, timestamptz), public.admin_revoke_program(text, uuid, uuid), public.admin_programs(), public.admin_set_program_status(text, text),
  public.admin_set_exam_set_status(text, text), public.admin_set_free_set(text, boolean) to authenticated;
