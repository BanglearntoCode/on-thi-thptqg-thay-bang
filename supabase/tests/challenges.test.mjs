/** Link thách đấu 5 câu trên cả hai kho câu: tạo, làm không đăng nhập, bảng điểm, giới hạn, riêng tư. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { before, beforeEach, describe, test } from 'node:test';
import { textExam } from '../../tests/fixtures/image-exam.mjs';
import { KEYS, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { createReadingBackend } from '../../tests/ui/reading-backend.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';

const FRIEND = '00000000-0000-0000-0000-0000000000b7';
const SECRETS = /"(correct|answer|explanation|solution|stem_vi|translation|is_correct|points|detail|creator_id|secret)":/;
let db; let rows; let rpc;

const one = async (sql, args) => (await rows(sql, args))[0];
const guest = (name, args = {}) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', '', true)");
  await tx.exec('set local role anon');
  const keys = Object.keys(args);
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].v;
});
const call = (who, name, args) => (who ? rpc(who, name, args) : guest(name, args));
const denied = (promise, code, message) => assert.rejects(promise, (error) => (error.code === `PT${code}` || error.code === String(code)) && (!message || message.test(error.message)));
const listOf = (data) => data.items ?? data.sections.flatMap((section) => section.questions);
const linkOf = (code) => one('select * from private.challenges where code = $1', [code]);

/** Trả lời đúng `right` câu đầu, các câu sau sai. */
async function answersOf(data, right) {
  const answers = {};
  for (const [index, question] of listOf(data).entries()) {
    const ok = index < right;
    if (data.engine === 'reading') {
      const { correct } = await one('select correct from private.thpt_answers where question_id = $1', [question.id]);
      answers[question.id] = ok ? correct : /^[TF]{4}$/.test(correct) ? correct.replace(/[TF]/g, (mark) => (mark === 'T' ? 'F' : 'T')) : /^[A-D]$/.test(correct) ? (correct === 'D' ? 'C' : 'D') : '99';
    } else {
      answers[question.id] = question.type === 'single_choice' ? { option: ok ? KEYS.single : 'A' } : question.type === 'true_false_group' ? { statements: ok ? KEYS.tf : { a: false, b: true, c: false, d: true } } : { text: ok ? KEYS.short : '99' };
    }
  }
  return answers;
}
async function play(code, right, who = null) {
  const data = await call(who, 'challenge_start', { p_code: code });
  const answers = await answersOf(data, right);
  return { data, answers, ticket: data.ticket, result: await call(who, 'challenge_submit', { p_code: code, p_ticket: data.ticket, p_answers: answers }) };
}
/** Link đã sẵn sàng: người tạo làm trước, đúng `right` câu. */
async function make(subject, right = 4, { name = 'Cú Đêm 27', topic = null } = {}) {
  const { code } = await rpc(STUDENT, 'challenge_create', { p_subject: subject, p_topic: topic, p_nickname: name });
  return { code, mine: await play(code, right, STUDENT) };
}

before(async () => {
  const exams = ['GIAT-03', 'GIAT-04', 'GIAT-05', 'GIAT-06', 'GIAT-07', 'GIAT-08', 'GIAT-09', 'GIAT-10'];
  db = (await createReadingBackend([], { mathExams: exams.map((code, n) => textExam(code, { sort: 5000 + n })) })).db;
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows('update private.exam_notes set confirmed_at = now()');
  for (const step of ['approve', 'open']) await rows(`select private.batch_${step}_standard('thu', 'Dữ liệu giả', $1)`, [['VL26-01', 'VL26-02', 'VL26-03']]);
  await rows("update private.thpt_exams set status = 'published'");
  await rows("update private.solutions s set content = private.text_blocks('Lời giải bằng chữ') where exists (select 1 from private.media_ids(s.content))"); // câu có hình không vào kho công khai
  await rows("update public.courses set status = 'active' where engine = 'reading' or code = 'vat-ly-2026'");
  await rows('insert into auth.users values ($1)', [FRIEND]);
  await rows("update public.profiles set full_name = 'Nguyễn Thật Tên' where user_id = $1", [STUDENT]);
  // Kho công khai đủ lớn cho hai môn, mỗi môn một kho câu.
  await rows("insert into private.public_choices (subject_id, engine, question, is_public) select s.id, 'reading', q.id, true from public.subjects s, private.thpt_questions q where s.code = 'toan'");
  await rows("insert into private.public_choices (subject_id, engine, question, is_public) select q.subject_id, 'standard', q.external_id, true from private.questions q join public.subjects s on s.id = q.subject_id where s.code = 'vat-ly'");
});
beforeEach(async () => { await rows('delete from private.challenges'); await rows('delete from private.trial_hits'); });

test('chỉ môn có từ 30 câu công khai mới tạo được; người chưa đăng nhập không tạo được', async () => {
  const counts = Object.fromEntries((await rows('select s.code, count(q.question)::integer as n from public.subjects s left join lateral private.public_questions(s.id) q on true group by 1')).map((row) => [row.code, row.n]));
  assert.ok(counts.toan >= 30 && counts['vat-ly'] >= 30, JSON.stringify(counts));
  const home = await rpc(STUDENT, 'challenge_home');
  assert.deepEqual(home.subjects.map((item) => item.code).sort(), ['toan', 'vat-ly']);
  assert.equal(home.left, 10);
  await denied(rpc(STUDENT, 'challenge_create', { p_subject: 'hoa-hoc', p_topic: null, p_nickname: 'Cú Đêm' }), 409, /chưa mở thách đấu/);
  await denied(rpc(STUDENT, 'challenge_create', { p_subject: 'vat-ly', p_topic: 'khong-co', p_nickname: 'Cú Đêm' }), 409);
  await assert.rejects(guest('challenge_create', { p_subject: 'vat-ly', p_topic: null, p_nickname: 'Cú Đêm' }), /permission denied/);
  const [question] = await rows("select engine, question from private.public_questions((select id from public.subjects where code = 'vat-ly')) limit 1");
  await rows('update private.public_choices set is_public = false where question <> $1 and engine = $2', [question.question, 'standard']);
  assert.deepEqual((await rpc(STUDENT, 'challenge_home')).subjects.map((item) => item.code), ['toan']);
  await rows('update private.public_choices set is_public = true');
});

for (const subject of ['toan', 'vat-ly']) {
  describe(subject, () => {
    test('mọi người cùng 5 câu cùng thứ tự, không đáp án trước khi nộp, điểm người thách chỉ hiện sau khi nộp', async () => {
      const { code, mine } = await make(subject, 4);
      assert.match(code, /^[0-9a-f]{32}$/);
      assert.equal(mine.result.correct, 4);
      assert.equal(mine.result.challenge.state, 'open');
      const view = await guest('challenge_view', { p_code: code });
      assert.deepEqual(Object.keys(view).sort(), ['code', 'count', 'expires_at', 'is_mine', 'minutes', 'nickname', 'people', 'state', 'subject', 'topic']);
      assert.deepEqual([view.nickname, view.count, view.minutes, view.is_mine, view.subject], ['Cú Đêm 27', 5, 5, false, subject]);
      const start = await guest('challenge_start', { p_code: code });
      assert.doesNotMatch(JSON.stringify([view, start]), SECRETS);
      assert.deepEqual(listOf(start).map((item) => item.id), listOf(mine.data).map((item) => item.id));
      assert.deepEqual(listOf(start).map((item) => item.position), [1, 2, 3, 4, 5]);
      const { result } = await play(code, 2);
      assert.equal(result.correct, 2);
      assert.ok(listOf(result).every((item) => (item.explanation ?? item.solution)));
      assert.deepEqual(result.challenge.table.map((row) => [row.correct, row.is_creator, row.is_me]), [[4, true, false], [2, false, true]]);
      assert.doesNotMatch(JSON.stringify([view, start, result]), /Nguyễn Thật Tên|full_name|@|creator_id|00000000-0000/);
    });

    test('câu bị thu hồi: link vẫn mở, câu đó không tính điểm cho ai; hết câu thì báo rõ', async () => {
      const { code } = await make(subject, 5);
      const { data, answers } = await play(code, 5);
      const gone = listOf(data)[1].id;
      const late = await guest('challenge_start', { p_code: code });
      await rows('update private.public_choices set is_public = false where question = $1', [gone]);
      const result = await guest('challenge_submit', { p_code: code, p_ticket: late.ticket, p_answers: answers });
      assert.deepEqual([result.count, result.correct], [4, 4]);
      assert.deepEqual(result.challenge.table.map((row) => row.correct), [4, 4]);
      assert.equal(listOf(await guest('challenge_start', { p_code: code })).length, 4);
      await rows('update private.public_choices set is_public = false where question = any ($1)', [listOf(data).map((item) => item.id)]);
      assert.equal((await guest('challenge_view', { p_code: code })).state, 'empty');
      await denied(guest('challenge_start', { p_code: code }), 409, /thu hồi/);
      await rows('update private.public_choices set is_public = true');
    });

    test('không cộng vào bài làm, thống kê hay lịch học', async () => {
      const { code } = await make(subject);
      await play(code, 3, FRIEND);
      for (const table of ['public.attempts', 'private.thpt_attempts', 'private.study_days', 'private.entry_results']) assert.equal((await one(`select count(*)::integer as n from ${table}`)).n, 0, table);
    });
  });
}

test('không lấy được câu ngoài link, không dùng được vé giả hay vé của link khác', async () => {
  const { code } = await make('vat-ly'); const other = await make('vat-ly');
  const start = await guest('challenge_start', { p_code: code });
  const outside = (await one("select external_id from private.questions where external_id <> all ($1) limit 1", [(await linkOf(code)).questions])).external_id;
  await denied(guest('challenge_submit', { p_code: code, p_ticket: start.ticket, p_answers: { [outside]: { option: 'A' } } }), 400, /không thuộc link/);
  const answers = await answersOf(start, 1);
  await denied(guest('challenge_submit', { p_code: other.code, p_ticket: start.ticket, p_answers: answers }), 400);
  const [at, nonce, seal] = start.ticket.split('.');
  await denied(guest('challenge_submit', { p_code: code, p_ticket: [Number(at) + 100, nonce, seal].join('.'), p_answers: answers }), 400, /không hợp lệ/);
  for (const [ticket, value] of [[null, answers], ['x', answers], [start.ticket, null], [start.ticket, []], [start.ticket, { a: 'x'.repeat(5000) }]]) await denied(guest('challenge_submit', { p_code: code, p_ticket: ticket, p_answers: value }), 400);
  await denied(guest('challenge_submit', { p_code: code, p_ticket: start.ticket, p_answers: {} }), 400, /ít nhất một câu/);
  await assert.rejects(guest('challenge_table', { p_code: code }), /permission denied/);
  await assert.rejects(rows('set role anon; select * from private.challenges'), /.*/); await db.exec('reset role');
});

test('nộp lại cùng vé nhận đúng kết quả cũ, giờ do máy chủ tính', async () => {
  const { code } = await make('toan');
  const { ticket, data, result } = await play(code, 1);
  const again = await guest('challenge_submit', { p_code: code, p_ticket: ticket, p_answers: await answersOf(data, 5) });
  assert.deepEqual([again.correct, result.correct, again.challenge.is_saved], [1, 1, true]);
  assert.equal((await one('select count(*)::integer as n from private.challenge_results where not is_creator')).n, 1);
  assert.ok(result.challenge.seconds >= 0 && result.challenge.seconds < 60);
});

test('link chưa sẵn sàng, sai, hết hạn, đủ người, bị khóa đều có trạng thái riêng', async () => {
  const { code: draft } = await rpc(STUDENT, 'challenge_create', { p_subject: 'vat-ly', p_topic: null, p_nickname: 'Cú Đêm' });
  assert.deepEqual(await guest('challenge_view', { p_code: draft }), { state: 'missing' });
  await denied(guest('challenge_start', { p_code: draft }), 404);
  assert.equal((await rpc(STUDENT, 'challenge_view', { p_code: draft })).state, 'draft');
  for (const bad of [null, '', 'abc', 'f'.repeat(32), `${draft}'--`]) assert.deepEqual(await guest('challenge_view', { p_code: bad }), { state: 'missing' });
  const { code } = await make('vat-ly');
  const open = await guest('challenge_start', { p_code: code });
  await denied(rpc(STUDENT, 'challenge_start', { p_code: code }), 409, /lúc tạo link/);
  await rows("update private.challenges set expires_at = now() - interval '1 second' where code = $1", [code]);
  assert.deepEqual(await guest('challenge_view', { p_code: code }), { state: 'expired', subject: 'vat-ly' });
  await denied(guest('challenge_start', { p_code: code }), 409, /hết hạn/);
  assert.equal((await guest('challenge_submit', { p_code: code, p_ticket: open.ticket, p_answers: await answersOf(open, 3) })).correct, 3, 'bắt đầu khi link còn hạn thì vẫn nộp được');
  await rows("update private.challenges set expires_at = now() + interval '1 day' where code = $1", [code]);
  await rpc(ADMIN, 'admin_lock_challenge', { p_code: code, p_locked: true });
  assert.equal((await guest('challenge_view', { p_code: code })).state, 'locked');
  await denied(guest('challenge_start', { p_code: code }), 409, /bị khóa/);
  await denied(guest('challenge_submit', { p_code: code, p_ticket: open.ticket, p_answers: {} }), 409, /bị khóa/);
});

test('tối đa 50 người: người thứ 51 đang làm dở vẫn được chấm nhưng không vào bảng', async () => {
  const { code } = await make('vat-ly');
  const last = await guest('challenge_start', { p_code: code });
  await rows("insert into private.challenge_results (code, ticket, answers, correct, seconds) select $1, 'gia-' || n, '{}', '{}', 10 from generate_series(1, 49) n", [code]);
  assert.equal((await play(code, 2)).result.challenge.is_saved, true);
  assert.equal((await guest('challenge_view', { p_code: code })).state, 'full');
  await denied(guest('challenge_start', { p_code: code }), 409, /đủ 50 người/);
  const result = await guest('challenge_submit', { p_code: code, p_ticket: last.ticket, p_answers: await answersOf(last, 5) });
  assert.deepEqual([result.correct, result.challenge.is_saved], [5, false]);
  await denied(guest('challenge_name', { p_code: code, p_ticket: last.ticket, p_nickname: 'Muộn Màng' }), 409);
  assert.equal((await one('select count(*)::integer as n from private.challenge_results where not is_creator')).n, 50);
});

test('biệt danh: chặn HTML, liên kết, số điện thoại, từ tục; nhận tên tiếng Việt', async () => {
  const { code } = await make('toan');
  const { ticket } = await play(code, 5);
  const name = (value) => guest('challenge_name', { p_code: code, p_ticket: ticket, p_nickname: value });
  for (const bad of ['', 'a', 'x'.repeat(21), '<b>An</b>', 'zalo.me', 'zalo an', 'An 0966402807', 'https an', 'vào abc com', 'đồ lồn', 'VCL', 'An\u200bBình', 'a😀b', "An'--", null]) await denied(name(bad), 400);
  for (const good of ['Nguyễn Hữu', 'Đậu Đỏ 05', 'Lonely 12', 'Ong  Vàng ', 'Buổi sáng', 'Ướt Mưa']) assert.equal((await name(good)).find((row) => row.is_me).nickname, good.replace(/\s+/g, ' ').trim());
  const table = await name('Bạn Ẩn Danh');
  assert.deepEqual(table.map((row) => [row.nickname, row.correct, row.is_creator]), [['Bạn Ẩn Danh', 5, false], ['Cú Đêm 27', 4, true]]);
  assert.ok(table.every((row) => !('id' in row)));
});

test('xếp theo điểm rồi tới thời gian; người tạo gỡ từng dòng và xóa link, người khác thì không', async () => {
  const { code } = await make('vat-ly', 3);
  for (const [name, right, seconds] of [['Chậm', 4, 200], ['Nhanh', 4, 90], ['Kém', 1, 30]]) {
    const { ticket } = await play(code, right);
    await guest('challenge_name', { p_code: code, p_ticket: ticket, p_nickname: name });
    await rows('update private.challenge_results set seconds = $2 where ticket = $1', [ticket, seconds]);
  }
  await play(code, 5); // không đặt biệt danh nên không có trong bảng
  const table = await rpc(STUDENT, 'challenge_table', { p_code: code });
  assert.deepEqual(table.map((row) => row.nickname), ['Nhanh', 'Chậm', 'Cú Đêm 27', 'Kém']);
  await denied(rpc(FRIEND, 'challenge_table', { p_code: code }), 404);
  await denied(rpc(FRIEND, 'challenge_remove', { p_code: code }), 404);
  await rpc(STUDENT, 'challenge_remove', { p_code: code, p_result: table[0].id });
  await rpc(STUDENT, 'challenge_remove', { p_code: code, p_result: table[2].id });
  assert.deepEqual((await rpc(STUDENT, 'challenge_table', { p_code: code })).map((row) => row.nickname), ['Chậm', 'Cú Đêm 27', 'Kém']);
  const removed = (await one('select ticket from private.challenge_results where id = $1', [table[0].id])).ticket;
  await denied(guest('challenge_name', { p_code: code, p_ticket: removed, p_nickname: 'Quay Lại' }), 409);
  await rpc(STUDENT, 'challenge_remove', { p_code: code });
  assert.deepEqual(await guest('challenge_view', { p_code: code }), { state: 'missing' });
  assert.equal((await one('select count(*)::integer as n from private.challenge_results')).n, 0);
});

test('mỗi học sinh tối đa 10 link mỗi ngày; link cũ hơn 30 ngày tự xóa cùng bảng điểm', async () => {
  const create = () => rpc(STUDENT, 'challenge_create', { p_subject: 'vat-ly', p_topic: null, p_nickname: 'Cú Đêm' });
  for (let n = 0; n < 10; n += 1) await create();
  await denied(create(), 409, /đủ 10 link/);
  assert.equal((await rpc(STUDENT, 'challenge_home')).left, 0);
  await rpc(FRIEND, 'challenge_create', { p_subject: 'vat-ly', p_topic: null, p_nickname: 'Bạn Khác' });
  await rows("update private.challenges set created_at = now() - interval '31 days' where creator_id = $1", [STUDENT]);
  assert.deepEqual((await rpc(STUDENT, 'challenge_home')).mine, []);
  assert.equal((await one('select count(*)::integer as n from private.challenges')).n, 1);
});

test('gọi dồn dập: chặn theo từng link và toàn hệ thống, không theo địa chỉ mạng', async () => {
  const { code } = await make('vat-ly'); const other = await make('vat-ly');
  await rows('update private.challenges set hits = 600 where code = $1', [code]);
  await denied(guest('challenge_view', { p_code: code }), 429);
  assert.equal((await guest('challenge_view', { p_code: other.code })).state, 'open');
  await rows("update private.trial_hits set hits = 20000 where network = 'thach-dau'");
  await denied(guest('challenge_view', { p_code: other.code }), 429);
});

test('báo xấu chỉ tăng số đếm; quản trị thấy link bị báo trước và khóa, mở lại được', async () => {
  const { code } = await make('vat-ly'); await make('vat-ly');
  assert.equal(await guest('challenge_report', { p_code: code }), '');
  const list = await rpc(ADMIN, 'admin_challenges');
  assert.deepEqual([list.length, list[0].code, list[0].reports], [2, code, 1]);
  await denied(rpc(STUDENT, 'admin_challenges'), 403);
  await denied(rpc(STUDENT, 'admin_lock_challenge', { p_code: code, p_locked: true }), 403);
  await rpc(ADMIN, 'admin_lock_challenge', { p_code: code, p_locked: true });
  assert.equal((await rpc(STUDENT, 'challenge_home')).mine.find((item) => item.code === code).state, 'locked');
  await rpc(ADMIN, 'admin_lock_challenge', { p_code: code, p_locked: false });
  assert.equal((await guest('challenge_view', { p_code: code })).state, 'open');
});

test('chọn theo chuyên đề: 5 câu đều thuộc chuyên đề đó', async () => {
  const { topics } = (await rpc(STUDENT, 'challenge_home')).subjects.find((item) => item.code === 'vat-ly');
  assert.ok(topics.length > 0);
  const { code } = await make('vat-ly', 4, { topic: topics[0].id });
  assert.equal((await linkOf(code)).topic, topics[0].title);
  const found = await rows('select distinct p.topic from private.challenges c cross join lateral private.challenge_pool(c.creator_id, c.subject_id) p where p.question = any (c.questions) and c.code = $1', [code]);
  assert.deepEqual(found, [{ topic: topics[0].id }]);
});
