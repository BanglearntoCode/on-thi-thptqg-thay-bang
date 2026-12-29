/** Số liệu quyết định, việc cần xử lý, câu cần soát và phần cần quan tâm của giáo viên, trên dữ liệu giả có cả hai kho câu. */
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ADMIN, createDemo, NEWCOMER, STUDENT, TEACHER } from '../../tests/ui/demo-data.mjs';

const person = (n) => `00000000-0000-0000-0000-0000000002${String(n).padStart(2, '0')}`;
const CROWD = Array.from({ length: 25 }, (_, n) => person(n + 1));
let demo; let rows; let rpc;
const one = async (sql, args) => (await rows(sql, args))[0];
const denied = (promise, code) => assert.rejects(promise, (error) => error.code === `PT${code}` || error.code === String(code));
const metrics = () => rpc(ADMIN, 'admin_metrics');
const guest = (sql, args) => demo.db.transaction(async (tx) => { await tx.query("select set_config('request.jwt.claims', '', true)"); await tx.exec('set local role anon'); return tx.query(sql, args); });

before(async () => {
  demo = await createDemo();
  ({ rows, rpc } = demo);
  await rows('insert into auth.users (id) select unnest($1::uuid[])', [CROWD]);
});

describe('số liệu', () => {
  test('chỉ quản trị xem được', async () => {
    for (const name of ['admin_metrics', 'admin_attention', 'admin_suspects']) {
      for (const who of [STUDENT, TEACHER]) await denied(rpc(who, name), 403);
      await assert.rejects(guest(`select public.${name}()`), /permission denied/);
    }
  });

  test('bài đầu vào: khách đếm theo môn thứ mấy, không đếm quản trị và giáo viên', async () => {
    for (const [step, event] of [[1, 'start'], [1, 'start'], [1, 'submit'], [2, 'start']]) await guest('select public.entry_step($1, $2)', [step, event]);
    for (const who of [ADMIN, TEACHER]) await rpc(who, 'entry_step', { p_step: 1, p_event: 'start' });
    await rpc(STUDENT, 'entry_step', { p_step: 3, p_event: 'start' });
    for (const [step, event] of [[0, 'start'], [4, 'start'], [1, 'x'], [null, 'start']]) await denied(guest('select public.entry_step($1, $2)', [step, event]), 400);
    assert.deepEqual((await metrics()).entry, [{ step: 1, start: 2, submit: 1 }, { step: 2, start: 1, submit: 0 }, { step: 3, start: 1, submit: 0 }]);
    assert.deepEqual((await rows("select column_name from information_schema.columns where table_name = 'entry_steps' order by 1")).map((row) => row.column_name), ['day', 'event', 'hits', 'step']);
  });

  test('quay lại sau 7 ngày: đúng khung ngày 7 đến 13, đủ ngày mới tính, bỏ tài khoản quản lý', async () => {
    const { people, back } = (await metrics()).returning;
    const study = (user, ...ago) => rows('insert into private.study_days (user_id, day, seconds) select $1, private.today() - d, 60 from unnest($2::integer[]) d', [user, ago]);
    await study(CROWD[0], 30, 23); await study(CROWD[1], 30, 17); await study(CROWD[2], 30, 24); await study(CROWD[3], 30, 16);
    await study(CROWD[4], 14, 7); await study(CROWD[5], 13, 6); // em này chưa hết ngày 13 nên chưa vào mẫu
    await study(ADMIN, 30, 23); await study(TEACHER, 30, 23);
    const now = (await metrics()).returning;
    assert.deepEqual([now.people - people, now.back - back], [5, 3]);
  });

  test('nhiệm vụ mỗi tuần: chỉ nhiệm vụ đã nộp trong 7 ngày trước hôm nay', async () => {
    const start = await metrics();
    const [{ id: exam }] = await rows('select id from private.thpt_attempts where submitted_at is not null limit 1');
    const add = (user, ago, attempt) => rows("insert into private.missions (student_id, day, subject_id, engine, is_full, picks, attempt_id) select $1, private.today() - $2::integer, id, 'reading', false, '[]', $3 from public.subjects where code = 'toan'", [user, ago, attempt]);
    await add(CROWD[0], 2, exam); await add(CROWD[1], 2, null); await add(CROWD[2], 0, null);
    await rows("insert into private.study_days (user_id, day, seconds) values ($1, private.today() - 2, 60)", [CROWD[0]]);
    const now = await metrics();
    assert.deepEqual([now.missions.done - start.missions.done, now.missions.people - start.missions.people], [1, 1]);
    await rows('delete from private.missions');
  });

  test('nguồn thách đấu: chỉ tài khoản mới, mỗi tài khoản một lần, chỉ lưu loại nguồn; mở gói đếm người có quyền có hạn', async () => {
    await rows("update public.profiles set created_at = now() - interval '3 days' where user_id = $1", [STUDENT]);
    for (const who of [NEWCOMER, NEWCOMER, STUDENT]) await rpc(who, 'save_signup_source', { p_source: 'challenge' });
    await denied(rpc(NEWCOMER, 'save_signup_source', { p_source: 'ban-an' }), 400);
    assert.deepEqual((await metrics()).challenge, { total: 1, month: 1 });
    assert.deepEqual((await rows("select column_name from information_schema.columns where table_name = 'signup_sources' order by 1")).map((row) => row.column_name), ['created_at', 'source', 'user_id']);
    const before12A2 = (await metrics()).packages;
    await rpc(ADMIN, 'admin_grant_subject', { p_subject: 'toan', p_class: demo.other, p_student: null, p_expires_at: new Date(Date.now() + 3 * 86_400_000).toISOString() });
    assert.equal((await metrics()).packages - before12A2, 2);
  });
});

describe('việc cần xử lý', () => {
  test('quyền hết hạn trong 7 ngày: đúng lớp, bỏ quyền đã gia hạn', async () => {
    const list = async () => (await rpc(ADMIN, 'admin_attention')).expiring;
    assert.deepEqual((await list()).map((item) => [item.class, item.title]), [['12A2 (giả)', 'Toán']]);
    await rows("insert into public.access_rules (class_id, subject_id, expires_at) select class_id, subject_id, now() + interval '90 days' from public.access_rules where class_id = $1", [demo.other]);
    assert.deepEqual(await list(), []);
    await rows("insert into public.access_rules (class_id, subject_id, expires_at) select $1, id, now() + interval '8 days' from public.subjects where code = 'vat-ly'", [demo.other]);
    assert.deepEqual(await list(), []);
  });

  test('câu công khai bị thu hồi: câu bài đầu vào có lỗi, không tính câu quản trị chủ động gỡ', async () => {
    const list = async () => (await rpc(ADMIN, 'admin_attention')).withdrawn.map((item) => item.code);
    const first = await list();
    await rows("update private.thpt_answers set review_note = 'Cần xem' where question_id = 'GIAT-03-Q02'");
    assert.deepEqual((await list()).filter((code) => !first.includes(code)), ['GIAT-03-Q02']);
    await rpc(ADMIN, 'admin_set_public', { p_subject: 'toan', p_question: 'GIAT-03-Q02', p_public: false });
    assert.deepEqual((await list()).filter((code) => !first.includes(code)), []);
    await rows("delete from private.public_choices where question = 'GIAT-03-Q02'");
    await rows("update private.thpt_answers set review_note = '' where question_id = 'GIAT-03-Q02'");
  });

  test('báo lỗi quá 48 giờ: số đếm khớp danh sách; trả lời rồi thì thôi', async () => {
    const page = () => rpc(ADMIN, 'admin_reports', { p_state: 'late' });
    assert.deepEqual([(await page()).counts.late, (await page()).total], [0, 0]);
    await rows("update private.error_cases set created_at = now() - interval '49 hours'");
    const late = await page();
    assert.deepEqual([late.counts.late, late.total, late.items.length], [1, 1, 1]);
    assert.ok(!('waits' in late.items[0]));
    await rows("update private.error_cases set reply = 'Đang xem lại'");
    assert.equal((await page()).counts.late, 0);
  });
});

test('câu cần soát: đủ 20 em mới xét; nhiều em khá cùng chọn phương án khác thì đứng trước; không đổi đáp án', async () => {
  const [{ id: source }] = await rows("select id from private.thpt_attempts where submitted_at is not null and exam_id = 'GIAT-03' limit 1");
  const list = await rows('select x.question_id as id, k.correct from private.thpt_attempt_answers x join private.thpt_answers k on k.question_id = x.question_id where x.attempt_id = $1 order by 1', [source]);
  const target = list.find((item) => /^[A-D]$/.test(item.correct));
  const rival = target.correct === 'C' ? 'B' : 'C';
  const columns = 'mode, exam_id, exam_version, question_ids, answer_key, points_per_question, started_at, submitted_at, score, scoring, pending_count, resource_id';
  const add = async (user) => {
    const { id } = await one(`insert into private.thpt_attempts (user_id, client_id, ${columns}) select $2, gen_random_uuid(), ${columns} from private.thpt_attempts where id = $1 returning id`, [source, user]);
    for (const { id: question, correct } of list) await rows('insert into private.thpt_attempt_answers (attempt_id, question_id, choice, is_correct, points) values ($1, $2, $3, $4, $5)', [id, question, question === target.id ? rival : correct, question !== target.id, question === target.id ? 0 : 1]);
  };
  const [{ n: already }] = await rows("select count(distinct t.user_id)::integer as n from private.thpt_attempts t join private.thpt_attempt_answers x on x.attempt_id = t.id where t.submitted_at is not null and x.question_id = $1 and x.choice is not null", [target.id]);
  for (const user of CROWD.slice(0, 19 - already)) await add(user);
  assert.deepEqual(await rpc(ADMIN, 'admin_suspects'), [], 'dưới 20 em thì chưa xét');
  for (const user of CROWD.slice(19 - already)) await add(user);
  const before = await one('select correct from private.thpt_answers where question_id = $1', [target.id]);
  const found = (await rpc(ADMIN, 'admin_suspects')).find((item) => item.code === target.id);
  assert.ok(found.answers >= 20 && found.wrong >= 20 && found.is_hard);
  assert.equal(found.subject, 'toan');
  assert.deepEqual(await one('select correct from private.thpt_answers where question_id = $1', [target.id]), before);
});

describe('giáo viên', () => {
  const focus = (who, klass = demo.klass, subject = 'toan') => rpc(who, 'class_focus', { p_class: klass, p_subject: subject });
  test('giáo viên lớp khác, môn khác, học sinh đều không xem được', async () => {
    await denied(focus(TEACHER, demo.other), 403);
    await denied(focus(TEACHER, demo.klass, 'tieng-anh'), 403);
    await denied(focus(STUDENT), 403);
    await assert.rejects(guest('select public.class_focus($1, $2)', [demo.klass, 'toan']), /permission denied/);
  });

  test('lâu chưa học và điểm giảm qua ba đề', async () => {
    assert.deepEqual((await focus(TEACHER)).idle, [], 'lớp mới lập và mới làm bài thì chưa có ai');
    await rows("update public.class_students set joined_at = now() - interval '20 days' where class_id = $1", [demo.klass]);
    const user = (n) => `00000000-0000-0000-0000-0000000001${String(n).padStart(2, '0')}`;
    await rows("update private.thpt_attempts set started_at = started_at - interval '8 days', submitted_at = submitted_at - interval '8 days' where user_id = $1", [user(7)]);
    const { idle, falling } = await focus(TEACHER);
    assert.deepEqual(idle.map((item) => [item.student, item.days === null]).slice(0, 2), [[user(9), true], [user(10), true]]);
    assert.ok(idle.find((item) => item.student === user(7)).days >= 7);
    assert.ok(falling.every(({ scores }) => scores.length === 3 && scores[0] > scores[1] && scores[1] > scores[2]));
    await rows("update private.thpt_attempts set score = 6 - extract(day from now() - submitted_at) * -0.5 where user_id = $1 and submitted_at is not null", [STUDENT]);
    assert.deepEqual((await focus(TEACHER)).falling.map((item) => item.student).includes(STUDENT), true);
  });

  test('cả lớp hay sai: tối đa ba dạng, thấp nhất trước; không lộ mục tiêu, lý do sai, link thách đấu', async () => {
    const data = await focus(TEACHER);
    assert.ok(data.mistakes.length > 0 && data.mistakes.length <= 3);
    assert.ok(data.mistakes.every((item, index, all) => item.share < 0.7 && item.students >= 3 && item.answered >= 10 && (index === 0 || all[index - 1].share <= item.share)));
    await rows('insert into private.study_choices (student_id, subjects, goals) values ($1, $2, $3) on conflict (student_id) do update set goals = excluded.goals', [STUDENT, ['vat-ly', 'tieng-anh'], '{"toan": 9.25}']);
    for (const [name, args] of [['class_focus', { p_class: demo.klass, p_subject: 'toan' }], ['class_stats', { p_class: demo.klass, p_subject: 'toan' }], ['class_board', { p_class: demo.klass, p_subject: 'toan' }], ['class_report', { p_class: demo.klass }]]) {
      assert.doesNotMatch(JSON.stringify(await rpc(TEACHER, name, args)), /9\.25|goal|reason|challenge|nickname/, name);
    }
  });
});
