/** Kho câu công khai và đếm lượt đầu vào, trên cả hai kho câu. */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { textExam } from '../../tests/fixtures/image-exam.mjs';
import { id, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { createReadingBackend } from '../../tests/ui/reading-backend.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';

let db; let rows; let rpc;
const as = (role, sql, values = []) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', '', true)");
  await tx.exec(`set local role ${role}`);
  return (await tx.query(sql, values)).rows;
});
const denied = (promise, code, message) => assert.rejects(promise, (error) => (error.code === `PT${code}` || error.code === String(code)) && (!message || message.test(error.message)));
const pool = async (subject) => (await rows('select question from private.public_questions((select id from public.subjects where code = $1)) order by question', [subject])).map((row) => row.question);
const admin = (name, args) => rpc(ADMIN, name, args);
const problemsOf = async (subject) => (await admin('admin_free_exams', {})).find((item) => item.subject === subject).trial.problems;
/** Mỗi kho: môn, bộ đầu vào, câu của đề khác để thêm tay, câu có hình không nhận. */
const BANKS = [
  { subject: 'toan', engine: 'reading', trial: ['GIAT-03-Q01', 'GIAT-03-Q02'], free: 'reading:exam:GIAT-03', extra: 'GIAT-04-Q01' },
  { subject: 'vat-ly', engine: 'standard', trial: [id(1, 1), id(1, 2)], free: null, extra: id(1, 4) },
];

before(async () => {
  const reading = await createReadingBackend([], { mathExams: [textExam('GIAT-03'), textExam('GIAT-04', { sort: 5004 })] });
  db = reading.db;
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows('update private.exam_notes set confirmed_at = now()');
  for (const step of ['approve', 'open']) await rows(`select private.batch_${step}_standard('thu', 'Dữ liệu giả', $1)`, [['VL26-01']]);
  await rows("update public.courses set status = 'active' where engine = 'reading' or code = 'vat-ly-2026'");
  for (const { subject, engine, trial } of BANKS) await rows('insert into private.trial_sets (subject_id, engine, questions) select id, $2, $3 from public.subjects where code = $1', [subject, engine, trial]);
});

for (const { subject, engine, trial, free, extra } of BANKS) {
  test(`${subject}: mặc định gồm câu đầu vào và đề miễn phí; quản trị thêm, gỡ được`, async () => {
    assert.deepEqual(await rows("select p.* from private.trial_problems((select id from public.subjects where code = $1), $2, $3) p", [subject, engine, trial]), []);
    assert.deepEqual(await pool(subject), [...trial].sort());
    if (free) {
      await rows('insert into private.free_exams (subject_id, resource_id) select id, $2 from public.subjects where code = $1', [subject, free]);
      const all = await pool(subject);
      assert.ok(all.length > trial.length && all.every((code) => code.startsWith('GIAT-03')));
    }
    assert.ok(!(await pool(subject)).includes(extra));
    await admin('admin_set_public', { p_subject: subject, p_question: extra, p_public: true });
    assert.ok((await pool(subject)).includes(extra));
    const listed = (await admin('admin_public_pool', { p_subject: subject })).find((item) => item.code === extra);
    assert.deepEqual([listed.source, listed.removed, listed.problems], ['added', false, []]);
    assert.ok(listed.text.trim().length > 3, 'có chữ để nhận ra câu');
    await denied(admin('admin_set_public', { p_subject: 'hoa-hoc', p_question: extra, p_public: true }), 409, /không có câu này trong môn/i);
    await denied(admin('admin_set_public', { p_subject: subject, p_question: 'KHONG-CO', p_public: true }), 404);

    // Gỡ câu của bài đầu vào: khách gặp lời báo, quản trị thấy lý do; đưa lại là mở.
    await admin('admin_set_public', { p_subject: subject, p_question: trial[0], p_public: false });
    assert.ok(!(await pool(subject)).includes(trial[0]));
    assert.deepEqual(await problemsOf(subject), [{ question: trial[0], problem: 'Đã gỡ khỏi kho công khai' }]);
    await denied(as('anon', 'select public.trial_content($1)', [subject]), 409, /đang được cập nhật/);
    assert.ok(!(await as('anon', 'select public.trial_home() as v'))[0].v.find((item) => item.subject === subject)?.trial);
    await admin('admin_set_public', { p_subject: subject, p_question: trial[0], p_public: true });
    assert.deepEqual(await problemsOf(subject), []);
    const paper = JSON.stringify((await as('anon', 'select public.trial_content($1) as v', [subject]))[0].v);
    assert.doesNotMatch(paper, /"correct"|is_correct|explanation|solution/);
  });
}

test('câu bị thu hồi thì ra khỏi kho và quản trị được báo', async () => {
  const [code] = BANKS[1].trial;
  await rows("update private.questions set review_status = 'needs_review' where external_id = $1", [code]);
  assert.ok(!(await pool('vat-ly')).includes(code));
  assert.ok((await problemsOf('vat-ly')).some((item) => item.question === code));
  await rows("update private.questions set review_status = 'approved' where external_id = $1", [code]);
});

test('đếm lượt theo ngày và môn, không có cột nào gắn với người; khách và học sinh không xem được', async () => {
  for (const event of ['start', 'start', 'submit']) await as('anon', 'select public.trial_count($1, $2)', ['toan', event]);
  const [day] = await admin('admin_entry_counts', {});
  assert.deepEqual([day.subject, day.start, day.submit], ['toan', 2, 1]);
  await denied(as('anon', "select public.trial_count('toan', 'khac')"), 400);
  await denied(as('anon', "select public.trial_count('ngu-van', 'start')"), 404);
  assert.deepEqual((await rows("select column_name from information_schema.columns where table_schema = 'private' and table_name = 'entry_counts' order by 1")).map((row) => row.column_name), ['day', 'event', 'hits', 'subject_id']);
  for (const call of ["admin_public_pool('toan')", "admin_set_public('toan', 'GIAT-03-Q01', false)", 'admin_entry_counts()']) await assert.rejects(as('anon', `select public.${call}`), { code: '42501' });
  await assert.rejects(rpc(STUDENT, 'admin_public_pool', { p_subject: 'toan' }));
  await assert.rejects(rpc(STUDENT, 'admin_set_public', { p_subject: 'toan', p_question: 'GIAT-03-Q01', p_public: false }));
  for (const table of ['public_choices', 'entry_counts']) await assert.rejects(as('anon', `select * from private.${table}`), { code: '42501' });
});
