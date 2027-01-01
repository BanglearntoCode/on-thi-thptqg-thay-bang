/** Trang TSA, HSA: danh sách kỳ thi, cấp quyền cả gói, đề trọn bộ miễn phí, công tắc của quản trị. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { createSet, PARTS } from '../../tests/fixtures/program-set.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [STUDENT, OTHER, ADMIN] = ['a1', 'a2', 'd1'].map(user);
const ONE = ['single_choice', 'single_choice'];
let db; let rows; let paper; let second;

const call = (userId, name, args = {}) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1' }) : '']);
  await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, Object.values(args))).rows[0].v;
});
const home = (userId = STUDENT) => call(userId, 'program_home', { p_program: 'tsa' });

before(async () => {
  const database = await createDatabase();
  ({ db, rows } = database);
  await db.exec(readFileSync(new URL('fixtures.sql', import.meta.url), 'utf8'));
  await rows('delete from public.access_rules');
  paper = await createSet(rows, { plan: [ONE, ONE, ONE] });
  second = await createSet(rows, { code: 'GIA27-02', plan: [ONE, ONE, ONE] });
});

test('khách và học sinh chỉ thấy kỳ thi sắp mở hoặc đang mở; kỳ thi chưa mở thì không vào trang được', async () => {
  const list = async (who) => (await call(who, 'program_list')).map(({ code, status }) => `${code}:${status}`);
  assert.deepEqual(await list(null), ['tsa:active']);
  assert.deepEqual(await list(ADMIN), ['tsa:active', 'hsa:hidden']);
  await call(ADMIN, 'admin_set_program_status', { p_program: 'hsa', p_status: 'coming_soon' });
  assert.deepEqual(await list(STUDENT), ['tsa:active', 'hsa:coming_soon']);
  await assert.rejects(call(STUDENT, 'program_home', { p_program: 'hsa' }), /chưa mở/);
  assert.deepEqual((await call(ADMIN, 'program_home', { p_program: 'hsa' })).parts, []);
  await call(ADMIN, 'admin_set_program_status', { p_program: 'tsa', p_status: 'hidden' });
  await assert.rejects(home(), /chưa mở/);
  await call(ADMIN, 'admin_set_program_status', { p_program: 'tsa', p_status: 'active' });
  await assert.rejects(call(STUDENT, 'admin_set_program_status', { p_program: 'tsa', p_status: 'hidden' }), /quyền quản trị/);
});

describe('quyền học', () => {
  const rules = () => rows('select s.code, r.expires_at::date::text as until from public.access_rules r join public.subjects s on s.id = r.subject_id where r.student_id = $1 order by s.position', [STUDENT]);
  test('một lần cấp mở đủ ba phần, cùng ngày hết hạn; cấp lại thì thay hạn cũ', async () => {
    assert.equal((await home()).has_access, false);
    assert.deepEqual((await home()).sets.map((set) => set.refusal), ['no_access', 'no_access']);
    assert.equal(await call(ADMIN, 'admin_grant_program', { p_program: 'tsa', p_student: STUDENT, p_expires_at: '2027-05-30T00:00:00Z' }), 3);
    await call(ADMIN, 'admin_grant_program', { p_program: 'tsa', p_student: STUDENT, p_expires_at: '2027-06-30T00:00:00Z' });
    assert.deepEqual(await rules(), PARTS.map((code) => ({ code, until: '2027-06-30' })));
    assert.equal((await home()).has_access, true);
    assert.deepEqual((await home()).sets.map((set) => set.refusal), [null, null]);
    await assert.rejects(call(ADMIN, 'admin_grant_program', { p_program: 'hsa', p_student: STUDENT }), /chưa có phần thi/);
    await assert.rejects(call(ADMIN, 'admin_grant_program', { p_program: 'tsa' }), /Chọn một lớp/);
    await assert.rejects(call(STUDENT, 'admin_grant_program', { p_program: 'tsa', p_student: STUDENT }), /quyền quản trị/);
  });

  test('gói TSA không mở môn tốt nghiệp, gói tốt nghiệp không mở TSA', async () => {
    assert.ok((await call(STUDENT, 'study_home')).every((entry) => entry.granted === 0));
    await rows('insert into public.access_rules (student_id, subject_id) select $1, id from public.subjects where program_id is null', [OTHER]);
    assert.deepEqual((await home(OTHER)).sets.map((set) => set.refusal), ['no_access', 'no_access']);
    assert.ok((await home(OTHER)).parts.every((part) => part.exams.every((exam) => exam.state === 'locked')));
  });

  test('thu hồi cả gói', async () => {
    assert.equal(await call(ADMIN, 'admin_revoke_program', { p_program: 'tsa', p_student: STUDENT }), 3);
    assert.deepEqual(await rules(), []);
  });
});

test('khách xem được tên đề miễn phí của kỳ thi đang mở; bỏ miễn phí hoặc ẩn kỳ thi thì hết; không kèm câu hỏi', async () => {
  assert.deepEqual(await call(null, 'program_free'), []);
  await call(ADMIN, 'admin_set_free_set', { p_set: paper.code, p_free: true });
  const list = await call(null, 'program_free');
  assert.deepEqual(list.map(({ program, subject }) => `${program}:${subject}`), PARTS.map((code) => `tsa:${code}`));
  assert.deepEqual(Object.keys(list[0].free).toSorted(), ['code', 'engine', 'minutes', 'questions', 'title']);
  assert.ok((await call(OTHER, 'program_free')).every(({ free }) => free.access.allowed_actions.includes('start')));
  await call(ADMIN, 'admin_set_program_status', { p_program: 'tsa', p_status: 'hidden' });
  assert.deepEqual(await call(null, 'program_free'), []);
  await call(ADMIN, 'admin_set_program_status', { p_program: 'tsa', p_status: 'active' });
  await call(ADMIN, 'admin_set_free_set', { p_set: paper.code, p_free: false });
  assert.deepEqual(await call(null, 'program_free'), []);
  assert.equal(await call(null, 'practice_topic_count', { p_course: 'khong-co' }), 0);
});

test('đề trọn bộ miễn phí: ai cũng làm được đủ ba phần, đề khác vẫn khóa; bỏ miễn phí thì khóa lại', async () => {
  await call(ADMIN, 'admin_set_free_set', { p_set: paper.code, p_free: true });
  const { sets, parts } = await home();
  assert.deepEqual(sets.map((set) => [set.free, set.refusal]), [[true, null], [false, 'no_access']]);
  assert.deepEqual(parts.map((part) => part.exams.map((exam) => exam.free)), [[true, false], [true, false], [true, false]]);
  assert.deepEqual((await call(ADMIN, 'admin_programs'))[0].sets.map((set) => set.free), [true, false]);

  const attempt = await call(STUDENT, 'start_set', { p_set: paper.code, p_client_id: randomUUID() });
  assert.equal((await home()).sets[0].open_attempt, attempt);
  const part = await call(STUDENT, 'enter_set_part', { p_attempt: attempt, p_slot: 1 });
  const { items } = await call(STUDENT, 'attempt_content', { p_attempt: part });
  await call(STUDENT, 'save_response', { p_attempt: part, p_item: items[0].id, p_answer: JSON.stringify({ option: 'B' }), p_revision: 0 });
  await call(STUDENT, 'stop_set', { p_attempt: attempt });
  const [set] = (await home()).sets;
  assert.deepEqual([set.open_attempt, set.questions, set.remaining, set.history.map(({ correct, status }) => [correct, status])], [null, 6, 14, [[1, 'abandoned']]]);

  await call(ADMIN, 'admin_set_free_set', { p_set: paper.code, p_free: false });
  assert.equal((await home()).sets[0].refusal, 'no_access');
});

test('mở và đóng đề trọn bộ: chỉ quản trị, đề con chưa phát hành thì nói rõ lý do', async () => {
  const draft = await createSet(rows, { code: 'GIA27-03', plan: [ONE, ONE, ONE], open: false });
  const { problems } = (await call(ADMIN, 'admin_programs'))[0].sets.find((set) => set.code === draft.code);
  assert.equal(problems.length, 3);
  await assert.rejects(call(ADMIN, 'admin_set_exam_set_status', { p_set: draft.code, p_status: 'published' }), /chưa phát hành/);
  assert.ok(!(await home()).sets.some((set) => set.code === draft.code));
  await call(ADMIN, 'admin_set_exam_set_status', { p_set: second.code, p_status: 'archived' });
  assert.deepEqual((await home()).sets.map((set) => set.code), [paper.code]);
  await assert.rejects(call(STUDENT, 'admin_set_exam_set_status', { p_set: second.code, p_status: 'published' }), /quyền quản trị/);
});
