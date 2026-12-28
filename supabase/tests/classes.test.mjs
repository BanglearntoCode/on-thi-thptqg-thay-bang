/** Lớp học: hai lớp giả, một học sinh ở cả hai, hai giáo viên, một quản trị. Nhập danh sách, chuyển lớp, nguồn quyền, bài giao, báo cáo ba môn. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { imageTopic, textExam } from '../../tests/fixtures/image-exam.mjs';
import { id as physicsId, KEYS, kindOf, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { keyOf, readingExam } from '../../tests/fixtures/reading-exam.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { importEnglish } from '../../tools/import-english.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
// H có quyền Toán riêng, quyền Lý qua lớp A. BOTH ở cả hai lớp. MATH dạy Toán lớp A; PHYSICS dạy Lý, Toán lớp B và được giao bài.
const [ADMIN, H, BOTH, THREE, MATH, PHYSICS, LATE] = ['d1', 'a1', 'a2', 'a3', 'f1', 'f2', 'a9'].map(user);
const mail = (name) => `${name}@giả.example`.replace('giả', 'gia');
const MATH_EXAM = 'reading:exam:GIAT-03'; const PHYSICS_EXAM = 'standard:exam:VL26-01';
let db; let rows; let A; let B;

const call = (userId, name, args = {}, { role = userId ? 'authenticated' : 'service_role' } = {}) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1' }) : '']);
  await tx.exec(`set local role ${role}`);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && !['p_resources', 'p_checked'].includes(key) ? JSON.stringify(args[key]) : args[key]));
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
});
const denied = (promise, code) => assert.rejects(promise, (error) => error.code === `PT${code}` || (console.error(error.message), false));
const reasons = async (who) => (await call(who, 'study_access', { p_resources: [MATH_EXAM, PHYSICS_EXAM] })).map((item) => item.access_reason);
const members = async (id, args = {}) => (await call(ADMIN, 'admin_class_members', { p_class: id, ...args }));
const at = (hours) => new Date(Date.now() + hours * 3600e3).toISOString();
const change = async (list, { job = randomUUID() } = {}) => {
  const preview = await call(ADMIN, 'admin_change_members', { p_rows: list, p_job: job });
  return { preview, result: await call(ADMIN, 'admin_change_members', { p_rows: list, p_job: job, p_apply: true, p_expected: preview.digest }) };
};

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec('alter table auth.users add column email text, add column email_confirmed_at timestamptz');
  for (const [id, name] of [[ADMIN, 'quantri'], [H, 'h'], [BOTH, 'both'], [THREE, 'ba'], [MATH, 'gvtoan'], [PHYSICS, 'gvly']]) {
    await rows('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [id, mail(name)]);
    await rows('update public.profiles set full_name = $2 where user_id = $1', [id, name]);
  }
  await rows("insert into public.user_roles (user_id, role) values ($1, 'admin'), ($2, 'teacher'), ($3, 'teacher')", [ADMIN, MATH, PHYSICS]);
  const rpc = (name, args) => call(null, name, args);
  await importEnglish({ rpc, exams: [readingExam()], apply: true, log: () => {} });
  await importMath({ rpc, exams: [imageTopic('TOAN-CD01'), textExam('GIAT-03')], apply: true, log: () => {} });
  const { packageDir, reviewDir } = writePhysicsPackage();
  const uploads = new Map();
  await importPackage({ content: readPhysicsPackage(packageDir, reviewDir), apply: true, log: () => {}, client: { rpc, hash: async (bucket, name) => uploads.get(name) ?? null,
    upload: async (bucket, name, data) => { uploads.set(name, createHash('sha256').update(data).digest('hex')); } } });
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update private.thpt_exams set status = 'published'");
  await rows("update public.courses set status = 'active' where engine = 'reading'");
  for (let position = 1; position <= 28; position += 1) {
    const { proposals } = await call(ADMIN, 'admin_question', { p_question: physicsId(1, position) });
    await call(ADMIN, 'admin_finish_review', { p_question: physicsId(1, position), p_proposal: proposals[0].id, p_checked: ['a', 'b', 'c', 'd'] });
  }
  await call(ADMIN, 'admin_confirm_exam_note', { p_exam: 'VL26-01', p_text: 'Cho biết: $R = 8{,}31$' });
  await call(ADMIN, 'admin_confirm_rights', { p_exam: 'VL26-01' });
  await call(ADMIN, 'admin_set_exam_status', { p_exam: 'VL26-01', p_status: 'published', p_confirm_settings: true });
  await call(ADMIN, 'admin_set_course_status', { p_course: 'vat-ly-2026', p_status: 'active' });
  A = await call(ADMIN, 'admin_create_class', { p_name: 'A', p_year: '2098-2099' });
  B = await call(ADMIN, 'admin_create_class', { p_name: 'B', p_year: '2098-2099' });
  await call(ADMIN, 'admin_grant_course', { p_course: 'toan-de-thi-2026', p_student: H });
  await call(ADMIN, 'admin_grant_course', { p_course: 'vat-ly-2026', p_class: A });
  await call(ADMIN, 'admin_grant_subject', { p_subject: 'toan', p_class: B });
  await call(ADMIN, 'admin_grant_subject', { p_subject: 'tieng-anh', p_class: B });
  await call(ADMIN, 'admin_assign_teacher', { p_class: A, p_teacher: MATH, p_subject: 'toan' });
  for (const subject of ['vat-ly', 'toan', 'tieng-anh']) await call(ADMIN, 'admin_assign_teacher', { p_class: B, p_teacher: PHYSICS, p_subject: subject });
});

describe('nhập danh sách', () => {
  const list = [
    { line: 2, email: mail('H').toUpperCase(), class: 'A', year: '2098-2099' }, { line: 3, email: mail('both'), class: 'a' }, { line: 4, email: mail('both'), class: 'B' },
    { line: 5, email: mail('h'), class: 'A' }, { line: 6, email: mail('ba'), class: '12Z' }, { line: 7, email: mail('chuaco'), class: 'A' }, { line: 8, email: 'không phải email', class: 'A' },
  ];
  test('xem trước đếm đúng thêm, bỏ qua, chờ, lỗi và không ghi gì', async () => {
    const plan = await call(ADMIN, 'admin_change_members', { p_rows: list, p_job: randomUUID() });
    assert.deepEqual(plan.counts, { add: 3, move: 0, wait: 1, skip: 1, error: 2 });
    assert.deepEqual(plan.rows.map((row) => row.action), ['add', 'add', 'add', 'skip', 'error', 'wait', 'error']);
    assert.match(plan.rows[4].message, /Không có lớp "12Z"/);
    assert.equal((await members(A)).total, 0);
  });
  test('ghi rồi gửi lặp cùng mã không làm lại; nhập lại tệp thì bỏ qua hết', async () => {
    const job = randomUUID();
    const { preview, result } = await change(list, { job });
    assert.equal(result.applied, true);
    const again = await call(ADMIN, 'admin_change_members', { p_rows: list, p_job: job, p_apply: true, p_expected: preview.digest });
    assert.equal(again.repeated, true);
    assert.deepEqual([(await members(A)).total, (await members(B)).total, (await members(A)).waiting.length], [2, 1, 1]);
    assert.deepEqual((await change(list)).result.counts, { add: 0, move: 0, wait: 0, skip: 5, error: 2 });
    assert.equal((await rows('select count(*)::int as n from public.class_students'))[0].n, 3);
  });
  test('danh sách đổi sau khi xem trước thì phải xem lại', async () => {
    await denied(call(ADMIN, 'admin_change_members', { p_rows: list, p_job: randomUUID(), p_apply: true, p_expected: 'cũ' }), 409);
  });
  test('người đang chờ tự vào lớp khi email được xác nhận, email chưa xác nhận thì không', async () => {
    await rows('insert into auth.users (id, email) values ($1, $2)', [LATE, mail('chuaco')]);
    assert.equal((await members(A)).total, 2);
    await rows('update auth.users set email_confirmed_at = now() where id = $1', [LATE]);
    const after = await members(A);
    assert.deepEqual([after.total, after.waiting.length], [3, 0]);
    await call(ADMIN, 'admin_remove_student', { p_class: A, p_student: LATE });
  });
  test('tìm và phân trang trong lớp', async () => {
    assert.deepEqual((await members(A, { p_search: 'BOTH' })).items.map((item) => [item.name, item.other_classes]), [['both', ['B']]]);
    const page = await members(A, { p_limit: 1, p_offset: 1 });
    assert.deepEqual([page.total, page.items.length], [2, 1]);
  });
});

describe('nguồn quyền', () => {
  test('H chuyển từ A sang B: giữ Toán riêng, mất Lý, được Anh; xem trước nói đúng như vậy', async () => {
    assert.deepEqual(await reasons(H), ['ok', 'ok']);
    const { preview } = await change([{ user_id: H, class_id: B, from_class_id: A }]);
    const [row] = preview.rows;
    assert.equal(row.action, 'move');
    assert.equal(row.lost.length, 1); assert.match(row.lost[0], /[Ll]ý/);
    assert.deepEqual(row.gained.toSorted(), ['Cả môn Tiếng Anh', 'Cả môn Toán'], 'cả môn Toán rộng hơn quyền riêng đang có');
    assert.deepEqual(await reasons(H), ['ok', 'no_access']);
    const { classes } = await call(ADMIN, 'admin_person', { p_user: H });
    assert.deepEqual(classes.map((item) => [item.name, item.left_at === null]), [['B', true], ['A', false]]);
  });
  test('thu hồi một nguồn vẫn còn nguồn khác', async () => {
    const { access } = await call(ADMIN, 'admin_person', { p_user: H });
    const own = access.find((item) => item.class === null);
    assert.deepEqual(await call(ADMIN, 'admin_revoke_impact', { p_rule: own.id }), { students: 1, keep: 1 });
    await call(ADMIN, 'admin_revoke_access', { p_rule: own.id });
    assert.equal((await reasons(H))[0], 'ok', 'còn quyền Toán qua lớp B');
    const shared = access.find((item) => item.title === 'Cả môn Toán');
    assert.deepEqual(await call(ADMIN, 'admin_revoke_impact', { p_rule: shared.id }), { students: 2, keep: 0 });
    await call(ADMIN, 'admin_grant_course', { p_course: 'toan-de-thi-2026', p_student: H });
  });
  test('hết hạn thì mất quyền và không tính là nguồn còn hiệu lực', async () => {
    const rule = await call(ADMIN, 'admin_grant_subject', { p_subject: 'vat-ly', p_student: H, p_expires_at: at(1) });
    assert.equal((await reasons(H))[1], 'ok');
    await rows("update public.access_rules set starts_at = now() - interval '2 days', expires_at = now() - interval '1 day' where id = $1", [rule]);
    assert.equal((await reasons(H))[1], 'no_access');
    assert.equal((await call(ADMIN, 'admin_person', { p_user: H })).access.find((item) => item.id === rule).active, false);
  });
  test('cách tính quyền cho người khác khớp với quyền lúc bắt đầu bài', async () => {
    for (const who of [H, BOTH, THREE]) {
      const own = await reasons(who);
      const [row] = await rows('select private.can_study($1, $2) as math, private.can_study($1, $3) as physics', [who, MATH_EXAM, PHYSICS_EXAM]);
      assert.deepEqual([row.math, row.physics], own.map((reason) => reason !== 'no_access'));
    }
  });
});

describe('bài giao', () => {
  const give = (who, id, args = {}) => call(who, 'save_task', { p_id: id, p_class: B, p_resource: MATH_EXAM, p_opens_at: at(-1), p_due_at: at(24), ...args });
  const [first, late] = [randomUUID(), randomUUID()];
  const mine = async (who, id) => (await call(who, 'my_tasks')).find((item) => item.id === id);

  test('chưa có quyền giao bài thì bị chặn; có rồi thì đúng lớp, đúng môn', async () => {
    await denied(give(PHYSICS, first), 403);
    const [klass] = (await call(ADMIN, 'admin_classes')).filter((item) => item.id === B);
    for (const teacher of klass.teachers) await call(ADMIN, 'admin_set_can_assign', { p_assignment: teacher.id, p_on: true });
    await denied(give(PHYSICS, first, { p_class: A }), 403);
    await denied(give(MATH, first), 403);
    await denied(give(H, first), 403);
    await denied(give(PHYSICS, first, { p_due_at: at(-2) }), 400);
    await give(PHYSICS, first); await give(PHYSICS, first, { p_note: ' Làm nghiêm túc ' });
    const tasks = await call(PHYSICS, 'class_tasks', { p_class: B, p_subject: 'toan' });
    assert.deepEqual(tasks.map((task) => [task.id, task.note, task.students.length]), [[first, 'Làm nghiêm túc', 2]]);
    assert.equal(await mine(THREE, first), undefined, 'học sinh ngoài lớp không thấy');
  });
  test('báo trước học sinh chưa làm được', async () => {
    await change([{ user_id: THREE, class_id: B }]);
    assert.deepEqual((await call(PHYSICS, 'task_readiness', { p_class: B, p_resource: MATH_EXAM })).blocked, []);
    const physics = await call(PHYSICS, 'task_readiness', { p_class: B, p_resource: PHYSICS_EXAM });
    assert.deepEqual(physics.blocked.map((item) => [item.name, item.reason]), [['ba', 'no_access'], ['h', 'no_access']], 'both còn quyền Lý qua lớp A');
  });
  test('bài giao không cấp quyền và không bỏ qua lộ trình', async () => {
    const id = randomUUID();
    await give(PHYSICS, id, { p_resource: PHYSICS_EXAM });
    assert.equal((await reasons(H))[1], 'no_access');
    await denied(call(H, 'start_task', { p_id: id, p_client_id: randomUUID() }), 403);
    await call(ADMIN, 'admin_save_learning_path', { p_subject: 'toan', p_items: [{ resource_id: 'reading:topic:TOAN-CD01', required: true }] });
    await rows("update private.learning_paths set status = 'active' where subject_id = (select id from public.subjects where code = 'toan')");
    await denied(call(H, 'start_task', { p_id: first, p_client_id: randomUUID() }), 403);
    assert.equal((await call(PHYSICS, 'task_readiness', { p_class: B, p_resource: MATH_EXAM })).blocked.length, 3);
    await rows('delete from private.learning_path_students'); await rows("update private.learning_paths set status = 'draft'");
    await call(PHYSICS, 'set_task_status', { p_id: id, p_status: 'archived' });
    assert.equal(await mine(H, id), undefined);
  });
  test('làm trong hạn: tính vào bài giao, vẫn trừ một lượt trong 15 lượt', async () => {
    assert.equal((await mine(H, first)).mine.state, 'todo');
    const started = await call(H, 'start_task', { p_id: first, p_client_id: randomUUID() });
    assert.equal((await mine(H, first)).mine.state, 'in_progress');
    assert.equal((await call(H, 'start_task', { p_id: first, p_client_id: randomUUID() })).id, started.id, 'bấm lại về đúng bài dở');
    await call(H, 'thpt_save_answer', { p_attempt_id: started.id, p_question_id: 'GIAT-03-Q01', p_choice: 'A' });
    await call(H, 'thpt_submit', { p_attempt_id: started.id });
    const { mine: state, access } = await mine(H, first);
    assert.deepEqual([state.state, state.late, state.attempts, access.remaining], ['graded', false, 1, 14]);
  });
  test('sau hạn: mặc định không nhận lượt mới, bài dở làm tiếp được và ghi nộp muộn; cho nộp muộn thì vẫn nhận', async () => {
    const open = await call(BOTH, 'start_task', { p_id: first, p_client_id: randomUUID() });
    await rows("update private.thpt_attempts set started_at = now() - interval '20 minutes' where id = $1", [open.id]);
    await rows("update public.assignments set due_at = now() - interval '10 minutes' where id = $1", [first]);
    await denied(call(THREE, 'start_task', { p_id: first, p_client_id: randomUUID() }), 409);
    assert.equal((await mine(THREE, first)).mine.state, 'overdue');
    assert.equal((await call(BOTH, 'start_task', { p_id: first, p_client_id: randomUUID() })).id, open.id);
    await call(BOTH, 'thpt_save_answer', { p_attempt_id: open.id, p_question_id: 'GIAT-03-Q01', p_choice: 'A' });
    await call(BOTH, 'thpt_submit', { p_attempt_id: open.id });
    assert.deepEqual([(await mine(BOTH, first)).mine.state, (await mine(BOTH, first)).mine.late], ['graded', true]);
    await call(THREE, 'thpt_submit', { p_attempt_id: (await call(THREE, 'thpt_start_exam', { p_exam_id: 'GIAT-03', p_client_id: randomUUID() })).id });
    assert.equal((await mine(THREE, first)).mine.state, 'overdue', 'tự luyện sau hạn không tính cho bài giao');
    await give(PHYSICS, late, { p_late: 'allow' });
    await rows("update public.assignments set opens_at = now() - interval '2 days', due_at = now() - interval '1 day' where id = $1", [late]);
    const { id } = await call(H, 'start_task', { p_id: late, p_client_id: randomUUID() });
    await call(H, 'thpt_submit', { p_attempt_id: id });
    assert.equal((await mine(H, late)).mine.late, true);
  });
  test('chưa tới giờ mở thì chưa bắt đầu được', async () => {
    const id = randomUUID();
    await give(PHYSICS, id, { p_opens_at: at(1), p_due_at: at(3) });
    assert.equal((await mine(THREE, id)).can_start, false);
    await denied(call(THREE, 'start_task', { p_id: id, p_client_id: randomUUID() }), 409);
  });
});

describe('báo cáo và lịch sử', () => {
  test('ba môn khớp thống kê của từng học sinh, chỉ có học sinh trong lớp', async () => {
    const english = await call(BOTH, 'thpt_start_exam', { p_exam_id: 'GIA26-01', p_client_id: randomUUID() });
    await call(BOTH, 'thpt_save_answer', { p_attempt_id: english.id, p_question_id: english.sections[0].questions[0].id, p_choice: keyOf(1) });
    await call(BOTH, 'thpt_submit', { p_attempt_id: english.id });
    const physics = await call(BOTH, 'start_attempt', { p_exam: 'VL26-01', p_client_id: randomUUID() });
    const { items } = await call(BOTH, 'attempt_content', { p_attempt: physics });
    assert.equal(kindOf(1), 'single');
    await call(BOTH, 'save_response', { p_attempt: physics, p_item: items[0].id, p_answer: { option: KEYS.single }, p_revision: 0 });
    await call(BOTH, 'submit_attempt', { p_attempt: physics });
    for (const subject of ['toan', 'vat-ly', 'tieng-anh']) {
      const board = await call(PHYSICS, 'class_board', { p_class: B, p_subject: subject });
      const { students } = await call(PHYSICS, 'class_stats', { p_class: B, p_subject: subject });
      assert.deepEqual(board.students.map((item) => item.name), ['ba', 'both', 'h']);
      let total = 0;
      for (const student of students) {
        const stats = await call(student.id, 'study_stats', { p_subject: subject });
        const cells = board.cells.filter((cell) => cell.student === student.id);
        const sum = (key) => cells.reduce((value, cell) => value + cell[key], 0);
        const all = (key) => stats.attempts.exam[key] + stats.attempts.topic[key];
        assert.deepEqual([sum('attempts'), sum('graded'), sum('pending'), sum('doing')], [all('created'), all('graded'), all('pending'), all('created') - all('submitted')], `${subject} ${student.name}`);
        assert.deepEqual(student.stats, Object.fromEntries(Object.entries(stats).filter(([key]) => key in student.stats)));
        total += sum('attempts');
      }
      assert.ok(total > 0, subject);
      assert.ok(board.cells.every((cell) => cell.submitted.length === cell.graded + cell.pending));
      assert.ok(board.cells.every((cell) => board.resources.some((item) => item.resource_id === cell.resource)));
    }
  });
  test('giáo viên lớp A không thấy H sau khi chuyển lớp; xem được bài đã nộp của đúng học sinh, đúng môn', async () => {
    const board = await call(MATH, 'class_board', { p_class: A, p_subject: 'toan' });
    assert.deepEqual(board.students.map((item) => item.name), ['both']);
    for (const subject of ['vat-ly', 'tieng-anh']) await denied(call(MATH, 'class_board', { p_class: A, p_subject: subject }), 403);
    await denied(call(MATH, 'class_board', { p_class: B, p_subject: 'toan' }), 403);
    await denied(call(H, 'class_board', { p_class: B, p_subject: 'toan' }), 403);
    const [mineH] = (await call(PHYSICS, 'class_board', { p_class: B, p_subject: 'toan' })).cells.filter((cell) => cell.student === H);
    assert.equal((await call(PHYSICS, 'thpt_get_attempt', { p_attempt_id: mineH.attempt_id })).student, 'h');
    for (const who of [MATH, THREE]) await assert.rejects(call(who, 'thpt_get_attempt', { p_attempt_id: mineH.attempt_id }), /KHONG_TIM_THAY_BAI_LAM/);
    const [open] = [await call(H, 'thpt_start_exam', { p_exam_id: 'GIA26-01', p_client_id: randomUUID() })];
    await assert.rejects(call(PHYSICS, 'thpt_get_attempt', { p_attempt_id: open.id }), /KHONG_TIM_THAY_BAI_LAM/, 'bài đang làm thì giáo viên chưa xem được');
    await assert.rejects(call(PHYSICS, 'thpt_save_answer', { p_attempt_id: mineH.attempt_id, p_question_id: 'GIAT-03-Q01', p_choice: 'B' }), /KHONG_TIM_THAY_BAI_LAM/);
  });
  test('lịch sử vào ra lớp, quyền, phân công, giao bài truy được theo lớp và theo người', async () => {
    const byClass = await call(ADMIN, 'admin_class_history', { p_class: B });
    for (const event of ['join', 'grant', 'assign_teacher', 'change_teacher', 'give_task']) assert.ok(byClass.items.some((item) => item.event === event), event);
    const byPerson = await call(ADMIN, 'admin_class_history', { p_user: H });
    assert.ok(byPerson.items.some((item) => item.event === 'leave' && item.class === 'A' && item.actor === 'quantri'));
    assert.ok(byPerson.items.some((item) => item.event === 'revoke'));
    await denied(call(PHYSICS, 'admin_class_history', { p_class: B }), 403);
  });
  test('quyền quản lý lớp không mở ngân hàng câu hỏi', async () => {
    await denied(call(PHYSICS, 'admin_question', { p_question: physicsId(1, 1) }), 403);
    assert.equal((await call(ADMIN, 'teacher_classes')).length, 2);
    assert.deepEqual((await call(PHYSICS, 'teacher_classes')).map((item) => [item.name, item.subjects.length]), [['B', 3]]);
  });
});
