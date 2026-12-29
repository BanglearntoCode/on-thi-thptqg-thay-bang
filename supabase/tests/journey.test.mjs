/** Trọn hành trình của một học sinh mới, từ khách tới lúc giáo viên xem kết quả. Mọi bước gọi đúng hàm mà trang web gọi. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import { KEYS } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createDemo, NEWCOMER, TEACHER } from '../../tests/ui/demo-data.mjs';

let demo; let rows; let rpc;
const me = (name, args) => rpc(NEWCOMER, name, args);
const guest = (name, args = {}) => demo.db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', '', true)");
  await tx.exec('set local role anon');
  const keys = Object.keys(args);
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].v;
});
const listOf = (data) => data.items ?? data.sections.flatMap((section) => section.questions);
const answer = (question) => (question.type === 'single_choice' ? { option: KEYS.single } : question.type === 'true_false_group' ? { statements: KEYS.tf } : { text: KEYS.short });
const keyOf = async (id) => (await rows('select correct from private.thpt_answers where question_id = $1', [id]))[0].correct;
const wrongOf = (correct) => (/^[A-D]$/.test(correct) ? (correct === 'D' ? 'C' : 'D') : /^[TF]/.test(correct) ? 'TTTT' : '99');
const fill = async (data) => Object.fromEntries(await Promise.all(listOf(data).map(async (question) => [question.id, data.engine === 'reading' ? await keyOf(question.id) : answer(question)])));

/** Làm hết một lượt rồi nộp. right: số câu đầu trả lời đúng. */
async function solve({ engine, id }, right = Infinity) {
  if (engine === 'standard') {
    for (const item of (await me('attempt_content', { p_attempt: id })).items) await me('save_response', { p_attempt: id, p_item: item.id, p_answer: answer(item), p_revision: 0 });
    return me('submit_attempt', { p_attempt: id });
  }
  for (const [index, question] of listOf(await me('thpt_get_attempt', { p_attempt_id: id })).entries()) {
    const correct = await keyOf(question.id);
    await me('thpt_save_answer', { p_attempt_id: id, p_question_id: question.id, p_choice: index < right ? correct : wrongOf(correct) });
  }
  return me('thpt_submit', { p_attempt_id: id });
}

before(async () => {
  demo = await createDemo();
  ({ rows, rpc } = demo);
  await rows("update private.solutions s set content = private.text_blocks('Lời giải bằng chữ') where exists (select 1 from private.media_ids(s.content))");
  await rows("insert into private.public_choices (subject_id, engine, question, is_public) select q.subject_id, 'standard', q.external_id, true from private.questions q join public.subjects s on s.id = q.subject_id where s.code = 'vat-ly' on conflict do nothing");
});

test('khách làm ba bài đầu vào, đăng nhập, học miễn phí, thách bạn, dùng mã học, được giao bài, giáo viên xem kết quả', async () => {
  // Khách: ba bài đầu vào, không cần tài khoản.
  const entries = [];
  for (const subject of ['toan', 'vat-ly', 'tieng-anh']) {
    const content = await guest('trial_content', { p_subject: subject });
    const answers = await fill(content);
    const result = await guest('trial_submit', { p_subject: subject, p_answers: answers });
    assert.equal(result.correct, result.count, subject);
    entries.push({ client_id: randomUUID(), subject, track: '', answers, seconds: 300 });
  }

  // Đăng nhập: kết quả vào tài khoản.
  await me('save_study_choice', { p_subjects: ['vat-ly', 'tieng-anh'] });
  assert.deepEqual((await me('entry_save', { p_results: entries })).saved.sort(), ['tieng-anh', 'toan', 'vat-ly']);

  // Đề miễn phí, rồi sửa đúng các câu sai của bài đó. Đề khác vẫn cần mã học.
  const { id: free } = await me('thpt_start_exam', { p_exam_id: 'GIAT-04', p_client_id: randomUUID() });
  await assert.rejects(me('thpt_start_exam', { p_exam_id: 'GIAT-03', p_client_id: randomUUID() }));
  await solve({ engine: 'reading', id: free }, 2);
  assert.ok((await me('result_review', { p_attempt: free })).fix > 0);
  await solve(await me('start_result_practice', { p_attempt: free, p_client_id: randomUUID() }));
  assert.ok((await me('notebook', { p_subject: 'toan' })).schedule);

  // Nhiệm vụ hôm nay và lịch học.
  await solve(await me('start_mission', { p_client_id: randomUUID() }));
  assert.equal((await me('mission_today')).state, 'done');
  await me('study_beat');
  assert.equal((await rows('select count(*)::integer as n from private.study_days where user_id = $1', [NEWCOMER]))[0].n, 1);
  assert.ok(await me('study_calendar'));

  // Thách bạn bè; bạn làm không đăng nhập.
  const { code } = await me('challenge_create', { p_subject: 'vat-ly', p_topic: null, p_nickname: 'Cú Đêm 27' });
  const mine = await me('challenge_start', { p_code: code });
  await me('challenge_submit', { p_code: code, p_ticket: mine.ticket, p_answers: await fill(mine) });
  const theirs = await guest('challenge_start', { p_code: code });
  assert.equal((await guest('challenge_submit', { p_code: code, p_ticket: theirs.ticket, p_answers: await fill(theirs) })).correct, 5);

  // Mã học mở lớp; giáo viên giao bài; em làm và nộp.
  const [ticket] = await rpc(ADMIN, 'admin_create_codes', { p_class: demo.klass, p_count: 1, p_days: 30 });
  assert.match(await me('redeem_code', { p_code: ticket }), /12A1/);
  const task = randomUUID();
  await rpc(TEACHER, 'save_task', { p_id: task, p_class: demo.klass, p_resource: 'reading:exam:GIAT-07', p_opens_at: new Date(Date.now() - 60_000).toISOString(), p_due_at: new Date(Date.now() + 86_400_000).toISOString(), p_late: 'block', p_note: '' });
  assert.ok((await me('my_tasks')).some((item) => item.id === task));
  const { id: homework } = await me('thpt_start_exam', { p_exam_id: 'GIAT-07', p_client_id: randomUUID() });
  await solve({ engine: 'reading', id: homework });

  // Giáo viên thấy bài đã nộp của em, đúng điểm.
  const assigned = (await rpc(TEACHER, 'class_tasks', { p_class: demo.klass, p_subject: 'toan' })).find((item) => item.id === task);
  assert.ok(assigned.students.find((student) => student.id === NEWCOMER).submitted_at);
  const board = await rpc(TEACHER, 'class_board', { p_class: demo.klass, p_subject: 'toan' });
  assert.equal(Number(board.cells.find((cell) => cell.student === NEWCOMER && cell.resource === 'reading:exam:GIAT-07').best), 10);
});
