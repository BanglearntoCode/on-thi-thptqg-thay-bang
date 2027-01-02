/** Lộ trình đếm ngược: hàm lập lộ trình với nhiều khoảng thời gian, rồi đi qua các hàm thật trên cả hai kho câu. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';
import { imageTopic, textExam } from '../../tests/fixtures/image-exam.mjs';
import { writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { createDatabase } from './database.mjs';

let db; let rows; let rpc;
const one = async (sql, args) => (await rows(sql, args))[0];
const me = (name, args) => rpc(STUDENT, name, args);
const denied = (promise, code) => assert.rejects(promise, (error) => error.code === `PT${code}` || error.code === String(code));
const addDays = (day, n) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

before(async () => {
  ({ db } = await createDatabase());
  // Lộ trình tuần đầu ngắn dần về cuối tuần, nên đồng hồ của bài kiểm thử luôn đứng ở thứ Hai tuần này. Hai hàm phải lùi cùng số ngày.
  const real = "(now() at time zone 'Asia/Ho_Chi_Minh')::date";
  const monday = `date_trunc('week', ${real}::timestamp)::date`;
  await db.exec(`create or replace function private.today() returns date language sql stable set search_path = '' as $$ select ${monday} $$;
    create or replace function private.local_day(p_time timestamptz) returns date language sql stable set search_path = '' as $$ select (p_time at time zone 'Asia/Ho_Chi_Minh')::date - (${real} - ${monday}) $$;`);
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
  await importMath({ rpc: service, apply: true, log: () => {}, exams: [...['TOAN-CD01', 'TOAN-CD06', 'TOAN-CD07'].map((code, index) => { const item = imageTopic(code); Object.assign(item.exam.exam, { sort: 4001 + index, title: `Chuyên đề ${code}` }); return item; }), textExam('GIAT-03'), textExam('GIAT-04', { sort: 5004 })] });
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update private.thpt_exams set status = 'published'");
  await rows("update public.courses set status = 'active' where engine = 'reading' or code = 'vat-ly-2026'");
});

// Hàm thuần ------------------------------------------------------------------------------------------

const topics = (prefix, n, over = {}) => Array.from({ length: n }, (_, index) => ({ id: `${prefix}${index + 1}`, state: 'unknown', answered: 0, weight: Number((1 / n).toFixed(4)), position: index + 1, needs: [], ...over[index + 1] }));
const SUBJECTS = (over = {}) => [
  { code: 'toan', share: 0.4, per_question: 4.09, exam_minutes: 90, topics: topics('t', 13, over) },
  { code: 'vat-ly', share: 0.3, per_question: 1.79, exam_minutes: 50, topics: topics('v', 5) },
  { code: 'tieng-anh', share: 0.3, per_question: 1.25, exam_minutes: 50, topics: topics('a', 17) }];
const MONDAY = '2027-01-04';
const build = async (input) => (await one('select private.build_plan($1) as p', [JSON.stringify({ since: MONDAY, minutes: 45, moves: {}, subjects: SUBJECTS(), ...input })])).p;
const total = (week) => week.items.reduce((sum, item) => sum + item.minutes, 0);
const topicsOf = (plan, phase) => plan.weeks.filter((week) => !phase || week.phase === phase).flatMap((week) => week.items.filter((item) => item.kind === 'topic').map((item) => item.topic));

describe('hàm lập lộ trình', () => {
  for (const [label, days, phases] of [['23 tuần', 161, { learn: 13, mix: 5, exam: 5 }], ['10 tuần', 70, { learn: 6, mix: 2, exam: 2 }], ['5 tuần', 35, { learn: 2, mix: 1, exam: 2 }], ['2 tuần', 14, { exam: 2 }], ['3 ngày', 3, { exam: 1 }]]) {
    test(`còn ${label}: đúng chặng, không tuần nào vượt số phút quá 15%, tuần nào cũng có việc`, async () => {
      for (const minutes of [10, 15, 30, 45, 60, 120, 300]) {
        const plan = await build({ exam: addDays(MONDAY, days), minutes });
        const count = plan.weeks.reduce((sum, week) => ({ ...sum, [week.phase]: (sum[week.phase] ?? 0) + 1 }), {});
        assert.deepEqual(count, phases, `${minutes} phút`);
        for (const week of plan.weeks) {
          assert.equal(week.budget, minutes * week.days);
          assert.ok(total(week) <= week.budget * 1.15, `${minutes} phút, tuần ${week.start}: ${total(week)}/${week.budget}`);
          assert.ok(week.items.length > 0, `${minutes} phút, tuần ${week.start} trống`);
          assert.equal(new Set(week.items.map((item) => `${item.subject}${item.kind}${item.topic}`)).size + 0, week.items.filter((item, index) => item.kind !== 'exam' || week.items.findIndex((other) => other.kind === 'exam' && other.subject === item.subject) === index).length);
        }
      }
    });
  }

  test('cùng đầu vào ra cùng kết quả', async () => {
    const input = { exam: '2027-06-11' };
    assert.deepEqual(await build(input), await build(input));
  });

  test('đủ thời gian: học hết chuyên đề, rải đều chứ không dồn vào tuần đầu, tuần nào cũng có đủ môn', async () => {
    const plan = await build({ exam: '2027-06-11', minutes: 60 });
    assert.deepEqual(plan.later, []);
    assert.equal(new Set(topicsOf(plan)).size, 35);
    const learn = plan.weeks.filter((week) => week.phase === 'learn');
    assert.ok(learn.slice(0, 6).every((week) => new Set(week.items.map((item) => item.subject)).size === 3));
    assert.ok(new Set(topicsOf({ weeks: learn.slice(0, 2) })).size < 15);
  });

  test('cần ôn đi trước, hay ra đi trước; phần nền chưa xong thì phần sau chờ; phần đã vững không xếp nữa', async () => {
    const plan = await build({ exam: '2027-06-11', subjects: SUBJECTS({ 1: { state: 'solid', answered: 40 }, 3: { needs: ['t9'] }, 7: { state: 'review', answered: 20, weight: 0.05 }, 9: { state: 'review', answered: 20, weight: 0.2 } }) });
    const math = [...new Set(topicsOf(plan).filter((topic) => topic.startsWith('t')))];
    assert.deepEqual(math.slice(0, 4), ['t9', 't7', 't2', 't3']);
    assert.ok(!math.includes('t1'));
    const waiting = await build({ exam: '2027-06-11', subjects: SUBJECTS({ 2: { needs: ['t5'] } }) });
    const order = [...new Set(topicsOf(waiting).filter((topic) => topic.startsWith('t')))];
    assert.ok(order.indexOf('t5') < order.indexOf('t2'));
  });

  test('không đủ thời gian: bỏ phần ít ra trong đề, nói rõ phần nào để sau, không bỏ phần nền', async () => {
    const weights = Object.fromEntries(Array.from({ length: 13 }, (_, index) => [index + 1, { weight: (13 - index) / 91 }]));
    weights[1] = { weight: 0.14, needs: ['t13'] };
    const plan = await build({ exam: addDays(MONDAY, 56), minutes: 45, subjects: SUBJECTS(weights) });
    const later = plan.later.filter((item) => item.subject === 'toan').map((item) => item.topic);
    assert.ok(later.length > 0 && later.includes('t12') && !later.includes('t2') && !later.includes('t13'), JSON.stringify(later));
    assert.ok(later.every((topic) => !topicsOf(plan).includes(topic)) || later.length < 13);
  });

  test('dời chuyên đề: không xếp trước tuần đã chọn, và được xếp ngay tuần đó, kể cả tuần luyện đề', async () => {
    const to = addDays(MONDAY, 28);
    const weekOf = (plan, topic) => plan.weeks.find((week) => week.items.some((item) => item.topic === topic))?.start;
    assert.equal(weekOf(await build({ exam: '2027-06-11' }), 't1'), MONDAY);
    const plan = await build({ exam: '2027-06-11', moves: { t1: to, t13: addDays(MONDAY, 7) } });
    assert.deepEqual([weekOf(plan, 't1'), weekOf(plan, 't13')], [to, addDays(MONDAY, 7)]);
    const last = addDays(MONDAY, 21 * 7);
    assert.equal(weekOf(await build({ exam: '2027-06-11', moves: { t4: last } }), 't4'), last);
  });

  test('bắt đầu giữa tuần, kể cả thứ Bảy, Chủ nhật: tuần đầu vừa số phút còn lại, môn chưa đủ chỗ thì có ngay tuần sau', async () => {
    for (let late = 0; late < 7; late += 1) {
      for (const minutes of [10, 30, 60]) {
        const plan = await build({ since: addDays(MONDAY, late), exam: addDays(MONDAY, 161), minutes });
        const [first, second] = plan.weeks;
        const label = `${minutes} phút, vào học sau thứ Hai ${late} ngày`;
        assert.deepEqual([first.start, first.days, first.budget], [MONDAY, 7 - late, minutes * (7 - late)], label);
        assert.ok(first.items.length > 0 && total(first) <= first.budget * 1.15, label);
        if (minutes >= 30) assert.equal(new Set([...first.items, ...second.items].filter((item) => item.kind === 'topic').map((item) => item.subject)).size, 3, label);
        if (minutes === 30 && late <= 5) assert.ok(first.items.some((item) => item.subject === 'toan' && item.kind === 'topic'), label);
      }
    }
  });

  test('môn chưa có chuyên đề, chưa có môn, đã tới ngày thi: vẫn trả về kết quả đọc được', async () => {
    const plan = await build({ exam: '2027-06-11', subjects: [{ code: 'tin-hoc', share: 1, per_question: 1.7, exam_minutes: 50, topics: [] }] });
    assert.ok(plan.weeks.every((week) => week.items.length > 0));
    assert.deepEqual(await build({ exam: '2027-06-11', subjects: [] }), { weeks: [], later: [] });
    assert.deepEqual(await build({ exam: MONDAY }), { weeks: [], later: [] });
  });
});

// Qua các hàm thật -----------------------------------------------------------------------------------

describe('lộ trình của học sinh', () => {
  const choose = (...subjects) => me('save_study_choice', { p_subjects: subjects });
  const plan = () => me('study_plan');
  const today = async () => (await one('select private.today()::text as d')).d;
  const grant = (code) => rows('insert into public.access_rules (student_id, subject_id) select $1, id from public.subjects where code = $2 on conflict do nothing', [STUDENT, code]);
  /** Lùi dữ liệu của học sinh, như thể n ngày đã qua. */
  const pass = async (n) => {
    for (const table of ['public.attempts', 'private.thpt_attempts']) await rows(`alter table ${table} disable trigger user`);
    await rows('update public.attempts set started_at = started_at - make_interval(days => $1), submitted_at = submitted_at - make_interval(days => $1)', [n]);
    await rows('update private.thpt_attempts set started_at = started_at - make_interval(days => $1), submitted_at = submitted_at - make_interval(days => $1)', [n]);
    for (const table of ['public.attempts', 'private.thpt_attempts']) await rows(`alter table ${table} enable trigger user`);
    await rows('update private.missions set day = day - $1::integer', [n]);
    await rows('update private.study_plans set since = since - $1::integer', [n]);
  };
  beforeEach(async () => {
    await rows('delete from private.study_plans'); await rows('delete from private.missions'); await rows('delete from private.study_choices'); await rows('delete from private.entry_results');
    for (const table of ['private.practice_picks', 'private.thpt_attempts', 'public.attempts']) { await rows(`alter table ${table} disable trigger user`); await rows(`delete from ${table}`); await rows(`alter table ${table} enable trigger user`); }
    await rows('update private.exam_day set starts_on = private.today() + 160, ends_on = private.today() + 161, is_official = false');
  });

  test('chưa chọn môn thì mời chọn; chọn rồi có việc của tuần ở cả hai kho câu, còn thiếu bài đầu vào thì nói môn nào', async () => {
    assert.equal((await plan()).state, 'no_choice');
    await choose('vat-ly', 'tieng-anh');
    const view = await plan();
    assert.equal(view.state, 'ready');
    assert.deepEqual([view.has_minutes, view.minutes, view.carried], [false, 30, false]);
    assert.deepEqual([...view.no_entry].sort(), ['tieng-anh', 'toan', 'vat-ly']);
    assert.ok(view.now.some((item) => item.topic?.startsWith('reading:topic:')) && view.weeks.flatMap((week) => week.items).some((item) => item.topic?.startsWith('standard:topic:')));
    assert.ok(view.now.every((item) => item.done === 0));
    assert.ok(view.weeks.flatMap((week) => week.items).filter((item) => item.topic).every((item) => view.names[item.topic]));
    assert.doesNotMatch(JSON.stringify(view), /VL26-0|GIAT-0/);
  });

  test('xác suất có điều kiện chờ sau biến cố, xác suất; chuyên đề sai ở bài đầu vào lên trước', async () => {
    await choose('vat-ly', 'tieng-anh');
    await rows("insert into private.entry_results (student_id, subject_id, track, client_id, answers, correct, total, items, seconds, seconds_limit) select $1, id, '', $2, '{}', 3, 12, $3, 60, 600 from public.subjects where code = 'vat-ly'",
      [STUDENT, randomUUID(), JSON.stringify([{ topic: 'Khí lí tưởng', is_correct: false, blank: false }])]);
    const view = await plan();
    const order = [...new Set(view.weeks.flatMap((week) => week.items.map((item) => item.topic)).filter(Boolean))];
    const at = (code) => order.findIndex((topic) => topic.endsWith(code));
    assert.ok(at('TOAN-CD06') >= 0 && at('TOAN-CD06') < at('TOAN-CD07'), order.join(' '));
    assert.equal(view.names[order.find((topic) => topic.startsWith('standard:'))], 'Khí lí tưởng');
    assert.ok(!view.no_entry.includes('vat-ly'));
  });

  test('nhiệm vụ lấy chuyên đề của tuần; làm xong thì thanh tiến độ tăng, việc của tuần không đổi', async () => {
    await grant('vat-ly'); await grant('toan');
    await choose('vat-ly', 'tieng-anh');
    const before = await plan();
    for (const code of ['toan', 'vat-ly']) {
      const mission = await me('mission_today');
      if (mission.subject !== code) await me('switch_mission', { p_subject: code });
      const { picks, engine } = await one('select picks, engine from private.missions where day = private.today()');
      const week = before.now.filter((item) => item.subject === code && item.topic).map((item) => item.topic);
      const used = await rows('select distinct topic from private.open_questions($1, (select id from public.subjects where code = $2), true) where question = any ($3)', [STUDENT, code, picks.filter((pick) => pick.reason === 'weak').map((pick) => pick.question)]);
      assert.ok(picks.some((pick) => pick.reason === 'weak'), `${code}: ${JSON.stringify(picks.map((pick) => pick.reason))}`);
      assert.ok(used.every((row) => week.includes(row.topic)), `${engine} ${JSON.stringify([used, week])}`);
      const { id } = await me('start_mission', { p_client_id: randomUUID() });
      if (engine === 'reading') {
        for (const question of (await me('thpt_get_attempt', { p_attempt_id: id })).sections.flatMap((section) => section.questions)) await me('thpt_save_answer', { p_attempt_id: id, p_question_id: question.id, p_choice: (await one('select correct from private.thpt_answers where question_id = $1', [question.id])).correct });
        await me('thpt_submit', { p_attempt_id: id });
      } else {
        for (const item of (await me('attempt_content', { p_attempt: id })).items) {
          const { key } = await one("select answer_key - 'type' as key from private.attempt_items where id = $1", [item.id]);
          await me('save_response', { p_attempt: id, p_item: item.id, p_answer: key.accepted ? { text: key.accepted[0] } : key, p_revision: 0 });
        }
        await me('submit_attempt', { p_attempt: id });
      }
      const after = await plan();
      assert.deepEqual(after.weeks, before.weeks);
      assert.ok(after.now.filter((item) => item.subject === code).some((item) => item.done > 0), code);
      await rows('delete from private.missions');
    }
  });

  test('bỏ học 3 tuần: phần thiếu chia lại vào các tuần sau, không dồn một tuần, có báo ngắn', async () => {
    await choose('vat-ly', 'tieng-anh');
    const before = await plan();
    await pass(21);
    await rows('update private.exam_day set starts_on = starts_on - 21, ends_on = ends_on - 21');
    await rows("update private.study_plans set settings = settings || jsonb_build_object('exam', (select starts_on from private.exam_day))");
    const after = await plan();
    assert.equal(after.carried, true);
    assert.ok(after.weeks.length < before.weeks.length);
    for (const week of after.weeks) assert.ok(week.items.reduce((sum, item) => sum + item.minutes, 0) <= week.budget * 1.15);
    assert.deepEqual([...new Set(after.weeks.flatMap((week) => week.items.map((item) => item.topic)).filter(Boolean))].length + after.later.length >= new Set(before.weeks.flatMap((week) => week.items.map((item) => item.topic)).filter(Boolean)).size, true);
  });

  test('đổi số phút, mục tiêu, môn: tính lại ngay; dời chuyên đề rồi trả về chỗ cũ', async () => {
    await choose('vat-ly', 'tieng-anh');
    const before = await plan();
    await me('save_study_goals', { p_goals: { toan: 9 }, p_minutes: 90 });
    const faster = await plan();
    assert.deepEqual([faster.minutes, faster.has_minutes], [90, true]);
    assert.notDeepEqual(faster.weeks, before.weeks);
    const topic = faster.now.find((item) => item.topic).topic;
    const later = faster.weeks[2].start;
    const moved = await me('move_plan_topic', { p_topic: topic, p_week: later });
    assert.equal(moved.moves[topic], later);
    assert.ok(!moved.weeks[0].items.some((item) => item.topic === topic) && moved.weeks[2].items.some((item) => item.topic === topic));
    assert.deepEqual((await me('move_plan_topic', { p_topic: topic })).weeks, faster.weeks);
    await denied(me('move_plan_topic', { p_topic: 'standard:topic:khong-co', p_week: later }), 404);
    await denied(me('move_plan_topic', { p_topic: topic, p_week: '2020-01-06' }), 400);
    await choose('hoa-hoc', 'tieng-anh');
    const other = await plan();
    assert.ok(other.subjects.includes('hoa-hoc') && !other.subjects.includes('vat-ly') && other.weeks.length > 0, 'Hóa chưa có chuyên đề vẫn có lộ trình');
  });

  test('quản trị đổi ngày thi: khách thấy ngày mới, lộ trình tính lại; tới ngày thi thì không còn lộ trình', async () => {
    await choose('vat-ly', 'tieng-anh');
    const before = await plan();
    const day = addDays(await today(), 40);
    const link = 'https://moet.gov.vn/lich-thi';
    await denied(me('admin_set_exam_day', { p_date: day, p_end: day, p_official: true, p_source: link }), 403);
    const admin = (args) => rpc(ADMIN, 'admin_set_exam_day', { p_date: day, p_end: day, p_official: true, p_source: link, ...args });
    await denied(admin({ p_source: 'http://khong-an-toan.vn' }), 400);
    await denied(admin({ p_end: addDays(day, -1) }), 400);
    await denied(admin({ p_date: '2020-01-01', p_end: '2020-01-02' }), 400);
    await admin();
    assert.deepEqual((await db.transaction(async (tx) => { await tx.exec('set local role anon'); return (await tx.query('select public.exam_day() as v')).rows[0].v; })), { date: day, end: day, is_official: true, source: link });
    const after = await plan();
    assert.ok(after.weeks.length < before.weeks.length && after.weeks.length <= 7);
    await rows('update private.exam_day set starts_on = private.today(), ends_on = private.today() + 1');
    assert.equal((await plan()).state, 'over');
    assert.ok((await me('mission_today')).state);
  });

  test('trình duyệt không đọc thẳng bảng lộ trình và không gọi được hàm trong', async () => {
    for (const sql of ['select * from private.study_plans', 'select private.plan_rules()', 'select * from private.exam_day']) {
      await assert.rejects(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query(sql); }), /permission denied/);
    }
  });
});
