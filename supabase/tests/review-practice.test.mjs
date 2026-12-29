/** Luyện câu sai không trừ lượt và phần "Cần xem lại" của trang kết quả, ở cả hai kho câu. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { imageTopic, textExam } from '../../tests/fixtures/image-exam.mjs';
import { writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { createDatabase } from './database.mjs';

const OTHER = '00000000-0000-0000-0000-0000000000a2'; const TEACHER = '00000000-0000-0000-0000-0000000000e7';
const TOPIC = 'reading:topic:TOAN-CD01'; const EXAM = 'VL26-01';
let rows; let rpc; let db;
const denied = (promise, code) => assert.rejects(promise, (error) => error.code === `PT${code}` || error.code === String(code));
const review = (id, who = STUDENT) => rpc(who, 'result_review', { p_attempt: id });
const fix = (id, who = STUDENT, client = randomUUID()) => rpc(who, 'start_result_practice', { p_attempt: id, p_client_id: client });
const used = async (resource) => (await rows('select private.attempts_used($1, $2) as n', [STUDENT, resource]))[0].n;

async function math(name, args, answers) {
  const { id } = await rpc(STUDENT, name, { ...args, p_client_id: randomUUID() });
  for (const [question, choice] of Object.entries(answers)) await rpc(STUDENT, 'thpt_save_answer', { p_attempt_id: id, p_question_id: question, p_choice: choice });
  await rpc(STUDENT, 'thpt_submit', { p_attempt_id: id });
  return id;
}
async function bank(answer) {
  const id = await rpc(STUDENT, 'start_attempt', { p_exam: EXAM, p_client_id: randomUUID() });
  if (answer) {
    const item = (await rpc(STUDENT, 'attempt_content', { p_attempt: id })).items.find((entry) => entry.type === 'single_choice');
    await rpc(STUDENT, 'save_response', { p_attempt: id, p_item: item.id, p_answer: { option: answer }, p_revision: 0 });
  }
  await rpc(STUDENT, 'submit_attempt', { p_attempt: id });
  return id;
}

before(async () => {
  ({ db } = await createDatabase());
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows('update private.exam_notes set confirmed_at = now()');
  await rows("select private.batch_approve_standard('thu', 'Thử', $1, '{}')", [[EXAM]]);
  await rows("select private.batch_open_standard('thu', 'Thử', $1)", [[EXAM]]);
  const service = (name, args = {}) => db.transaction(async (tx) => {
    const keys = Object.keys(args);
    await tx.query("select set_config('request.jwt.claims', '', true)");
    await tx.exec('set local role service_role');
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].value;
  });
  await importMath({ rpc: service, apply: true, log: () => {}, exams: [imageTopic('TOAN-CD01'), textExam('GIAT-03'), textExam('GIAT-04', { sort: 5004 })] });
  await rows("update private.thpt_exams set status = 'published'");
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update public.courses set status = 'active' where engine = 'reading' or code = 'vat-ly-2026'");
  await rows('insert into auth.users (id) values ($1), ($2) on conflict do nothing', [OTHER, TEACHER]);
  await rows("insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code in ('toan-de-thi-2026', 'toan-theo-chuyen-de-2026', 'vat-ly-2026') on conflict do nothing", [STUDENT]);
});

describe('hết 15 lượt', () => {
  test('Toán: vẫn luyện từ sổ được, số lượt không đổi; bài thường thứ 16 bị chặn; tối đa 20 bộ mỗi ngày', async () => {
    await math('thpt_start_set', { p_set_key: 'TOAN-CD01-S1#1' }, { 'TOAN-CD01-Q001': 'B' });
    await rows(`insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question, scoring, resource_id, submitted_at, correct_count, score, pending_count, set_key)
      select $1, gen_random_uuid(), 'practice', array['TOAN-CD01-Q001'], '{}', 1, '{}', $2, now(), 0, 0, 0, 'TOAN-CD01-S1#1' from generate_series(1, 15 - private.attempts_used($1, $2))`, [STUDENT, TOPIC]);
    assert.equal(await used(TOPIC), 15);
    await denied(rpc(STUDENT, 'thpt_start_set', { p_set_key: 'TOAN-CD01-S1#1', p_client_id: randomUUID() }), 409);
    const start = () => rpc(STUDENT, 'start_notebook_practice', { p_subject: 'toan', p_topic: TOPIC, p_count: 5, p_client_id: randomUUID() });
    const made = await start();
    assert.equal((await start()).id, made.id, 'bộ đang dở được mở lại');
    assert.equal(await used(TOPIC), 15);
    await rpc(STUDENT, 'thpt_submit', { p_attempt_id: made.id });
    await rows(`insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question, scoring, resource_id, origin, submitted_at, started_at)
      select $1, gen_random_uuid(), 'practice', array['TOAN-CD01-Q001'], '{}', 1, '{}', $2, 'notebook', now(), now() from generate_series(1, 19)`, [STUDENT, TOPIC]);
    await denied(start(), 409);
    await rows("update private.thpt_attempts set started_at = started_at - interval '2 days' where origin = 'notebook'");
    assert.ok((await start()).id, 'hôm sau luyện tiếp được');
  });

  test('Vật lý: vẫn sửa câu sai được, số lượt không đổi; đề lần thứ 16 bị chặn', async () => {
    const id = await bank('A');
    const resource = (await rows('select resource_id from public.attempts where id = $1', [id]))[0].resource_id;
    await rows(`insert into public.attempts (student_id, subject_id, kind, client_id, exam_id, exam_version, title, status, submitted_at, score, max_score, started_at)
      select a.student_id, a.subject_id, a.kind, gen_random_uuid(), a.exam_id, a.exam_version, a.title, a.status, now(), 0, 10, now() from public.attempts a, generate_series(1, 14) where a.id = $1`, [id]);
    assert.equal(await used(resource), 15);
    await denied(rpc(STUDENT, 'start_attempt', { p_exam: EXAM, p_client_id: randomUUID() }), 409);
    const seen = await review(id);
    assert.ok(seen.fix > 0);
    const made = await fix(id);
    assert.equal(made.engine, 'standard');
    assert.equal((await fix(id)).id, made.id, 'hai lần bấm ra cùng một bộ');
    const paper = await rpc(STUDENT, 'attempt_content', { p_attempt: made.id });
    assert.equal(paper.items.length, seen.fix);
    assert.doesNotMatch(JSON.stringify(paper), /"solution"|"is_correct"/);
    assert.ok(paper.items.every((item) => Object.keys(item.answer ?? {}).length === 0), 'answer là câu trả lời của học sinh, chưa có gì');
    assert.equal(await used(resource), 15);
    assert.equal((await rpc(STUDENT, 'study_access', { p_resources: [resource] }).then(JSON.stringify)).includes(made.id), false, 'bộ sửa không hiện thành bài đang dở của đề');
  });

  test('trình duyệt không tự đặt được nguồn notebook', async () => {
    const as = (sql) => db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: STUDENT, aal: 'aal1' })]);
      await tx.exec('set local role authenticated');
      await tx.query(sql);
    });
    await assert.rejects(as(`insert into public.attempts (student_id, subject_id, kind, client_id, origin) select '${STUDENT}', id, 'practice', gen_random_uuid(), 'notebook' from public.subjects limit 1`), /permission denied|row-level security/);
    await assert.rejects(as("update public.attempts set origin = 'notebook'"), /permission denied/);
    await assert.rejects(as('select * from private.thpt_attempts'), /permission denied/);
  });
});

describe('phần cần xem lại', () => {
  test('Toán: trả đúng câu của bài, sửa đúng hết thì gợi ý đề tiếp theo', async () => {
    await rows("update private.thpt_attempts set started_at = started_at - interval '2 days'");
    const id = await math('thpt_start_exam', { p_exam_id: 'GIAT-03' }, { 'GIAT-03-Q01': 'B' });
    const seen = await review(id);
    const total = (await rows('select cardinality(question_ids) as n from private.thpt_attempts where id = $1', [id]))[0].n;
    assert.deepEqual([seen.open, seen.items.length, seen.fix], [true, total, total]);
    assert.ok(seen.items.every((item) => item.skill && Number(item.max_points) > 0));
    assert.doesNotMatch(JSON.stringify(seen), /GIAT-03-Q/, 'không trả mã câu');
    assert.ok(Number.isInteger(seen.seconds) && seen.seconds_limit > 0 && seen.timed_out === false && Array.isArray(seen.history), 'đủ số liệu cho nhận xét');
    const made = await fix(id);
    const keys = (await rows('select answer_key from private.thpt_attempts where id = $1', [made.id]))[0].answer_key;
    for (const [question, choice] of Object.entries(keys)) await rpc(STUDENT, 'thpt_save_answer', { p_attempt_id: made.id, p_question_id: question, p_choice: choice });
    assert.equal((await rpc(STUDENT, 'thpt_submit', { p_attempt_id: made.id })) !== undefined, true);
    const after = await review(id);
    assert.equal(after.fix, 0);
    assert.equal(after.next.resource_id, 'reading:exam:GIAT-04');
    await denied(fix(id), 409);
    assert.equal((await review(made.id)).fix, 0, 'bộ sửa cũng có trang kết quả');
    const { attempts } = await rpc(STUDENT, 'study_stats', { p_subject: 'toan' });
    assert.equal(attempts.exam.submitted, 1, 'bộ sửa không tính là một đề');
  });

  test('nhận xét: ba bài trước cùng môn, cùng loại, mới nhất trước, ở cả hai kho câu; hết giờ thì có cờ', async () => {
    const [last] = await rows("select id, resource_id from public.attempts where origin = 'normal' and kind = 'exam' and status <> 'in_progress' limit 1");
    await rows('delete from public.attempts where id <> $1 and resource_id = $2', [last.id, last.resource_id]);
    const copy = async (days, score, status = 'submitted') => (await rows(`insert into public.attempts (student_id, subject_id, kind, client_id, exam_id, exam_version, title, status, submitted_at, score, max_score, started_at, expires_at)
      select student_id, subject_id, kind, gen_random_uuid(), exam_id, exam_version, title, $4, now() - make_interval(days => $2), $3, 10, now() - make_interval(days => $2) - interval '10 minutes', now() - make_interval(days => $2) from public.attempts where id = $1 returning id`, [last.id, days, score, status]))[0].id;
    await rows("update public.attempts set submitted_at = now() - interval '9 days' where id = $1", [last.id]);
    for (const [days, score] of [[4, 1], [3, 2], [2, 4], [1, 7]]) await copy(days, score);
    const id = await bank('A');
    await db.exec('alter table public.attempts disable trigger user');
    await rows("update public.attempts set status = 'expired' where id = $1", [id]);
    await db.exec('alter table public.attempts enable trigger user');
    const physics = await review(id);
    assert.deepEqual(physics.history.map(Number), [70, 40, 20]);
    assert.ok(physics.seconds >= 0 && physics.seconds_limit > physics.seconds && physics.timed_out);
    const [math1] = await rows("select id from private.thpt_attempts where exam_id = 'GIAT-03' and origin = 'normal'");
    const before = (await review(math1.id)).history.length;
    const later = await math('thpt_start_exam', { p_exam_id: 'GIAT-04' }, { 'GIAT-04-Q01': 'B' });
    assert.equal((await review(later)).history.length, before + 1);
  });

  test('bài bỏ trống hoặc đáp án chưa mở: không lộ câu nào và không tạo được bộ sửa', async () => {
    await rows("delete from public.responses where attempt_id in (select id from public.attempts where status <> 'in_progress' and origin = 'normal')");
    const [{ id }] = await rows("select id from public.attempts where origin = 'normal' and status <> 'in_progress' limit 1");
    assert.deepEqual(await review(id), { open: false, items: [] });
    await denied(fix(id), 403);
    const [{ id: waiting }] = await rows("update private.thpt_attempts set pending_count = 1 where exam_id = 'GIAT-03' returning id");
    assert.deepEqual(await review(waiting), { open: false, items: [] });
    await rows('update private.thpt_attempts set pending_count = 0 where id = $1', [waiting]);
  });

  test('người khác không xem được; giáo viên của lớp xem được nhưng không tạo được bộ sửa; hết quyền thì nút chính là nhập mã', async () => {
    const [{ id }] = await rows("select id from private.thpt_attempts where exam_id = 'GIAT-03'");
    await denied(review(id, OTHER), 404);
    await denied(fix(id, OTHER), 404);
    await rows("insert into public.user_roles (user_id, role) values ($1, 'teacher')", [TEACHER]);
    await rows("insert into public.academic_years (code, starts_on, ends_on) values ('2098-2099', '2098-09-01', '2099-08-31') on conflict do nothing");
    const [{ id: klass }] = await rows("insert into public.classes (academic_year_id, name) select id, 'Lớp giả' from public.academic_years where code = '2098-2099' returning id");
    await rows('insert into public.class_students (class_id, student_id) values ($1, $2)', [klass, STUDENT]);
    await rows("insert into public.class_teachers (class_id, teacher_id, subject_id) select $1, $2, id from public.subjects where code = 'toan'", [klass, TEACHER]);
    const seen = await review(id, TEACHER);
    assert.deepEqual([seen.open, seen.fix, seen.next], [true, 0, null]);
    assert.ok(seen.items.length > 0);
    await denied(fix(id, TEACHER), 404);
    const board = await rpc(TEACHER, 'class_board', { p_class: klass, p_subject: 'toan' });
    assert.ok(!JSON.stringify(board).includes(':review:'), 'bộ sửa không thành một cột trong bảng điểm lớp');
    await rows('delete from public.access_rules where student_id = $1', [STUDENT]);
    assert.deepEqual((await review(id)).next, { locked: true });
    await denied(fix(id), 403);
  });
});
