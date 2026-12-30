/** Buổi thi thử chung trên cả hai kho câu: không lộ đề, đáp án; một lượt; giờ máy chủ; rời màn hình; xếp hạng. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';
import { textExam } from '../../tests/fixtures/image-exam.mjs';
import { KEYS, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { createReadingBackend } from '../../tests/ui/reading-backend.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';

const EXAMS = { toan: 'GIAT-04', 'vat-ly': 'VL26-02' };
const SECRETS = /"(correct|answer|answer_key|explanation|solution|is_correct|score|correct_count)":(?!null|\{\}|"")/;
let db; let rows; let rpc;
const person = (n) => `00000000-0000-0000-0000-0000000c${String(n).padStart(4, '0')}`;
const one = async (sql, args) => (await rows(sql, args))[0];
const denied = (promise, code, message) => assert.rejects(promise, (error) => (error.code === `PT${code}` || error.code === String(code)) && (!message || message.test(error.message)));
const guest = (name, args = {}) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', '', true)");
  await tx.exec('set local role anon');
  const keys = Object.keys(args);
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, Object.values(args))).rows[0].v;
});
const save = (subject, more = {}, id = null) => rpc(ADMIN, 'admin_save_mock', { p_id: id, p_mock: { subject, exam: EXAMS[subject], opens_at: new Date(Date.now() + 3_600_000).toISOString(), minutes: 50, entry_minutes: 15, audience: 'all', ...more } });
/** Đưa buổi thi tới phút thứ `minute` kể từ giờ mở, kèm giờ kết thúc của các bài đã vào. */
async function at(mock, minute) {
  await rows('update private.mocks set opens_at = clock_timestamp() - make_interval(secs => $2::double precision * 60) where id = $1', [mock, minute]);
  await rows('alter table public.attempts disable trigger user');
  await rows('update public.attempts a set started_at = least(a.started_at, m.opens_at), expires_at = private.mock_ends(m) from private.mock_entries e join private.mocks m on m.id = e.mock_id where a.id = e.attempt_id and m.id = $1', [mock]);
  await rows('alter table public.attempts enable trigger user');
  await rows('update private.thpt_attempts a set started_at = least(a.started_at, m.opens_at), deadline_at = private.mock_ends(m) from private.mock_entries e join private.mocks m on m.id = e.mock_id where a.id = e.attempt_id and m.id = $1', [mock]);
}
const join = (mock, who, name, hidden = false) => rpc(who, 'mock_join', { p_id: mock, p_client_id: randomUUID(), p_nickname: name, p_hidden: hidden });
const read = (who, { engine, id }) => (engine === 'reading' ? rpc(who, 'thpt_get_attempt', { p_attempt_id: id }) : rpc(who, 'attempt_content', { p_attempt: id }));
const submit = (who, { engine, id }) => (engine === 'reading' ? rpc(who, 'thpt_submit', { p_attempt_id: id }) : rpc(who, 'submit_attempt', { p_attempt: id }));
/** Trả lời đúng `right` câu đầu, sai các câu sau; count: chỉ trả lời chừng ấy câu. */
async function answer(who, attempt, right, count = Infinity) {
  const data = await read(who, attempt);
  const list = data.items ?? data.sections.flatMap((section) => section.questions);
  for (const [index, question] of list.slice(0, count).entries()) {
    const ok = index < right;
    if (attempt.engine === 'reading') {
      const { correct } = await one('select correct from private.thpt_answers where question_id = $1', [question.id]);
      await rpc(who, 'thpt_save_answer', { p_attempt_id: attempt.id, p_question_id: question.id, p_choice: ok ? correct : /^[TF]{4}$/.test(correct) ? correct.replace(/[TF]/g, (mark) => (mark === 'T' ? 'F' : 'T')) : /^[A-D]$/.test(correct) ? (correct === 'D' ? 'C' : 'D') : '99' });
    } else {
      const value = question.type === 'single_choice' ? { option: ok ? KEYS.single : 'A' } : question.type === 'true_false_group' ? { statements: ok ? KEYS.tf : { a: false, b: true, c: false, d: true } } : { text: ok ? KEYS.short : '99' };
      const result = await rpc(who, 'save_response', { p_attempt: attempt.id, p_item: question.id, p_answer: value, p_revision: question.revision ?? 0 });
      assert.equal(result.status, 'saved');
    }
  }
  return list.length;
}
const leave = (mock, who, seconds = 10, event = randomUUID()) => rpc(who, 'mock_leave', { p_id: mock, p_event: event, p_seconds: seconds });
/** Lần rời trước đã lâu, để lần sau được tính riêng. */
const wait = (mock) => rows("update private.mock_entries set last_left_at = last_left_at - interval '1 hour' where mock_id = $1", [mock]);
const result = (mock, who) => rpc(who, 'mock_result', { p_id: mock });

before(async () => {
  db = (await createReadingBackend([], { mathExams: ['GIAT-03', 'GIAT-04'].map((code, n) => textExam(code, { sort: 5000 + n })) })).db;
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows('update private.exam_notes set confirmed_at = now()');
  for (const step of ['approve', 'open']) await rows(`select private.batch_${step}_standard('thu', 'Dữ liệu giả', $1)`, [['VL26-01', 'VL26-02']]);
  await rows("insert into storage.objects (bucket_id, name) select distinct 'thpt-media', x #>> '{}' from private.thpt_questions q, jsonb_path_query(jsonb_build_array(q.content, q.options), 'strict $.**.path') x where jsonb_typeof(x) = 'string' union select 'thpt-media', content ->> 'img' from private.thpt_questions where content ? 'img'");
  await rows("update public.courses set status = 'active' where engine = 'reading' or code = 'vat-ly-2026'");
  await rows("update public.exams set status = 'admin_only', restricted_at = now() where code = 'VL26-02'");
  await rows("update private.thpt_exams set status = 'draft' where id = 'GIAT-04'");
  await rows('insert into auth.users select unnest($1::uuid[]) on conflict do nothing', [Array.from({ length: 25 }, (_, n) => person(n))]);
});
beforeEach(async () => {
  await rows('delete from private.mocks');
  await rows("delete from private.thpt_attempts where origin = 'mock'");
  await rows("delete from public.attempts where origin = 'mock'");
});

for (const subject of ['toan', 'vat-ly']) {
  describe(`buổi thi môn ${subject}`, () => {
    test('trước giờ mở: không hàm nào trả tên đề, mã đề hay nội dung; không vào được phòng', async () => {
      const mock = await save(subject);
      const { title } = await one(subject === 'toan' ? 'select title from private.thpt_exams where id = $1' : 'select title from public.exams where code = $1', [EXAMS[subject]]);
      for (const text of [await guest('mock_next'), await guest('mock_view', { p_id: mock }), await rpc(STUDENT, 'mock_next'), await rpc(STUDENT, 'mock_view', { p_id: mock })].map((value) => JSON.stringify(value))) {
        assert.ok(text.includes(mock) && text.includes('"waiting"'));
        assert.ok(!text.includes(EXAMS[subject]) && !text.includes(title), 'lộ tên hoặc mã đề');
      }
      await denied(join(mock, STUDENT, 'Cú Đêm'), 409, /Chưa tới giờ/);
      await denied(guest('mock_join', { p_id: mock, p_client_id: randomUUID(), p_nickname: 'Cú Đêm', p_hidden: false }), 42501);
      await denied(result(mock, STUDENT), 404);
      if (subject === 'toan') await assert.rejects(rpc(STUDENT, 'thpt_start_exam', { p_exam_id: EXAMS.toan, p_client_id: randomUUID() }));
      else await denied(rpc(STUDENT, 'start_attempt', { p_exam: EXAMS['vat-ly'], p_client_id: randomUUID() }), 404);
      assert.ok(!JSON.stringify(await rpc(STUDENT, 'study_access', { p_resources: [subject === 'toan' ? `reading:exam:${EXAMS.toan}` : `standard:exam:${EXAMS['vat-ly']}`] })).includes('"start"'));
    });

    test('một lượt, vào lại đúng bài, vào muộn không được bù giờ, không trừ lượt', async () => {
      const mock = await save(subject);
      await at(mock, 10);
      const first = await join(mock, STUDENT, 'Cú Đêm');
      const data = await read(STUDENT, first);
      const left = data.seconds_left ?? (Date.parse(data.expires_at) - Date.parse(data.server_now)) / 1000;
      assert.ok(left <= 40 * 60 && left > 39 * 60, `còn ${left} giây`);
      assert.equal(data.origin, 'mock');
      assert.equal(data.mock, mock);
      assert.ok(!SECRETS.test(JSON.stringify(data)), 'lộ đáp án');
      await denied(join(mock, person(1), 'cú đêm'), 409, /Biệt danh/);
      await at(mock, 16);
      assert.deepEqual(await join(mock, STUDENT, 'Tên Khác'), first);
      await denied(join(mock, person(1), 'Sóc Nhỏ'), 409, /hết hạn vào phòng/);
      assert.equal((await one("select count(*)::int as n from private.study_attempts where user_id = $1 and origin = 'normal'", [STUDENT])).n, 0);
      assert.ok(!JSON.stringify(await rpc(STUDENT, 'my_learning')).includes(first.id), 'bài thi thử chưa xong không nằm trong danh sách bài làm');
    });

    test('nộp sớm: khóa bài, chưa có điểm hay đáp án ở bất kỳ hàm nào cho tới khi buổi thi đóng', async () => {
      const mock = await save(subject);
      await at(mock, 1);
      const attempt = await join(mock, STUDENT, 'Cú Đêm');
      const total = await answer(STUDENT, attempt, 3);
      const sent = await submit(STUDENT, attempt);
      assert.ok(!SECRETS.test(JSON.stringify(sent ?? '')), 'nộp bài trả về điểm');
      const { mine } = await rpc(STUDENT, 'mock_view', { p_id: mock });
      assert.ok(mine.submitted_at);
      const again = await read(STUDENT, attempt);
      assert.ok(!SECRETS.test(JSON.stringify(again).replace(/"answer":\{[^}]*\}/g, '')), 'đọc lại bài thấy đáp án');
      if (subject === 'toan') await assert.rejects(answer(STUDENT, attempt, 1, 1), /./);
      else assert.equal((await rpc(STUDENT, 'save_response', { p_attempt: attempt.id, p_item: again.items[0].id, p_answer: { option: 'A' }, p_revision: again.items[0].revision })).status, 'closed');
      await denied(result(mock, STUDENT), 409, /chưa có kết quả/);
      await assert.rejects(rpc(STUDENT, 'result_review', { p_attempt: attempt.id }));
      if (subject === 'vat-ly') assert.ok(!SECRETS.test(JSON.stringify(await rpc(STUDENT, 'attempt_result', { p_attempt: attempt.id }))));
      assert.ok(!SECRETS.test(JSON.stringify(await rpc(STUDENT, 'my_learning'))));
      await at(mock, 50.1);
      await denied(result(mock, STUDENT), 409);
      await at(mock, 51);
      const done = await result(mock, STUDENT);
      assert.ok(done.score > 0 && done.place === 1 && done.ranked === 1 && done.spread === null);
      assert.equal(done.questions.length, total);
      assert.equal(done.questions[0].right, 1);
      assert.match(JSON.stringify(await rpc(STUDENT, 'result_review', { p_attempt: attempt.id })), /"correct":true/);
      assert.ok(SECRETS.test(JSON.stringify(subject === 'toan' ? await read(STUDENT, attempt) : await rpc(STUDENT, 'attempt_result', { p_attempt: attempt.id }))), 'đóng buổi thi rồi thì xem được đáp án');
    });

    test('rời 3 lần vẫn có hạng, lần thứ 4 thì không; điểm không đổi; quản trị gỡ được', async () => {
      const mock = await save(subject);
      await at(mock, 1);
      const attempt = await join(mock, STUDENT, 'Cú Đêm');
      await answer(STUDENT, attempt, 2);
      await answer(person(1), await join(mock, person(1), 'Sóc Nhỏ'), 1);
      const event = randomUUID();
      assert.deepEqual(await leave(mock, STUDENT, 10, event), { leaves: 1, limit: 3 });
      assert.equal((await leave(mock, STUDENT, 10, event)).leaves, 1, 'gửi lại cùng một lần');
      assert.equal((await leave(mock, STUDENT, 10)).leaves, 1, 'hai sự kiện sát nhau');
      await wait(mock);
      assert.equal((await leave(mock, STUDENT, 2.9)).leaves, 1, 'dưới 3 giây');
      for (const count of [2, 3]) { await wait(mock); assert.equal((await leave(mock, STUDENT)).leaves, count); }
      await at(mock, 51);
      const before = await result(mock, STUDENT);
      assert.deepEqual([before.place, before.ranked, before.is_ranked], [1, 2, true]);
      await rows('update private.mock_entries set leaves = 4 where mock_id = $1 and student_id = $2', [mock, STUDENT]);
      const after = await result(mock, STUDENT);
      assert.deepEqual([after.score, after.place, after.ranked, after.is_ranked], [before.score, null, 1, false]);
      await denied(rpc(STUDENT, 'admin_restore_mock_entry', { p_id: mock, p_student: STUDENT, p_on: true }), 403);
      await rpc(ADMIN, 'admin_restore_mock_entry', { p_id: mock, p_student: STUDENT, p_on: true });
      assert.equal((await result(mock, STUDENT)).place, 1);
    });

    test('hết giờ mà chưa nộp vẫn được chấm; bỏ trắng thì không vào hạng', async () => {
      const mock = await save(subject);
      await at(mock, 1);
      await answer(STUDENT, await join(mock, STUDENT, 'Cú Đêm'), 1);
      await join(mock, person(2), 'Bỏ Trắng');
      await at(mock, 60);
      await rpc(STUDENT, 'mock_next');
      assert.deepEqual((await result(mock, STUDENT)).board.map((row) => row.nickname), ['Cú Đêm']);
      const blank = await result(mock, person(2));
      assert.deepEqual([blank.answered, blank.place, blank.is_ranked, Number(blank.score)], [0, null, false, 0]);
    });
  });
}

test('từ 20 bài mới có phân bố điểm; bảng 10 hạng đầu bỏ bạn chọn ẩn và không có tên thật, email', async () => {
  const mock = await save('vat-ly');
  await at(mock, 1);
  for (let n = 0; n < 20; n += 1) await answer(person(n), await join(mock, person(n), `Bạn số ${n}`, n === 0), n === 0 ? 5 : n % 4, 5);
  await at(mock, 51);
  const mine = await result(mock, person(0));
  assert.equal(mine.spread.length, 10);
  assert.equal(mine.spread.reduce((sum, n) => sum + n, 0), 20);
  assert.equal(mine.place, 1);
  assert.ok(mine.board.length <= 10 && !mine.board.some((row) => row.nickname === 'Bạn số 0'));
  assert.ok(!JSON.stringify(mine).includes('@') && !JSON.stringify(mine).includes(person(1)));
  assert.equal((await rpc(person(0), 'hide_in_mock', { p_id: mock, p_hidden: false })).board[0].nickname, 'Bạn số 0');
  const report = await rpc(ADMIN, 'admin_mock_report', { p_id: mock });
  assert.equal(report.entries.length, 20);
  assert.ok(report.wrong.length > 0 && report.wrong[0].code);
  assert.ok(report.wrong[0].right <= report.wrong.at(-1).right);
});

test('chỉ dành cho người có gói thì tài khoản thường không vào được', async () => {
  const mock = await save('vat-ly', { audience: 'plan' });
  await at(mock, 1);
  await denied(join(mock, person(5), 'Sóc Nhỏ'), 403, /mã học/);
  await rows('insert into public.access_rules (student_id, subject_id) select $1, id from public.subjects where code = $2', [person(5), 'vat-ly']);
  assert.ok((await join(mock, person(5), 'Sóc Nhỏ')).id);
  await rows('delete from public.access_rules where student_id = $1', [person(5)]);
});

test('quản trị: gợi ý đề chưa mở, chặn đề đang mở, giờ đã qua, trùng giờ, sửa sau giờ mở và mở đề khi buổi thi chưa xong', async () => {
  await denied(rpc(STUDENT, 'admin_mocks'), 403);
  const offers = await rpc(ADMIN, 'admin_mock_exams', { p_subject: 'vat-ly' });
  assert.deepEqual(offers.filter((item) => item.problems.length === 0).map((item) => item.code), ['VL26-02']);
  assert.ok(offers[0].is_kept);
  assert.ok((await rpc(ADMIN, 'admin_mock_exams', { p_subject: 'toan' })).some((item) => item.code === 'GIAT-04'));
  await denied(save('vat-ly', { exam: 'VL26-01' }), 400, /chưa mở/);
  await denied(save('toan', { exam: 'GIAT-03' }), 400, /chưa mở/);
  await denied(save('vat-ly', { opens_at: new Date(Date.now() - 1000).toISOString() }), 400);
  await denied(save('vat-ly', { entry_minutes: 50 }), 400);
  const mock = await save('vat-ly');
  await denied(save('toan'), 409, /Trùng giờ/);
  assert.equal(await save('vat-ly', { minutes: 60 }, mock), mock);
  assert.equal((await rpc(ADMIN, 'admin_mocks'))[0].exam, 'VL26-02');
  await denied(rows("update public.exams set status = 'published', restricted_at = null where code = 'VL26-02'"), 409, /thi thử chung/);
  await at(mock, 1);
  await denied(save('vat-ly', { minutes: 60 }, mock), 409);
  await denied(rpc(ADMIN, 'admin_cancel_mock', { p_id: mock }), 409);
});

test('nhắc tôi: bật, tắt, không bật được khi đã mở; hủy buổi thi thì dải ở trang chủ ẩn', async () => {
  const mock = await save('toan');
  await rpc(STUDENT, 'remind_mock', { p_id: mock, p_on: true });
  await rpc(STUDENT, 'remind_mock', { p_id: mock, p_on: true });
  assert.equal((await rpc(STUDENT, 'mock_next')).reminded, true);
  assert.equal((await rpc(ADMIN, 'admin_mocks'))[0].reminders, 1);
  await rpc(STUDENT, 'remind_mock', { p_id: mock, p_on: false });
  assert.equal((await rpc(STUDENT, 'mock_next')).reminded, false);
  await rpc(ADMIN, 'admin_cancel_mock', { p_id: mock });
  assert.equal(await rpc(STUDENT, 'mock_next'), null);
  await denied(rpc(STUDENT, 'remind_mock', { p_id: mock, p_on: true }), 409);
});
