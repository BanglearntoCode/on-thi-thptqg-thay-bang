-- Báo lỗi câu hỏi: học sinh gửi, người duyệt quyết định. Báo cáo của học sinh không bao giờ tự ẩn đề, đổi đáp án hay chấm lại.
-- Một hồ sơ là một loại lỗi trên đúng một nội dung của câu gốc; mỗi phản hồi vẫn được giữ riêng.
-- Quay lại: chạy lại exam_findings, thpt_findings, exam_paused của 20261228140000 rồi xóa các hàm và ba bảng private.error_* ở tệp này.

create table private.error_cases (
  id uuid primary key default gen_random_uuid(),
  engine text not null check (engine in ('standard', 'reading')),
  subject_id uuid not null references public.subjects (id),
  question text not null,
  version text not null,
  code text not null,
  kind text not null check (kind in ('missing_data', 'formula', 'figure', 'option', 'answer', 'solution', 'other')),
  status text not null default 'received' check (status in ('received', 'checking', 'need_info', 'fixed', 'rejected', 'reopened')),
  severity text not null default 'normal' check (severity in ('low', 'normal', 'serious')),
  blocking boolean not null default false,
  assignee uuid, -- không khóa ngoại: lịch sử còn lại khi tài khoản bị xóa
  reply text not null default '' check (length(reply) <= 500),
  reopened integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  closed_at timestamptz,
  unique (question, version, kind)
);
comment on column private.error_cases.question is 'Mã câu gốc như trong private.stat_answers';
comment on column private.error_cases.version is 'Dấu nội dung, đáp án và lời giải lúc học sinh gặp câu (private.bank_mark, private.thpt_mark)';
comment on column private.error_cases.blocking is 'Người duyệt đã xác nhận lỗi nặng: không phát hành được đề dùng đúng nội dung này. Đề đang mở và bài đang làm không tự đổi';
comment on column private.error_cases.reply is 'Phần học sinh được xem. Ghi chú nội bộ nằm ở error_case_events.note';
create index on private.error_cases (question) where blocking;
create index on private.error_cases (subject_id);

create table private.error_reports (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references private.error_cases (id) on delete cascade,
  reporter uuid references auth.users (id) on delete set null,
  client_id uuid not null,
  attempt_id uuid not null,
  position integer not null,
  seen text not null,
  part text check (part ~ '^[A-Da-d]$'),
  note text not null default '' check (length(note) <= 500),
  while_doing boolean not null,
  created_at timestamptz not null default now(),
  unique (reporter, client_id)
);
create index on private.error_reports (case_id);
create index on private.error_reports (reporter, created_at desc);

create table private.error_case_events (
  id bigint generated always as identity primary key,
  case_id uuid not null references private.error_cases (id) on delete cascade,
  actor uuid,
  changes jsonb not null,
  note text not null default '' check (length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index on private.error_case_events (case_id);

alter table private.error_cases enable row level security;
alter table private.error_reports enable row level security;
alter table private.error_case_events enable row level security;

-- Dấu nội dung ---------------------------------------------------------------------
-- Gồm cả đáp án và lời giải: sửa đáp án cũng là một bản mới của câu.

create function private.bank_mark(p_version uuid, p_answer jsonb default null) returns text
language sql stable set search_path = '' as $$
  select md5(concat_ws('|', v.content_hash, coalesce(p_answer, (select k.answer from private.answer_keys k where k.question_version_id = v.id and k.status <> 'missing')),
      (select md5(string_agg(s.content::text, '|' order by s.origin, s.content::text)) from private.solutions s where s.question_version_id = v.id)))
    from private.question_versions v where v.id = p_version
$$;

-- p_at: nội dung mà bài bắt đầu lúc đó nhìn thấy. Để trống là nội dung hiện tại.
-- Cùng một hình ở hai đề nằm ở hai tệp khác tên, nên hình so theo mã nội dung tệp (eTag).
create function private.thpt_mark(p_id text, p_at timestamptz default null) returns text
language sql stable set search_path = '' as $$
  select md5(concat_ws('|', regexp_replace(d.shown::text, '"path": "[^"]*"', '', 'g'), d.v #> '{answer,correct}', d.v #> '{answer,explanation}', coalesce(private.thpt_old('passage', p.id, p_at) -> 'blocks', p.blocks),
      (select string_agg(coalesce(o.metadata ->> 'eTag', f.name), '|' order by f.n) from (
          select m.v[1] as name, m.n from regexp_matches(d.shown::text, '"path": "([^"]*)"', 'g') with ordinality m(v, n)
          union all select d.v #>> '{content,img}', 0 where d.v #>> '{content,format}' is distinct from 'text') f
        left join storage.objects o on o.bucket_id = 'thpt-media' and o.name = f.name)))
    from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id left join private.thpt_passages p on p.id = s.passage_id
    left join private.thpt_answers k on k.question_id = q.id
    cross join lateral (select h.v, case when h.v #>> '{content,format}' = 'text' then private.thpt_shown(jsonb_populate_record(q, h.v - 'answer')) else private.thpt_shown(jsonb_populate_record(q, h.v - 'answer')) - 0 end as shown
      from (select coalesce(private.thpt_old('question', q.id, p_at), to_jsonb(q) || jsonb_build_object('answer', to_jsonb(k))) as v) h) d
    where q.id = p_id
$$;

-- Mọi vị trí đang dùng câu gốc. same: vị trí vẫn dùng đúng nội dung bị báo.
create function private.case_places(p_case uuid) returns table (resource text, title text, status text, "position" integer, seen text, same boolean)
language sql stable set search_path = '' as $$
  select 'reading:' || e.kind || ':' || e.id, e.title, e.status, q.number::integer, q.id, private.thpt_mark(q.id) = c.version
    from private.error_cases c join private.thpt_questions q on q.id = c.question or q.copied_from = c.question join private.thpt_exams e on e.id = q.exam_id
    where c.id = p_case and c.engine = 'reading'
  union all
  select 'standard:exam:' || coalesce(e.code, e.id::text), e.title, e.status, i.position::integer, c.code, private.bank_mark(i.question_version_id) = c.version
    from private.error_cases c join private.exam_items i on i.question_id = case when c.engine = 'standard' then c.question::uuid end and i.included join public.exams e on e.id = i.exam_id
    where c.id = p_case and c.engine = 'standard'
$$;

-- Học sinh còn gặp đúng nội dung này trong bài mới không: đề đang mở, hoặc câu đang dùng để luyện.
create function private.case_in_use(p_case uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.case_places(p_case) p where p.same and p.status = 'published')
    or exists (select 1 from private.error_cases c join private.questions q on q.id = case when c.engine = 'standard' then c.question::uuid end
      where c.id = p_case and c.engine = 'standard' and q.review_status = 'approved' and private.bank_mark(q.current_version_id) = c.version)
$$;

-- Học sinh -------------------------------------------------------------------------

create function private.report_payload(r private.error_reports) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'engine', c.engine, 'attempt_id', r.attempt_id, 'position', r.position, 'kind', c.kind, 'part', r.part, 'note', r.note, 'created_at', r.created_at,
      'status', case when c.status = 'reopened' then 'checking' else c.status end, 'title', (private.resource_info(a.resource_id)).title,
      -- Câu trả lời của thầy có thể nói đáp án, nên chỉ hiện khi bài đó đã được mở đáp án.
      'reply', case when a.open then c.reply else '' end, 'reply_waiting', c.reply <> '' and not a.open)
    from private.error_cases c cross join lateral (
      select t.resource_id, app.answers_open(t.id) as open from public.attempts t where t.id = r.attempt_id
      union all select t.resource_id, t.submitted_at is not null from private.thpt_attempts t where t.id = r.attempt_id) a
    where c.id = r.case_id
$$;

create function public.report_question(p_attempt uuid, p_position integer, p_kind text, p_client_id uuid, p_part text default null, p_note text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_user(); target record; found_case private.error_cases; mine private.error_reports; words text := btrim(coalesce(p_note, ''));
begin
  if p_kind is null or p_kind not in ('missing_data', 'formula', 'figure', 'option', 'answer', 'solution', 'other') then perform app.fail(400, 'Bạn chọn loại lỗi giúp thầy'); end if;
  if p_client_id is null then perform app.fail(400, 'Thiếu mã lần gửi'); end if;
  if length(words) > 500 then perform app.fail(400, 'Mô tả dài quá 500 ký tự'); end if;
  if p_part is not null and p_part !~ '^[A-Da-d]$' then perform app.fail(400, 'Ý hoặc phương án không hợp lệ'); end if;
  if p_kind = 'other' and words = '' then perform app.fail(400, 'Bạn mô tả lỗi giúp thầy'); end if;
  perform pg_advisory_xact_lock(hashtextextended('report:' || me, 0));
  select * into mine from private.error_reports where reporter = me and client_id = p_client_id;
  if found then return private.report_payload(mine) || '{"duplicate": true}'; end if;

  select * into target from (
    select 'standard' as engine, a.subject_id, v.question_id::text as question, private.bank_mark(v.id, i.answer_key) as version, q.external_id as code, q.external_id as seen, a.status = 'in_progress' as doing
      from public.attempts a join private.attempt_items i on i.attempt_id = a.id and i.position = p_position
      join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id where a.id = p_attempt and a.student_id = me
    union all
    select 'reading', c.subject_id, coalesce(q.copied_from, q.id), private.thpt_mark(q.id, a.started_at), coalesce(q.copied_from, q.id), q.id, a.submitted_at is null
      from private.thpt_attempts a join private.thpt_questions q on q.id = a.question_ids[p_position] join private.thpt_exams e on e.id = q.exam_id join public.courses c on c.id = e.course_id
      where a.id = p_attempt and a.user_id = me) x;
  if not found then perform app.fail(404, 'Không tìm thấy câu này trong bài của bạn'); end if;

  select * into found_case from private.error_cases where question = target.question and version = target.version and kind = p_kind for update;
  if found and found_case.status <> 'need_info' and not (found_case.status in ('fixed', 'rejected') and private.case_in_use(found_case.id)) then
    select * into mine from private.error_reports where case_id = found_case.id and reporter = me order by created_at desc limit 1;
    if found then return private.report_payload(mine) || '{"duplicate": true}'; end if;
  end if;
  -- Tính theo tài khoản, không theo địa chỉ mạng: cả lớp dùng chung Wi-Fi không khóa nhau.
  if (select count(*) filter (where created_at > now() - interval '10 minutes') >= 5 or count(*) >= 30 from private.error_reports where reporter = me and created_at > now() - interval '1 day') then
    perform app.fail(429, 'Bạn đã gửi nhiều báo lỗi liên tiếp. Bạn thử lại sau ít phút nhé');
  end if;

  insert into private.error_cases (engine, subject_id, question, version, code, kind) values (target.engine, target.subject_id, target.question, target.version, target.code, p_kind)
    on conflict (question, version, kind) do update set updated_at = clock_timestamp() returning * into found_case;
  insert into private.error_reports (case_id, reporter, client_id, attempt_id, position, seen, part, note, while_doing)
    values (found_case.id, me, p_client_id, p_attempt, p_position, target.seen, p_part, words, target.doing) returning * into mine;
  if found_case.status = 'need_info' then
    update private.error_cases set status = 'checking' where id = found_case.id;
    insert into private.error_case_events (case_id, changes, note) values (found_case.id, '{"status": "checking"}', 'Học sinh đã bổ sung');
  elsif found_case.status in ('fixed', 'rejected') and private.case_in_use(found_case.id) then
    update private.error_cases set status = 'reopened', reopened = reopened + 1, closed_at = null, reply = '' where id = found_case.id;
    insert into private.error_case_events (case_id, changes, note) values (found_case.id, '{"status": "reopened"}', 'Có báo cáo mới trên nội dung đang dùng');
  end if;
  return private.report_payload(mine) || '{"duplicate": false}';
end $$;

-- Báo lỗi của chính người gọi, không có ghi chú nội bộ.
create function public.my_reports(p_attempt uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app.require_user();
begin
  return (select coalesce(jsonb_agg(private.report_payload(r) order by r.created_at desc), '[]')
    from (select * from private.error_reports x where x.reporter = me and (p_attempt is null or x.attempt_id = p_attempt) order by x.created_at desc limit 100) r);
end $$;

-- Quản trị -------------------------------------------------------------------------

create function public.admin_reports(p_subject text default null, p_state text default 'open', p_kind text default null, p_search text default '', p_offset integer default 0) returns jsonb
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

create function public.admin_report_case(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c private.error_cases;
begin
  perform app.require_admin();
  select * into c from private.error_cases where id = p_id;
  if not found then perform app.fail(404, 'Không tìm thấy hồ sơ báo lỗi'); end if;
  return to_jsonb(c) - 'question' - 'version' - 'subject_id' || jsonb_build_object('mark', c.updated_at, 'in_use', private.case_in_use(c.id),
    'subject', (select s.name from public.subjects s where s.id = c.subject_id), 'assignee', (select p.full_name from public.profiles p where p.user_id = c.assignee),
    'places', (select coalesce(jsonb_agg(jsonb_build_object('id', p.resource, 'title', p.title, 'status', p.status, 'position', p.position, 'question', p.seen, 'same', p.same,
        'mark', case when p.status = 'published' then private.release_mark(p.resource) end) order by p.status = 'published' desc, p.title, p.position), '[]') from private.case_places(c.id) p),
    'reports', (select jsonb_agg(jsonb_build_object('name', (select p.full_name from public.profiles p where p.user_id = r.reporter), 'position', r.position, 'part', r.part, 'note', r.note, 'while_doing', r.while_doing,
        'title', (private.resource_info(coalesce((select a.resource_id from public.attempts a where a.id = r.attempt_id), (select a.resource_id from private.thpt_attempts a where a.id = r.attempt_id)))).title, 'created_at', r.created_at) order by r.created_at)
      from private.error_reports r where r.case_id = c.id),
    'related', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'status', o.status, 'same', o.version = c.version) order by o.created_at), '[]') from private.error_cases o where o.question = c.question and o.id <> c.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('at', e.created_at, 'by', (select p.full_name from public.profiles p where p.user_id = e.actor), 'changes', e.changes, 'note', e.note) order by e.id), '[]')
      from private.error_case_events e where e.case_id = c.id));
end $$;

-- Bài đã nộp có đúng nội dung bị báo. Chỉ để xem, không chấm lại.
create function public.admin_report_impact(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c private.error_cases;
begin
  perform app.require_admin();
  select * into c from private.error_cases where id = p_id;
  if not found then perform app.fail(404, 'Không tìm thấy hồ sơ báo lỗi'); end if;
  return (with hits as materialized (
      select 'reading' as engine, a.id, a.user_id as student, a.resource_id, a.submitted_at, a.score, x.is_correct as correct, a.answer_key ->> u.id is distinct from k.correct as key_changed, u.n::integer as position
        from private.thpt_attempts a cross join lateral unnest(a.question_ids) with ordinality u(id, n) join private.thpt_answers k on k.question_id = u.id
        left join private.thpt_attempt_answers x on x.attempt_id = a.id and x.question_id = u.id
        where c.engine = 'reading' and a.submitted_at is not null and not a.is_preview
          and u.id in (select q.id from private.thpt_questions q where q.id = c.question or q.copied_from = c.question) and private.thpt_mark(u.id, a.started_at) = c.version
      union all
      select 'standard', a.id, a.student_id, a.resource_id, coalesce(a.submitted_at, a.updated_at), a.score, g.is_correct,
          i.answer_key is distinct from (select k.answer from private.questions q join private.answer_keys k on k.question_version_id = q.current_version_id and k.status <> 'missing' where q.id = v.question_id), i.position
        from private.question_versions v join private.attempt_items i on i.question_version_id = v.id join public.attempts a on a.id = i.attempt_id left join public.response_grades g on g.attempt_item_id = i.id
        where c.engine = 'standard' and v.question_id = case when c.engine = 'standard' then c.question::uuid end and a.status <> 'in_progress' and not a.is_preview and private.bank_mark(v.id, i.answer_key) = c.version)
    select jsonb_build_object('total', count(*), 'students', count(distinct h.student), 'key_changed', count(*) filter (where h.key_changed),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('engine', y.engine, 'attempt_id', y.id, 'position', y.position, 'name', (select p.full_name from public.profiles p where p.user_id = y.student),
          'title', (private.resource_info(y.resource_id)).title, 'submitted_at', y.submitted_at, 'score', y.score, 'correct', y.correct, 'key_changed', y.key_changed) order by y.submitted_at desc), '[]')
        from (select * from hits order by submitted_at desc limit 100) y)) from hits h);
end $$;

-- p_changes: status, severity, blocking, reply (học sinh xem), take (tôi phụ trách). p_note: ghi chú nội bộ, bắt buộc với quyết định chuyên môn.
create function public.admin_update_report_case(p_id uuid, p_mark timestamptz, p_changes jsonb, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := app.require_admin(); c private.error_cases; next_status text := p_changes ->> 'status'; words text := btrim(coalesce(p_note, '')); blocks boolean := (p_changes ->> 'blocking')::boolean; answer text := btrim(p_changes ->> 'reply');
begin
  select * into c from private.error_cases where id = p_id for update;
  if not found then perform app.fail(404, 'Không tìm thấy hồ sơ báo lỗi'); end if;
  if c.updated_at is distinct from p_mark then perform app.fail(409, 'Hồ sơ vừa có thay đổi, bạn tải lại trang'); end if;
  if next_status = c.status then next_status := null; end if;
  if next_status is not null then
    if next_status not in ('checking', 'need_info', 'fixed', 'rejected', 'reopened') or (c.status in ('fixed', 'rejected')) <> (next_status = 'reopened') then perform app.fail(400, 'Không chuyển được sang trạng thái này'); end if;
    if next_status <> 'checking' and words = '' then perform app.fail(400, 'Cần ghi lý do'); end if;
    if next_status = 'need_info' and coalesce(answer, '') = '' then perform app.fail(400, 'Cần viết cho học sinh biết phải bổ sung gì'); end if;
    if next_status = 'fixed' and private.case_in_use(c.id) then perform app.fail(409, 'Nội dung bị báo vẫn đang được dùng. Sửa, thay câu hoặc đóng đề trước rồi mới đóng hồ sơ'); end if;
  end if;
  if blocks is distinct from c.blocking and blocks is not null then
    if words = '' then perform app.fail(400, 'Cần ghi lý do'); end if;
    if blocks and coalesce(next_status, c.status) in ('fixed', 'rejected') then perform app.fail(400, 'Hồ sơ đã đóng, cần mở lại trước'); end if;
  end if;
  update private.error_cases set status = coalesce(next_status, status), severity = case when blocks then 'serious' else coalesce(p_changes ->> 'severity', severity) end,
      -- Đã sửa thì giữ dấu chặn: lỡ khôi phục bản lỗi thì đề vẫn không phát hành được.
      blocking = case when next_status = 'rejected' then false else coalesce(blocks, blocking) end, reply = coalesce(answer, reply),
      assignee = case when (p_changes ->> 'take')::boolean then me else coalesce(assignee, case when next_status is not null then me end) end,
      reopened = reopened + coalesce(next_status = 'reopened', false)::integer, updated_at = clock_timestamp(),
      closed_at = case when next_status in ('fixed', 'rejected') then now() when next_status is not null then null else closed_at end
    where id = c.id;
  insert into private.error_case_events (case_id, actor, changes, note) values (c.id, me, p_changes, words);
end $$;

create function public.admin_report_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return jsonb_build_object(
    'kinds', (select coalesce(jsonb_agg(to_jsonb(k) order by k.open desc, k.kind), '[]') from (
      select c.kind, count(*) as cases, count(*) filter (where c.status not in ('fixed', 'rejected')) as open, count(*) filter (where c.status = 'fixed') as fixed, count(*) filter (where c.status = 'rejected') as rejected,
        sum(c.reopened) as reopened, round((extract(epoch from avg(c.closed_at - c.created_at)) / 3600)::numeric, 1) as hours from private.error_cases c group by c.kind) k),
    'blocked', (select coalesce(jsonb_agg(distinct jsonb_build_object('id', p.resource, 'title', p.title, 'status', p.status)), '[]') from private.error_cases c cross join lateral private.case_places(c.id) p where c.blocking and p.same));
end $$;

-- Đề có lỗi đã xác nhận thì không phát hành được. Đề đang mở không tự đóng: người duyệt chọn đóng, sửa hay thay câu.
create or replace function private.exam_findings(target_exam uuid) returns table (question_code text, code text, message text, stage text, blocking boolean)
language sql stable set search_path = '' as $$
  with items as (
    select q.id, q.external_id as code, q.type, q.review_status, q.conversion_status, q.current_version_id, q.duplicate_cluster, i.question_version_id as version_id,
           v.sealed_at, v.stem, s.question_type, k.id as key_id, p.answer as draft, p.explanation, private.question_fingerprint(v.id) as fingerprint
    from private.exam_items i
    join private.questions q on q.id = i.question_id
    join private.question_versions v on v.id = i.question_version_id
    join public.exam_sections s on s.id = i.exam_section_id
    left join private.answer_keys k on k.question_version_id = v.id and k.status <> 'missing'
    left join lateral (select x.answer, x.explanation from private.answer_proposals x where x.question_version_id = v.id and x.status <> 'rejected' order by x.revision desc limit 1) p on true
    where i.exam_id = target_exam and i.included
  )
  select null, 'empty_section', 'Phần "' || s.title || '" chưa có câu hỏi', 'technical', true from public.exam_sections s
    where s.exam_id = target_exam and private.section_size(s.id) = 0
  union all select null, 'no_section', 'Đề chưa có phần nào', 'technical', true
    where not exists (select 1 from public.exam_sections where exam_id = target_exam)
  union all select null, 'no_scale', 'Phần "' || s.title || '" thiếu thang điểm cho câu đúng sai', 'technical', true from public.exam_sections s
    where s.exam_id = target_exam and s.question_type = 'true_false_group'
      and jsonb_array_length(coalesce(s.scoring -> 'true_false_scale', '[]')) = 0
  union all select null, 'blueprint', p.problem, 'technical', true from (select private.blueprint_problem(e.id) as problem from public.exams e where e.id = target_exam and e.mode = 'generated') p
    where p.problem is not null
  union all select i.code, 'not_text', 'Câu còn là ảnh chụp, chưa thành chữ', 'technical', true from items i where not private.has_text(i.stem)
  union all select i.code, 'broken_math', 'Công thức thiếu dấu đóng', 'technical', true from items i where private.broken_math(i.stem)
    or exists (select 1 from private.question_parts p where p.question_version_id = i.version_id and private.broken_math(p.content))
  union all select i.code, 'missing_media', 'Thiếu ảnh', 'technical', true from items i where exists (
    select 1 from private.question_media qm join private.media_assets m on m.id = qm.media_id
    where qm.question_version_id = i.version_id and m.verified_at is null)
  union all select i.code, 'no_answer', 'Chưa có đáp án', 'technical', true from items i where i.key_id is null and i.draft is null
  union all select i.code, 'bad_answer', 'Đáp án không khớp với các phần của câu hỏi', 'technical', true from items i
    where i.key_id is null and i.draft is not null and cardinality(private.answer_shape_problems(i.version_id, i.draft)) > 0
  union all select i.code, 'no_solution', 'Chưa có lời giải', 'technical', true from items i
    where coalesce(i.explanation, '') = '' and not exists (select 1 from private.solutions s where s.question_version_id = i.version_id)
  union all select i.code, 'duplicate', 'Trùng nội dung với ' || o.code || ' trong cùng đề', 'technical', true from items i join items o on o.fingerprint = i.fingerprint and o.code <> i.code
  union all select i.code, 'near_duplicate', 'Gần giống ' || o.code || ' trong cùng đề', 'technical', false from items i
    join items o on o.duplicate_cluster = i.duplicate_cluster and o.code <> i.code and o.fingerprint <> i.fingerprint
  union all select i.code, 'type_mismatch', 'Dạng câu không khớp với phần', 'technical', true from items i where question_type is not null and question_type <> type
  union all select i.code, 'type_unsupported', 'Dạng câu này chưa làm được trên website', 'technical', true from items i
    where type not in ('single_choice', 'true_false_group', 'short_answer')
  union all select i.code, 'open_issue', 'Còn cờ kiểm duyệt chưa xử lý', 'review', true from items i where exists (
    select 1 from private.review_issues r where r.question_id = i.id and r.resolved_at is null)
  union all select distinct i.code, 'reported_error', 'Lỗi đã được xác nhận từ báo lỗi, chưa sửa xong', 'review', true from items i join private.error_cases c on c.question = i.id::text
    where c.blocking and c.version = private.bank_mark(i.version_id)
  union all select i.code, 'not_approved', 'Nội dung chưa duyệt', case when review_status = 'needs_review' then 'review' else 'release' end, true from items i where review_status <> 'approved'
  union all select i.code, 'old_version', 'Đề đang dùng phiên bản cũ của câu', 'release', true from items i where current_version_id is distinct from version_id
  union all select i.code, 'not_sealed', 'Phiên bản câu chưa khóa', 'release', true from items i where sealed_at is null
  union all select i.code, 'answer_not_approved', 'Chưa có đáp án được duyệt', 'release', true from items i where key_id is null
  union all select null, 'note_pending', 'Chưa xác nhận các hằng số in ở đầu đề', 'release', true from private.exam_notes where exam_id = target_exam and confirmed_at is null
  union all select i.code, 'source_note_pending', 'Chưa xác nhận hằng số in ở đầu đề gốc của câu này', 'release', true from items i where private.source_note_pending(i.id, target_exam)
  union all select null, 'rights_pending', 'Chưa xác nhận quyền sử dụng tài liệu nguồn', 'release', true where exists (select 1 from items where private.rights_pending(items.id))
$$;

create or replace function private.thpt_findings(p_exam text) returns table (question_code text, code text, message text, stage text, blocking boolean)
language sql stable set search_path = '' as $$
  with items as (
    select q.id, q.number, q.content, q.options, private.thpt_shown(q) as shown, s.type, k.correct, k.explanation, k.review_status, e.subject,
      private.thpt_fingerprint(q) as fingerprint, private.thpt_root(q.id) as root
    from private.thpt_questions q join private.thpt_sections s on s.id = q.section_id join private.thpt_exams e on e.id = q.exam_id
    left join private.thpt_answers k on k.question_id = q.id where q.exam_id = p_exam
  )
  select null, 'wrong_count', format('Đề ghi %s câu nhưng có %s câu', e.question_count, (select count(*) from items)), 'technical', true
    from private.thpt_exams e where e.id = p_exam and (e.question_count <> (select count(*) from items) or not exists (select 1 from items))
  union all select null, 'wrong_number', 'Số thứ tự câu bị ngắt quãng', 'technical', true from private.thpt_exams e
    where e.id = p_exam and e.kind = 'exam' and (select count(*) from items) <> coalesce((select max(number) from items), 0)
  union all select null, 'no_credit', 'Chưa ghi nguồn hoặc tác giả của đề', 'technical', false from private.thpt_exams e where e.id = p_exam and e.credit = '' and e.source_files = '{}'
  union all select id, 'not_text', 'Câu còn là ảnh chụp, chưa thành chữ', 'technical', true from items where content is not null and content ->> 'format' is distinct from 'text'
  union all select id, 'broken_math', 'Công thức thiếu dấu đóng', 'technical', true from items where subject <> 'anh' and private.broken_math(shown)
  union all select id, 'missing_media', 'Thiếu ảnh', 'technical', true from items i where exists (
    select 1 from (select i.content -> 'img' as name union all select jsonb_path_query(i.shown, 'strict $.**.path ? (@.type() == "string")')) m
    where jsonb_typeof(m.name) = 'string' and not exists (select 1 from storage.objects o where o.bucket_id = 'thpt-media' and o.name = m.name #>> '{}'))
  union all select id, 'bad_options', 'Câu phải có đủ 4 phương án hoặc 4 ý', 'technical', true from items where type <> 'short_answer' and content ->> 'format' = 'text' and jsonb_array_length(options) <> 4
  union all select id, 'no_answer', 'Chưa có đáp án', 'technical', true from items where correct is null
  union all select id, 'bad_answer', 'Đáp án không đúng kiểu của câu', 'technical', true from items where correct is not null and
    (private.thpt_norm(case when type in ('true_false', 'short_answer') then type else 'single_choice' end, correct) is distinct from correct or type = 'true_false' and correct like '%-%')
  union all select id, 'no_solution', 'Chưa có lời giải', 'technical', true from items where coalesce(explanation, '[]') = '[]'
  union all select i.id, 'duplicate', 'Trùng nội dung với ' || o.id || ' trong cùng đề', 'technical', true from items i join items o on o.id <> i.id and (o.root = i.root or o.fingerprint = i.fingerprint)
  union all select distinct i.id, 'reported_error', 'Lỗi đã được xác nhận từ báo lỗi, chưa sửa xong', 'review', true from items i join private.error_cases c on c.question = i.root
    where c.blocking and c.version = private.thpt_mark(i.id)
  union all select id, 'answer_not_approved', 'Đáp án chưa được duyệt', 'release', true from items where correct is not null and review_status <> 'ok'
$$;

create or replace function private.exam_paused(target_exam uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.exam_findings(target_exam) f where f.blocking and f.code not in ('no_solution', 'duplicate', 'not_text', 'broken_math', 'reported_error'))
$$;

do $$ declare f text; begin
  foreach f in array array['private.bank_mark(uuid, jsonb)', 'private.thpt_mark(text, timestamptz)', 'private.case_places(uuid)', 'private.case_in_use(uuid)', 'private.report_payload(private.error_reports)'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['public.report_question(uuid, integer, text, uuid, text, text)', 'public.my_reports(uuid)', 'public.admin_reports(text, text, text, text, integer)', 'public.admin_report_case(uuid)',
      'public.admin_report_impact(uuid)', 'public.admin_update_report_case(uuid, timestamptz, jsonb, text)', 'public.admin_report_stats()'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
