/** Kỳ thi riêng và đề trọn bộ: kỳ thi ẩn, ba phần nối tiếp, giờ của máy chủ, không lộ điểm khi chưa xong cả bộ. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { PROGRAMS } from '../../public/assets/js/config/programs.js';
import { SUBJECTS } from '../../public/assets/js/config/subjects.js';
import { createSet, grantSet, SAMPLES } from '../../tests/fixtures/program-set.mjs';
import { buildProgramSeed, PROGRAM_SEED_FILE } from '../../tools/build-seed.mjs';
import { PROGRAM_TOPICS, topicRows } from '../../tools/program-topics.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [STUDENT, OTHER, TEACHER, ADMIN] = ['a1', 'a2', 'c1', 'd1'].map(user);
const ONE = ['single_choice', 'single_choice'];
let db; let rows; let as; let paper;

const call = (userId, name, args = {}) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1' })]);
  await tx.exec('set local role authenticated');
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].v;
});
const begin = (userId = STUDENT, extra = {}) => call(userId, 'start_set', { p_set: paper.code, p_client_id: randomUUID(), ...extra });
const enter = (attempt, slot, userId = STUDENT) => call(userId, 'enter_set_part', { p_attempt: attempt, p_slot: slot });
const state = (attempt, userId = STUDENT) => call(userId, 'set_state', { p_attempt: attempt });
async function answer(part, right = Infinity, userId = STUDENT) {
  const { items } = await call(userId, 'attempt_content', { p_attempt: part });
  for (const [index, item] of items.entries()) await call(userId, 'save_response', { p_attempt: part, p_item: item.id, p_answer: SAMPLES[item.type][index < right ? 'right' : 'wrong'], p_revision: 0 });
}
/** Đẩy giờ của một bài về quá khứ, thay cho việc chờ thật. */
const elapse = async (part, minutes) => {
  await rows('alter table public.attempts disable trigger guard_attempt');
  await rows('update public.attempts set started_at = started_at - make_interval(mins => $2), expires_at = expires_at - make_interval(mins => $2), submitted_at = submitted_at - make_interval(mins => $2) where id = $1', [part, minutes]);
  await rows('alter table public.attempts enable trigger guard_attempt');
};

before(async () => {
  const database = await createDatabase();
  ({ db, rows, as } = database);
  await db.exec(readFileSync(new URL('fixtures.sql', import.meta.url), 'utf8'));
  paper = await createSet(rows, { plan: [ONE, ONE, ONE] });
  await grantSet(rows, STUDENT);
});

describe('chuyên đề và kỹ năng', () => {
  test('mã không trùng với môn khác, không có số phức, kỹ năng nằm ngoài khóa học và bản đồ chuyên đề', async () => {
    const codes = topicRows().map(([, code]) => code);
    assert.equal(new Set(codes).size, codes.length);
    assert.doesNotMatch(JSON.stringify(PROGRAM_TOPICS), /số phức|so-phuc/i);
    assert.deepEqual(Object.keys(PROGRAM_TOPICS), PROGRAMS.flatMap((program) => program.parts.map((part) => part.code)));
    const [{ count }] = await rows("select count(*)::integer from public.topics t where t.code = any($1) and (t.parent_id is null or exists (select 1 from public.topics p where p.id = t.parent_id and p.subject_id = t.subject_id))", [codes]);
    assert.equal(count, codes.length);
    const catalog = (await rows("select resource_id from private.topic_catalog((select id from public.subjects where code = 'tsa-toan'))")).map((row) => row.resource_id);
    for (const { code } of PROGRAM_TOPICS['tsa-toan'].topics) assert.ok(catalog.includes(`standard:topic:tsa-toan-${code}`), code);
    for (const [code] of PROGRAM_TOPICS['tsa-toan'].skills) assert.ok(!catalog.includes(`standard:topic:tsa-toan-${code}`), code);
  });

  test('kỹ năng chỉ làm chủ đề phụ', async () => {
    const add = (primary, code) => rows('insert into private.question_topics (question_id, topic_id, subject_id, is_primary) select q.id, t.id, t.subject_id, $1 from private.questions q join public.topics t on t.subject_id = q.subject_id and t.code = $2 where q.external_id = $3', [primary, code, 'gia-1001']);
    await assert.rejects(add(true, 'tsa-toan-mo-hinh-hoa'), /Kỹ năng không làm chủ đề chính/);
    await add(false, 'tsa-toan-mo-hinh-hoa');
    await assert.rejects(rows("insert into public.course_topics (course_id, topic_id, subject_id) select c.id, t.id, t.subject_id from public.courses c join public.topics t on t.subject_id = c.subject_id where c.code = 'tsa-toan-2027' and t.code = 'tsa-toan-mo-hinh-hoa'"), /Kỹ năng không làm chủ đề chính/);
  });
});

describe('kỳ thi', () => {
  test('seed khớp programs.js, chạy lại không đổi trạng thái đã bật', async () => {
    assert.equal(readFileSync(PROGRAM_SEED_FILE, 'utf8'), buildProgramSeed(), 'Chạy npm run seed:build');
    await db.exec(buildProgramSeed());
    assert.deepEqual(await rows('select code, status from public.programs order by position'), PROGRAMS.map(({ code }) => ({ code, status: code === 'tsa' ? 'active' : 'hidden' })));
    assert.deepEqual((await rows('select code from public.subjects where program_id is null order by position')).map((row) => row.code), SUBJECTS.map((subject) => subject.code));
  });

  test('đang ẩn thì học sinh không thấy và không vào được dù có quyền, có đề miễn phí; quản trị vẫn thấy', async () => {
    await rows("update public.programs set status = 'hidden' where code = 'tsa'");
    await rows("insert into private.free_exams (subject_id, resource_id) select subject_id, 'standard:exam:' || code from public.exams where code = $1", [paper.exams[0]]);
    for (const table of ['programs', 'exam_sets', 'exam_set_parts']) assert.equal((await as(STUDENT, `select * from public.${table}`)).length, 0, table);
    assert.equal((await as(STUDENT, "select * from public.subjects where code like 'tsa-%'")).length, 0);
    assert.equal((await as(STUDENT, "select * from public.topics where code like 'tsa-%'")).length, 0);
    await assert.rejects(begin(), /Không tìm thấy/);
    await assert.rejects(call(STUDENT, 'start_attempt', { p_exam: paper.exams[0], p_client_id: randomUUID() }), /Bạn chưa được cấp quyền/);
    await assert.rejects(call(STUDENT, 'study_stats', { p_subject: 'tsa-toan' }), /Không tìm thấy/);
    assert.equal((await as(ADMIN, "select * from public.programs where code = 'tsa'", { aal: 'aal2' })).length, 1);
    await rows('delete from private.free_exams');
    await rows("update public.programs set status = 'active' where code = 'tsa'");
    assert.equal((await as(STUDENT, 'select * from public.exam_sets')).length, 1);
  });

  test('môn của kỳ thi không lọt vào danh sách môn nào', async () => {
    const has = (value) => /tsa-/.test(JSON.stringify(value));
    for (const [who, name, args] of [[STUDENT, 'study_home'], [STUDENT, 'trial_home'], [TEACHER, 'teacher_classes'], [ADMIN, 'teacher_classes'], [ADMIN, 'admin_free_exams'], [STUDENT, 'challenge_home'], [STUDENT, 'course_catalog', { p_subject: 'tsa-toan' }]]) {
      assert.equal(has(await call(who, name, args)), false, name);
    }
    await assert.rejects(db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: STUDENT })]);
      await tx.exec('set local role authenticated');
      await tx.query("select public.save_study_choice(array['tsa-toan', 'vat-ly'])");
    }), /ngoài Toán và Ngữ văn/);
  });

  test('đề trọn bộ: sai kỳ thi, thiếu đề con, sửa khi đã mở đều bị chặn', async () => {
    const [{ id }] = await rows("insert into public.exam_sets (program_id, code, title) select id, 'GIA27-90', 'Đề thử ràng buộc' from public.programs where code = 'tsa' returning id");
    await assert.rejects(rows("update public.exam_sets set status = 'published' where id = $1", [id]), /chưa có phần thi/);
    await assert.rejects(rows('insert into public.exam_set_parts (set_id, slot, exam_id) select $1, 1, id from public.exams where code is null or code not like $2 limit 1', [id, 'GIA%']), /đúng kỳ thi/);
    await rows('insert into public.exam_set_parts (set_id, slot, exam_id) select $1, 2, id from public.exams where code = $2', [id, paper.exams[1]]);
    await assert.rejects(rows("update public.exam_sets set status = 'published' where id = $1", [id]), /liên tiếp/);
    await assert.rejects(rows('delete from public.exam_set_parts where set_id = $1', [paper.set]), /đã phát hành/);
    await assert.rejects(rows("update public.exams set status = 'archived' where code = $1", [paper.exams[0]]), /đề trọn bộ đang mở/);
    await rows('delete from public.exam_sets where id = $1', [id]);
  });
});

describe('làm trọn bộ', () => {
  test('không có quyền, thiếu quyền một phần, gọi vào lượt của người khác đều bị từ chối', async () => {
    await assert.rejects(begin(OTHER), /chưa được cấp quyền/);
    await rows("insert into public.access_rules (student_id, subject_id) select $1, id from public.subjects where code = 'tsa-toan'", [OTHER]);
    await assert.rejects(begin(OTHER), /chưa được cấp quyền/);
    const mine = await begin();
    for (const [name, args] of [['set_state', {}], ['enter_set_part', { p_slot: 1 }], ['stop_set', {}]]) await assert.rejects(call(OTHER, name, { p_attempt: mine, ...args }), /Không tìm thấy/);
    assert.equal((await as(OTHER, 'select * from public.exam_set_attempts')).length, 0);
    await assert.rejects(call(STUDENT, 'start_set', { p_set: paper.code, p_client_id: randomUUID(), p_preview: true }), /làm dở/);
    assert.equal(await begin(), mine, 'bấm lại thì vào đúng lượt đang dở');
    await call(STUDENT, 'stop_set', { p_attempt: mine });
    assert.equal((await state(mine)).status, 'abandoned');
  });

  test('hết giờ phần 1 thì khóa và sang phần 2; chưa xong cả bộ thì không hàm nào trả điểm hay đúng sai', async () => {
    const set = await begin();
    await assert.rejects(enter(set, 2), /Chưa tới phần này/);
    const first = await enter(set, 1);
    assert.equal(await enter(set, 1), first, 'tải lại trang thì về đúng bài');
    await answer(first, 1);
    const item = (await call(STUDENT, 'attempt_content', { p_attempt: first })).items[1];
    await elapse(first, 61);
    assert.equal((await call(STUDENT, 'save_response', { p_attempt: first, p_item: item.id, p_answer: { option: 'B' }, p_revision: 1 })).status, 'closed');
    const now = await state(set);
    assert.deepEqual([now.status, now.current_slot, now.parts[0].status], ['in_progress', 2, 'expired']);
    await assert.rejects(enter(set, 1), /không quay lại/);

    const hidden = await call(STUDENT, 'attempt_result', { p_attempt: first });
    assert.equal(hidden.answers_open, false);
    assert.equal(hidden.score, null);
    assert.doesNotMatch(JSON.stringify(hidden), /"is_correct"|"solution"|"detail"/);
    assert.equal((await rows('select count(*)::int as n from public.response_grades where attempt_id = $1', [first]))[0].n, 0);
    assert.equal((await as(STUDENT, `select score from public.attempts where id = '${first}'`))[0].score, null);
    assert.equal((await as(STUDENT, `select * from public.mistakes where subject_id = (select id from public.subjects where code = 'tsa-toan')`)).length, 0);
    assert.doesNotMatch(JSON.stringify(await call(STUDENT, 'my_learning')), new RegExp(first));
    assert.equal((await call(STUDENT, 'result_review', { p_attempt: first })).open, false);

    // Luyện riêng phần 1 trong lúc đang có lượt trọn bộ: hai bài tách nhau.
    const alone = await call(STUDENT, 'start_attempt', { p_exam: paper.exams[0], p_client_id: randomUUID() });
    const second = await enter(set, 2);
    const together = await call(STUDENT, 'start_attempt', { p_exam: paper.exams[1], p_client_id: randomUUID() });
    assert.notEqual(together, second);
    await answer(alone);
    await call(STUDENT, 'submit_attempt', { p_attempt: alone });
    assert.equal(Number((await call(STUDENT, 'attempt_result', { p_attempt: alone })).score), 2);
    assert.equal((await state(set)).current_slot, 2);
    await call(STUDENT, 'submit_attempt', { p_attempt: together });

    await answer(second);
    await call(STUDENT, 'submit_attempt', { p_attempt: second });
    const third = await enter(set, 3);
    await call(STUDENT, 'submit_attempt', { p_attempt: third });
    assert.equal((await state(set)).status, 'submitted');
    const scores = await rows('select set_slot, score::int as score, max_score::int as max_score from public.attempts where set_attempt_id = $1 order by 1', [set]);
    assert.deepEqual(scores, [{ set_slot: 1, score: 1, max_score: 2 }, { set_slot: 2, score: 2, max_score: 2 }, { set_slot: 3, score: 0, max_score: 2 }]);
    const open = await call(STUDENT, 'attempt_result', { p_attempt: first });
    assert.deepEqual([open.answers_open, open.items.map((row) => row.is_correct)], [true, [true, false]]);
    assert.equal((await as(STUDENT, "select * from public.mistakes where subject_id = (select id from public.subjects where code = 'tsa-toan')")).length, 1, 'câu sai vào sổ khi xong cả bộ');
  });

  test('nghỉ giữa hai phần quá 24 giờ thì bộ dừng, phần đã làm được chấm', async () => {
    const set = await begin();
    const first = await enter(set, 1);
    await answer(first);
    await call(STUDENT, 'submit_attempt', { p_attempt: first });
    assert.equal((await state(set)).status, 'in_progress');
    await elapse(first, 25 * 60);
    assert.equal((await state(set)).status, 'abandoned');
    assert.equal(Number((await call(STUDENT, 'attempt_result', { p_attempt: first })).score), 2);
    await assert.rejects(enter(set, 2), /đã kết thúc/);
  });

  test('quản trị làm thử đề chưa mở; bản làm thử không tính lượt', async () => {
    const draft = await createSet(rows, { code: 'GIA27-02', plan: [ONE, ONE, ONE], open: false });
    await assert.rejects(call(STUDENT, 'start_set', { p_set: draft.code, p_client_id: randomUUID() }), /Không tìm thấy/);
    const id = await call(ADMIN, 'start_set', { p_set: draft.code, p_client_id: randomUUID(), p_preview: true });
    assert.ok(await enter(id, 1, ADMIN));
    await call(ADMIN, 'stop_set', { p_attempt: id });
    assert.equal((await state(id, ADMIN)).is_preview, true);
  });
});
