/** Kiểm thử môn dạng ảnh ở bảng thpt_*: quyền theo khóa, ba dạng câu, bài chờ đáp án, chuyên đề, nhập và duyệt đáp án. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import { imageExam, imageTopic, textExam } from '../../tests/fixtures/image-exam.mjs';
import { readingExam } from '../../tests/fixtures/reading-exam.mjs';
import { importEnglish } from '../../tools/import-english.mjs';
import { importMath, replaceSet, restoreSet, restoreSnapshot, syncImages, takeSnapshot, unhideSet } from '../../tools/import-math.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, STUDENT, ENGLISH_ONLY, OUTSIDER] = ['d1', 'a1', 'b1', 'c1'].map(user);
const EXAMS = 'toan-de-thi-2026';
const TOPICS = 'toan-theo-chuyen-de-2026';
let db; let rows;

async function call(userId, name, args = {}, { aal = userId === ADMIN ? 'aal2' : 'aal1', role = 'authenticated' } = {}) {
  const keys = Object.keys(args);
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal }) : '']);
    await tx.exec(`set local role ${role}`);
    const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
  });
}
const rpc = (name, args) => call(null, name, args, { role: 'service_role' });
const quiet = { rpc, apply: true, log: () => {} };
const refused = (promise, message) => assert.rejects(promise, (error) => error.message === message || error.code === message);
const start = (who, exam) => call(who, 'thpt_start_exam', { p_exam_id: exam, p_client_id: randomUUID() });
const save = (who, attempt, question, choice) => call(who, 'thpt_save_answer', { p_attempt_id: attempt, p_question_id: question, p_choice: choice });
const submit = (who, attempt) => call(who, 'thpt_submit', { p_attempt_id: attempt });
const read = (who, attempt) => call(who, 'thpt_get_attempt', { p_attempt_id: attempt });
const questionsOf = (attempt) => attempt.sections.flatMap((section) => section.questions);
const list = (who, subject = 'toan') => call(who, 'thpt_exam_list', { p_subject: subject });
const grant = (who, course) => rows('insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code = $2', [who, course]);
const seesImage = async (who, path) => call(who, 'thpt_media_ok', { p_name: path });

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(readFileSync(new URL('fixtures.sql', import.meta.url), 'utf8'));
  await importEnglish({ ...quiet, exams: [readingExam()] });
  await importMath({ ...quiet, exams: [imageTopic(), imageExam('GIAT-01', { proposed: [1, 2, 3, 4, 5, 6] }), imageExam('GIAT-02', { sort: 5002, collection: 'chuan' })] });
  await rows("update public.courses set status = 'active' where engine = 'reading'");
  await grant(STUDENT, EXAMS);
  await grant(STUDENT, TOPICS);
  await grant(ENGLISH_ONLY, 'anh-luyen-de-2026');
});

describe('nhập và quyền', () => {
  test('nhập lại không đổi gì; đề Tiếng Anh vẫn vào khóa Tiếng Anh', async () => {
    const again = await importMath({ ...quiet, exams: [imageTopic(), imageExam('GIAT-02', { sort: 5002, collection: 'chuan' })] });
    assert.deepEqual(again.totals, { insert: 0, update: 0, keep_reviewed: 0, skip: 28 });
    const [row] = await rows("select c.code from private.thpt_exams e join public.courses c on c.id = e.course_id where e.id = 'GIA26-01'");
    assert.equal(row.code, 'anh-luyen-de-2026');
  });
  test('không ai từ trình duyệt gọi được hàm nhập đề, kể cả quản trị', async () => {
    const { exam, key } = imageExam();
    for (const who of [STUDENT, ADMIN]) {
      await refused(call(who, 'thpt_import_exam', { p_exam: exam, p_key: key, p_apply: true }), '42501');
      await refused(call(who, 'thpt_import_finish', { p_copies: {} }), '42501');
    }
  });
  test('quyền theo từng khóa: có Tiếng Anh thì không mở được Toán và ngược lại', async () => {
    assert.deepEqual((await list(STUDENT)).map((exam) => exam.id), ['GIAT-01', 'GIAT-02']);
    assert.deepEqual(await list(STUDENT, 'anh'), []);
    assert.deepEqual(await list(ENGLISH_ONLY), []);
    assert.equal((await list(ENGLISH_ONLY, 'anh')).length, 1);
    assert.deepEqual(await call(ENGLISH_ONLY, 'thpt_topic_list', { p_subject: 'toan' }), []);
    await refused(start(ENGLISH_ONLY, 'GIAT-01'), 'KHONG_CO_QUYEN');
    await refused(call(ENGLISH_ONLY, 'thpt_topic', { p_topic_id: 'GIAT-CD01' }), 'KHONG_CO_QUYEN');
    await refused(call(ENGLISH_ONLY, 'thpt_start_set', { p_set_key: 'GIAT-CD01-S1#1', p_client_id: randomUUID() }), 'KHONG_CO_CAU_HOI');
  });
  test('danh mục đếm riêng từng khóa', async () => {
    const counts = Object.fromEntries((await call(STUDENT, 'course_catalog', { p_subject: 'toan' })).filter((course) => course.engine === 'reading').map((course) => [course.code, [course.modules, course.lessons, course.exams, Number(course.questions)]]));
    assert.deepEqual(counts, { [TOPICS]: [1, 1, 0, 22], [EXAMS]: [0, 0, 2, 12] });
  });
  test('ảnh: theo quyền; bài của mình vẫn xem được ảnh sau khi đóng đề', async () => {
    const path = 'toan/GIAT-02/GIAT-02-Q01.webp';
    assert.deepEqual(await Promise.all([STUDENT, ENGLISH_ONLY, OUTSIDER, ADMIN].map((who) => seesImage(who, path))), [true, false, false, true]);
    await refused(call(null, 'thpt_media_ok', { p_name: path }, { role: 'anon' }), '42501');
    const attempt = await start(STUDENT, 'GIAT-02');
    await call(ADMIN, 'thpt_admin_set_status', { p_exam_id: 'GIAT-02', p_status: 'draft' });
    assert.equal(await seesImage(STUDENT, path), true);
    assert.equal(await seesImage(STUDENT, 'toan/GIAT-02/GIAT-02-Q99.webp'), false);
    await assert.rejects(call(ADMIN, 'thpt_admin_set_status', { p_exam_id: 'GIAT-02', p_status: 'published' }), /Chưa mở được/);
    await rows("update private.thpt_exams set status = 'published' where id = 'GIAT-02'");
    await rows('delete from private.thpt_attempts where id = $1', [attempt.id]);
  });
});

describe('làm bài và chờ đáp án', () => {
  let attempt;
  const id = (number) => `GIAT-02-Q0${number}`;

  test('ba dạng trả lời: chuẩn hóa, từ chối sai định dạng, không lộ đáp án', async () => {
    attempt = await start(STUDENT, 'GIAT-02');
    assert.equal((await save(STUDENT, attempt.id, id(1), 'A')).choice, 'A');
    assert.equal((await save(STUDENT, attempt.id, id(4), 'Đ--S')).choice, 'T--F');
    assert.equal((await save(STUDENT, attempt.id, id(4), 'ĐSSS')).choice, 'TFFF');
    assert.equal((await save(STUDENT, attempt.id, id(5), '-4,410')).choice, '-4.41');
    for (const wrong of ['1/2', '4,', 'abc']) await refused(save(STUDENT, attempt.id, id(6), wrong), 'SAI_DINH_DANG');
    const open = await read(STUDENT, attempt.id);
    assert.equal(open.subject, 'toan');
    assert.doesNotMatch(JSON.stringify(open), /"correct"|explanation|is_correct|"points"/);
  });
  test('nộp khi chưa có đáp án: không có điểm, câu ở trạng thái chờ', async () => {
    await submit(STUDENT, attempt.id);
    const done = await read(STUDENT, attempt.id);
    assert.deepEqual([done.score, done.pending_count], [null, 6]);
    assert.ok(questionsOf(done).every((question) => question.pending && question.points === null && question.correct === null));
  });
  test('quản trị nhập đáp án: câu sai bị trả lại, đủ đáp án thì bài được chấm lại', async () => {
    await refused(call(STUDENT, 'thpt_admin_import_keys', { p_exam_id: 'GIAT-02', p_keys: { 1: 'A' } }), 'KHONG_CO_QUYEN');
    const first = await call(ADMIN, 'thpt_admin_import_keys', { p_exam_id: 'GIAT-02', p_keys: { 1: 'A', 2: 'B', 3: 'X', 4: 'ĐSSĐ', 5: '-4,41', 99: 'A' } });
    assert.deepEqual([first.da_nhap, first.loi.map((item) => item.cau).sort(), first.bai_cham_lai], [4, ['3', '99'], 1]);
    assert.equal((await read(STUDENT, attempt.id)).pending_count, 2);
    await call(ADMIN, 'thpt_admin_import_keys', { p_exam_id: 'GIAT-02', p_keys: { 3: 'C', 6: '12' } });
    const done = await read(STUDENT, attempt.id);
    // Câu 1 đúng 0,25; câu 4 đúng ba ý 0,5; câu 5 đúng 0,5.
    assert.deepEqual([Number(done.score), done.pending_count], [1.25, 0]);
    assert.equal(questionsOf(done).find((question) => question.id === id(4)).points, 0.5);
    assert.equal((await list(STUDENT)).find((exam) => exam.id === 'GIAT-02').has_full_key, true);
  });
  test('đáp án đề xuất chưa duyệt không dùng để chấm; duyệt cả đề thì chấm nốt', async () => {
    assert.equal((await list(STUDENT)).find((exam) => exam.id === 'GIAT-01').has_full_key, false);
    const waiting = await start(STUDENT, 'GIAT-01');
    await save(STUDENT, waiting.id, 'GIAT-01-Q01', 'A');
    await submit(STUDENT, waiting.id);
    assert.equal((await read(STUDENT, waiting.id)).score, null);
    const [progress] = (await call(ADMIN, 'thpt_admin_key_progress', { p_subject: 'toan' })).filter((exam) => exam.id === 'GIAT-01');
    assert.deepEqual([progress.co_dap_an, progress.cho_duyet, progress.thieu, progress.bai_dang_cho], [0, 6, 0, 1]);
    for (const [name, args] of [['thpt_admin_approve_exam', { p_exam_id: 'GIAT-01' }], ['thpt_admin_key_progress', { p_subject: 'toan' }], ['thpt_admin_review_list', {}], ['thpt_admin_set_answer', { p_question_id: 'GIAT-01-Q01', p_correct: 'B' }], ['thpt_admin_exam', { p_exam_id: 'GIAT-01' }], ['thpt_admin_links', { p_exam_id: 'GIAT-01' }], ['thpt_admin_set_status', { p_exam_id: 'GIAT-01', p_status: 'draft' }]]) {
      await refused(call(STUDENT, name, args), 'KHONG_CO_QUYEN');
      await refused(call(ADMIN, name, args, { aal: 'aal1' }), 'KHONG_CO_QUYEN');
    }
    assert.deepEqual(await call(ADMIN, 'thpt_admin_approve_exam', { p_exam_id: 'GIAT-01' }), { da_duyet: 6, bai_cham_lai: 1 });
    assert.equal(Number((await read(STUDENT, waiting.id)).score), 0.25);
    const [log] = await rows("select count(*)::int as n from public.audit_logs where target_type = 'thpt_answers' and target_id like 'GIAT-01%'");
    assert.equal(log.n, 6);
  });
  test('sửa đáp án đã duyệt không đổi điểm bài cũ', async () => {
    await call(ADMIN, 'thpt_admin_set_answer', { p_question_id: id(1), p_correct: 'D' });
    assert.equal(Number((await read(STUDENT, attempt.id)).score), 1.25);
    await refused(call(ADMIN, 'thpt_admin_set_answer', { p_question_id: id(4), p_correct: 'ĐS--' }), 'SAI_DINH_DANG');
  });
});

describe('chuyên đề', () => {
  test('bộ luyện 20 câu theo thứ tự, đánh dấu đã đọc, luyện ngẫu nhiên', async () => {
    const topic = await call(STUDENT, 'thpt_topic', { p_topic_id: 'GIAT-CD01' });
    assert.deepEqual(topic.sets.map((set) => [set.set_key, set.question_count]), [['GIAT-CD01-S1#1', 20], ['GIAT-CD01-S1#2', 2]]);
    await call(STUDENT, 'thpt_mark_lesson', { p_lesson_id: 'GIAT-CD01-LT01' });
    await refused(call(ENGLISH_ONLY, 'thpt_mark_lesson', { p_lesson_id: 'GIAT-CD01-LT01' }), 'KHONG_CO_QUYEN');
    const set = await call(STUDENT, 'thpt_start_set', { p_set_key: 'GIAT-CD01-S1#2', p_client_id: randomUUID() });
    assert.deepEqual([set.seconds_left, set.title, questionsOf(set).map((question) => question.number)], [null, 'Chuyên đề giả', [21, 22]]);
    await refused(call(STUDENT, 'thpt_start_practice', { p_skill: 'toan_cd01', p_count: 5, p_client_id: randomUUID(), p_has_key: true }), 'KHONG_CO_CAU_HOI');
    const practice = await call(STUDENT, 'thpt_start_practice', { p_skill: 'toan_cd01', p_count: 5, p_client_id: randomUUID() });
    assert.equal(practice.question_count, 5);
    const [summary] = await call(STUDENT, 'thpt_topic_list', { p_subject: 'toan' });
    assert.deepEqual([summary.lessons, summary.lessons_read], [1, 1]);
  });
  test('lịch sử, câu sai và thống kê lọc theo môn', async () => {
    assert.ok((await call(STUDENT, 'thpt_history', { p_subject: 'toan' })).every((item) => item.subject === 'toan'));
    assert.deepEqual(await call(STUDENT, 'thpt_history', { p_subject: 'anh' }), []);
    assert.deepEqual(await call(STUDENT, 'thpt_mistakes', { p_subject: 'anh' }), []);
    assert.ok((await call(STUDENT, 'thpt_mistakes', { p_subject: 'toan' })).length > 0);
    assert.deepEqual((await call(STUDENT, 'thpt_skill_stats', { p_subject: 'toan' })).map((item) => item.skill), ['toan_cd08']);
  });
});

describe('thay bộ đề', () => {
  const status = async () => Object.fromEntries((await rows("select id, status from private.thpt_exams where subject = 'toan'")).map((exam) => [exam.id, exam.status]));
  const shorter = () => {
    const item = imageTopic();
    item.exam.questions.length = 21;
    item.key.answers.length = 21;
    item.exam.exam.question_count = 21;
    item.exam.sections[0].last_no = 21;
    return item;
  };
  test('đề ngoài bộ mới và câu chưa chuyển đổi chỉ bị ẩn, bài làm còn nguyên, hoàn tác và nhập thêm được', async () => {
    const before = await status();
    const exams = [textExam('GIAT-01'), shorter()];
    await refused(replaceSet({ ...quiet, exams: [textExam('GIAT-09')] }), '22023');
    await importMath({ ...quiet, exams });
    const plan = await replaceSet({ ...quiet, exams, apply: false });
    assert.deepEqual(await status(), before, 'chạy thử không được đổi gì');
    assert.deepEqual([plan.archived.map((item) => item.id), plan.held], [['GIAT-02'], ['GIAT-CD01-Q022']]);
    const count = async () => (await rows('select count(*)::int as n from private.thpt_questions'))[0].n;
    const sizes = async () => Object.fromEntries((await rows("select e.id, e.question_count as said, count(q.id)::int as n from private.thpt_exams e left join private.thpt_questions q on q.exam_id = e.id where e.id like 'GIAT-CD01%' group by e.id")).map((exam) => [exam.id, [exam.said, exam.n]]));
    const total = await count();
    const [{ id: done }] = await rows("select id from private.thpt_attempts where 'GIAT-CD01-Q022' = any(question_ids) limit 1");
    const held = await replaceSet({ ...quiet, exams });
    assert.equal(await count(), total, 'không câu nào bị xóa');
    assert.deepEqual(await sizes(), { 'GIAT-CD01': [21, 21], 'GIAT-CD01-AN': [1, 1] });
    assert.deepEqual((await call(STUDENT, 'thpt_topic', { p_topic_id: 'GIAT-CD01' })).sets.map((set) => set.question_count), [20, 1]);
    await refused(call(STUDENT, 'thpt_topic', { p_topic_id: 'GIAT-CD01-AN' }), 'KHONG_CO_QUYEN');
    assert.ok(questionsOf(await read(STUDENT, done)).some((question) => question.id === 'GIAT-CD01-Q022'), 'bài cũ vẫn xem được câu đã ẩn');
    assert.deepEqual((await replaceSet({ ...quiet, exams })), { archived: [], held: [] }, 'chạy lại không đổi gì');
    // Sau này chuyển đổi xong: nhập lại bản đủ câu và bỏ ẩn.
    await importMath({ ...quiet, exams: [imageTopic(), imageExam('GIAT-02', { sort: 5002, collection: 'chuan' })] });
    assert.deepEqual(await sizes(), { 'GIAT-CD01': [22, 22] });
    await unhideSet({ ...quiet, exams: [imageExam('GIAT-02')] });
    assert.equal((await status())['GIAT-02'], 'draft');
    await replaceSet({ ...quiet, exams });
    assert.equal((await status())['GIAT-02'], 'archived');
    const [{ n }] = await rows("select count(*)::int as n from private.thpt_attempts where exam_id = 'GIAT-02'");
    assert.ok(n > 0, 'bài làm của đề đã cất phải còn');
    assert.equal((await rows("select status from private.thpt_exams where id = 'GIA26-01'"))[0].status, 'published');
    await restoreSet({ ...quiet, report: { ...held, archived: plan.archived } });
    assert.deepEqual(await status(), before);
    assert.deepEqual(await sizes(), { 'GIAT-CD01': [22, 22] });
    for (const who of [STUDENT, ADMIN]) await refused(call(who, 'thpt_import_replace_set', { p_subject: 'toan', p_keep: { 'GIAT-01': 6 }, p_apply: true }), '42501');
  });
  test('hình riêng xem được theo quyền của câu; ảnh đổi dung lượng thì tải lại', async () => {
    assert.equal(await seesImage(STUDENT, 'toan/GIAT-01/GIAT-01-Q03.h1.webp'), true);
    // c1 dạy Toán, c2 dạy Vật lý lớp của học sinh này: chỉ giáo viên đúng môn xem được hình trong bài đã nộp.
    for (const [who, seen] of [[ENGLISH_ONLY, false], [OUTSIDER, true], [user('c2'), false]]) assert.equal(await seesImage(who, 'toan/GIAT-01/GIAT-01-Q03.h1.webp'), seen);
    const folder = mkdtempSync(path.join(tmpdir(), 'anh-'));
    mkdirSync(path.join(folder, 'toan/GIAT-01'), { recursive: true });
    const item = textExam('GIAT-01');
    for (const question of item.exam.questions) for (const name of [question.id, ...([3, 4].includes(question.number) ? [`${question.id}.h1`] : [])]) writeFileSync(path.join(folder, `toan/GIAT-01/${name}.webp`), 'anh');
    const sent = [];
    const client = { list: async () => [{ name: 'GIAT-01-Q01.webp', metadata: { size: 3 } }, { name: 'GIAT-01-Q02.webp', metadata: { size: 9 } }], upload: async (bucket, name) => sent.push(name) };
    await syncImages({ client, exams: [item], imageDir: folder, apply: true, log: () => {} });
    assert.deepEqual([sent.length, sent.includes('toan/GIAT-01/GIAT-01-Q01.webp'), sent.includes('toan/GIAT-01/GIAT-01-Q02.webp')], [7, false, true]);
  });
  test('nhập đè rồi quay lại bản chụp: nội dung, vị trí, trạng thái như trước; phần thêm sau chỉ bị ẩn', async () => {
    const state = async () => (await rows(`select e.id, e.status, case when e.status <> 'archived' then e.question_count end as size, case when e.status <> 'archived' then s.last_no end as last_no, q.id as question, q.section_id, q.content, q.options, k.correct, k.explanation
      from private.thpt_exams e join private.thpt_questions q on q.exam_id = e.id join private.thpt_sections s on s.id = q.section_id join private.thpt_answers k on k.question_id = q.id
      where e.subject = 'toan' and q.id <> 'GIAT-CD01-Q023' order by q.id`)).map((row) => JSON.stringify(row));
    const lessons = async () => (await rows("select id from private.thpt_lessons where exam_id = 'GIAT-CD01' order by id")).map((lesson) => lesson.id);
    // Đang có: 21 câu ở chuyên đề, câu 22 ở phần ẩn, đề 02 bị ẩn.
    const current = [textExam('GIAT-01'), shorter()];
    await replaceSet({ ...quiet, exams: current });
    await importMath({ ...quiet, exams: current });
    const before = await state();
    const next = imageTopic();
    const added = structuredClone(next.exam.questions.at(-1));
    next.exam.questions.push({ ...added, id: 'GIAT-CD01-Q023', number: 23 });
    next.exam.questions[0].content.text = 'Đề đã sửa';
    next.key.answers.push({ ...next.key.answers.at(-1), question_id: 'GIAT-CD01-Q023' });
    next.exam.exam.question_count = 23;
    next.exam.sections[0].last_no = 23;
    next.exam.lessons.push({ id: 'GIAT-CD01-LT02', position: 2, title: 'Bài dạng chữ', pages: [{ blocks: [{ kind: 'text', text: 'Bài giả' }] }] });
    const exams = [next, imageExam('GIAT-02', { sort: 5002, collection: 'chuan' })];
    const snapshot = JSON.parse(JSON.stringify(await takeSnapshot({ rpc, exams })));
    await importMath({ ...quiet, exams });
    await unhideSet({ ...quiet, exams });
    assert.notDeepEqual(await state(), before);
    assert.deepEqual(await lessons(), ['GIAT-CD01-LT01', 'GIAT-CD01-LT02']);
    const changed = await state();
    await restoreSnapshot({ ...quiet, snapshot, apply: false });
    assert.deepEqual(await state(), changed, 'chạy thử không được đổi gì');
    await restoreSnapshot({ ...quiet, snapshot });
    assert.deepEqual((await state()).filter((row, index) => row !== before[index]), []);
    assert.deepEqual(await lessons(), ['GIAT-CD01-LT01']);
    assert.equal((await rows("select exam_id from private.thpt_questions where id = 'GIAT-CD01-Q023'"))[0].exam_id, 'GIAT-CD01-AN');
    for (const who of [STUDENT, ADMIN]) await refused(call(who, 'thpt_import_snapshot', { p_subject: 'toan', p_ids: ['GIAT-01'] }), '42501');
  });
});

describe('sửa câu sau khi đã có bài làm', () => {
  const EXAM = 'GIAT-07';
  const q = (number) => `${EXAM}-Q${String(number).padStart(2, '0')}`;
  const readiness = async () => call(ADMIN, 'admin_readiness', { p_resource: `reading:exam:${EXAM}` });
  const codes = (report, question) => report.problems.filter((row) => row.question_id === question).map((row) => row.code);
  const load = (item) => importMath({ ...quiet, exams: [item] });

  test('bài cũ giữ đề, đáp án, lời giải lúc làm; bài mới dùng bản mới; đáp án đã duyệt phải duyệt lại', async () => {
    const item = textExam(EXAM, { sort: 5007 });
    const [first, second] = item.exam.questions.map((question) => question.id);
    await load(item);
    await call(ADMIN, 'thpt_admin_approve_exam', { p_exam_id: EXAM });
    const attempt = await start(STUDENT, EXAM);
    const before = questionsOf(attempt);
    const right = item.key.answers[0].correct;
    await save(STUDENT, attempt.id, first, right);

    const changed = structuredClone(item);
    changed.exam.questions[0].content.blocks[0].text = 'Câu đã sửa $y$';
    changed.key.answers[0].correct = right === 'A' ? 'B' : 'A';
    changed.key.answers[0].explanation = ['Lời giải mới'];
    await load(changed);
    assert.ok(codes(await readiness(), first).includes('answer_not_approved'));
    assert.ok(!codes(await readiness(), second).includes('answer_not_approved'), 'câu không đổi thì không phải duyệt lại');

    assert.deepEqual(questionsOf(await read(STUDENT, attempt.id)).map((row) => row.content), before.map((row) => row.content));
    await submit(STUDENT, attempt.id);
    const done = questionsOf(await read(STUDENT, attempt.id))[0];
    assert.deepEqual([done.correct, done.is_correct, done.explanation], [right, true, item.key.answers[0].explanation]);
    assert.match(JSON.stringify(questionsOf(await start(STUDENT, EXAM))[0].content), /Câu đã sửa/);
  });

  test('đánh giá đề: thiếu ảnh, trùng nội dung khi đảo phương án, thiếu lời giải, sai kiểu đáp án', async () => {
    const item = textExam('GIAT-08', { sort: 5008 });
    const [one, two] = item.exam.questions;
    two.content.blocks = structuredClone(one.content.blocks);
    two.options.forEach((option, index) => { option.content = structuredClone(one.options[3 - index].content); });
    item.key.answers[2].explanation = [];
    await load(item);
    const report = await call(ADMIN, 'admin_readiness', { p_resource: 'reading:exam:GIAT-08' });
    assert.equal(report.technical_ok, false);
    assert.ok(codes(report, one.id).includes('duplicate') && codes(report, two.id).includes('duplicate'));
    assert.ok(codes(report, item.exam.questions[2].id).includes('no_solution'));
    assert.ok(codes(report, one.id).includes('missing_media'), 'ảnh gốc chưa tải lên kho');
    assert.equal((await call(ADMIN, 'admin_readiness', { p_resource: 'reading:exam:GIAT-01' })).resource_id, 'reading:exam:GIAT-01');
    await assert.rejects(call(ADMIN, 'admin_readiness', { p_resource: 'reading:topic:GIAT-01' }), /Không tìm thấy/);
  });
});
