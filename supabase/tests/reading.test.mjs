/** Kiểm thử đề đọc hiểu (thpt_*): nhập đề, quyền học, làm bài, chấm, câu sai, quản trị. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { keyOf, QUESTION_COUNT, readingExam } from '../../tests/fixtures/reading-exam.mjs';
import { importEnglish } from '../../tools/import-english.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, STUDENT, OUTSIDER, CLASSMATE, LEFT, TEACHER, LOCKED] = ['d1', 'a1', 'b1', 'a2', 'e1', 'c1', 'f1'].map(user);
const CLASS_A = '10000000-0000-0000-0000-00000000000a';
let db; let rows;

async function call(userId, name, args = {}, { aal = userId === ADMIN ? 'aal2' : 'aal1', role = userId ? 'authenticated' : 'anon' } = {}) {
  const keys = Object.keys(args);
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal }) : '']);
    await tx.exec(`set local role ${role}`);
    const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
  });
}
const importer = (exams, apply = true) => importEnglish({ rpc: (name, args) => call(null, name, args, { role: 'service_role' }), exams, apply, log: () => {} });
const refused = (promise, message) => assert.rejects(promise, (error) => error.message === message || error.code === message);
const start = (who, exam = 'GIA26-01', client = randomUUID()) => call(who, 'thpt_start_exam', { p_exam_id: exam, p_client_id: client });
const save = (who, attempt, question, choice, flagged = false) => call(who, 'thpt_save_answer', { p_attempt_id: attempt, p_question_id: question, p_choice: choice, p_flagged: flagged });
const submit = (who, attempt) => call(who, 'thpt_submit', { p_attempt_id: attempt });
const questionsOf = (attempt) => attempt.sections.flatMap((section) => section.questions);
const rule = (columns, extra = '') => rows(`insert into public.access_rules (${Object.keys(columns).join(', ')}, course_id${extra && ', starts_at, expires_at'}) select ${Object.values(columns).map((value) => `'${value}'`).join(', ')}, id${extra} from public.courses where code = 'anh-luyen-de-2026' returning id`);

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec((await import('node:fs')).readFileSync(new URL('fixtures.sql', import.meta.url), 'utf8'));
});

describe('nhập đề', () => {
  const exams = () => [readingExam(), readingExam('GIA26-02', { sort: 2, copies: { 'GIA26-02-Q02': 'GIA26-01-Q02' }, review: [5] })];

  test('chạy thử không ghi gì', async () => {
    const { totals } = await importer(exams(), false);
    assert.equal(totals.insert, QUESTION_COUNT * 2);
    assert.equal((await rows('select count(*)::int as n from private.thpt_exams'))[0].n, 0);
  });
  test('nhập rồi nhập lại không tạo trùng', async () => {
    const { counts } = await importer(exams());
    assert.deepEqual(counts, { exams: 2, questions: 16, answers: 16, copies: 1, to_review: 1 });
    const again = await importer(exams());
    assert.deepEqual(again.totals, { insert: 0, update: 0, keep_reviewed: 0, skip: 16 });
    assert.deepEqual(again.counts, counts);
  });
  test('đề và đáp án lệch nhau thì từ chối', async () => {
    const broken = readingExam('GIA26-03');
    broken.key.answers.pop();
    await assert.rejects(importer([broken]), /không khớp/);
  });
  test('trình duyệt không gọi được hàm nhập, không đọc được bảng đáp án', async () => {
    const { exam, key } = readingExam();
    for (const who of [STUDENT, ADMIN]) {
      await refused(call(who, 'thpt_import_exam', { p_exam: exam, p_key: key, p_apply: true }), '42501');
      await refused(call(who, 'thpt_import_finish', { p_copies: {} }), '42501');
    }
    await assert.rejects(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query('select * from private.thpt_answers'); }), { code: '42501' });
  });
});

describe('quyền học', () => {
  const list = (who) => call(who, 'thpt_exam_list');
  test('chưa có quyền: danh sách rỗng, không bắt đầu được', async () => {
    assert.deepEqual(await list(STUDENT), []);
    await refused(start(STUDENT), 'KHONG_CO_QUYEN');
    await refused(call(STUDENT, 'thpt_start_practice', { p_skill: 'detail', p_count: 5, p_client_id: randomUUID() }), 'KHONG_CO_CAU_HOI');
    assert.ok((await call(STUDENT, 'thpt_skill_list')).every((skill) => skill.question_count === 0));
  });
  test('chưa đăng nhập thì mọi hàm bị từ chối', async () => {
    for (const name of ['thpt_exam_list', 'thpt_skill_list', 'thpt_history', 'thpt_mistakes', 'thpt_skill_stats']) await refused(call(null, name), '42501');
  });
  test('quyền theo lớp: học sinh trong lớp có, người ngoài và người đã rời lớp không', async () => {
    const [{ id }] = await rule({ class_id: CLASS_A });
    assert.equal((await list(CLASSMATE)).length, 2);
    assert.equal((await list(OUTSIDER)).length, 0);
    assert.equal((await list(LEFT)).length, 0);
    await refused(list(LOCKED), 'TAI_KHOAN_BI_KHOA');
    await rows('delete from public.access_rules where id = $1', [id]);
    assert.equal((await list(CLASSMATE)).length, 0);
  });
  test('quyền hết hạn thì khóa lại', async () => {
    const [{ id }] = await rule({ student_id: STUDENT }, ", now() - interval '9 days', now() - interval '1 day'");
    assert.equal((await list(STUDENT)).length, 0);
    await rows('delete from public.access_rules where id = $1', [id]);
  });
  test('khóa đóng hoặc đề nháp thì học sinh không thấy', async () => {
    await rule({ student_id: STUDENT });
    assert.equal((await list(STUDENT)).length, 2);
    await rows("update public.courses set status = 'draft' where code = 'anh-luyen-de-2026'");
    assert.equal((await list(STUDENT)).length, 0);
    await rows("update public.courses set status = 'active' where code = 'anh-luyen-de-2026'");
    await call(ADMIN, 'thpt_admin_set_status', { p_exam_id: 'GIA26-02', p_status: 'draft' });
    assert.deepEqual((await list(STUDENT)).map((exam) => exam.id), ['GIA26-01']);
    await refused(start(STUDENT, 'GIA26-02'), 'KHONG_CO_QUYEN');
    await assert.rejects(call(ADMIN, 'thpt_admin_set_status', { p_exam_id: 'GIA26-02', p_status: 'published' }), /GIA26-02-Q05: Đáp án chưa được duyệt/);
    await rows("update private.thpt_exams set status = 'published' where id = 'GIA26-02'");
  });
});

describe('làm bài', () => {
  test('trước khi nộp không có đáp án; nộp xong chấm đúng', async () => {
    const attempt = await start(STUDENT);
    assert.doesNotMatch(JSON.stringify(attempt), /correct"|is_correct|explanation|translation|stem_vi|lời giải/);
    assert.ok(attempt.seconds_left > 2990 && attempt.seconds_left <= 3000);
    assert.equal((await start(STUDENT)).id, attempt.id, 'bấm lại vẫn là lượt đang mở');
    const list = questionsOf(attempt);
    for (const question of list.slice(0, 6)) await save(STUDENT, attempt.id, question.id, keyOf(question.number));
    await save(STUDENT, attempt.id, list[6].id, 'A', true);
    const reopened = await call(STUDENT, 'thpt_get_attempt', { p_attempt_id: attempt.id });
    assert.equal(questionsOf(reopened)[6].choice, 'A');
    assert.equal(questionsOf(reopened)[6].flagged, true);
    assert.doesNotMatch(JSON.stringify(reopened), /is_correct|explanation/);
    await refused(call(CLASSMATE, 'thpt_get_attempt', { p_attempt_id: attempt.id }), 'KHONG_TIM_THAY_BAI_LAM');
    await refused(save(CLASSMATE, attempt.id, list[0].id, 'A'), 'KHONG_TIM_THAY_BAI_LAM');
    await refused(save(STUDENT, attempt.id, 'GIA26-02-Q01', 'A'), 'SAI_CAU_HOI');
    const result = await submit(STUDENT, attempt.id);
    assert.deepEqual([result.correct_count, Number(result.score)], [6, 7.5]);
    assert.equal(questionsOf(result)[0].explanation.length, 2);
    assert.deepEqual(result.sections[0].passage.translation, ['Bản dịch giả bài một.']);
    await refused(save(STUDENT, attempt.id, list[0].id, 'C'), 'DA_NOP_BAI');
    assert.equal(Number((await submit(STUDENT, attempt.id)).score), 7.5, 'nộp lại không đổi điểm');
  });
  test('quá giờ: không lưu thêm, bài tự nộp với câu đã lưu', async () => {
    const attempt = await start(STUDENT);
    const [first, second] = questionsOf(attempt);
    await save(STUDENT, attempt.id, first.id, 'A');
    await rows("update private.thpt_attempts set started_at = now() - interval '2 hours', deadline_at = now() - interval '1 hour' where id = $1", [attempt.id]);
    await refused(save(STUDENT, attempt.id, second.id, 'B'), 'HET_GIO');
    const closed = await call(STUDENT, 'thpt_get_attempt', { p_attempt_id: attempt.id });
    assert.ok(closed.submitted_at);
    assert.equal(closed.correct_count, 1);
  });
  test('câu cần duyệt: ẩn lời giải và báo đang kiểm tra', async () => {
    const attempt = await start(STUDENT, 'GIA26-02');
    const question = questionsOf(await submit(STUDENT, attempt.id)).find(({ number }) => number === 5);
    assert.deepEqual([question.under_review, question.explanation], [true, []]);
  });
  test('câu sai rời khỏi sổ khi làm đúng lại; câu bỏ trống không tính', async () => {
    const mistakes = async () => (await call(STUDENT, 'thpt_mistakes')).map((item) => item.question_id);
    assert.deepEqual(await mistakes(), ['GIA26-01-Q07']);
    const practice = await call(STUDENT, 'thpt_start_practice', { p_skill: 'reference', p_count: 40, p_client_id: randomUUID() });
    assert.equal(practice.seconds_left, null);
    assert.equal(questionsOf(practice).length, 2);
    for (const question of questionsOf(practice)) await save(STUDENT, practice.id, question.id, 'C');
    assert.equal(Number((await submit(STUDENT, practice.id)).score), 10);
    assert.deepEqual(await mistakes(), []);
    assert.ok((await call(STUDENT, 'thpt_history')).some((item) => item.mode === 'practice'));
    assert.equal((await call(STUDENT, 'thpt_skill_stats')).find((item) => item.skill === 'reference').answered, 3);
  });
});

describe('quản trị', () => {
  const calls = [['thpt_admin_exam', { p_exam_id: 'GIA26-01' }], ['thpt_admin_review_list', {}], ['thpt_admin_links', { p_exam_id: 'GIA26-01' }],
    ['thpt_admin_set_answer', { p_question_id: 'GIA26-01-Q01', p_correct: 'B', p_explanation: null }], ['thpt_admin_set_status', { p_exam_id: 'GIA26-01', p_status: 'draft' }]];
  test('học sinh, giáo viên và quản trị chưa xác thực hai lớp đều bị từ chối', async () => {
    for (const [name, args] of calls) {
      await refused(call(STUDENT, name, args), 'KHONG_CO_QUYEN');
      await refused(call(TEACHER, name, args), 'KHONG_CO_QUYEN');
      await refused(call(ADMIN, name, args, { aal: 'aal1' }), 'KHONG_CO_QUYEN');
      await refused(call(null, name, args), '42501');
    }
  });
  test('duyệt đáp án: có ghi nhật ký, không chép đáp án vào nhật ký, nhập lại không ghi đè', async () => {
    assert.deepEqual((await call(ADMIN, 'thpt_admin_review_list')).map((item) => item.question_id), ['GIA26-02-Q05']);
    await call(ADMIN, 'thpt_admin_set_answer', { p_question_id: 'GIA26-02-Q05', p_correct: 'C', p_explanation: ['Lời giải đã sửa'] });
    assert.deepEqual(await call(ADMIN, 'thpt_admin_review_list'), []);
    const log = JSON.stringify(await rows("select * from public.audit_logs where to_jsonb(audit_logs)::text like '%GIA26-02-Q05%'"));
    assert.match(log, /GIA26-02-Q05/);
    assert.doesNotMatch(log, /Lời giải đã sửa/);
    const { totals } = await importer([readingExam('GIA26-02', { sort: 2, copies: { 'GIA26-02-Q02': 'GIA26-01-Q02' }, review: [5] })]);
    assert.equal(totals.keep_reviewed, 1);
    assert.equal((await rows("select correct from private.thpt_answers where question_id = 'GIA26-02-Q05'"))[0].correct, 'C');
  });
  test('chỉ ra các câu cùng nội dung ở đề khác', async () => {
    assert.ok((await call(ADMIN, 'thpt_admin_links', { p_exam_id: 'GIA26-02' }))['GIA26-02-Q02'].includes('GIA26-01-Q02'));
    assert.ok((await call(ADMIN, 'thpt_admin_links', { p_exam_id: 'GIA26-01' }))['GIA26-01-Q02'].includes('GIA26-02-Q02'));
  });
});
