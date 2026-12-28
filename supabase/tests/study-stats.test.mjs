/** Thống kê học tập: đối soát với số tính tay, học sinh và giáo viên cùng ra một số. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { imageTopic, textExam } from '../../tests/fixtures/image-exam.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, ONE, TWO, NEW, TEACHER, OTHER] = ['d1', 'a1', 'a2', 'a3', 'f1', 'f2'].map(user);
let db; let rows; let classId;

const call = (userId, name, args = {}) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1' }) : '']);
  await tx.exec(`set local role ${userId ? 'authenticated' : 'service_role'}`);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
});
const denied = (promise, code) => assert.rejects(promise, (error) => error.code === `PT${code}`);
const stats = (who, args = {}) => call(who, 'study_stats', { p_subject: 'toan', ...args });
/** Làm một đề rồi đặt giờ nộp, giờ bắt đầu trước đó 30 phút. */
async function take(who, exam, answers, at) {
  const { id } = await call(who, 'thpt_start_exam', { p_exam_id: exam, p_client_id: randomUUID() });
  for (const [number, choice] of Object.entries(answers)) await call(who, 'thpt_save_answer', { p_attempt_id: id, p_question_id: `${exam}-Q0${number}`, p_choice: choice });
  await call(who, 'thpt_submit', { p_attempt_id: id });
  await rows("update private.thpt_attempts set submitted_at = $2::timestamptz, started_at = $2::timestamptz - interval '30 minutes' where id = $1", [id, at]);
  return id;
}

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(`insert into auth.users select ('00000000-0000-0000-0000-0000000000' || s)::uuid from unnest(array['a1','a2','a3','d1','f1','f2']) s;
    insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin'), ('${TEACHER}', 'teacher'), ('${OTHER}', 'teacher');`);
  await importMath({ rpc: (name, args) => call(null, name, args), apply: true, log: () => {}, exams: [imageTopic('TOAN-CD01'), textExam('GIAT-03'), textExam('GIAT-04', { sort: 5004 })] });
  // Câu 1 của đề 04 là câu 1 của đề 03 dùng lại.
  await rows("update private.thpt_questions set copied_from = 'GIAT-03-Q01' where id = 'GIAT-04-Q01'");
  await rows("update private.thpt_exams set status = 'published'");
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update public.courses set status = 'active' where engine = 'reading'");
  for (const who of [ONE, TWO, NEW]) await rows("insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code in ('toan-de-thi-2026', 'toan-theo-chuyen-de-2026')", [who]);
  const [{ id: year }] = await rows("insert into public.academic_years (code, starts_on, ends_on) values ('2098-2099', '2098-09-01', '2099-08-31') returning id");
  [{ id: classId }] = await rows("insert into public.classes (academic_year_id, name) values ($1, 'Lớp giả') returning id", [year]);
  for (const who of [ONE, TWO, NEW]) await rows('insert into public.class_students (class_id, student_id) values ($1, $2)', [classId, who]);
  await rows("insert into public.class_teachers (class_id, teacher_id, subject_id) select $1, $2, id from public.subjects where code = 'toan'", [classId, TEACHER]);
  await rows("insert into public.class_teachers (class_id, teacher_id, subject_id) select $1, $2, id from public.subjects where code = 'vat-ly'", [classId, OTHER]);
});

describe('đối soát với số tính tay', () => {
  test('chưa làm bài: mọi số bằng 0, trung bình để trống', async () => {
    const result = await stats(NEW);
    assert.deepEqual(result.attempts.exam, { created: 0, submitted: 0, pending: 0, graded: 0, average: null });
    assert.deepEqual([result.answers.answered, result.answers.unique, result.skills, result.trend, result.advice], [0, 0, [], [], []]);
  });

  test('điểm 8, 6 và một bài chờ chấm: trung bình 7 trên hai lượt đã chấm; nộp lại không tăng lượt', async () => {
    const ids = [];
    for (const day of [1, 2, 3]) ids.push(await take(TWO, 'GIAT-03', { 1: 'A' }, `2026-11-0${day}T10:00:00+07:00`));
    // Thang tối đa của đề giả là 2,75 nên đặt điểm tương ứng 8/10 và 6/10.
    await rows('update private.thpt_attempts set score = 2.2 where id = $1', [ids[0]]);
    await rows('update private.thpt_attempts set score = 1.65 where id = $1', [ids[1]]);
    await rows('update private.thpt_attempts set score = null, pending_count = 1 where id = $1', [ids[2]]);
    await call(TWO, 'thpt_submit', { p_attempt_id: ids[0] });
    assert.deepEqual((await stats(TWO)).attempts.exam, { created: 3, submitted: 3, pending: 1, graded: 2, average: 7 });
    assert.deepEqual((await stats(TWO)).trend.map((item) => [item.day, Number(item.average)]), [['2026-11-01', 8], ['2026-11-02', 6]]);
  });

  test('một câu ở hai đề, sai rồi đúng: hai lần trả lời, một câu, lần đầu 0, gần nhất đúng', async () => {
    await take(ONE, 'GIAT-03', { 1: 'B' }, '2026-12-01T16:59:00Z'); // 23:59 ngày 01 ở Việt Nam
    await take(ONE, 'GIAT-04', { 1: 'A' }, '2026-12-01T17:01:00Z'); // 00:01 ngày 02
    const { answers } = await stats(ONE);
    assert.deepEqual([answers.answered, answers.unique, answers.first.answered, answers.first.correct, answers.again.answered, answers.again.correct, answers.latest_correct, answers.blank], [2, 1, 1, 0, 1, 1, 1, 10]);
    const second = await stats(ONE, { p_from: '2026-12-02', p_to: '2026-12-02' });
    assert.deepEqual([second.attempts.exam.submitted, second.answers.answered, second.answers.first.answered, second.answers.again.correct], [1, 1, 0, 1], 'giao ngày và lần đầu tính trên cả lịch sử');
    assert.equal((await stats(ONE, { p_to: '2026-12-01' })).attempts.exam.submitted, 1);
  });

  test('đúng một phần: có điểm nhưng không tính là câu đúng', async () => {
    const before_ = (await stats(ONE)).answers;
    await take(ONE, 'GIAT-03', { 4: 'TFFF' }, '2026-12-03T10:00:00+07:00');
    const after = await stats(ONE);
    assert.deepEqual([after.answers.answered - before_.answered, after.answers.correct - before_.correct], [1, 0]);
    assert.equal(Number(after.answers.points) - Number(before_.points), 0.5);
    assert.deepEqual(after.formats.map((item) => [item.format, item.answered]), [['true_false_group', 1], ['single_choice', 2]]);
  });

  test('chuyên đề chỉ có bài dở thì chưa hoàn thành; nộp rồi mới tính', async () => {
    const { id } = await call(ONE, 'thpt_start_set', { p_set_key: 'TOAN-CD01-S1#1', p_client_id: randomUUID() });
    assert.deepEqual((await stats(ONE)).topics.map((item) => item.state), ['doing']);
    assert.deepEqual((await stats(ONE)).attempts.topic, { created: 1, submitted: 0, pending: 0, graded: 0, average: null });
    await call(ONE, 'thpt_save_answer', { p_attempt_id: id, p_question_id: 'TOAN-CD01-Q001', p_choice: 'A' });
    await call(ONE, 'thpt_submit', { p_attempt_id: id });
    assert.deepEqual((await stats(ONE)).topics.map((item) => item.state), ['done']);
    const filtered = await stats(ONE, { p_topic: 'reading:topic:TOAN-CD01' });
    assert.deepEqual([filtered.attempts.exam.created, filtered.attempts.topic.graded, filtered.answers.answered], [0, 1, 1]);
  });

  test('gợi ý ôn: đủ 10 lần trả lời, dưới 70%, kèm quyền; chỉ xem thì không tạo lượt', async () => {
    assert.equal((await stats(ONE)).advice.length, 0, 'ít dữ liệu thì không gợi ý');
    const { id } = await call(ONE, 'thpt_start_set', { p_set_key: 'TOAN-CD01-S1#1', p_client_id: randomUUID() });
    for (let n = 1; n <= 10; n += 1) await call(ONE, 'thpt_save_answer', { p_attempt_id: id, p_question_id: `TOAN-CD01-Q0${String(n).padStart(2, '0')}`, p_choice: n <= 3 ? 'A' : 'B' });
    await call(ONE, 'thpt_submit', { p_attempt_id: id });
    const [{ n: count }] = await rows('select count(*)::int as n from private.thpt_attempts');
    const [advice] = (await stats(ONE)).advice;
    assert.deepEqual([advice.topic, advice.answered, advice.correct, advice.recent, advice.access.access_reason], ['reading:topic:TOAN-CD01', 11, 4, 10, 'ok']);
    assert.equal((await rows('select count(*)::int as n from private.thpt_attempts'))[0].n, count);
  });

  test('lượt bị loại vì trùng và lượt làm thử không được tính', async () => {
    const before_ = (await stats(TWO)).attempts.exam.created;
    const { id } = await call(TWO, 'thpt_start_exam', { p_exam_id: 'GIAT-04', p_client_id: randomUUID() });
    assert.equal((await stats(TWO)).attempts.exam.created, before_ + 1);
    await rows("insert into private.attempt_corrections (attempt_id, user_id, resource_id, reason, created_by) values ($1, $2, 'reading:exam:GIAT-04', 'trùng', $3)", [id, TWO, ADMIN]);
    assert.equal((await stats(TWO)).attempts.exam.created, before_);
  });

  test('đề đã cất: thống kê và lịch sử còn nguyên', async () => {
    const before_ = await stats(ONE);
    await rows("update private.thpt_exams set status = 'archived' where id = 'GIAT-04'");
    assert.deepEqual((await stats(ONE)).answers, before_.answers);
    const history = await call(ONE, 'study_history', { p_subject: 'toan' });
    assert.ok(history.items.some((item) => item.resource_id === 'reading:exam:GIAT-04'));
    assert.equal(history.total, 5);
    assert.equal((await call(ONE, 'study_history', { p_offset: 4 })).items.length, 1);
  });
});

describe('quyền', () => {
  test('giáo viên đúng lớp, đúng môn thấy cùng số với học sinh; người khác bị từ chối', async () => {
    const range = { p_from: '2026-12-01', p_to: '2026-12-02' };
    const report = await call(TEACHER, 'class_stats', { p_class: classId, p_subject: 'toan', ...range });
    assert.equal(report.students.length, 3);
    for (const student of report.students) {
      const { advice, ...own } = await stats(student.id, range);
      assert.deepEqual(student.stats, own);
    }
    for (const who of [ONE, OTHER]) await denied(call(who, 'class_stats', { p_class: classId, p_subject: 'toan' }), 403);
    await denied(call(TEACHER, 'class_stats', { p_class: classId, p_subject: 'vat-ly' }), 403);
    assert.equal((await call(ADMIN, 'class_stats', { p_class: classId, p_subject: 'toan' })).students.length, 3);
  });
  test('học sinh chỉ thấy số của mình', async () => {
    const text = JSON.stringify([await stats(ONE), await call(ONE, 'study_history', {})]);
    assert.ok(!text.includes(TWO));
  });
});
