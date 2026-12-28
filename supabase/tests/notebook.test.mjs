/** Sổ câu sai: trạng thái, ghim, gộp câu dùng lại, câu bị sửa hoặc thu hồi, tạo bộ luyện. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { imageTopic, textExam } from '../../tests/fixtures/image-exam.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ONE, TWO, THREE] = ['a1', 'a2', 'a3'].map(user);
const TOPIC = 'reading:topic:TOAN-CD01'; const OTHER = 'reading:topic:toan_cd08';
let db; let rows; let clock = Date.parse('2026-12-01T03:00:00Z');

const call = (userId, name, args = {}) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal: 'aal1' }) : '']);
  await tx.exec(`set local role ${userId ? 'authenticated' : 'service_role'}`);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
});
const denied = (promise, code) => assert.rejects(promise, (error) => error.code === `PT${code}`);
const book = (who, args = {}) => call(who, 'notebook', { p_subject: 'toan', ...args });
const start = (who, args = {}) => call(who, 'start_notebook_practice', { p_subject: 'toan', p_topic: TOPIC, p_count: 10, p_client_id: randomUUID(), ...args });
/** Đọc thẳng thứ tự chọn câu, vẫn với danh tính học sinh để kiểm tra quyền như thật. */
const picksOf = (who, fixed) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who, aal: 'aal1' })]);
  return (await tx.query("select question, reason from private.notebook_picks($1, (select id from public.subjects where code = 'toan'), $2, $3) order by n", [who, TOPIC, fixed])).rows;
});
const attempts = async () => (await rows('select count(*)::int as n from private.thpt_attempts'))[0].n;
/** Trả lời rồi nộp. Mỗi lần nộp cách nhau một giờ để thứ tự rõ ràng. */
async function finish(who, id, answers) {
  for (const [question, choice] of Object.entries(answers)) await call(who, 'thpt_save_answer', { p_attempt_id: id, p_question_id: question, p_choice: choice });
  await call(who, 'thpt_submit', { p_attempt_id: id });
  clock += 3600e3;
  await rows("update private.thpt_attempts set submitted_at = $2::timestamptz, started_at = $2::timestamptz - interval '30 minutes' where id = $1", [id, new Date(clock).toISOString()]);
  return id;
}
const exam = async (who, code, answers) => finish(who, (await call(who, 'thpt_start_exam', { p_exam_id: code, p_client_id: randomUUID() })).id, answers);
const set = async (who, answers) => finish(who, (await call(who, 'thpt_start_set', { p_set_key: 'TOAN-CD01-S1#1', p_client_id: randomUUID() })).id, answers);
const q = (n) => `TOAN-CD01-Q0${String(n).padStart(2, '0')}`;
const one = async (who, question, args = {}) => (await book(who, { p_state: 'all', ...args })).items.find((item) => item.question === question);

before(async () => {
  ({ db, rows } = await createDatabase());
  await rows('insert into auth.users select unnest($1::uuid[])', [[ONE, TWO, THREE]]);
  await importMath({ rpc: (name, args) => call(null, name, args), apply: true, log: () => {}, exams: [imageTopic('TOAN-CD01'), textExam('GIAT-03'), textExam('GIAT-04', { sort: 5004 })] });
  await rows("update private.thpt_questions set copied_from = 'GIAT-03-Q01' where id = 'GIAT-04-Q01'");
  await rows("update private.thpt_exams set status = 'published'");
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update public.courses set status = 'active' where engine = 'reading'");
  for (const who of [ONE, TWO]) await rows("insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code in ('toan-de-thi-2026', 'toan-theo-chuyen-de-2026')", [who]);
});

describe('trạng thái', () => {
  test('sổ trống: không có mục, không tạo được bộ rỗng', async () => {
    const empty = await book(ONE);
    assert.deepEqual([empty.total, empty.items, empty.topics], [0, [], []]);
    await denied(start(ONE), 409);
  });

  test('sai câu A ở đề 1, ghim, đúng A ở đề 2: một mục, hai lần gặp, còn ghim, đã khắc phục; sai lại thì mở lại', async () => {
    const first = await exam(ONE, 'GIAT-03', { 'GIAT-03-Q01': 'B', 'GIAT-03-Q04': 'TFFF' });
    assert.equal((await one(ONE, 'GIAT-03-Q01')).state, 'wrong');
    assert.equal((await one(ONE, 'GIAT-03-Q04')).state, 'partial');
    assert.equal((await one(ONE, 'GIAT-03-Q02')).state, 'blank');
    await call(ONE, 'pin_question', { p_attempt: first, p_position: 1, p_on: true });
    const second = await exam(ONE, 'GIAT-04', { 'GIAT-04-Q01': 'A' });
    const item = await one(ONE, 'GIAT-03-Q01');
    assert.deepEqual([item.state, item.pinned, item.wrong_count], ['fixed', true, 1]);
    assert.deepEqual(item.encounters.map((entry) => [entry.attempt_id, entry.question_id, entry.result]), [[second, 'GIAT-04-Q01', 'right'], [first, 'GIAT-03-Q01', 'wrong']]);
    assert.deepEqual(await call(ONE, 'pinned_positions', { p_attempt: second }), [1], 'ghim theo câu gốc nên hiện ở cả đề dùng lại');
    await exam(ONE, 'GIAT-03', { 'GIAT-03-Q01': 'C' });
    assert.equal((await one(ONE, 'GIAT-03-Q01')).state, 'wrong');
    await exam(ONE, 'GIAT-03', {});
    assert.equal((await one(ONE, 'GIAT-03-Q01')).state, 'wrong', 'bỏ trống không đổi trạng thái');
    const { counts } = await book(ONE);
    assert.equal(counts.pinned, 1);
  });

  test('ghim được cả câu đúng; bỏ ghim thì câu đúng rời sổ', async () => {
    const id = await exam(ONE, 'GIAT-04', { 'GIAT-04-Q02': 'B' });
    assert.equal(await one(ONE, 'GIAT-04-Q02').then((item) => item.state), 'fixed', 'trước đó bỏ trống rồi đúng');
    const other = await exam(TWO, 'GIAT-04', { 'GIAT-04-Q02': 'B' });
    assert.equal(await one(TWO, 'GIAT-04-Q02'), undefined);
    await call(TWO, 'pin_question', { p_attempt: other, p_position: 2, p_on: true });
    assert.equal((await one(TWO, 'GIAT-04-Q02')).state, 'correct');
    await call(TWO, 'pin_question', { p_attempt: other, p_position: 2, p_on: false });
    assert.equal(await one(TWO, 'GIAT-04-Q02'), undefined);
    await denied(call(TWO, 'pin_question', { p_attempt: id, p_position: 1, p_on: true }), 404);
  });

  test('câu chờ đáp án không vào sổ; bài đang làm không vào sổ', async () => {
    await rows("update private.thpt_answers set review_status = 'can_duyet' where question_id = 'GIAT-04-Q03'");
    await exam(TWO, 'GIAT-04', { 'GIAT-04-Q03': 'A' });
    const item = await one(TWO, 'GIAT-04-Q03');
    assert.equal(item.wrong_count, 0, 'chỉ còn lần bỏ trống đã chấm trước đó');
    await rows("update private.thpt_answers set review_status = 'ok' where question_id = 'GIAT-04-Q03'");
    const { id } = await call(TWO, 'thpt_start_exam', { p_exam_id: 'GIAT-04', p_client_id: randomUUID() });
    await call(TWO, 'thpt_save_answer', { p_attempt_id: id, p_question_id: 'GIAT-04-Q02', p_choice: 'C' });
    assert.equal(await one(TWO, 'GIAT-04-Q02'), undefined);
    await denied(call(TWO, 'pin_question', { p_attempt: id, p_position: 1, p_on: true }), 404);
    await call(TWO, 'thpt_submit', { p_attempt_id: id });
  });
});

describe('bộ luyện', () => {
  test('sai, luyện đúng, sai lại; có 4 câu mà chọn 10 thì biết trước; xem sổ không tốn lượt; tải lại ra đúng bộ cũ', async () => {
    await set(ONE, Object.fromEntries(Array.from({ length: 20 }, (_, n) => [q(n + 1), n < 4 ? 'B' : 'A'])));
    const before_ = await attempts();
    const topic = (await book(ONE, { p_topic: TOPIC })).topics.find((item) => item.resource_id === TOPIC);
    assert.deepEqual([topic.ready, topic.ready_all, topic.access.remaining], [4, 4, 14]);
    assert.equal(await attempts(), before_);
    const made = await start(ONE);
    assert.deepEqual(await start(ONE), made, 'bộ đang dở được mở lại, không tạo thêm lượt');
    const [a, b] = [await call(ONE, 'thpt_get_attempt', { p_attempt_id: made.id }), await call(ONE, 'thpt_get_attempt', { p_attempt_id: made.id })];
    const content = (attempt) => attempt.sections.flatMap((part) => part.questions.map((item) => [item.id, item.options, item.content]));
    assert.deepEqual(content(a), content(b));
    assert.deepEqual(content(a).map(([id]) => id).sort(), [1, 2, 3, 4].map(q));
    assert.ok(!JSON.stringify(a).includes('"correct"'), 'chưa nộp thì không có đáp án');
    assert.deepEqual(await rows('select reason, count(*)::int as n from private.practice_picks where attempt_id = $1 group by 1', [made.id]), [{ reason: 'open', n: 4 }]);
    await finish(ONE, made.id, { [q(1)]: 'A', [q(2)]: 'A', [q(3)]: 'B' });
    assert.deepEqual(await Promise.all([1, 2, 3, 4].map(async (n) => (await one(ONE, q(n), { p_topic: TOPIC })).state)), ['fixed', 'fixed', 'wrong', 'wrong']);
    const left = (await book(ONE)).topics.find((item) => item.resource_id === TOPIC);
    assert.deepEqual([left.ready, left.ready_all, left.access.remaining], [2, 4, 13]);
    await set(ONE, { [q(1)]: 'C' });
    assert.equal((await one(ONE, q(1), { p_topic: TOPIC })).state, 'wrong');
  });

  test('ưu tiên: chưa khắc phục trước câu ôn lại, lâu chưa ôn trước; dạng yếu được ghi lý do', async () => {
    const picks = await picksOf(ONE, true);
    assert.deepEqual(picks.map((item) => item.reason), ['open', 'open', 'open', 'review']);
    assert.deepEqual(picks.at(-1).question, q(2));
    await set(ONE, Object.fromEntries(Array.from({ length: 20 }, (_, n) => [q(n + 1), 'D'])));
    const weak = await picksOf(ONE, false);
    assert.ok(weak.length === 20 && weak.every((item) => item.reason === 'weak_skill'));
  });

  test('câu bị sửa nội dung: lịch sử cũ giữ bản cũ và lần sai; câu bị thu hồi: xem được, không đưa vào bộ mới', async () => {
    await rows("update private.thpt_questions set content = jsonb_set(content, '{text}', '\"Nội dung mới\"') where id = $1", [q(5)]);
    await rows("update private.thpt_answers set review_status = 'ok' where question_id = $1", [q(5)]);
    const old = await one(ONE, q(5), { p_topic: TOPIC });
    assert.deepEqual([old.changed, old.state, old.withdrawn], [true, 'wrong', false]);
    await rows("update private.thpt_answers set review_status = 'can_duyet' where question_id = $1", [q(6)]);
    const gone = await one(ONE, q(6), { p_topic: TOPIC });
    assert.equal(gone.withdrawn, true);
    assert.ok(gone.encounters.length > 0);
    const made = await start(ONE, { p_count: 40 });
    const ids = (await call(ONE, 'thpt_get_attempt', { p_attempt_id: made.id })).sections.flatMap((part) => part.questions.map((item) => item.id));
    assert.ok(ids.includes(q(5)) && !ids.includes(q(6)));
    clock = Date.now(); // bộ này làm sau khi câu được sửa
    await finish(ONE, made.id, { [q(5)]: 'A' });
    const pair = (await book(ONE, { p_state: 'all', p_topic: TOPIC })).items.filter((item) => item.question === q(5));
    assert.deepEqual(pair.map((item) => [item.changed, item.state]).sort(), [[true, 'fixed']], 'bản mới làm đúng nên bản cũ cũng đã khắc phục');
    const picks = await picksOf(ONE, false);
    assert.ok(!picks.some((item) => item.question === q(5)), 'đã đúng ở bản mới thì không luyện lại');
  });

  test('bộ lọc và phân trang', async () => {
    const all = await book(ONE, { p_state: 'all' });
    assert.ok(all.total > 20 && all.items.length === 20);
    assert.equal((await book(ONE, { p_state: 'all', p_offset: 20 })).items.length, all.total - 20);
    const part = await book(ONE, { p_state: 'partial' });
    assert.ok(part.items.every((item) => item.state === 'partial') && part.total === part.items.length);
    assert.equal((await book(ONE, { p_state: 'pinned' })).total, 1);
    assert.equal((await book(ONE, { p_topic: OTHER, p_state: 'all' })).items.every((item) => item.question.startsWith('GIAT')), true);
    await rows("update private.thpt_attempts set submitted_at = now() - interval '40 days' where user_id = $1", [TWO]);
    assert.equal((await book(TWO, { p_state: 'all', p_days: 30 })).total, 0);
    await denied(book(ONE, { p_state: 'khac' }), 400);
  });

  test('hết lượt thì không tạo bộ mới, sổ vẫn xem được; mất quyền thì bị chặn', async () => {
    await rows(`insert into private.thpt_attempts (user_id, client_id, mode, question_ids, answer_key, points_per_question, scoring, resource_id, submitted_at, correct_count, score, pending_count, set_key)
      select $1, gen_random_uuid(), 'practice', array['TOAN-CD01-Q001'], '{}', 1, '{}', $2, now(), 0, 0, 0, 'TOAN-CD01-S1#1' from generate_series(1, 15 - private.attempts_used($1, $2))`, [ONE, TOPIC]);
    const count = await attempts();
    await denied(start(ONE), 409);
    assert.equal(await attempts(), count);
    assert.ok((await book(ONE)).total > 0);
    await rows('delete from public.access_rules where student_id = $1', [ONE]);
    await denied(start(ONE), 403);
    assert.ok((await book(ONE)).total > 0, 'lịch sử vẫn xem được');
  });

  test('học sinh khác không thấy và không ghim được; khách bị từ chối; bảng riêng không đọc thẳng được', async () => {
    assert.equal((await book(THREE)).total, 0);
    await denied(call(null, 'notebook', { p_subject: 'toan' }), 401);
    await assert.rejects(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query('select * from private.question_pins'); }), /permission denied/);
  });
});
