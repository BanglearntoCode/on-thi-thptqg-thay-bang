-- Lớp học: thêm, chuyển học sinh theo danh sách, xem trước quyền được và mất, bài giao, báo cáo theo lớp, lịch sử.
-- Bài giao không cấp quyền học và không cho thêm lượt: học sinh vẫn cần quyền, vẫn theo lộ trình và 15 lượt.

-- Bài giao dùng chung cho hai kho câu -------------------------------------------------------
alter table public.assignments alter column exam_id drop not null;
alter table public.assignments add column resource_id text;
alter table public.assignments add column note text not null default '' check (length(note) <= 1000);
alter table public.assignments add column late_policy text not null default 'block' check (late_policy in ('block', 'allow'));
alter table public.assignments add constraint assignments_one_target check (num_nonnulls(exam_id, resource_id) = 1);
comment on column public.assignments.resource_id is 'Mã chuyên đề hoặc đề như trong study_access. exam_id là cách cũ, có cấp quyền; bài giao mới chỉ dùng resource_id';
comment on column public.assignments.late_policy is 'block: sau hạn không bắt đầu được lượt mới tính cho bài giao. allow: vẫn nhận, ghi là nộp muộn';
create trigger write_audit after insert or update or delete on public.assignment_targets for each row execute function app.write_audit();

-- Học sinh có trong danh sách nhưng chưa đăng nhập lần nào. Vào lớp khi đăng nhập bằng đúng email đã xác nhận.
create table private.waiting_members (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  email text not null check (email = lower(btrim(email))),
  created_at timestamptz not null default now(),
  unique (class_id, email)
);
create index on private.waiting_members (email);
-- Mã công việc: gửi lại cùng mã thì trả kết quả cũ, không làm lần nữa.
create table private.member_jobs (
  id uuid primary key,
  actor_id uuid not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);
alter table private.waiting_members enable row level security;
alter table private.member_jobs enable row level security;

create function app.join_waiting_classes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare address text := lower(to_jsonb(new) ->> 'email');
begin
  if address is null or to_jsonb(new) ->> 'email_confirmed_at' is null then return null; end if;
  insert into public.class_students (class_id, student_id) select w.class_id, new.id from private.waiting_members w where w.email = address
    on conflict (class_id, student_id) where left_at is null do nothing;
  delete from private.waiting_members w where w.email = address;
  return null;
exception when others then
  raise warning 'Chưa tự vào lớp được: %', sqlerrm; -- lỗi ở đây không được chặn việc đăng nhập
  return null;
end $$;
create trigger join_waiting_classes after insert or update on auth.users for each row execute function app.join_waiting_classes();

-- Nguồn quyền ------------------------------------------------------------------------------
create function private.rule_key(r public.access_rules) returns text
language sql immutable set search_path = '' as $$
  select case when r.subject_id is not null then 'subject:' || r.subject_id when r.course_id is not null then 'course:' || r.course_id
    when r.topic_id is not null then 'topic:' || r.topic_id when r.exam_id is not null then 'exam:' || r.exam_id else 'resource:' || r.resource_id end
$$;

-- Mọi khóa quyền mở được một chuyên đề hoặc đề.
create function private.resource_scopes(p_resource text) returns text[]
language sql stable set search_path = '' as $$
  with info as (select (private.resource_info(p_resource)).subject_id as subject_id), part as (select split_part(p_resource, ':', 2) as kind, split_part(p_resource, ':', 3) as key),
  own as (select e.* from private.thpt_exams e, part where p_resource like 'reading:%' and e.kind = part.kind and e.id in (part.key, part.key || '-AN')),
  std as (select e.* from public.exams e, part where p_resource like 'standard:exam:%' and (e.code = part.key or e.code is null and e.id::text = part.key)),
  top as (select t.* from public.topics t, part where p_resource like 'standard:topic:%' and t.code = part.key and t.parent_id is null)
  select array_agg(distinct x.scope) from (
    select 'subject:' || subject_id as scope from info where subject_id is not null
    union all select 'resource:' || p_resource where p_resource like 'reading:%'
    union all select 'course:' || c.id from own e join public.courses c on c.id = e.course_id where e.status = 'published' and c.status = 'active'
    union all select 'course:' || c.id from private.thpt_exams e join public.courses c on c.id = e.course_id, part where p_resource like 'reading:topic:%' and not exists (select 1 from own)
      and e.subject = (select s.subject from private.thpt_skills s where s.id = part.key) and e.status = 'published' and c.status = 'active'
    union all select unnest(array['exam:' || e.id, 'course:' || e.course_id, (select 'topic:' || m.topic_id from public.course_modules m where m.id = e.module_id)]) from std e
    union all select 'topic:' || t.id from top t
    union all select 'course:' || c.id from top t cross join lateral private.topic_courses(t.id) c where c.status = 'active'
    union all select 'course:' || c.id from public.subjects s join public.courses c on c.subject_id = s.id, part where p_resource like 'standard:topic:%' and s.code || '-khac' = part.key and c.engine = 'standard' and c.status = 'active') x
  where x.scope is not null
$$;
create function private.rule_scopes(r public.access_rules) returns text[]
language sql stable set search_path = '' as $$
  select case when r.subject_id is not null then array[private.rule_key(r)]
    when r.course_id is not null then array[private.rule_key(r), (select 'subject:' || c.subject_id from public.courses c where c.id = r.course_id)]
    else array[private.rule_key(r)] || private.resource_scopes(coalesce(r.resource_id, (select 'standard:topic:' || t.code from public.topics t where t.id = r.topic_id), (select 'standard:exam:' || coalesce(e.code, e.id::text) from public.exams e where e.id = r.exam_id))) end
$$;
-- Quyền đang có hiệu lực của một học sinh. p_without, p_with: tính thử khi rời hoặc vào một lớp.
create function private.user_rules(p_user uuid, p_without uuid default null, p_with uuid default null) returns setof public.access_rules
language sql stable set search_path = '' as $$
  select r.* from public.access_rules r where now() >= r.starts_at and (r.expires_at is null or now() < r.expires_at)
    and (r.student_id = p_user or r.class_id = p_with or r.class_id is distinct from p_without and r.class_id in (select s.class_id from public.class_students s where s.student_id = p_user and s.left_at is null))
$$;
create function private.can_study(p_user uuid, p_resource text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.user_rules(p_user) r where private.rule_key(r) = any (private.resource_scopes(p_resource)))
$$;
create function private.access_change(p_user uuid, p_from uuid, p_to uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'gained', (select coalesce(jsonb_agg(distinct private.rule_title(a)), '[]') from private.user_rules(p_user, p_from, p_to) a
      where not exists (select 1 from private.user_rules(p_user) b where private.rule_key(b) = any (private.rule_scopes(a)))),
    'lost', (select coalesce(jsonb_agg(distinct private.rule_title(b)), '[]') from private.user_rules(p_user) b
      where not exists (select 1 from private.user_rules(p_user, p_from, p_to) a where private.rule_key(a) = any (private.rule_scopes(b)))),
    'kept', (select coalesce(jsonb_agg(distinct private.rule_title(b)), '[]') from private.user_rules(p_user) b
      where exists (select 1 from private.user_rules(p_user, p_from, p_to) a where private.rule_key(a) = any (private.rule_scopes(b)))))
$$;

create function public.admin_grant_subject(p_subject text, p_class uuid default null, p_student uuid default null, p_expires_at timestamptz default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare created uuid; subject uuid;
begin
  perform app.require_admin();
  subject := private.stat_subject(p_subject);
  if num_nonnulls(p_class, p_student) <> 1 then perform app.fail(400, 'Chọn một lớp hoặc một học sinh'); end if;
  delete from public.access_rules where subject_id = subject and class_id is not distinct from p_class and student_id is not distinct from p_student;
  insert into public.access_rules (subject_id, class_id, student_id, expires_at) values (subject, p_class, p_student, p_expires_at) returning id into created;
  return created;
end $$;

-- Danh sách lớp ----------------------------------------------------------------------------
create or replace function public.admin_classes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'year', y.code, 'status', c.status,
      'students', (select coalesce(jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.full_name) order by p.full_name), '[]')
        from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = c.id and s.left_at is null),
      'waiting', (select count(*) from private.waiting_members w where w.class_id = c.id),
      'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'subject', s.name, 'can_assign', t.can_assign) order by p.full_name), '[]')
        from public.class_teachers t join public.profiles p on p.user_id = t.teacher_id join public.subjects s on s.id = t.subject_id where t.class_id = c.id),
      'access', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'course', private.rule_title(r), 'expires_at', r.expires_at) order by r.course_id is null, private.rule_title(r)), '[]')
        from public.access_rules r where r.class_id = c.id),
      'unused_codes', (select count(*) from private.activation_codes a where a.class_id = c.id and a.used_at is null and a.expires_at > now()))
    order by y.code desc, c.name), '[]')
  from public.classes c join public.academic_years y on y.id = c.academic_year_id);
end $$;

create function public.admin_class_members(p_class uuid, p_search text default '', p_offset integer default 0, p_limit integer default 25) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with matched as (
      select p.user_id as id, p.full_name as name, to_jsonb(u) ->> 'email' as email, s.joined_at from public.class_students s join public.profiles p on p.user_id = s.student_id join auth.users u on u.id = p.user_id
        where s.class_id = p_class and s.left_at is null and position(app.fold(btrim(p_search)) in app.fold(p.full_name || ' ' || coalesce(to_jsonb(u) ->> 'email', ''))) > 0)
    select jsonb_build_object('total', (select count(*) from matched),
      'items', (select coalesce(jsonb_agg(to_jsonb(m) || jsonb_build_object('other_classes', (select coalesce(jsonb_agg(c.name order by c.name), '[]') from public.class_students o join public.classes c on c.id = o.class_id
            where o.student_id = m.id and o.left_at is null and o.class_id <> p_class),
          'own_access', (select count(*) from public.access_rules r where r.student_id = m.id and (r.expires_at is null or r.expires_at > now()))) order by m.name, m.email), '[]')
        from (select * from matched order by name, email offset greatest(p_offset, 0) limit least(greatest(p_limit, 1), 500)) m),
      'waiting', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'email', w.email) order by w.email), '[]') from private.waiting_members w where w.class_id = p_class)));
end $$;
create function public.admin_cancel_waiting(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  delete from private.waiting_members where id = p_id;
end $$;

-- Mỗi dòng: { line, email hoặc user_id, class, year, from, class_id, from_class_id }. from có thì là chuyển lớp.
create function public.admin_change_members(p_rows jsonb, p_job uuid, p_apply boolean default false, p_expected text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); r jsonb; item jsonb; results jsonb := '[]'; plan jsonb; digest text; seen text[] := '{}'; address text; person uuid; target uuid; origin uuid; matches integer; why text; act text; key text; saved jsonb;
begin
  if p_job is null then perform app.fail(400, 'Thiếu mã công việc'); end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500 then perform app.fail(400, 'Mỗi lần từ 1 đến 500 dòng'); end if;
  if p_apply then
    perform pg_advisory_xact_lock(hashtextextended('member_jobs', 0));
    select j.result into saved from private.member_jobs j where j.id = p_job and j.actor_id = me;
    if found then return saved || '{"repeated": true}'; end if;
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    address := lower(btrim(coalesce(r ->> 'email', ''))); person := null; target := null; origin := null; why := null; act := null;
    if r ? 'user_id' then select p.user_id into person from public.profiles p where p.user_id = (r ->> 'user_id')::uuid;
    else select u.id into person from auth.users u where lower(to_jsonb(u) ->> 'email') = address and address <> '' order by u.id limit 1; end if;
    if r ? 'class_id' then select c.id into target from public.classes c where c.id = (r ->> 'class_id')::uuid; matches := (target is not null)::integer;
    else select count(*), min(c.id::text)::uuid into matches, target from public.classes c join public.academic_years y on y.id = c.academic_year_id
      where c.status = 'active' and lower(c.name) = lower(btrim(r ->> 'class')) and (coalesce(btrim(r ->> 'year'), '') = '' or y.code = btrim(r ->> 'year')); end if;
    if person is null and address !~ '^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$' then why := 'Email không hợp lệ';
    elsif matches = 0 then why := format('Không có lớp "%s"', coalesce(btrim(r ->> 'class'), ''));
    elsif matches > 1 then why := format('Có nhiều lớp tên "%s", ghi thêm năm học', btrim(r ->> 'class'));
    elsif coalesce(btrim(r ->> 'from'), r ->> 'from_class_id', '') <> '' then
      select s.class_id into origin from public.class_students s join public.classes c on c.id = s.class_id
        where s.student_id = person and s.left_at is null and (c.id::text = r ->> 'from_class_id' or lower(c.name) = lower(btrim(r ->> 'from'))) limit 1;
      if origin is null then why := 'Học sinh không ở lớp cần chuyển đi'; elsif origin = target then why := 'Hai lớp trùng nhau'; end if;
    end if;
    if why is not null then act := 'error';
    else
      key := coalesce(person::text, address) || ' ' || target;
      if key = any (seen) then act := 'skip'; why := 'Trùng dòng trước';
      elsif person is null then
        if exists (select 1 from private.waiting_members w where w.class_id = target and w.email = address) then act := 'skip'; why := 'Đã nằm trong danh sách chờ'; else act := 'wait'; why := 'Chưa có tài khoản, vào lớp khi đăng nhập bằng email này'; end if;
      elsif origin is not null then act := 'move';
      elsif exists (select 1 from public.class_students s where s.class_id = target and s.student_id = person and s.left_at is null) then act := 'skip'; why := 'Đã ở trong lớp';
      else act := 'add'; end if;
      seen := seen || key;
    end if;
    item := jsonb_build_object('line', r -> 'line', 'email', coalesce(nullif(address, ''), (select to_jsonb(u) ->> 'email' from auth.users u where u.id = person)), 'name', (select p.full_name from public.profiles p where p.user_id = person),
      'class', coalesce((select c.name from public.classes c where c.id = target), r ->> 'class'), 'from', (select c.name from public.classes c where c.id = origin), 'action', act, 'message', why);
    if act in ('add', 'move') then item := item || private.access_change(person, origin, target); end if;
    results := results || jsonb_build_array(item || jsonb_build_object('person', person, 'target', target, 'origin', origin));
  end loop;
  digest := md5(results::text);
  if p_apply then
    if p_expected is distinct from digest then perform app.fail(409, 'Danh sách lớp hoặc quyền học vừa thay đổi, hãy xem trước lại'); end if;
    for item in select value from jsonb_array_elements(results) loop
      if item ->> 'action' = 'move' then
        update public.class_students set left_at = now() where class_id = (item ->> 'origin')::uuid and student_id = (item ->> 'person')::uuid and left_at is null;
      end if;
      if item ->> 'action' in ('add', 'move') then
        insert into public.class_students (class_id, student_id) values ((item ->> 'target')::uuid, (item ->> 'person')::uuid) on conflict (class_id, student_id) where left_at is null do nothing;
      elsif item ->> 'action' = 'wait' then
        insert into private.waiting_members (class_id, email) values ((item ->> 'target')::uuid, item ->> 'email') on conflict do nothing;
      end if;
    end loop;
  end if;
  plan := jsonb_build_object('applied', p_apply, 'digest', digest, 'rows', (select jsonb_agg(x.value - 'person' - 'target' - 'origin' order by x.n) from jsonb_array_elements(results) with ordinality x(value, n)),
    'counts', (select jsonb_object_agg(k.key, (select count(*) from jsonb_array_elements(results) x where x.value ->> 'action' = k.key)) from unnest(array['add', 'move', 'wait', 'skip', 'error']) k(key)));
  if p_apply then insert into private.member_jobs (id, actor_id, result) values (p_job, me, plan); end if;
  return plan;
end $$;

-- Xem trước khi cho rời lớp hoặc thu hồi một quyền.
create function public.admin_leave_impact(p_class uuid, p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return private.access_change(p_student, p_class, null);
end $$;
create function public.admin_revoke_impact(p_rule uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare rule public.access_rules; scopes text[];
begin
  perform app.require_admin();
  select * into rule from public.access_rules where id = p_rule;
  if not found then perform app.fail(404, 'Quyền này không còn'); end if;
  scopes := private.rule_scopes(rule);
  return (select jsonb_build_object('students', count(*), 'keep', count(*) filter (where exists (select 1 from private.user_rules(m.id) r where r.id <> rule.id and private.rule_key(r) = any (scopes))))
    from (select rule.student_id as id where rule.student_id is not null union select s.student_id from public.class_students s where s.class_id = rule.class_id and s.left_at is null) m);
end $$;
-- Mọi nguồn quyền của một người, phân biệt cấp riêng và qua lớp, và các lớp đã ở.
create function public.admin_person(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return jsonb_build_object('access', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', private.rule_title(r), 'class', c.name, 'expires_at', r.expires_at, 'active', now() >= r.starts_at and (r.expires_at is null or now() < r.expires_at)) order by c.name nulls first, private.rule_title(r)), '[]')
      from public.access_rules r left join public.classes c on c.id = r.class_id
      where r.student_id = p_user or r.class_id in (select s.class_id from public.class_students s where s.student_id = p_user and s.left_at is null)),
    'classes', (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'joined_at', s.joined_at, 'left_at', s.left_at) order by s.joined_at desc), '[]') from public.class_students s join public.classes c on c.id = s.class_id where s.student_id = p_user));
end $$;

create function public.admin_teachers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'full_name', p.full_name, 'email', to_jsonb(u) ->> 'email') order by p.full_name), '[]')
    from public.user_roles r join public.profiles p on p.user_id = r.user_id join auth.users u on u.id = p.user_id where r.role = 'teacher');
end $$;
create function public.admin_set_can_assign(p_assignment uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update public.class_teachers set can_assign = p_on where id = p_assignment;
end $$;
create trigger write_audit_update after update on public.classes for each row execute function app.write_audit();

-- Lịch sử vào ra lớp, phân công, cấp và thu hồi quyền, giao bài.
create function public.admin_class_history(p_class uuid default null, p_user uuid default null, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (with logs as (
      select l.*, coalesce(l.changes -> 'new', l.changes -> 'old') as d from public.audit_logs l where l.target_type in ('class_students', 'class_teachers', 'access_rules', 'assignment_targets')),
    matched as (select * from logs where (p_class is null or d ->> 'class_id' = p_class::text) and (p_user is null or p_user::text in (d ->> 'student_id', d ->> 'teacher_id'))),
    page as (select * from matched order by id desc offset greatest(p_offset, 0) limit 30)
    select jsonb_build_object('total', (select count(*) from matched), 'items', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'at', g.created_at, 'actor', (select p.full_name from public.profiles p where p.user_id = g.actor_id),
        'event', case g.target_type when 'class_students' then case when g.action = 'insert' then 'join' else 'leave' end when 'class_teachers' then case g.action when 'insert' then 'assign_teacher' when 'delete' then 'remove_teacher' else 'change_teacher' end
          when 'access_rules' then case g.action when 'insert' then 'grant' when 'delete' then 'revoke' else 'change_access' end else case when g.action = 'delete' then 'remove_task' else 'give_task' end end,
        'person', (select p.full_name from public.profiles p where p.user_id = coalesce(g.d ->> 'student_id', g.d ->> 'teacher_id')::uuid), 'class', (select c.name from public.classes c where c.id = (g.d ->> 'class_id')::uuid),
        'detail', case g.target_type when 'access_rules' then private.rule_title(jsonb_populate_record(null::public.access_rules, g.d)) when 'class_teachers' then (select s.name from public.subjects s where s.id = (g.d ->> 'subject_id')::uuid)
          when 'assignment_targets' then (select a.title from public.assignments a where a.id = (g.d ->> 'assignment_id')::uuid) end,
        'expires_at', g.d ->> 'expires_at') order by g.id desc), '[]') from page g)));
end $$;

-- Giao bài ---------------------------------------------------------------------------------
create or replace function public.teacher_classes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  if not app.is_staff() then perform app.fail(403, 'Trang này dành cho giáo viên'); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'year', y.code,
      'students', (select count(*) from public.class_students s where s.class_id = c.id and s.left_at is null),
      'subjects', (select coalesce(jsonb_agg(jsonb_build_object('code', b.code, 'can_assign', app.is_admin() or exists (select 1 from public.class_teachers t where t.class_id = c.id and t.teacher_id = me and t.subject_id = b.id and t.can_assign)) order by b.position), '[]')
        from public.subjects b where b.status <> 'hidden' and (app.is_admin() or exists (select 1 from public.class_teachers t where t.class_id = c.id and t.teacher_id = me and t.subject_id = b.id)))) order by y.code desc, c.name), '[]')
    from public.classes c join public.academic_years y on y.id = c.academic_year_id
    where c.status = 'active' and (app.teaches_class(c.id) or app.is_admin()));
end $$;

-- Giáo viên phải phụ trách đúng lớp, đúng môn. p_write: cần thêm quyền giao bài.
create function private.require_class_subject(p_class uuid, p_subject uuid, p_write boolean default false) returns void
language plpgsql stable set search_path = '' as $$
declare me uuid := app.require_user();
begin
  if app.is_admin() then return; end if;
  if not (app.is_teacher() and exists (select 1 from public.class_teachers t where t.class_id = p_class and t.teacher_id = me and t.subject_id = p_subject and (t.can_assign or not p_write))) then
    perform app.fail(403, case when p_write then 'Bạn chưa được quyền giao bài môn này cho lớp' else 'Bạn không phụ trách môn này của lớp' end);
  end if;
end $$;

create function private.released_resources(p_subject uuid) returns table (resource_id text, title text, "position" integer)
language sql stable set search_path = '' as $$
  select c.resource_id, c.title, c.position from private.topic_catalog(p_subject) c where c.release_state = 'released'
  union all select 'reading:exam:' || e.id, e.title, 1000000 + e.sort from private.thpt_exams e join public.courses c on c.id = e.course_id where c.subject_id = p_subject and e.kind = 'exam' and e.status = 'published' and c.status = 'active'
  union all select 'standard:exam:' || coalesce(e.code, e.id::text), e.title, 1000000 + (row_number() over (order by e.title))::integer from public.exams e left join public.courses c on c.id = e.course_id
    where e.subject_id = p_subject and e.status = 'published' and coalesce(c.status, 'active') = 'active'
$$;

create function public.task_choices(p_class uuid, p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare subject uuid := private.stat_subject(p_subject);
begin
  perform private.require_class_subject(p_class, subject, true);
  return (select coalesce(jsonb_agg(jsonb_build_object('resource_id', r.resource_id, 'title', r.title) order by r.position), '[]') from private.released_resources(subject) r);
end $$;

-- Học sinh nào chưa làm được bài này ngay bây giờ, và vì sao.
create function public.task_readiness(p_class uuid, p_resource text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare info record; top integer;
begin
  perform app.require_user();
  select * into info from private.resource_info(p_resource);
  if info.subject_id is null then perform app.fail(404, 'Không tìm thấy chuyên đề hoặc đề này'); end if;
  perform private.require_class_subject(p_class, info.subject_id, true);
  top := least(private.attempt_limit(), coalesce(info.max_attempts, private.attempt_limit()));
  return (select jsonb_build_object('released', info.release_state = 'released', 'students', count(*), 'blocked', coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'reason', x.reason, 'missing', x.missing) order by x.reason, x.name) filter (where x.reason is not null), '[]'))
    from (select p.full_name as name, m.missing, case when not private.can_study(p.user_id, p_resource) then 'no_access' when m.missing > 0 then 'locked' when private.attempts_used(p.user_id, p_resource) >= top then 'no_attempts_left' end as reason
      from public.class_students s join public.profiles p on p.user_id = s.student_id
      cross join lateral (select case when split_part(p_resource, ':', 2) = 'exam' then jsonb_array_length(coalesce(private.missing_topics(p.user_id, info.subject_id), '[]')) else 0 end as missing) m
      where s.class_id = p_class and s.left_at is null) x);
end $$;

-- p_id do trình duyệt tạo: gửi lặp chỉ có một bài giao. Gọi lại với cùng mã để đổi lịch, lời dặn, cách xử lý nộp muộn.
create function public.save_task(p_id uuid, p_class uuid, p_resource text, p_opens_at timestamptz, p_due_at timestamptz, p_late text default 'block', p_note text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); info record; old public.assignments;
begin
  select * into info from private.resource_info(p_resource);
  if info.subject_id is null then perform app.fail(404, 'Không tìm thấy chuyên đề hoặc đề này'); end if;
  perform private.require_class_subject(p_class, info.subject_id, true);
  if p_due_at is null or p_due_at <= p_opens_at then perform app.fail(400, 'Hạn nộp phải sau giờ mở'); end if;
  if p_late not in ('block', 'allow') then perform app.fail(400, 'Cách xử lý nộp muộn không hợp lệ'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into old from public.assignments where id = p_id;
  if found then
    if old.resource_id is distinct from p_resource or not exists (select 1 from public.assignment_targets t where t.assignment_id = p_id and t.class_id = p_class) then perform app.fail(409, 'Bài giao này thuộc lớp hoặc bài khác'); end if;
    update public.assignments set opens_at = p_opens_at, due_at = p_due_at, late_policy = p_late, note = btrim(p_note) where id = p_id;
    return p_id;
  end if;
  if info.release_state <> 'released' then perform app.fail(409, 'Chỉ giao được bài đã phát hành'); end if;
  if p_due_at <= now() then perform app.fail(400, 'Hạn nộp đã qua'); end if;
  insert into public.assignments (id, resource_id, title, opens_at, due_at, late_policy, note, status, created_by) values (p_id, p_resource, info.title, p_opens_at, p_due_at, p_late, btrim(p_note), 'published', me);
  insert into public.assignment_targets (assignment_id, class_id) values (p_id, p_class);
  return p_id;
end $$;
-- Ngừng giao hoặc giao lại. Bài học sinh đã làm giữ nguyên.
create function public.set_task_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare task public.assignments; class uuid;
begin
  perform app.require_user();
  select a.* into task from public.assignments a where a.id = p_id and a.resource_id is not null;
  select t.class_id into class from public.assignment_targets t where t.assignment_id = p_id and t.class_id is not null limit 1;
  if task.id is null or class is null then perform app.fail(404, 'Không tìm thấy bài giao'); end if;
  perform private.require_class_subject(class, (private.resource_info(task.resource_id)).subject_id, true);
  if p_status not in ('published', 'archived') then perform app.fail(400, 'Trạng thái không hợp lệ'); end if;
  update public.assignments set status = p_status where id = p_id;
end $$;

-- Việc của một học sinh với một bài giao. Chỉ tính lượt bắt đầu trong thời gian giao; cho nộp muộn thì tính cả lượt sau hạn.
create function private.task_state(p_task public.assignments, p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  with own as (select a.* from private.stat_attempts(p_user) a where a.resource_id = p_task.resource_id and a.started_at >= p_task.opens_at and (a.started_at <= p_task.due_at or p_task.late_policy = 'allow')),
  best as (select * from own order by state = 'graded' desc, state = 'pending' desc, score * 10 / nullif(max_score, 0) desc nulls last, submitted_at limit 1)
  select jsonb_build_object('state', coalesce((select b.state from best b), case when now() > p_task.due_at then 'overdue' else 'todo' end), 'late', coalesce((select min(o.submitted_at) > p_task.due_at from own o where o.submitted_at is not null), false),
    'attempts', (select count(*) from own), 'score', (select round(b.score * 10 / nullif(b.max_score, 0), 2) from best b where b.state = 'graded'), 'submitted_at', (select b.submitted_at from best b),
    'attempt_id', (select b.id from best b), 'engine', (select b.engine from best b))
$$;

create function private.close_class_attempts(p_class uuid) returns void
language plpgsql set search_path = '' as $$
declare student uuid;
begin
  for student in select student_id from public.class_students where class_id = p_class and left_at is null loop
    perform private.finalize_expired(student);
    perform private.thpt_close_expired(student);
  end loop;
end $$;

create function public.class_tasks(p_class uuid, p_subject text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare subject uuid := private.stat_subject(p_subject);
begin
  perform private.require_class_subject(p_class, subject);
  perform private.close_class_attempts(p_class);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'resource_id', a.resource_id, 'title', a.title, 'note', a.note, 'opens_at', a.opens_at, 'due_at', a.due_at, 'late', a.late_policy, 'status', a.status,
      'by', (select p.full_name from public.profiles p where p.user_id = a.created_by),
      'students', (select coalesce(jsonb_agg(private.task_state(a, p.user_id) || jsonb_build_object('id', p.user_id, 'name', p.full_name) order by p.full_name, p.user_id), '[]')
        from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = p_class and s.left_at is null)) order by a.status = 'archived', a.due_at desc), '[]')
    from public.assignments a join public.assignment_targets t on t.assignment_id = a.id where t.class_id = p_class and a.resource_id is not null and (private.resource_info(a.resource_id)).subject_id = subject);
end $$;

create function public.my_tasks() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  perform private.finalize_expired(me);
  perform private.thpt_close_expired(me);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'resource_id', x.resource_id, 'title', x.title, 'note', x.note, 'opens_at', x.opens_at, 'due_at', x.due_at, 'late', x.late_policy, 'subject', (select s.code from public.subjects s where s.id = (private.resource_info(x.resource_id)).subject_id),
      'can_start', now() >= x.opens_at and (now() <= x.due_at or x.late_policy = 'allow'), 'mine', private.task_state(x, me),
      'module', (select m.code from public.course_modules m join public.courses c on c.id = m.course_id join public.topics t on t.id = m.topic_id where x.resource_id = 'standard:topic:' || t.code and c.status = 'active' order by c.position, m.position limit 1),
      'is_skill', x.resource_id like 'reading:topic:%' and not exists (select 1 from private.thpt_exams e where e.kind = 'topic' and e.id = split_part(x.resource_id, ':', 3)), 'access', private.study_access(x.resource_id)) order by x.due_at), '[]')
    from (select a.* from public.assignments a where a.status = 'published' and a.resource_id is not null and app.is_assigned(a.id) and a.due_at > now() - interval '30 days' order by a.due_at desc limit 50) x);
end $$;

-- Bắt đầu một bài giao. Chuyên đề thì trả về resource_id để học sinh chọn bộ luyện ở trang chuyên đề.
create function public.start_task(p_id uuid, p_client_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare task public.assignments; access jsonb; key text; open_id uuid; engine text;
begin
  perform app.require_user();
  select * into task from public.assignments a where a.id = p_id and a.status = 'published' and a.resource_id is not null and app.is_assigned(a.id);
  if not found then perform app.fail(404, 'Không tìm thấy bài được giao'); end if;
  engine := split_part(task.resource_id, ':', 1); key := split_part(task.resource_id, ':', 3);
  access := private.study_access(task.resource_id);
  open_id := (access ->> 'resume_attempt_id')::uuid;
  if open_id is not null then return jsonb_build_object('engine', engine, 'id', open_id); end if;
  if now() < task.opens_at then perform app.fail(409, 'Bài này chưa tới giờ mở'); end if;
  if now() > task.due_at and task.late_policy = 'block' then perform app.fail(409, 'Đã quá hạn, bài này không nhận lượt mới'); end if;
  if access ->> 'access_reason' <> 'ok' and split_part(task.resource_id, ':', 2) = 'exam' then
    perform app.fail(403, case access ->> 'access_reason' when 'no_access' then 'Bạn chưa được cấp quyền làm bài này' when 'locked' then format('Bạn cần hoàn thành %s chuyên đề nữa trước khi làm đề này', jsonb_array_length(access -> 'missing_topics'))
      when 'no_attempts_left' then 'Bạn đã dùng hết lượt của bài này' else 'Bài này đang tạm đóng' end);
  end if;
  if split_part(task.resource_id, ':', 2) = 'topic' then return jsonb_build_object('engine', engine, 'resource_id', task.resource_id); end if;
  if engine = 'reading' then return jsonb_build_object('engine', engine, 'id', public.thpt_start_exam(key, p_client_id) ->> 'id'); end if;
  return jsonb_build_object('engine', engine, 'id', public.start_attempt(key, p_client_id));
end $$;

-- Báo cáo lớp theo từng chuyên đề, từng đề. Ô không có trong cells là chưa làm. Dùng cùng nguồn với thống kê học sinh.
create function public.class_board(p_class uuid, p_subject text, p_from date default null, p_to date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare subject uuid := private.stat_subject(p_subject);
begin
  perform private.require_class_subject(p_class, subject);
  perform private.close_class_attempts(p_class);
  return (with members as (select p.user_id as id, p.full_name as name from public.class_students s join public.profiles p on p.user_id = s.student_id where s.class_id = p_class and s.left_at is null),
    tries as materialized (select m.id as student, a.*, coalesce(a.resource_id, a.engine || ':topic:' || p_subject || '-khac') as resource, a.score * 10 / nullif(a.max_score, 0) as ten from members m cross join lateral private.stat_attempts(m.id) a
      where a.subject_id = subject and (p_from is null or private.local_day(coalesce(a.submitted_at, a.started_at)) >= p_from) and (p_to is null or private.local_day(coalesce(a.submitted_at, a.started_at)) <= p_to)),
    cells as (select t.student, t.resource, count(*) as attempts, count(*) filter (where t.state = 'graded') as graded, count(*) filter (where t.state = 'pending') as pending, count(*) filter (where t.state = 'in_progress') as doing, round(max(t.ten), 2) as best,
        (array_agg(t.id order by t.submitted_at desc) filter (where t.submitted_at is not null))[1] as attempt_id, max(t.engine) as engine, max(t.submitted_at) as last_at,
        coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'at', t.submitted_at, 'score', round(t.ten, 2)) order by t.submitted_at) filter (where t.submitted_at is not null), '[]') as submitted from tries t group by t.student, t.resource),
    listed as (select r.resource_id, r.title, r.position from private.released_resources(subject) r
      union all select x.resource, coalesce((private.resource_info(x.resource)).title, 'Mục khác'), 2000000 from (select distinct resource from tries) x where not exists (select 1 from private.released_resources(subject) r where r.resource_id = x.resource))
    select jsonb_build_object('name', (select c.name from public.classes c where c.id = p_class), 'students', (select coalesce(jsonb_agg(to_jsonb(m) order by m.name, m.id), '[]') from members m),
      'resources', (select coalesce(jsonb_agg(jsonb_build_object('resource_id', l.resource_id, 'title', l.title) order by l.position, l.resource_id), '[]') from listed l), 'cells', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from cells c)));
end $$;

-- Giáo viên phụ trách xem được bài đã nộp của học sinh ở bộ thpt_*, như đã có ở ngân hàng chung.
create or replace function public.thpt_get_attempt(p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.thpt_uid(); a private.thpt_attempts; info record;
begin
  select * into a from private.thpt_attempts where id = p_attempt_id;
  select e.subject, c.subject_id into info from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id where q.id = a.question_ids[1];
  if a.id is null or a.user_id <> u and not (a.submitted_at is not null and not a.is_preview and (app.is_admin() or app.teaches_student(a.user_id, info.subject_id))) then
    raise exception 'KHONG_TIM_THAY_BAI_LAM' using errcode = 'P0002';
  end if;
  perform private.thpt_close_expired(a.user_id);
  return private.thpt_render(a.id) || jsonb_build_object('subject', info.subject)
    || case when a.user_id <> u then jsonb_build_object('student', (select p.full_name from public.profiles p where p.user_id = a.user_id)) else '{}' end;
end $$;
create or replace function public.thpt_media_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.current_user_id() is not null and (
    private.thpt_can_access(auth.uid(), split_part(p_name, '/', 2))
    or exists (select 1 from private.thpt_attempts a
                where a.user_id = auth.uid() and split_part(split_part(p_name, '/', 3), '.', 1) = any(a.question_ids))
    -- Ảnh của câu trong bài đã nộp của học sinh mình dạy đúng môn.
    or app.is_teacher() and exists (select 1 from public.class_teachers t join public.class_students s on s.class_id = t.class_id and s.left_at is null
                join private.thpt_attempts a on a.user_id = s.student_id and a.submitted_at is not null and not a.is_preview
                where t.teacher_id = auth.uid() and split_part(split_part(p_name, '/', 3), '.', 1) = any (a.question_ids)
                  and t.subject_id = (select c.subject_id from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id where q.id = a.question_ids[1])))
$$;

revoke all on private.waiting_members, private.member_jobs from public, anon, authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace, 'app'::regnamespace) and p.proname in ('join_waiting_classes', 'rule_key', 'resource_scopes', 'rule_scopes', 'user_rules', 'can_study',
      'access_change', 'admin_grant_subject', 'admin_class_members', 'admin_cancel_waiting', 'admin_change_members', 'admin_leave_impact', 'admin_revoke_impact', 'admin_person', 'admin_teachers', 'admin_set_can_assign', 'admin_class_history', 'require_class_subject',
      'released_resources', 'task_choices', 'task_readiness', 'save_task', 'set_task_status', 'task_state', 'close_class_attempts', 'class_tasks', 'my_tasks', 'start_task', 'class_board') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ '^(private|app)\.' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
