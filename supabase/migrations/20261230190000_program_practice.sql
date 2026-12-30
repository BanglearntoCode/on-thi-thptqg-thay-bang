-- Chế độ luyện tập của kỳ thi riêng: làm từng phần, không đồng hồ nên dừng lúc nào cũng được, xem lời giải sau từng câu.
-- Câu đã xem lời giải thì khóa câu trả lời, nên số câu đúng của lượt luyện là số câu tự làm được.
-- Quay lại: chạy docs/upgrade/hoan-tac/20261230190000_program_practice.sql.

alter table public.attempts add column mode text not null default 'timed' check (mode in ('timed', 'practice')),
  add constraint attempts_practice_check check (mode = 'timed' or kind = 'exam' and origin = 'normal' and expires_at is null);
comment on column public.attempts.mode is 'practice: luyện một phần thi của kỳ thi riêng, xem được lời giải từng câu. Mọi bài khác là timed';
alter table private.attempt_items add column revealed_at timestamptz;

create function public.start_part_practice(p_exam text, p_client_id uuid, p_preview boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare created uuid;
begin
  perform app.require_user();
  if not exists (select 1 from public.exams e join public.subjects s on s.id = e.subject_id where e.code = p_exam and s.program_id is not null) then perform app.fail(404, 'Không tìm thấy phần thi này'); end if;
  created := public.start_attempt(p_exam, p_client_id, p_preview);
  -- Lượt đang dở được trả về nguyên như cũ; chỉ lượt vừa tạo trong lệnh này mới đổi sang luyện tập.
  update public.attempts a set mode = 'practice', expires_at = null where a.id = created and a.started_at = now() and not exists (select 1 from public.responses r where r.attempt_id = a.id);
  return created;
end $$;

/* Đáp án, lời giải và cách chấm của một câu đã được mở. Người gọi phải tự kiểm tra quyền. */
create function private.item_review(target_item uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('is_correct', g.is_correct, 'points', g.points, 'detail', g.detail, 'max_points', private.max_points(q.type, i.scoring), 'answer', i.answer_key, 'solution', s.content,
      'evidence', (select x.evidence from private.question_extras x where x.question_id = q.id),
      'media', private.media_payload(array(select m.id from private.media_assets m where m.external_id in (select private.media_ids(s.content)))))
    from private.attempt_items i join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id
    left join public.responses r on r.attempt_item_id = i.id
    left join lateral (select x.content from private.solutions x where x.question_version_id = v.id order by x.origin = 'teacher' desc limit 1) s on true
    cross join lateral private.grade_answer(q.type, i.answer_key, coalesce(r.answer, '{}'), i.scoring) g
    where i.id = target_item and i.answer_key is not null
$$;

-- Xem lời giải một câu: khóa câu trả lời đang có rồi mới trả đáp án. Bỏ trống vẫn xem được, tính là chưa làm.
create function public.check_item(p_attempt uuid, p_item uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.attempts; result jsonb;
begin
  select * into t from public.attempts a where a.id = p_attempt and a.student_id = app.require_user() for update;
  if not found then perform app.fail(404, 'Không tìm thấy lượt làm bài'); end if;
  if t.mode <> 'practice' then perform app.fail(403, 'Chỉ chế độ luyện tập mới xem được lời giải khi đang làm'); end if;
  if t.status <> 'in_progress' then perform app.fail(409, 'Lượt làm này đã nộp'); end if;
  update private.attempt_items i set revealed_at = coalesce(i.revealed_at, now()) where i.id = p_item and i.attempt_id = t.id;
  if not found then perform app.fail(400, 'Câu này không thuộc lượt làm bài'); end if;
  result := private.item_review(p_item);
  if result is null then perform app.fail(409, 'Câu này chưa có đáp án'); end if;
  return result;
end $$;

do $patch$
declare p record; body text; hits integer;
begin
  for p in select * from (values
    ('private.attempt_header(public.attempts)', $a$'origin', t.origin,$a$, $b$'origin', t.origin, 'mode', t.mode,$b$, 1),
    ('public.attempt_content(uuid)', $a$'revision', coalesce(r.revision, 0)) order by$a$, $b$'revision', coalesce(r.revision, 0))
        || case when i.revealed_at is null then '{}'::jsonb else jsonb_build_object('review', private.item_review(i.id)) end order by$b$, 1),
    -- Câu đã xem lời giải: trả lại câu trả lời đã khóa.
    ('public.save_response(uuid,uuid,jsonb,integer)', $a$if coalesce(saved.revision, 0) <> p_revision and saved.answer is distinct from cleaned then$a$,
      $b$if coalesce(saved.revision, 0) <> p_revision and saved.answer is distinct from cleaned or exists (select 1 from private.attempt_items i where i.id = p_item and i.revealed_at is not null) then$b$, 1),
    ('app.can_read_media(text)', $a$app.answers_open(t.id))$a$, $b$(app.answers_open(t.id) or i.revealed_at is not null))$b$, 2)
  ) x(target, old, new, times) loop
    body := pg_get_functiondef(p.target::regprocedure);
    hits := (length(body) - length(replace(body, p.old, ''))) / length(p.old);
    if hits <> p.times then raise exception 'Hàm % đã khác bản dự kiến', p.target; end if;
    execute replace(body, p.old, p.new);
  end loop;
end $patch$;

revoke all on function private.item_review(uuid), public.start_part_practice(text, uuid, boolean), public.check_item(uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_part_practice(text, uuid, boolean), public.check_item(uuid, uuid) to authenticated;
