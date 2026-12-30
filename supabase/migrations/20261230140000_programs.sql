-- Kỳ thi riêng (TSA, HSA): mỗi kỳ thi có các môn riêng, tách khỏi mười môn thi tốt nghiệp. Đề trọn bộ ghép nhiều đề con, mỗi đề con là một phần thi có giờ riêng.
-- Bài làm từng phần vẫn là một dòng ở public.attempts. Phần của lượt trọn bộ (origin = 'set') đóng lại khi hết giờ hoặc nộp, nhưng chỉ được chấm khi cả bộ kết thúc, nên trước đó không hàm nào có điểm để trả về.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230140000_programs.sql.

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z]+(-[a-z]+)*$'),
  name text not null unique,
  status text not null default 'hidden' check (status in ('hidden', 'coming_soon', 'active')),
  position integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.programs is 'Sinh từ public/assets/js/config/programs.js bằng npm run seed:build. Trạng thái do quản trị đổi trên web';
alter table public.subjects add column program_id uuid references public.programs (id);
create index on public.subjects (program_id);
comment on column public.subjects.program_id is 'Null: môn thi tốt nghiệp. Khác null: phần thi của một kỳ thi riêng, không xuất hiện ở các danh sách môn';

create table public.exam_sets (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id),
  code text not null unique check (code ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'),
  title text not null,
  status text not null default 'draft' check (status in ('draft', 'admin_only', 'published', 'archived')),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.exam_sets (program_id, status);

create table public.exam_set_parts (
  set_id uuid not null references public.exam_sets (id) on delete cascade,
  slot smallint not null check (slot > 0), -- thứ tự phần thi
  exam_id uuid not null references public.exams (id),
  choice_label text, -- chỉ dùng khi một phần có nhiều lựa chọn (HSA phần 3)
  primary key (set_id, slot, exam_id),
  unique (set_id, exam_id)
);
create index on public.exam_set_parts (exam_id);

create table public.exam_set_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (user_id) on delete cascade,
  set_id uuid not null references public.exam_sets (id),
  client_id uuid not null,
  current_slot smallint not null default 1 check (current_slot > 0),
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'abandoned')), -- abandoned: dừng giữa chừng, phần chưa làm không có bài
  is_preview boolean not null default false,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  unique (student_id, client_id),
  unique (id, student_id),
  check ((status = 'in_progress') = (submitted_at is null))
);
create index on public.exam_set_attempts (set_id);
create unique index exam_set_one_open on public.exam_set_attempts (student_id, set_id) where status = 'in_progress';

alter table public.attempts drop constraint attempts_origin_check, add constraint attempts_origin_check check (origin in ('normal', 'notebook', 'mission', 'mock', 'set')),
  add column set_attempt_id uuid, add column set_slot smallint,
  add constraint attempts_set_fkey foreign key (set_attempt_id, student_id) references public.exam_set_attempts (id, student_id) on delete cascade,
  add constraint attempts_set_check check (num_nonnulls(set_attempt_id, set_slot) = case when origin = 'set' then 2 else 0 end and (origin <> 'set' or kind = 'exam'));
create index on public.attempts (set_attempt_id, student_id);
create unique index attempts_set_slot on public.attempts (set_attempt_id, set_slot) where set_attempt_id is not null;
-- Luyện riêng một phần và thi trọn bộ được mở song song.
drop index public.attempts_one_open;
create unique index attempts_one_open on public.attempts (student_id, exam_id, assignment_id, set_attempt_id) nulls not distinct where status = 'in_progress' and kind = 'exam';

-- Kỳ thi chưa mở thì học sinh không làm được gì ở các môn của nó, kể cả khi đã có quyền học hoặc đề đã phát hành.
create function app.program_open(target_subject uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.subjects s join public.programs p on p.id = s.program_id where s.id = target_subject and p.status <> 'active') or app.is_admin()
$$;

alter table public.programs enable row level security;
alter table public.exam_sets enable row level security;
alter table public.exam_set_parts enable row level security;
alter table public.exam_set_attempts enable row level security;
revoke all on public.programs, public.exam_sets, public.exam_set_parts, public.exam_set_attempts from public, anon, authenticated;
grant select on public.programs, public.exam_sets, public.exam_set_parts, public.exam_set_attempts to authenticated;
revoke all on function app.program_open(uuid) from public, anon;
grant execute on function app.program_open(uuid) to authenticated;

create policy read_programs on public.programs for select to authenticated using (
  (select app.current_user_id()) is not null and (status <> 'hidden' or (select app.is_admin())));
create policy read_exam_sets on public.exam_sets for select to authenticated using (
  (select app.is_admin()) or (status = 'published' and exists (select 1 from public.programs p where p.id = program_id and p.status = 'active')));
create policy read_exam_set_parts on public.exam_set_parts for select to authenticated using (
  exists (select 1 from public.exam_sets s where s.id = set_id));
create policy read_exam_set_attempts on public.exam_set_attempts for select to authenticated using (
  student_id = (select app.current_user_id()) or (select app.is_admin()));
drop policy read_subjects on public.subjects;
create policy read_subjects on public.subjects for select to authenticated using (
  (select app.current_user_id()) is not null and (status <> 'hidden' or (select app.is_staff()))
  and (program_id is null or exists (select 1 from public.programs p where p.id = program_id)));

create trigger set_updated_at before update on public.programs for each row execute function app.set_updated_at();
create trigger set_updated_at before update on public.exam_sets for each row execute function app.set_updated_at();
create trigger write_audit after insert or update or delete on public.programs for each row execute function app.write_audit();
create trigger write_audit after insert or update or delete on public.exam_sets for each row execute function app.write_audit();

-- Ràng buộc của đề trọn bộ -------------------------------------------------------

create function private.guard_set_part() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and exists (select 1 from public.exam_sets s where s.id = old.set_id and s.status <> 'draft')
     or tg_op <> 'DELETE' and exists (select 1 from public.exam_sets s where s.id = new.set_id and s.status <> 'draft') then
    raise exception 'Đề trọn bộ đã phát hành, không đổi cấu trúc được' using errcode = 'restrict_violation';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if not exists (select 1 from public.exam_sets s join public.exams e on e.id = new.exam_id join public.subjects b on b.id = e.subject_id where s.id = new.set_id and b.program_id = s.program_id) then
    raise exception 'Đề con phải thuộc môn của đúng kỳ thi' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard_part before insert or update or delete on public.exam_set_parts for each row execute function private.guard_set_part();

/* Lý do chưa mở được đề trọn bộ. p_public: mở cho học sinh; ngược lại chỉ cho quản trị viên. */
create function private.set_problems(target_set uuid, p_public boolean) returns setof text
language sql stable set search_path = '' as $$
  select 'Đề trọn bộ chưa có phần thi nào' where not exists (select 1 from public.exam_set_parts p where p.set_id = target_set)
  union all select 'Các phần thi phải đánh số liên tiếp từ 1' from public.exam_set_parts p where p.set_id = target_set having max(p.slot) <> count(distinct p.slot)
  union all select 'Phần có nhiều lựa chọn thì mỗi lựa chọn phải có tên' from public.exam_set_parts p where p.set_id = target_set group by p.slot having count(*) > 1 and count(p.choice_label) < count(*)
  union all select 'Đề con "' || e.title || '" chưa phát hành' from public.exam_set_parts p join public.exams e on e.id = p.exam_id
    where p.set_id = target_set and not (e.status = 'published' or not p_public and e.status = 'admin_only')
  union all select 'Đề con "' || e.title || '" chưa có thời gian làm bài' from public.exam_set_parts p join public.exams e on e.id = p.exam_id where p.set_id = target_set and e.duration_seconds is null
$$;

create function private.guard_exam_set() returns trigger
language plpgsql set search_path = '' as $$
declare problem text;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then raise exception 'Đề trọn bộ mới phải ở trạng thái nháp' using errcode = 'check_violation'; end if;
    return new;
  end if;
  if new.program_id <> old.program_id and exists (select 1 from public.exam_set_parts p where p.set_id = old.id) then
    raise exception 'Không đổi kỳ thi của đề đã có phần thi' using errcode = 'restrict_violation';
  end if;
  if new.status = 'draft' and old.status <> 'draft' and exists (select 1 from public.exam_set_attempts a where a.set_id = old.id and not a.is_preview) then
    raise exception 'Đề đã có người làm, không đưa về nháp được' using errcode = 'restrict_violation';
  end if;
  if new.status in ('published', 'admin_only') and new.status <> old.status then
    select x into problem from private.set_problems(new.id, new.status = 'published') x limit 1;
    if found then raise exception 'Chưa phát hành được: %', problem using errcode = 'check_violation'; end if;
  end if;
  return new;
end $$;
create trigger guard_exam_set before insert or update on public.exam_sets for each row execute function private.guard_exam_set();

create function private.guard_set_exam() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.exam_set_parts p join public.exam_sets s on s.id = p.set_id where p.exam_id = new.id and (s.status = 'published' and new.status <> 'published' or s.status = 'admin_only' and new.status not in ('published', 'admin_only'))) then
    raise exception 'Đề này nằm trong một đề trọn bộ đang mở, hãy đóng đề trọn bộ trước' using errcode = 'restrict_violation';
  end if;
  return null;
end $$;
create trigger guard_set_exam after update of status on public.exams for each row when (new.status <> old.status) execute function private.guard_set_exam();

-- Chấm bài ------------------------------------------------------------------------

/* Chấm mọi câu của một lượt đã đóng và trả về tổng điểm. Câu chưa có đáp án chỉ có trong lượt làm thử của quản trị: không chấm, không tính vào điểm tối đa. */
create function private.grade_attempt(target uuid, out score numeric, out max_score numeric)
language plpgsql set search_path = '' as $$
begin
  insert into public.response_grades (attempt_item_id, attempt_id, is_correct, points, detail)
    select i.id, target, g.is_correct, g.points, g.detail
    from private.attempt_items i
    join private.question_versions v on v.id = i.question_version_id
    join private.questions q on q.id = v.question_id
    left join public.responses r on r.attempt_item_id = i.id
    cross join lateral private.grade_answer(q.type, i.answer_key, coalesce(r.answer, '{}'), i.scoring) g
    where i.attempt_id = target and i.answer_key is not null;
  select coalesce(sum(g.points), 0), coalesce(sum(private.max_points(q.type, i.scoring)), 0) into score, max_score
    from public.response_grades g
    join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    join private.questions q on q.id = v.question_id
    where g.attempt_id = target;
end $$;

/* Sổ câu sai và tiến độ cho biết câu nào sai, nên chỉ ghi khi đáp án của lượt này được mở. */
create function private.record_learning(target uuid) returns void
language plpgsql set search_path = '' as $$
declare t public.attempts;
begin
  select * into t from public.attempts where id = target;
  if t.is_preview or not app.answers_open(t.id) then return; end if;

  insert into public.mistakes as m (student_id, question_id, subject_id)
    select t.student_id, v.question_id, t.subject_id
    from public.response_grades g join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    where g.attempt_id = t.id and not g.is_correct
    on conflict (student_id, question_id) do update
      set wrong_count = m.wrong_count + 1, last_wrong_at = now(), mastered_at = null;
  update public.mistakes m set mastered_at = now()
    from public.response_grades g join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    where g.attempt_id = t.id and g.is_correct and m.student_id = t.student_id and m.question_id = v.question_id and m.mastered_at is null;

  insert into public.topic_progress as p (student_id, topic_id, subject_id, answered, correct)
    select t.student_id, qt.topic_id, t.subject_id, count(*), count(*) filter (where g.is_correct)
    from public.response_grades g join private.attempt_items i on i.id = g.attempt_item_id
    join private.question_versions v on v.id = i.question_version_id
    join public.responses r on r.attempt_item_id = i.id and r.answer <> '{}'
    join private.question_topics qt on qt.question_id = v.question_id and qt.is_primary
    where g.attempt_id = t.id group by qt.topic_id
    on conflict (student_id, topic_id) do update
      set answered = p.answered + excluded.answered, correct = p.correct + excluded.correct, last_activity_at = now();
end $$;

create or replace function private.finalize_attempt(target uuid) returns void
language plpgsql set search_path = '' as $$
declare t public.attempts; got numeric; top numeric;
begin
  select * into t from public.attempts where id = target for update;
  if t.status <> 'in_progress' then return; end if;
  if t.origin = 'mock' and private.hold_mock(t.id) then return; end if;
  -- Phần của đề trọn bộ: chỉ khóa bài. private.close_set chấm khi cả bộ kết thúc.
  if t.origin <> 'set' then select g.score, g.max_score into got, top from private.grade_attempt(t.id) g; end if;
  update public.attempts set score = got, max_score = top,
      status = case when clock_timestamp() > t.expires_at and private.mock_sent(t.id) is null then 'expired' else 'submitted' end,
      submitted_at = coalesce(private.mock_sent(t.id), least(clock_timestamp(), t.expires_at))
    where id = t.id;
  if t.origin <> 'set' then perform private.record_learning(t.id); end if;
end $$;

-- Kết thúc một lượt trọn bộ: khóa phần đang làm, chấm mọi phần, rồi mới mở đáp án và ghi sổ câu sai.
create function private.close_set(target uuid, p_status text) returns void
language plpgsql set search_path = '' as $$
declare s public.exam_set_attempts; part record;
begin
  select * into s from public.exam_set_attempts x where x.id = target for update;
  if s.status <> 'in_progress' then return; end if;
  for part in select a.id from public.attempts a where a.set_attempt_id = s.id order by a.set_slot loop
    perform private.finalize_attempt(part.id);
    update public.attempts a set score = g.score, max_score = g.max_score from private.grade_attempt(part.id) g where a.id = part.id;
  end loop;
  update public.exam_set_attempts x set status = p_status, submitted_at = clock_timestamp() where x.id = s.id;
  for part in select a.id from public.attempts a where a.set_attempt_id = s.id loop perform private.record_learning(part.id); end loop;
end $$;

-- Đi qua các phần thi ------------------------------------------------------------------

create function private.set_idle_hours() returns integer language sql immutable set search_path = '' as $$ select 24 $$;

-- Phần đang làm đã đóng thì chuyển sang phần sau; hết phần cuối thì kết thúc cả bộ. Nghỉ giữa hai phần quá 24 giờ thì bộ dừng ở đó và được chấm phần đã làm.
create function private.sync_set(target uuid) returns void
language plpgsql set search_path = '' as $$
declare s public.exam_set_attempts; part public.attempts; last_at timestamptz;
begin
  select * into s from public.exam_set_attempts x where x.id = target for update;
  if s.status <> 'in_progress' then return; end if;
  select * into part from public.attempts a where a.set_attempt_id = s.id and a.set_slot = s.current_slot;
  if found and part.status = 'in_progress' then return; end if;
  if found then
    if s.current_slot >= (select max(p.slot) from public.exam_set_parts p where p.set_id = s.set_id) then perform private.close_set(s.id, 'submitted'); return; end if;
    update public.exam_set_attempts x set current_slot = x.current_slot + 1 where x.id = s.id;
  end if;
  select coalesce(max(a.submitted_at), s.started_at) into last_at from public.attempts a where a.set_attempt_id = s.id;
  if last_at < now() - make_interval(hours => private.set_idle_hours()) then perform private.close_set(s.id, 'abandoned'); end if;
end $$;

create or replace function private.finalize_expired(target_student uuid) returns void
language plpgsql set search_path = '' as $$
declare target uuid;
begin
  for target in select id from public.attempts where student_id = target_student and status = 'in_progress' and expires_at < now() loop
    perform private.finalize_attempt(target);
  end loop;
  for target in select id from public.exam_set_attempts where student_id = target_student and status = 'in_progress' loop
    perform private.sync_set(target);
  end loop;
end $$;

create or replace function public.submit_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.attempts;
begin
  select * into t from public.attempts where id = p_attempt and student_id = app.require_user();
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm bài'); end if;
  perform private.finalize_attempt(p_attempt);
  if t.set_attempt_id is not null then perform private.sync_set(t.set_attempt_id); end if;
end $$;

create function private.own_set(p_attempt uuid) returns public.exam_set_attempts
language plpgsql set search_path = '' as $$
declare me uuid := app.require_user(); s public.exam_set_attempts;
begin
  perform private.finalize_expired(me);
  select * into s from public.exam_set_attempts x where x.id = p_attempt and x.student_id = me;
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm đề trọn bộ'); end if;
  return s;
end $$;

-- Lượt đang ở đâu. Không có điểm hay đúng sai của phần đã nộp.
create function public.set_state(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.exam_set_attempts := private.own_set(p_attempt);
begin
  return (select jsonb_build_object('id', s.id, 'code', e.code, 'title', e.title, 'program', p.code, 'status', s.status, 'current_slot', s.current_slot, 'is_preview', s.is_preview, 'started_at', s.started_at, 'submitted_at', s.submitted_at, 'server_now', clock_timestamp(), 'idle_hours', private.set_idle_hours(),
      'parts', (select jsonb_agg(jsonb_build_object('slot', x.slot, 'attempt', a.id, 'status', a.status, 'started_at', a.started_at, 'expires_at', a.expires_at, 'submitted_at', a.submitted_at,
          'answered', case when a.id is not null then (select count(*) from public.responses r where r.attempt_id = a.id and r.answer <> '{}') end,
          'choices', (select jsonb_agg(jsonb_build_object('exam', q.code, 'title', q.title, 'label', c.choice_label, 'subject', b.code, 'seconds', q.duration_seconds, 'questions', (select coalesce(sum(private.section_size(k.id)), 0) from public.exam_sections k where k.exam_id = q.id), 'chosen', a.exam_id is not distinct from q.id) order by q.position, q.code)
            from public.exam_set_parts c join public.exams q on q.id = c.exam_id join public.subjects b on b.id = q.subject_id where c.set_id = e.id and c.slot = x.slot)) order by x.slot)
        from (select distinct c.slot from public.exam_set_parts c where c.set_id = e.id) x left join public.attempts a on a.set_attempt_id = s.id and a.set_slot = x.slot))
    from public.exam_sets e join public.programs p on p.id = e.program_id where e.id = s.set_id);
end $$;

/* Vì sao chưa vào được đề trọn bộ; null là vào được. */
create function private.set_refusal(p_user uuid, e public.exam_sets) returns text
language sql stable set search_path = '' as $$
  select case when e.status <> 'published' then 'not_released'
    when exists (select 1 from public.exam_set_parts p where p.set_id = e.id and not app.has_exam_access(p.exam_id)) then 'no_access'
    when exists (select 1 from public.exam_set_parts p where p.set_id = e.id and private.exam_paused(p.exam_id)) then 'paused'
    when (select count(*) from public.exam_set_attempts a where a.student_id = p_user and a.set_id = e.id and not a.is_preview) >= private.attempt_limit() then 'no_attempts_left' end
$$;

create function public.start_set(p_set text, p_client_id uuid, p_preview boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); e public.exam_sets; s public.exam_set_attempts; refusal text; problem text; created uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  perform private.finalize_expired(me);
  select x.* into e from public.exam_sets x join public.programs p on p.id = x.program_id
    where x.code = p_set and x.status <> 'archived' and (app.is_admin() or x.status = 'published' and p.status = 'active');
  if not found then perform app.fail(404, 'Không tìm thấy đề này'); end if;
  select * into s from public.exam_set_attempts x where x.student_id = me and x.client_id = p_client_id;
  if found then
    if s.set_id <> e.id then perform app.fail(409, 'Mã lượt làm đã được dùng'); end if;
    return s.id;
  end if;
  select * into s from public.exam_set_attempts x where x.student_id = me and x.set_id = e.id and x.status = 'in_progress';
  if found then
    if s.is_preview = p_preview then return s.id; end if;
    perform app.fail(409, 'Bạn đang có một lượt làm dở của đề này, hãy kết thúc lượt đó trước');
  end if;
  if p_preview then
    if not app.is_admin() then perform app.fail(403, 'Chỉ quản trị được làm thử'); end if;
    select x into problem from private.set_problems(e.id, false) x where x not like '%chưa phát hành' limit 1;
    if found then perform app.fail(409, problem); end if;
  else
    refusal := private.set_refusal(me, e);
    if refusal is not null then
      perform app.fail(case when refusal in ('paused', 'no_attempts_left') then 409 else 403 end, case refusal when 'not_released' then 'Đề này chưa được mở' when 'no_access' then 'Bạn chưa được cấp quyền làm đề này'
        when 'paused' then 'Đề đang được chỉnh sửa, bạn quay lại sau nhé' else 'Bạn đã dùng hết số lượt làm đề này' end);
    end if;
  end if;
  insert into public.exam_set_attempts (student_id, set_id, client_id, is_preview) values (me, e.id, p_client_id, p_preview) returning id into created;
  return created;
end $$;

-- Vào phần đang tới lượt: đồng hồ của phần chạy từ lúc này. Đã vào rồi thì trả về đúng bài đó. p_exam: chỉ cần khi phần có nhiều lựa chọn.
create function public.enter_set_part(p_attempt uuid, p_slot integer, p_exam text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); s public.exam_set_attempts; e public.exams; part public.attempts; created uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  s := private.own_set(p_attempt);
  select * into part from public.attempts a where a.set_attempt_id = s.id and a.set_slot = p_slot;
  if found and part.status = 'in_progress' then return part.id; end if;
  if found then perform app.fail(409, 'Phần này đã nộp, không quay lại được'); end if;
  if s.status <> 'in_progress' then perform app.fail(409, 'Lượt làm này đã kết thúc'); end if;
  if p_slot is distinct from s.current_slot::integer then perform app.fail(409, 'Chưa tới phần này'); end if;
  if (select count(*) from public.exam_set_parts p where p.set_id = s.set_id and p.slot = p_slot) > 1 and p_exam is null then perform app.fail(400, 'Bạn chọn một lĩnh vực trước khi vào phần này'); end if;
  select x.* into e from public.exam_set_parts p join public.exams x on x.id = p.exam_id where p.set_id = s.set_id and p.slot = p_slot and (p_exam is null or x.code = p_exam);
  if not found then perform app.fail(404, 'Không tìm thấy phần thi'); end if;
  insert into public.attempts (student_id, subject_id, kind, exam_id, client_id, expires_at, is_preview, exam_version, origin, set_attempt_id, set_slot, resource_id)
    values (me, e.subject_id, 'exam', e.id, gen_random_uuid(), now() + make_interval(secs => e.duration_seconds), s.is_preview, e.version, 'set', s.id, p_slot,
      (select 'standard:set:' || x.code || ':' || p_slot from public.exam_sets x where x.id = s.set_id)) returning id into created;
  perform private.create_attempt_items(created, s.is_preview);
  return created;
end $$;

-- Dừng cả bộ. Phần đã làm được chấm, phần chưa làm bỏ trống.
create function public.stop_set(p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.exam_set_attempts := private.own_set(p_attempt);
begin
  perform private.close_set(s.id, 'abandoned');
end $$;

create or replace function app.has_exam_access(target_exam uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.program_open((select e.subject_id from public.exams e where e.id = target_exam))
    and (private.has_exam_rule(target_exam) or private.is_free((select 'standard:exam:' || e.code from public.exams e where e.id = target_exam)))
$$;

-- Sửa các hàm đang dùng ----------------------------------------------------------------

do $patch$
declare p record; body text;
begin
  for p in select * from (values
    -- Kỳ thi chưa mở thì quyền học và đề miễn phí chưa có tác dụng.
    ('app.has_rule(uuid,uuid,uuid,uuid)', $a$  select exists (select 1 from public.access_rules r$a$, $b$  select app.program_open(target_subject) and exists (select 1 from public.access_rules r$b$),
    ('private.resource_info(text)', $a$  end if;
end $a$, $b$  end if;
  if release_state = 'released' and not app.program_open(subject_id) then release_state := 'draft'; end if;
end $b$),
    ('private.stat_subject(text)', $a$status <> 'hidden';$a$, $b$status <> 'hidden' and app.program_open(id);$b$),
    -- Đáp án của lượt trọn bộ chỉ mở khi cả bộ kết thúc.
    ('app.answers_open(uuid)', $a$      and exists (select 1 from public.responses r where r.attempt_id = t.id and r.answer <> '{}')$a$,
      $b$      and case when t.set_attempt_id is null then exists (select 1 from public.responses r where r.attempt_id = t.id and r.answer <> '{}')
        else exists (select 1 from public.exam_set_attempts s where s.id = t.set_attempt_id and s.status <> 'in_progress')
          and exists (select 1 from public.attempts o join public.responses r on r.attempt_id = o.id where o.set_attempt_id = t.set_attempt_id and r.answer <> '{}') end$b$),
    -- Luyện riêng một phần không đụng tới phần đó trong lượt trọn bộ.
    ('public.start_attempt(text,uuid,boolean)', $a$assignment_id is null and status = 'in_progress'$a$, $b$assignment_id is null and set_attempt_id is null and status = 'in_progress'$b$),
    ('public.start_attempt(text,uuid,boolean)', $a$where student_id = me and exam_id = e.id and not is_preview)$a$, $b$where student_id = me and exam_id = e.id and set_attempt_id is null and not is_preview)$b$),
    ('private.exam_card(public.exams)', $a$and t.status = 'in_progress' and (t.expires_at$a$, $b$and t.status = 'in_progress' and t.set_attempt_id is null and (t.expires_at$b$),
    ('private.exam_card(public.exams)', $a$    and t.status <> 'in_progress' and not t.is_preview$a$, $b$    and t.status <> 'in_progress' and t.set_attempt_id is null and not t.is_preview$b$),
    ('public.exam_intro(text)', $a$status <> 'in_progress' and not is_preview$a$, $b$status <> 'in_progress' and set_attempt_id is null and not is_preview$b$),
    ('private.recent_attempts(uuid,integer)', $a$(a.origin <> 'mock' or a.submitted_at is not null)
      union all$a$, $b$(a.origin <> 'mock' or a.submitted_at is not null) and (a.origin <> 'set' or a.score is not null)
      union all$b$),
    ('public.result_review(uuid)', $a$or s.resource_id like '%:mock:%'$a$, $b$or s.resource_id like '%:mock:%' or s.resource_id like '%:set:%'$b$),
    ('private.attempt_header(public.attempts)', $a$'origin', t.origin,$a$, $b$'origin', t.origin, 'set', case when t.set_attempt_id is not null then jsonb_build_object('id', t.set_attempt_id, 'slot', t.set_slot) end,$b$),
    -- Các danh sách môn chỉ gồm môn thi tốt nghiệp.
    ('private.challenge_subjects(uuid)', $a$where s.status <> 'hidden' and$a$, $b$where s.status <> 'hidden' and s.program_id is null and$b$),
    ('private.ensure_plan(uuid)', $a$where s.status <> 'hidden' and$a$, $b$where s.status <> 'hidden' and s.program_id is null and$b$),
    ('private.mission_subjects(uuid,date)', $a$where s.status <> 'hidden' and$a$, $b$where s.status <> 'hidden' and s.program_id is null and$b$),
    ('public.admin_free_exams()', $a$where s.status <> 'hidden' and$a$, $b$where s.status <> 'hidden' and s.program_id is null and$b$),
    ('public.save_study_choice(text[],text,jsonb,boolean)', $a$and status <> 'hidden') <> 2$a$, $b$and status <> 'hidden' and program_id is null) <> 2$b$),
    ('public.study_home(text)', $a$where s.status <> 'hidden' and$a$, $b$where s.status <> 'hidden' and s.program_id is null and$b$),
    ('public.teacher_classes()', $a$where b.status <> 'hidden' and$a$, $b$where b.status <> 'hidden' and b.program_id is null and$b$),
    ('public.course_catalog(text)', $a$and s.status <> 'hidden' and$a$, $b$and s.status <> 'hidden' and s.program_id is null and$b$),
    ('public.trial_home()', $a$where s.status <> 'hidden' group by$a$, $b$where s.status <> 'hidden' and s.program_id is null group by$b$)
  ) x(target, old, new) loop
    body := pg_get_functiondef(p.target::regprocedure);
    if (length(body) - length(replace(body, p.old, ''))) <> length(p.old) then raise exception 'Hàm % đã khác bản dự kiến', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('guard_set_part', 'set_problems', 'guard_exam_set', 'guard_set_exam', 'grade_attempt', 'record_learning', 'close_set', 'set_idle_hours', 'sync_set', 'own_set', 'set_refusal')
      or p.pronamespace = 'public'::regnamespace and p.proname in ('set_state', 'start_set', 'enter_set_part', 'stop_set') loop
    execute format('revoke all on routine %s from public, anon, authenticated', f.name);
  end loop;
end $$;
grant execute on function public.set_state(uuid), public.start_set(text, uuid, boolean), public.enter_set_part(uuid, integer, text), public.stop_set(uuid) to authenticated;
