-- Duyệt đáp án và mở đề theo từng đợt, theo quyết định của chủ dự án (Q80).
-- Mỗi đợt lưu lý do và trạng thái trước khi đổi, để biết câu nào được duyệt cả loạt và để hoàn tác.
-- Không ghi tên người duyệt cho từng câu: reviewed_by để trống, vì không có ai đọc lại từng câu.

create table private.approval_batches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  note text not null check (btrim(note) <> ''),
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
comment on table private.approval_batches is 'Đợt duyệt cả loạt theo quyết định của chủ dự án, không phải duyệt từng câu';
create table private.approval_batch_items (
  batch_id uuid not null references private.approval_batches (id) on delete cascade,
  kind text not null check (kind in ('reading_answer', 'reading_exam', 'question', 'issue', 'exam', 'lesson')),
  target text not null,
  before jsonb not null,
  primary key (batch_id, kind, target)
);
comment on column private.approval_batch_items.before is 'Trạng thái trước đợt duyệt, dùng khi hoàn tác. Không chứa đáp án';
create index on private.approval_batch_items (kind, target);
alter table private.approval_batches enable row level security;
alter table private.approval_batch_items enable row level security;

-- Hằng số đầu đề có thể được xác nhận theo đợt, khi đó không có tên người xác nhận.
alter table private.exam_notes drop constraint exam_notes_check;

create function private.approval_batch(p_code text, p_note text) returns uuid
language plpgsql set search_path = '' as $$
declare b private.approval_batches;
begin
  insert into private.approval_batches (code, note) values (p_code, p_note) on conflict (code) do nothing;
  select * into strict b from private.approval_batches where code = p_code;
  if b.undone_at is not null then perform app.fail(409, 'Đợt này đã hoàn tác, hãy dùng mã đợt mới'); end if;
  return b.id;
end $$;

-- Bộ đề thpt_*: Toán, Tiếng Anh. Chỉ duyệt câu có đáp án. Đề còn lỗi kỹ thuật thì giữ nguyên và báo lý do.
create function private.batch_open_reading(p_code text, p_note text, p_exams text[]) returns jsonb
language plpgsql set search_path = '' as $$
declare batch uuid := private.approval_batch(p_code, p_note); ids text[]; e record; problem text; opened text[] := '{}'; kept jsonb := '{}'; regraded integer;
begin
  insert into private.approval_batch_items (batch_id, kind, target, before)
    select batch, 'reading_answer', k.question_id, jsonb_build_object('review_status', k.review_status, 'reviewed_by', k.reviewed_by, 'reviewed_at', k.reviewed_at)
    from private.thpt_answers k join private.thpt_questions q on q.id = k.question_id
    where q.exam_id = any (p_exams) and k.correct is not null and k.review_status <> 'ok' on conflict do nothing;
  with done as (update private.thpt_answers k set review_status = 'ok', reviewed_by = null, reviewed_at = now()
    from private.thpt_questions q where q.id = k.question_id and q.exam_id = any (p_exams) and k.correct is not null and k.review_status <> 'ok' returning k.question_id)
  select coalesce(array_agg(question_id), '{}') into ids from done;
  regraded := private.thpt_regrade(ids);
  for e in select x.id, x.status from private.thpt_exams x where x.id = any (p_exams) and x.status = 'draft' order by x.sort, x.id for update loop
    select coalesce(f.question_code || ': ', '') || f.message into problem from private.thpt_findings(e.id) f where f.blocking order by f.question_code nulls first limit 1;
    if found then kept := kept || jsonb_build_object(e.id, problem); continue; end if;
    insert into private.approval_batch_items values (batch, 'reading_exam', e.id, jsonb_build_object('status', e.status)) on conflict do nothing;
    update private.thpt_exams set status = 'published', updated_at = now() where id = e.id;
    opened := opened || e.id;
  end loop;
  return jsonb_build_object('approved', cardinality(ids), 'regraded', regraded, 'opened', to_jsonb(opened), 'kept', kept);
end $$;

-- Ngân hàng chung: duyệt câu của các đề đang nháp. Câu bị chặn hoặc còn cờ chỉ được duyệt khi có tên trong p_cleared.
create function private.batch_approve_standard(p_code text, p_note text, p_exams text[], p_cleared text[] default '{}') returns jsonb
language plpgsql set search_path = '' as $$
declare batch uuid := private.approval_batch(p_code, p_note); r record; blocks jsonb; total integer := 0; skipped text[] := '{}';
begin
  for r in select q.id, q.external_id, q.review_status, q.current_version_id, p.id as proposal, p.answer, p.explanation,
        exists (select 1 from private.answer_keys k where k.question_version_id = q.current_version_id and k.status <> 'missing') as has_key,
        exists (select 1 from private.review_issues i where i.question_id = q.id and i.resolved_at is null) as flagged
      from private.questions q
      left join lateral (select * from private.answer_proposals x where x.question_version_id = q.current_version_id and x.status <> 'rejected' order by x.revision desc limit 1) p on true
      where exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id and i.included and e.code = any (p_exams))
      order by q.external_id for update of q loop
    continue when r.review_status = 'approved' and r.has_key;
    if (r.proposal is null and not r.has_key) or ((r.flagged or r.review_status = 'needs_review') and not r.external_id = any (p_cleared)) then
      skipped := skipped || r.external_id; continue;
    end if;
    insert into private.approval_batch_items values (batch, 'question', r.external_id, jsonb_build_object('review_status', r.review_status, 'has_key', r.has_key)) on conflict do nothing;
    insert into private.approval_batch_items select batch, 'issue', i.id::text, '{}' from private.review_issues i where i.question_id = r.id and i.resolved_at is null on conflict do nothing;
    update private.review_issues set resolved_at = now(), resolution_note = 'Duyệt theo đợt ' || p_code where question_id = r.id and resolved_at is null;
    if not r.has_key then
      update private.answer_proposals set status = 'approved', reviewed_by = null, reviewed_at = now() where id = r.proposal;
      insert into private.answer_keys (question_version_id, status, answer, confirmed_by) values (r.current_version_id, 'teacher_confirmed', r.answer, 'dot:' || p_code)
        on conflict (question_version_id) do update set status = excluded.status, answer = excluded.answer, confirmed_by = excluded.confirmed_by;
      blocks := private.text_blocks(r.explanation);
      if blocks is not null then
        insert into private.solutions (question_version_id, origin, content) values (r.current_version_id, 'teacher', blocks)
          on conflict (question_version_id, origin) do update set content = excluded.content;
      end if;
    end if;
    update private.questions set review_status = 'approved' where id = r.id and review_status <> 'approved';
    perform private.refresh_exam_versions(r.id);
    total := total + 1;
  end loop;
  update private.exam_notes n set confirmed_at = now() from public.exams e where e.id = n.exam_id and e.code = any (p_exams) and n.confirmed_at is null;
  return jsonb_build_object('approved', total, 'skipped', to_jsonb(skipped));
end $$;

-- Mở đề và bài lý thuyết của ngân hàng chung. Vẫn phải qua mọi điều kiện mở đề, gồm cả xác nhận quyền dùng tài liệu.
create function private.batch_open_standard(p_code text, p_note text, p_exams text[], p_lessons text[] default '{}') returns jsonb
language plpgsql set search_path = '' as $$
declare batch uuid := private.approval_batch(p_code, p_note); e record; problem text; opened text[] := '{}'; kept jsonb := '{}'; lessons integer;
begin
  for e in select x.id, x.code, x.status, x.mode from public.exams x where x.code = any (p_exams) and x.status = 'draft' order by x.position, x.code for update loop
    problem := null;
    select coalesce(p.question_code || ': ', '') || p.problem into problem from private.exam_problems(e.id) p limit 1;
    if problem is not null then kept := kept || jsonb_build_object(e.code, problem); continue; end if;
    insert into private.approval_batch_items values (batch, 'exam', e.code, jsonb_build_object('status', e.status)) on conflict do nothing;
    update public.exams set status = 'published', settings_confirmed_at = now() where id = e.id;
    opened := opened || e.code;
  end loop;
  with ready as (select l.id, l.code, l.status from public.lessons l where l.code = any (p_lessons) and l.status = 'draft'
      and exists (select 1 from private.lesson_contents c where c.lesson_id = l.id)
      and not exists (select 1 from private.lesson_media lm join private.media_assets m on m.id = lm.media_id where lm.lesson_id = l.id and m.verified_at is null)),
    saved as (insert into private.approval_batch_items select batch, 'lesson', code, jsonb_build_object('status', status) from ready on conflict do nothing),
    changed as (update public.lessons l set status = 'published' from ready where ready.id = l.id returning l.id)
  select count(*) into lessons from changed;
  return jsonb_build_object('opened', to_jsonb(opened), 'kept', kept, 'lessons', lessons);
end $$;

-- Hoàn tác một đợt. Bài đã làm giữ nguyên. Đề đã có người làm thì cất đi thay vì về nháp.
create function private.undo_batch(p_code text) returns jsonb
language plpgsql set search_path = '' as $$
declare b private.approval_batches; result jsonb;
begin
  select * into b from private.approval_batches where code = p_code and undone_at is null for update;
  if not found then perform app.fail(404, 'Không có đợt này hoặc đã hoàn tác'); end if;
  update private.thpt_exams e set status = i.before ->> 'status', updated_at = now() from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'reading_exam' and i.target = e.id and e.status = 'published';
  update private.thpt_answers k set review_status = i.before ->> 'review_status', reviewed_by = (i.before ->> 'reviewed_by')::uuid, reviewed_at = (i.before ->> 'reviewed_at')::timestamptz
    from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'reading_answer' and i.target = k.question_id and k.reviewed_by is null;
  update public.exams e set status = case when exists (select 1 from public.attempts a where a.exam_id = e.id and not a.is_preview) then 'archived' else i.before ->> 'status' end
    from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'exam' and i.target = e.code and e.status = 'published';
  update public.lessons l set status = i.before ->> 'status' from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'lesson' and i.target = l.code and l.status = 'published';
  update private.questions q set review_status = i.before ->> 'review_status' from private.approval_batch_items i
    where i.batch_id = b.id and i.kind = 'question' and i.target = q.external_id and q.review_status = 'approved';
  update private.review_issues r set resolved_at = null, resolution_note = null from private.approval_batch_items i where i.batch_id = b.id and i.kind = 'issue' and i.target = r.id::text;
  update private.approval_batches set undone_at = now() where id = b.id;
  select jsonb_object_agg(kind, n) into result from (select kind, count(*) as n from private.approval_batch_items where batch_id = b.id group by kind) x;
  return coalesce(result, '{}');
end $$;

revoke all on private.approval_batches, private.approval_batch_items from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
