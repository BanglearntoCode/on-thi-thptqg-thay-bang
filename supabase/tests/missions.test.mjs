/** Lịch ôn 1, 3, 7, 14 ngày, nhiệm vụ mỗi ngày và bản đồ chuyên đề, trên cả hai kho câu. Ngày trôi qua bằng cách lùi mọi mốc giờ đã ghi. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';
import { imageTopic, textExam } from '../../tests/fixtures/image-exam.mjs';
import { id as physics, KEYS, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { createDatabase } from './database.mjs';

let db; let rows; let rpc;
const denied = (promise, code, message) => assert.rejects(promise, (error) => (error.code === `PT${code}` || error.code === String(code)) && (!message || message.test(error.message)));
const me = (name, args) => rpc(STUDENT, name, args);
const one = async (sql, args) => (await rows(sql, args))[0];
const today = () => me('mission_today');
const start = () => me('start_mission', { p_client_id: randomUUID() });
const subjectId = async (code) => (await one('select id from public.subjects where code = $1', [code])).id;

/** Đi tới ngày sau: lùi mọi mốc giờ của học sinh. */
async function pass(days = 1) {
  await rows('alter table public.attempts disable trigger user');
  await rows('update public.attempts set started_at = started_at - make_interval(days => $1), submitted_at = submitted_at - make_interval(days => $1)', [days]);
  await rows('alter table public.attempts enable trigger user');
  await rows('update private.thpt_attempts set started_at = started_at - make_interval(days => $1), submitted_at = submitted_at - make_interval(days => $1)', [days]);
  await rows('update private.missions set day = day - $1::integer - 1000', [days]);
  await rows('update private.missions set day = day + 1000');
}

/** Làm một bộ rồi nộp. right(mã câu gốc): câu đó trả lời đúng hay sai. Trả về danh sách mã câu gốc. */
async function solve({ engine, id }, right = () => true) {
  const done = [];
  if (engine === 'reading') {
    for (const question of (await me('thpt_get_attempt', { p_attempt_id: id })).sections.flatMap((section) => section.questions)) {
      const root = (await one('select coalesce(copied_from, id) as id from private.thpt_questions where id = $1', [question.id])).id;
      const { correct } = await one('select correct from private.thpt_answers where question_id = $1', [question.id]);
      const wrong = /^[TF]{4}$/.test(correct) ? 'TTTT' : /^[A-D]$/.test(correct) ? (correct === 'D' ? 'C' : 'D') : '99';
      await me('thpt_save_answer', { p_attempt_id: id, p_question_id: question.id, p_choice: right(root) ? correct : wrong });
      done.push(root);
    }
    await me('thpt_submit', { p_attempt_id: id });
  } else {
    for (const item of (await me('attempt_content', { p_attempt: id })).items) {
      const root = (await one('select v.question_id::text as id from private.attempt_items i join private.question_versions v on v.id = i.question_version_id where i.id = $1', [item.id])).id;
      const ok = right(root);
      const answer = item.type === 'single_choice' ? { option: ok ? KEYS.single : 'A' } : item.type === 'true_false_group' ? { statements: ok ? KEYS.tf : { a: false, b: true, c: false, d: true } } : { text: ok ? KEYS.short : '99' };
      await me('save_response', { p_attempt: id, p_item: item.id, p_answer: answer, p_revision: 0 });
      done.push(root);
    }
    await me('submit_attempt', { p_attempt: id });
  }
  return done;
}
const doExam = async (subject, right) => solve(subject === 'toan' ? { engine: 'reading', id: (await me('thpt_start_exam', { p_exam_id: 'GIAT-03', p_client_id: randomUUID() })).id }
  : { engine: 'standard', id: await me('start_attempt', { p_exam: 'VL26-01', p_client_id: randomUUID() }) }, right);
const schedule = async (subject) => (await me('notebook', { p_subject: subject })).schedule;
const choose = (...subjects) => me('save_study_choice', { p_subjects: subjects });
const grant = (...codes) => rows('insert into public.access_rules (student_id, subject_id) select $1, id from public.subjects where code = any ($2)', [STUDENT, codes]);
const consumed = async () => (await one("select count(*)::integer as n from private.study_attempts where user_id = $1 and origin = 'normal'", [STUDENT])).n;

before(async () => {
  ({ db } = await createDatabase());
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows('update private.exam_notes set confirmed_at = now()');
  for (const step of ['approve', 'open']) await rows(`select private.batch_${step}_standard('thu', 'Dữ liệu giả', $1)`, [['VL26-01', 'VL26-02']]);
  const service = (name, args = {}) => db.transaction(async (tx) => {
    const keys = Object.keys(args);
    await tx.query("select set_config('request.jwt.claims', '', true)");
    await tx.exec('set local role service_role');
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].value;
  });
  await importMath({ rpc: service, apply: true, log: () => {}, exams: [imageTopic('TOAN-CD01'), textExam('GIAT-03'), textExam('GIAT-04', { sort: 5004 })] });
  await rows("update private.thpt_exams set status = 'published'");
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update public.courses set status = 'active' where engine = 'reading' or code = 'vat-ly-2026'");
});

beforeEach(async () => {
  for (const table of ['private.study_plans', 'private.missions', 'private.mistake_reasons', 'private.study_choices', 'private.practice_picks', 'private.free_exams', 'private.trial_sets', 'private.entry_results', 'public.mistakes', 'public.access_rules', 'private.thpt_attempt_answers', 'private.thpt_attempts']) await rows(`delete from ${table}`);
  await rows('alter table public.attempts disable trigger user');
  await rows('delete from public.attempts');
  await rows('alter table public.attempts enable trigger user');
});

describe('lịch ôn', () => {
  for (const subject of ['toan', 'vat-ly']) {
    test(`${subject}: câu quay lại sau 1, 3, 7, 14 ngày rồi thành đã vững; sai giữa chừng thì về 1 ngày`, async () => {
      await grant(subject);
      let first = null; // chỉ sai câu thứ nhất của đề
      await doExam(subject, (question) => { first ??= question; return question !== first; });
      const due = [];
      let relapsed = false;
      for (let day = 0; day <= 40; day += 1) {
        const { due: n } = await schedule(subject);
        if (n > 0) {
          assert.equal(n, 1);
          due.push(day);
          const ok = !(due.length === 3 && !relapsed);
          relapsed ||= !ok;
          const set = await me('start_due_practice', { p_subject: subject, p_client_id: randomUUID() });
          assert.deepEqual(await solve(set, () => ok), [first]);
          assert.equal((await schedule(subject)).due, 0, 'làm xong thì hôm nay không còn đến hạn');
        }
        await pass();
      }
      // Sai ngày 0. Ngày 1 đúng, ngày 4 đúng, ngày 11 sai, ngày 12 đúng, rồi 3, 7, 14 ngày.
      assert.deepEqual(due, [1, 4, 11, 12, 15, 22, 36]);
      const after = await me('notebook', { p_subject: subject, p_state: 'solid' });
      assert.deepEqual([after.schedule.solid, after.items.map((item) => item.question)], [1, [first]]);
    });
  }

  test('làm đúng trước hạn không tính là một mốc; câu bỏ trống vào lịch, trả lời rồi bỏ trống thì không', async () => {
    const plan = (steps) => one(`select to_jsonb(private.review_plan(ok, date '2027-01-01' + d order by n)) as p from (values ${steps.map(([d, ok], n) => `(${n}, ${d}, ${ok})`).join(', ')}) x(n, d, ok)`).then((row) => row.p && [row.p[0], row.p[1] === null ? null : row.p[1] - 9862]);
    assert.deepEqual(await plan([[0, false]]), [1, 1]);
    assert.deepEqual(await plan([[0, false], [0, true]]), [1, 1]);
    assert.deepEqual(await plan([[0, false], [1, true], [2, true]]), [2, 4]);
    assert.deepEqual(await plan([[0, false], [1, true], [4, true], [11, true]]), [4, 25]);
    assert.deepEqual(await plan([[0, false], [1, true], [4, true], [11, true], [25, true]]), [5, null]);
    assert.equal(await plan([[0, true], [3, true]]), null);
    await grant('toan');
    const { id } = await me('thpt_start_exam', { p_exam_id: 'GIAT-03', p_client_id: randomUUID() });
    await me('thpt_save_answer', { p_attempt_id: id, p_question_id: 'GIAT-03-Q01', p_choice: 'A' });
    await me('thpt_submit', { p_attempt_id: id });
    await pass();
    assert.equal((await schedule('toan')).due, 5);
  });

  test('lý do sai: ghi, đổi, bỏ và tổng hợp', async () => {
    await grant('toan');
    await doExam('toan', () => false);
    const { items: [a, b] } = await me('notebook', { p_subject: 'toan' });
    const note = (item, reason) => me('set_mistake_reason', { p_attempt: item.attempt_id, p_position: item.position, p_reason: reason });
    await note(a, 'slip'); await note(b, 'time'); await note(b, 'slip');
    let book = await me('notebook', { p_subject: 'toan' });
    assert.deepEqual(book.reasons, { slip: 2 });
    assert.equal(book.items.find((item) => item.question === a.question).why, 'slip');
    await note(a, null);
    book = await me('notebook', { p_subject: 'toan' });
    assert.deepEqual(book.reasons, { slip: 1 });
    await denied(note(a, 'khac'), 400);
    await denied(rpc('00000000-0000-0000-0000-0000000000d1', 'set_mistake_reason', { p_attempt: a.attempt_id, p_position: 1, p_reason: 'slip' }), 404);
  });
});

describe('nhiệm vụ hôm nay', () => {
  for (const subject of ['toan', 'vat-ly']) {
    test(`${subject}: 10 câu, không đổi khi mở lại, không trừ lượt, không vào điểm trung bình, có vào thống kê theo câu`, async () => {
      await grant(subject);
      await choose('vat-ly', 'hoa-hoc');
      const first = await today();
      assert.deepEqual([first.state, first.subject, first.count, first.is_full], ['ready', subject, 10, true]);
      const picks = (await one('select picks from private.missions')).picks;
      assert.deepEqual(await today(), first);
      const made = await start();
      assert.deepEqual(await start(), made, 'hai tab ra cùng một bộ');
      assert.deepEqual((await one('select picks from private.missions')).picks, picks);
      assert.equal((await today()).state, 'doing');
      assert.equal(await consumed(), 0);
      const doing = made.engine === 'reading' ? await me('thpt_get_attempt', { p_attempt_id: made.id }) : await me('attempt_content', { p_attempt: made.id });
      assert.match(doing.title, /^Nhiệm vụ ngày \d\d\/\d\d$/);
      const done = await solve(made, (question) => question !== picks[0].question);
      assert.equal(new Set(done).size, 10, 'không lặp câu trong một bộ');
      const after = await today();
      assert.equal(after.state, 'done');
      const stats = await me('study_stats', { p_subject: subject });
      assert.deepEqual([stats.attempts.exam.created, stats.attempts.topic.created, stats.answers.answered], [0, 0, 10]);
      assert.equal((await me('notebook', { p_subject: subject })).counts.wrong, 1);
      const review = await me('result_review', { p_attempt: made.id });
      assert.deepEqual([review.open, review.fix, review.mission], [true, 0, { due: 0, fixed: 0 }]);
      const listed = (await me('my_learning')).attempts.find((item) => item.id === made.id);
      assert.deepEqual([listed.origin, listed.subject], ['mission', subject]);
      assert.match(listed.title, /^Nhiệm vụ ngày/);

      // Ngày sau: câu sai quay lại, câu vừa làm đúng thì không.
      await pass();
      const next = await today();
      const again = (await one('select picks, attempt_id from private.missions where day = private.today()')).picks;
      if (next.subject === subject) {
        assert.equal(again.filter((pick) => pick.reason === 'due').length, 1);
        assert.deepEqual(again.map((pick) => pick.question).filter((question) => done.includes(question)), [picks[0].question]);
      }
    });
  }

  test('câu đến hạn làm đúng thì kết quả báo đã sửa được', async () => {
    await grant('toan');
    await doExam('toan', () => false);
    await pass();
    const mission = await today();
    assert.equal(mission.mix.due >= 5, true);
    assert.ok(mission.mix.new + (mission.mix.weak ?? 0) >= 4, 'không dồn hết câu đến hạn');
    const made = await start();
    await solve(made);
    assert.deepEqual((await me('result_review', { p_attempt: made.id })).mission, { due: mission.mix.due, fixed: mission.mix.due });
  });

  test('luân phiên môn, hẹn trước môn ngày mai và giữ lời; mỗi ngày đổi môn một lần, đã bắt đầu thì thôi', async () => {
    await grant('toan', 'vat-ly');
    await choose('vat-ly', 'hoa-hoc');
    const order = [];
    let promise = null;
    for (let day = 0; day < 6; day += 1) {
      const view = await today();
      if (promise) assert.equal(view.subject, promise);
      order.push(view.subject);
      await solve(await start());
      promise = (await today()).tomorrow;
      await pass();
    }
    assert.ok(order.every((subject, index) => index === 0 || subject !== order[index - 1]), order.join(' '));
    const now = await today();
    const other = now.subject === 'toan' ? 'vat-ly' : 'toan';
    assert.ok(now.choices.includes(other));
    await denied(me('switch_mission', { p_subject: 'tieng-anh' }), 400);
    await denied(me('switch_mission', { p_subject: 'hoa-hoc' }), 409, /chưa đủ câu/);
    const changed = await me('switch_mission', { p_subject: other });
    assert.deepEqual([changed.subject, changed.choices], [other, []]);
    await denied(me('switch_mission', { p_subject: now.subject }), 409, /một lần/);
    await start();
    await denied(me('switch_mission', { p_subject: now.subject }), 409, /đã bắt đầu/);
  });

  test('tài khoản miễn phí: 5 câu, chỉ trong kho công khai, ở cả hai kho', async () => {
    const trial = { toan: ['reading', ['GIAT-04-Q01', 'GIAT-04-Q02', 'GIAT-04-Q05', 'GIAT-04-Q06']], 'vat-ly': ['standard', [1, 2, 4, 6, 7, 8, 9, 10].map((n) => physics(1, n))] };
    for (const [subject, [engine, questions]] of Object.entries(trial)) {
      await rows('insert into private.trial_sets (subject_id, engine, questions) values ($1, $2, $3)', [await subjectId(subject), engine, questions]);
      const pool = (await rows('select question from private.public_questions($1)', [await subjectId(subject)])).map((row) => row.question);
      await rows('delete from private.missions');
      await choose('vat-ly', 'hoa-hoc');
      let view = await today();
      if (view.subject !== subject) view = await me('switch_mission', { p_subject: subject });
      assert.deepEqual([view.is_full, view.count], [false, Math.min(5, pool.length)]);
      const { picks } = await one('select picks from private.missions');
      const codes = engine === 'reading' ? picks.map((pick) => pick.pick) : (await rows('select external_id from private.questions where id = any ($1::uuid[])', [picks.map((pick) => pick.question)])).map((row) => row.external_id);
      assert.ok(codes.every((code) => pool.includes(code)), codes.join(' '));
      await solve(await start());
      assert.equal((await today()).state, 'done');
    }
  });

  for (const subject of ['toan', 'vat-ly']) {
    test(`${subject}: mất quyền giữa ngày thì bộ câu bị khóa; chưa bắt đầu thì không còn câu khóa nào`, async () => {
      await grant(subject);
      await choose('vat-ly', 'hoa-hoc');
      const before = await today();
      assert.equal(before.subject, subject);
      await rows('delete from public.access_rules');
      assert.equal((await today()).state, 'empty', 'không có câu công khai để thay');
      await denied(start(), 409);
      await grant(subject);
      const made = await start();
      await rows('delete from public.access_rules');
      assert.equal((await today()).state, 'locked');
      await denied(start(), 403);
      await denied(made.engine === 'reading' ? me('thpt_get_attempt', { p_attempt_id: made.id }) : me('attempt_content', { p_attempt: made.id }), 403);
      await grant(subject);
      assert.equal((await today()).state, 'doing');
    });
  }

  test('câu bị thu hồi hoặc chỉ dành cho quản trị viên không xuất hiện, kể cả khi đã chọn từ sáng', async () => {
    await grant('vat-ly');
    await choose('vat-ly', 'hoa-hoc');
    await doExam('vat-ly', () => false);
    await pass();
    await today();
    const { picks } = await one('select picks from private.missions');
    await rows("update private.questions set review_status = 'needs_review' where id = $1", [picks[0].question]);
    await rows("update public.exams set restricted_at = now(), status = 'draft' where code = 'VL26-02'");
    await start();
    const used = (await one('select picks from private.missions')).picks.map((pick) => pick.question);
    assert.ok(!used.includes(picks[0].question));
    const hidden = (await rows("select i.question_id::text as id from private.exam_items i join public.exams e on e.id = i.exam_id where e.code = 'VL26-02'")).map((row) => row.id);
    assert.ok(used.length >= 3 && used.every((question) => !hidden.includes(question)));
    await rows("update private.questions set review_status = 'approved' where id = $1", [picks[0].question]);
    await rows("update public.exams set restricted_at = null, status = 'published' where code = 'VL26-02'");
  });

  test('học sinh mới: chưa chọn môn vẫn có nhiệm vụ; không còn câu nào thì báo chưa đủ câu; hết câu mới thì ôn câu cũ', async () => {
    assert.equal((await today()).state, 'empty');
    await grant('toan');
    const view = await today();
    assert.deepEqual([view.state, view.subject, view.mix], ['ready', 'toan', { new: 10 }]);
    const total = (await one('select count(*)::integer as n from private.thpt_questions')).n;
    for (let day = 0; day < Math.ceil(total / 10); day += 1) {
      const now = await today();
      if (now.state !== 'ready') break;
      await solve(await start());
      await pass();
    }
    assert.equal((await today()).state, 'empty', 'mọi câu đã làm đúng trong 14 ngày');
    await pass(20);
    assert.deepEqual(Object.keys((await today()).mix), ['again']);
  });

  test('người mới gặp câu dễ trước, và chuyên đề sai ở bài đầu vào được chọn vào phần cần ôn', async () => {
    await grant('vat-ly');
    await choose('vat-ly', 'hoa-hoc');
    await rows('insert into private.entry_results (student_id, subject_id, track, client_id, answers, correct, total, items, seconds, seconds_limit) values ($1, $2, \'\', gen_random_uuid(), \'{}\', 0, 1, $3, 60, 600)',
      [STUDENT, await subjectId('vat-ly'), JSON.stringify([{ topic: 'Khí lí tưởng', is_correct: false, blank: false }])]);
    const view = await today();
    assert.equal(view.mix.weak >= 3, true, JSON.stringify(view.mix));
    const { picks } = await one('select picks from private.missions');
    const weak = await rows('select distinct r.title from private.questions q join private.question_topics qt on qt.question_id = q.id and qt.is_primary join public.topics t on t.id = qt.topic_id join public.topics r on r.subject_id = t.subject_id and r.code = private.topic_root(t.id) where q.id = any ($1::uuid[])', [picks.filter((pick) => pick.reason === 'weak').map((pick) => pick.question)]);
    assert.deepEqual(weak.map((row) => row.title), ['Khí lí tưởng']);
  });

  test('trình duyệt không đọc được bộ câu đã chọn và không tự gọi hàm trong', async () => {
    await assert.rejects(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query('select * from private.missions'); }), /permission denied/);
    await grant('toan');
    assert.doesNotMatch(JSON.stringify(await today()), /GIAT|TOAN-CD/);
  });
});

test('bản đồ chuyên đề: bốn trạng thái theo số câu gần nhất, có quyền học từng chuyên đề', async () => {
  const level = async (...args) => (await one('select private.topic_level($1, $2, $3) as v', args)).v;
  assert.deepEqual([await level(9, 1, 1), await level(10, 0.69, 0.9), await level(10, 0.85, 0.85), await level(20, 0.9, 0.8), await level(12, 0.7, 0.7)], ['unknown', 'review', 'solid', 'rising', 'rising']);
  await grant('vat-ly');
  await doExam('vat-ly', () => false);
  const map = await me('topic_map', { p_subject: 'vat-ly' });
  const heat = map.find((topic) => topic.title === 'Vật lí nhiệt');
  assert.deepEqual([heat.state, heat.last10, heat.access.access_reason], ['review', 0, 'ok']);
  assert.ok(map.some((topic) => topic.state === 'unknown'));
  const english = await me('topic_map', { p_subject: 'tieng-anh' });
  assert.ok(Array.isArray(english));
});
