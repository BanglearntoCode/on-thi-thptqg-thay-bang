/** Xếp chuyên đề theo đợt: chạy thử, ghi, chạy lại, hoàn tác từng môn; không đụng đề, câu, đáp án. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import { writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { readTopicFile, TOPICS_FORMAT, TOPICS_NOTE } from '../../tools/import-topics.mjs';
import { createDatabase } from './database.mjs';

const COURSE = 'vat-ly-2026'; const EXAM = 'VL26-01'; const BATCH = 'thu-chuyen-de';
let rows; let rpc; let file; let codes;
const run = async (apply, source = file) => (await rows('select private.batch_topics($1, $2, $3, $4, $5, $6) as v', [source.batch, TOPICS_NOTE, source.subject, JSON.stringify(source.topics), JSON.stringify(source.questions), apply]))[0].v;
const labels = () => rows("select q.external_id as q, t.code as topic, q.difficulty from private.questions q left join private.question_topics k on k.question_id = q.id and k.is_primary left join public.topics t on t.id = k.topic_id order by 1");
/** Mọi thứ không phải phân loại, để so trước và sau. */
const content = async () => (await rows(`select (select md5(string_agg(q.external_id || q.type || q.review_status || q.current_version_id, ',' order by q.external_id)) from private.questions q) as questions,
  (select md5(string_agg(k.question_version_id || k.answer::text || k.status, ',' order by k.question_version_id)) from private.answer_keys k) as answers,
  (select md5(string_agg(e.code || e.status, ',' order by e.code)) from public.exams e) as exams, (select count(*)::int from private.question_versions) as versions`))[0];

before(async () => {
  const { db } = await createDatabase();
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows("insert into public.topics (subject_id, code, title, position) select id, 'chua-phan-loai', 'Chưa phân chuyên đề', 1 from public.subjects where code = 'vat-ly'");
  await rows("update private.question_topics set topic_id = (select t.id from public.topics t where t.code = 'chua-phan-loai')");
  await rows('update private.questions set difficulty = null');
  await rows('delete from public.course_topics');
  await rows("insert into public.course_topics (course_id, topic_id, subject_id) select c.id, t.id, c.subject_id from public.courses c, public.topics t where c.code = $1 and t.code = 'chua-phan-loai'", [COURSE]);
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows('update private.exam_notes set confirmed_at = now()');
  for (const step of ['approve', 'open']) await rows(`select private.batch_${step}_standard('thu', 'Dữ liệu giả', $1)`, [[EXAM]]);
  await rows("update public.courses set status = 'active' where code = $1", [COURSE]);
  await rows('insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code = $2', [STUDENT, COURSE]);
  codes = (await labels()).map((row) => row.q);
  file = readTopicFile({ dinh_dang: TOPICS_FORMAT, mon: 'vat-ly', dot: BATCH,
    chuyen_de: [{ ma: 'vat-ly-nhiet', ten: 'Nhiệt' }, { ma: 'vat-ly-khi', ten: 'Khí' }, { ma: 'vat-ly-nhiet.tinh', ten: 'Tính toán', cha: 'vat-ly-nhiet' }, { ma: 'vat-ly-khi.nho', ten: 'Nhận biết', cha: 'vat-ly-khi' }],
    cau: codes.slice(1).map((code, index) => [code, index % 2 ? 'vat-ly-khi.nho' : 'vat-ly-nhiet.tinh', index % 4 + 1]) });
});

test('tệp trùng câu, trùng mã hoặc sai định dạng bị chặn', () => {
  const base = { dinh_dang: TOPICS_FORMAT, mon: 'vat-ly', dot: 'x', chuyen_de: [{ ma: 'vat-ly-a', ten: 'A' }], cau: [['Q1', 'vat-ly-a', 1]] };
  assert.throws(() => readTopicFile({ ...base, dinh_dang: 'khac' }), /định dạng/);
  assert.throws(() => readTopicFile({ ...base, cau: [...base.cau, ...base.cau] }), /hai lần/);
  assert.throws(() => readTopicFile({ ...base, chuyen_de: [...base.chuyen_de, ...base.chuyen_de] }), /trùng/);
});

test('chặn câu của môn khác, chuyên đề mang mã môn khác, độ khó lạ', async () => {
  await assert.rejects(run(false, { ...file, questions: [{ q: 'HH26-01-01', topic: 'vat-ly-nhiet', difficulty: 1 }] }), /không thuộc môn/);
  await assert.rejects(run(false, { ...file, questions: [{ q: codes[0], topic: 'vat-ly-nhiet', difficulty: 5 }] }), /sai độ khó/);
  await assert.rejects(run(false, { ...file, topics: [{ code: 'hoa-hoc-este', title: 'Ester', parent: null, position: 1 }], questions: [] }), /sai mã/);
});

test('chạy thử chỉ đếm; ghi thật đổi nhãn, không đổi đề, câu, đáp án; chạy lại không ghi thêm', async () => {
  const before = await labels(); const same = await content();
  const plan = await run(false);
  assert.deepEqual([plan.topics_added, plan.moved, plan.difficulty, plan.same, plan.left], [4, codes.length - 1, codes.length - 1, 0, 1]);
  assert.deepEqual(await labels(), before);
  await run(true);
  assert.deepEqual((await labels()).slice(1), file.questions.map((item) => ({ q: item.q, topic: item.topic, difficulty: item.difficulty })));
  assert.deepEqual(await content(), same);
  const count = async () => (await rows('select (select count(*)::int from private.approval_batch_items) as items, (select count(*)::int from public.topics) as topics, (select count(*)::int from public.course_topics) as links'))[0];
  const once = await count();
  const again = await run(true);
  assert.deepEqual([again.topics_added, again.topics_changed, again.moved, again.difficulty], [0, 0, 0, 0]);
  assert.deepEqual(await count(), once);
});

test('học sinh luyện được theo chuyên đề và dạng, câu chỉ quản trị xem không lọt vào', async () => {
  const options = await rpc(STUDENT, 'practice_options', { p_course: COURSE });
  assert.deepEqual(options.topics.map((topic) => topic.code).sort(), ['vat-ly-khi', 'vat-ly-khi.nho', 'vat-ly-nhiet', 'vat-ly-nhiet.tinh']);
  assert.ok(options.pool.length > 0);
  await rows('update public.exams set restricted_at = now() where code = $1', [EXAM]);
  await rows("update public.exams set status = 'admin_only' where code = $1", [EXAM]);
  assert.deepEqual((await rpc(STUDENT, 'practice_options', { p_course: COURSE })).pool, []);
  await rows("update public.exams set status = 'published', restricted_at = null where code = $1", [EXAM]);
});

test('hoàn tác trả nhãn cũ; câu đã xếp lại sau đợt giữ nguyên; chuyên đề đã có bài làm không bị xóa', async () => {
  const same = await content();
  const attempt = await rpc(STUDENT, 'start_practice', { p_course: COURSE, p_client_id: randomUUID(), p_filter: { topic: 'vat-ly-nhiet', count: 2 }, p_seed: null, p_preview: false });
  assert.ok(attempt);
  const moved = file.questions.find((item) => item.topic === 'vat-ly-khi.nho').q;
  await rows("update private.question_topics set topic_id = (select id from public.topics where code = 'vat-ly-khi') where question_id = (select id from private.questions where external_id = $1)", [moved]);
  await rows('select private.undo_batch($1)', [BATCH]);
  const after = new Map((await labels()).map((row) => [row.q, row]));
  assert.equal(after.get(moved).topic, 'vat-ly-khi');
  for (const item of file.questions) if (item.q !== moved) assert.deepEqual([after.get(item.q).topic, after.get(item.q).difficulty], ['chua-phan-loai', null], item.q);
  assert.deepEqual((await rpc(STUDENT, 'practice_options', { p_course: COURSE })).topics, []);
  const left = (await rows("select code from public.topics where code like 'vat-ly-%' order by code")).map((row) => row.code);
  assert.ok(left.includes('vat-ly-khi') && !left.includes('vat-ly-nhiet.tinh'), left.join());
  assert.deepEqual(await content(), same);
  await assert.rejects(run(true), /đã hoàn tác/);
});

test('học sinh và khách không gọi được hàm nhập', async () => {
  for (const user of [STUDENT, ADMIN]) await assert.rejects(rpc(user, 'import_topics', { p_batch: 'x', p_note: 'x', p_subject: 'vat-ly', p_topics: '[]', p_questions: '[]' }), /permission denied/);
});
