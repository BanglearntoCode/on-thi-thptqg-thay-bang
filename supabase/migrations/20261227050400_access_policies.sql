-- Quyền đọc của trình duyệt. Mọi thao tác ghi đi qua máy chủ, nên không có policy ghi nào.
-- Khách chưa đăng nhập (anon) không đọc được bảng nào.

-- Tài khoản bị khóa trả về null, nên không thấy dữ liệu nào ngoài hồ sơ của mình.
create function app.current_user_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select user_id from public.profiles where user_id = auth.uid() and status = 'active'
$$;

create function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  -- aal2: phiên đăng nhập đã qua xác thực hai lớp
  select coalesce(auth.jwt() ->> 'aal' = 'aal2', false) and exists (
    select 1 from public.user_roles where user_id = app.current_user_id() and role = 'admin')
$$;

create function app.is_teacher() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = app.current_user_id() and role = 'teacher')
$$;

create function app.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_teacher() or app.is_admin()
$$;

create function app.in_class(target_class uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_students
    where class_id = target_class and student_id = app.current_user_id() and left_at is null)
$$;

create function app.teaches_class(target_class uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_teacher() and exists (select 1 from public.class_teachers
    where class_id = target_class and teacher_id = app.current_user_id())
$$;

create function app.teaches_subject(target_subject uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_teacher() and exists (select 1 from public.class_teachers
    where subject_id = target_subject and teacher_id = app.current_user_id())
$$;

-- target_subject null: bất kỳ môn nào.
create function app.teaches_student(target_student uuid, target_subject uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_teacher() and exists (
    select 1 from public.class_students s join public.class_teachers t on t.class_id = s.class_id
    where s.student_id = target_student and s.left_at is null and t.teacher_id = app.current_user_id()
      and (target_subject is null or t.subject_id = target_subject))
$$;

create function app.is_assigned(target_assignment uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignment_targets
    where assignment_id = target_assignment
      and (student_id = app.current_user_id() or app.in_class(class_id)))
$$;

create function app.teaches_assignment(target_assignment uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_teacher() and exists (
    select 1 from public.assignments a
    join public.exams e on e.id = a.exam_id
    join public.assignment_targets t on t.assignment_id = a.id
    where a.id = target_assignment and (
      app.teaches_student(t.student_id, e.subject_id)
      or exists (select 1 from public.class_teachers c
        where c.class_id = t.class_id and c.subject_id = e.subject_id and c.teacher_id = app.current_user_id())))
$$;

-- Học sinh thấy đề khi có quyền học còn hạn, được giao bài đã mở, hoặc đã từng làm.
create function app.can_open_exam(target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attempts where exam_id = target_exam and student_id = app.current_user_id())
    or exists (
      select 1 from public.exams e where e.id = target_exam and e.status = 'published' and (
        exists (select 1 from public.access_rules r
          where (r.student_id = app.current_user_id() or app.in_class(r.class_id))
            and now() >= r.starts_at and (r.expires_at is null or now() < r.expires_at)
            and (r.exam_id = e.id or r.subject_id = e.subject_id or r.course_id = e.course_id))
        or exists (select 1 from public.assignments a
          where a.exam_id = e.id and a.status = 'published' and a.opens_at <= now() and app.is_assigned(a.id))))
$$;

-- Lượt nộp trống không mở đáp án: chặn việc mở đề, nộp ngay để lấy lời giải.
create function app.answers_open(target_attempt uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.attempts t
    left join public.exams e on e.id = t.exam_id
    left join public.assignments a on a.id = t.assignment_id
    where t.id = target_attempt and t.status <> 'in_progress'
      and exists (select 1 from public.responses r where r.attempt_id = t.id)
      and (t.kind = 'practice' or e.answer_policy = 'after_submit'
        or (e.answer_policy = 'after_due' and a.due_at < now())
        or a.answers_released_at <= now() or e.answers_released_at <= now()))
$$;

grant execute on function
  app.current_user_id(), app.is_admin(), app.is_teacher(), app.is_staff(), app.in_class(uuid),
  app.teaches_class(uuid), app.teaches_subject(uuid), app.teaches_student(uuid, uuid),
  app.is_assigned(uuid), app.teaches_assignment(uuid), app.can_open_exam(uuid), app.answers_open(uuid)
to authenticated;

-- Tài khoản và lớp
create policy read_profiles on public.profiles for select to authenticated using (
  user_id = (select auth.uid()) or (select app.is_admin()) or app.teaches_student(user_id, null));
create policy read_roles on public.user_roles for select to authenticated using (
  user_id = (select app.current_user_id()) or (select app.is_admin()));
create policy read_years on public.academic_years for select to authenticated using (
  (select app.current_user_id()) is not null);
create policy read_classes on public.classes for select to authenticated using (
  (select app.is_admin()) or app.in_class(id) or app.teaches_class(id));
create policy read_class_teachers on public.class_teachers for select to authenticated using (
  (select app.is_admin()) or app.teaches_class(class_id));
create policy read_class_students on public.class_students for select to authenticated using (
  student_id = (select app.current_user_id()) or (select app.is_admin()) or app.teaches_class(class_id));
create policy read_access_rules on public.access_rules for select to authenticated using (
  student_id = (select app.current_user_id()) or (select app.is_admin())
  or app.in_class(class_id) or app.teaches_class(class_id) or app.teaches_student(student_id, null));

-- Danh mục
create policy read_subjects on public.subjects for select to authenticated using (
  (select app.current_user_id()) is not null and (status <> 'hidden' or (select app.is_staff())));
create policy read_courses on public.courses for select to authenticated using (
  (select app.is_staff()) or (status = 'active' and exists (select 1 from public.subjects s where s.id = subject_id)));
create policy read_topics on public.topics for select to authenticated using (
  exists (select 1 from public.subjects s where s.id = subject_id));
create policy read_course_topics on public.course_topics for select to authenticated using (
  exists (select 1 from public.courses c where c.id = course_id));

-- Đề và bài giao
create policy read_exams on public.exams for select to authenticated using (
  (select app.is_admin()) or app.teaches_subject(subject_id) or app.can_open_exam(id));
create policy read_exam_sections on public.exam_sections for select to authenticated using (
  exists (select 1 from public.exams e where e.id = exam_id));
create policy read_assignments on public.assignments for select to authenticated using (
  (select app.is_admin()) or created_by = (select app.current_user_id())
  or app.teaches_assignment(id) or (status = 'published' and app.is_assigned(id)));
create policy read_assignment_targets on public.assignment_targets for select to authenticated using (
  (select app.is_admin()) or student_id = (select app.current_user_id())
  or app.in_class(class_id) or app.teaches_assignment(assignment_id));

-- Bài làm và theo dõi
create policy read_attempts on public.attempts for select to authenticated using (
  student_id = (select app.current_user_id()) or (select app.is_admin()) or app.teaches_student(student_id, subject_id));
create policy read_responses on public.responses for select to authenticated using (
  exists (select 1 from public.attempts t where t.id = attempt_id));
create policy read_response_grades on public.response_grades for select to authenticated using (
  exists (select 1 from public.attempts t where t.id = attempt_id
    and (t.student_id <> (select app.current_user_id()) or app.answers_open(t.id))));
create policy read_mistakes on public.mistakes for select to authenticated using (
  student_id = (select app.current_user_id()) or (select app.is_admin()) or app.teaches_student(student_id, subject_id));
create policy read_topic_progress on public.topic_progress for select to authenticated using (
  student_id = (select app.current_user_id()) or (select app.is_admin()) or app.teaches_student(student_id, subject_id));
create policy read_notifications on public.notifications for select to authenticated using (
  user_id = (select app.current_user_id()));
create policy read_audit_logs on public.audit_logs for select to authenticated using ((select app.is_admin()));

-- Quyền bảng: xóa mọi quyền Supabase có thể đã tự cấp, rồi chỉ cho đọc.
revoke all on all tables in schema public, private from anon, authenticated;
revoke all on all sequences in schema public, private from anon, authenticated;
grant select on all tables in schema public to authenticated;
