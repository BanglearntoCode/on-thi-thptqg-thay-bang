/** Báo lỗi câu hỏi: gộp hồ sơ, gửi lặp, nhiều phiên bản, xác nhận lỗi nặng, đóng và mở lại. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { textExam } from '../../tests/fixtures/image-exam.mjs';
import { id as bankId, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, ONE, TWO, THREE, STRANGER] = ['d1', 'a1', 'a2', 'a3', 'a4'].map(user);
let db; let rows;

const call = (userId, name, args = {}) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1' }) : '']);
  await tx.exec(`set local role ${userId ? 'authenticated' : 'service_role'}`);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && key !== 'p_checked' ? JSON.stringify(args[key]) : args[key]));
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
});
const rpc = (name, args) => call(null, name, args);
const denied = (promise, code) => assert.rejects(promise, (error) => error.code === `PT${code}` || assert.fail(`${error.code} ${error.message}`));
const begin = async (who, exam) => (await call(who, 'thpt_start_exam', { p_exam_id: exam, p_client_id: randomUUID() })).id;
const report = (who, attempt, position, kind, more = {}) => call(who, 'report_question', { p_attempt: attempt, p_position: position, p_kind: kind, p_client_id: randomUUID(), ...more });
const cases = async (args = {}) => (await call(ADMIN, 'admin_reports', { p_state: 'all', ...args })).items;
const detail = (id) => call(ADMIN, 'admin_report_case', { p_id: id });
const update = async (id, changes, note = '') => call(ADMIN, 'admin_update_report_case', { p_id: id, p_mark: (await rows('select updated_at::text as mark from private.error_cases where id = $1', [id]))[0].mark, p_changes: changes, p_note: note });
const calm = () => rows("update private.error_reports set created_at = created_at - interval '2 days'"); // qua khung giới hạn tần suất
const editStem = async (question, text) => {
  const { mark, options } = await call(ADMIN, 'thpt_admin_question', { p_question_id: question });
  await call(ADMIN, 'thpt_admin_save_question', { p_question_id: question, p_mark: mark, p_blocks: [{ kind: 'text', text }], p_options: Object.fromEntries(options.map((option) => [option.id, option.content])) });
};
const state = () => rows(`select (select jsonb_agg(to_jsonb(a) order by a.id) from private.thpt_attempts a) as attempts, (select jsonb_agg(to_jsonb(x) order by x.attempt_id, x.question_id) from private.thpt_attempt_answers x) as answers,
  (select jsonb_agg(jsonb_build_array(e.id, e.status) order by e.id) from private.thpt_exams e) as exams, (select jsonb_agg(to_jsonb(k) order by k.question_id) from private.thpt_answers k) as keys`);

before(async () => {
  ({ db, rows } = await createDatabase());
  await rows('insert into auth.users select unnest($1::uuid[])', [[ADMIN, ONE, TWO, THREE, STRANGER]]);
  await rows("insert into public.user_roles (user_id, role) values ($1, 'admin')", [ADMIN]);
  await importMath({ rpc, apply: true, log: () => {}, exams: ['GIAT-03', 'GIAT-04', 'GIAT-05'].map((code, index) => textExam(code, { sort: 5003 + index })) });
  await rows("update private.thpt_questions set copied_from = 'GIAT-03-Q01' where id in ('GIAT-04-Q01', 'GIAT-05-Q01')");
  await rows(`update private.thpt_questions q set content = o.content || jsonb_build_object('img', q.id), options = o.options from private.thpt_questions o where o.id = 'GIAT-03-Q01' and q.copied_from = o.id`);
  await rows(`update private.thpt_answers q set correct = o.correct, explanation = o.explanation from private.thpt_answers o where o.question_id = 'GIAT-03-Q01' and q.question_id in ('GIAT-04-Q01', 'GIAT-05-Q01')`);
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows(`insert into storage.objects (bucket_id, name) select distinct 'thpt-media', x #>> '{}' from private.thpt_questions q cross join lateral jsonb_path_query(jsonb_build_array(q.content, q.options), 'strict $.**.path') x
    union select 'thpt-media', content ->> 'img' from private.thpt_questions`);
  await rows("update private.thpt_exams set status = 'published'");
  await rows("update public.courses set status = 'active' where engine = 'reading'");
  for (const who of [ONE, TWO, THREE]) await rows("insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code = 'toan-de-thi-2026'", [who]);
});

describe('học sinh gửi', () => {
  let one; let two;
  test('hai học sinh báo cùng lỗi ở hai đề dùng lại một câu: một hồ sơ, hai phản hồi, đúng 3 vị trí; bài và đề không đổi', async () => {
    one = await begin(ONE, 'GIAT-03'); two = await begin(TWO, 'GIAT-04');
    await call(ONE, 'thpt_save_answer', { p_attempt_id: one, p_question_id: 'GIAT-03-Q01', p_choice: 'A' });
    const before_state = await state();
    const sent = await report(ONE, one, 1, 'formula', { p_note: 'Sai số mũ', p_part: 'B' });
    assert.deepEqual([sent.status, sent.duplicate, sent.reply, sent.title.length > 0], ['received', false, '', true]);
    await report(TWO, two, 1, 'formula');
    assert.deepEqual(await state(), before_state, 'không đổi bài, lượt, đề, đáp án');
    const [found, ...rest] = await cases();
    assert.deepEqual([rest.length, found.code, found.reports, found.students, found.places, found.open_places, found.status], [0, 'GIAT-03-Q01', 2, 2, 3, 3, 'received']);
    const { places, reports } = await detail(found.id);
    assert.deepEqual(places.map((place) => place.question).toSorted(), ['GIAT-03-Q01', 'GIAT-04-Q01', 'GIAT-05-Q01']);
    assert.deepEqual(reports.map((item) => [item.note, item.part, item.while_doing]), [['Sai số mũ', 'B', true], ['', null, true]]);
  });

  test('bấm hai lần hoặc gửi lại sau khi mất mạng không tạo phản hồi thứ hai; loại lỗi khác thì là hồ sơ khác', async () => {
    const client = randomUUID();
    assert.equal((await report(ONE, one, 2, 'figure', { p_client_id: client })).duplicate, false);
    assert.equal((await report(ONE, one, 2, 'figure', { p_client_id: client })).duplicate, true);
    assert.equal((await report(ONE, one, 2, 'figure')).duplicate, true, 'cùng câu, cùng lỗi');
    await report(ONE, one, 2, 'option');
    assert.equal((await cases()).length, 3);
  });

  test('chỉ báo được câu trong bài của mình, đúng dữ liệu, đúng quyền', async () => {
    await denied(report(TWO, one, 1, 'formula'), 404);
    await denied(report(ONE, one, 99, 'formula'), 404);
    await denied(report(ONE, one, 1, 'khac'), 400);
    await denied(report(ONE, one, 1, 'other'), 400);
    await denied(report(ONE, one, 1, 'formula', { p_note: 'x'.repeat(501) }), 400);
    await denied(report(ONE, one, 1, 'formula', { p_part: 'E' }), 400);
    await denied(call(ONE, 'admin_reports'), 403);
    assert.deepEqual(await call(STRANGER, 'my_reports'), []);
    assert.equal((await call(ONE, 'my_reports', { p_attempt: one })).length, 3);
  });

  test('gửi dồn dập thì tạm dừng riêng tài khoản đó, bạn cùng lớp vẫn gửi được', async () => {
    await report(ONE, one, 3, 'figure'); await report(ONE, one, 3, 'option');
    await denied(report(ONE, one, 3, 'answer'), 429);
    assert.equal((await report(TWO, two, 3, 'figure')).duplicate, false);
    await calm();
  });

  test('câu trả lời của thầy chỉ hiện sau khi nộp bài; ghi chú nội bộ không bao giờ tới học sinh', async () => {
    const [found] = await cases({ p_search: 'GIAT-03-Q01' });
    await update(found.id, { status: 'checking', reply: 'Đáp án đúng là A', take: true }, 'ghi chú riêng');
    const during = (await call(ONE, 'my_reports', { p_attempt: one })).find((item) => item.kind === 'formula');
    assert.deepEqual([during.status, during.reply, during.reply_waiting], ['checking', '', true]);
    await call(ONE, 'thpt_submit', { p_attempt_id: one });
    const mine = await call(ONE, 'my_reports', { p_attempt: one });
    assert.equal(mine.find((item) => item.kind === 'formula').reply, 'Đáp án đúng là A');
    assert.doesNotMatch(JSON.stringify(mine), /ghi chú riêng/);
  });
});

describe('người duyệt', () => {
  let found;
  before(async () => { [found] = await cases({ p_search: 'GIAT-03-Q01' }); });

  test('một báo cáo không chặn gì; xác nhận lỗi nặng thì chặn phát hành cả 3 đề, đề mở vẫn mở, bài đang làm vẫn chạy', async () => {
    const readiness = (exam) => call(ADMIN, 'admin_readiness', { p_resource: `reading:exam:${exam}` });
    assert.deepEqual((await readiness('GIAT-05')).problems.filter((item) => item.blocking), []);
    await denied(update(found.id, { blocking: true }), 400);
    await update(found.id, { blocking: true }, 'Đối chiếu ảnh gốc: sai số mũ');
    for (const exam of ['GIAT-03', 'GIAT-04', 'GIAT-05']) assert.deepEqual((await readiness(exam)).problems.filter((item) => item.blocking).map((item) => item.code), ['reported_error']);
    assert.deepEqual((await rows("select distinct status from private.thpt_exams where id like 'GIAT-%'")).map((row) => row.status), ['published']);
    assert.equal((await detail(found.id)).severity, 'serious');
    assert.equal((await call(ADMIN, 'admin_report_stats')).blocked.length, 3);
    const { mark } = (await detail(found.id)).places.find((place) => place.question === 'GIAT-05-Q01');
    const [closed] = await call(ADMIN, 'admin_release', { p_items: [{ id: 'reading:exam:GIAT-05', mark }], p_action: 'close', p_apply: true });
    assert.equal(closed.ok, true);
    await assert.rejects(call(ADMIN, 'thpt_admin_set_status', { p_exam_id: 'GIAT-05', p_status: 'published' }), /báo lỗi/);
  });

  test('chưa sửa hết thì không đóng được là đã sửa; sửa từng đề, danh sách ảnh hưởng thu hẹp theo; bài cũ giữ bản cũ', async () => {
    await denied(update(found.id, { status: 'fixed' }, 'xong'), 409);
    const old = JSON.stringify((await call(ONE, 'thpt_get_attempt', { p_attempt_id: (await call(ONE, 'my_reports'))[0].attempt_id })).sections);
    await editStem('GIAT-03-Q01', 'Tính $x^3$ khi $x = 2$');
    assert.equal((await cases({ p_search: 'GIAT-03-Q01' })).find((item) => item.id === found.id).places, 2);
    await denied(update(found.id, { status: 'fixed' }, 'xong'), 409);
    await editStem('GIAT-04-Q01', 'Tính $x^3$ khi $x = 2$');
    const keys = await rows("select review_status from private.thpt_answers where question_id = 'GIAT-03-Q01'");
    assert.equal(keys[0].review_status, 'can_duyet', 'bản mới phải duyệt lại');
    await update(found.id, { status: 'fixed', reply: 'Thầy đã sửa số mũ, cảm ơn em.' }, 'Sửa theo ảnh gốc, 2 đề đang mở; đề 05 đã đóng');
    const now = JSON.stringify((await call(ONE, 'thpt_get_attempt', { p_attempt_id: (await call(ONE, 'my_reports'))[0].attempt_id })).sections);
    assert.equal(now, old);
    assert.match((await call(ADMIN, 'thpt_admin_set_status', { p_exam_id: 'GIAT-05', p_status: 'published' }).catch((error) => error)).message, /báo lỗi/, 'đề còn bản lỗi vẫn bị chặn');
  });

  test('tác động: liệt kê bài đã nộp có bản lỗi, không chấm lại', async () => {
    const before_state = await state();
    const impact = await call(ADMIN, 'admin_report_impact', { p_id: found.id });
    assert.deepEqual([impact.total, impact.students, impact.items[0].correct, impact.key_changed], [1, 1, true, 0]);
    assert.deepEqual(await state(), before_state);
  });

  test('khôi phục bản lỗi: hồ sơ quay lại hàng chờ, đề lại bị chặn; học sinh báo lại thì mở lại', async () => {
    const { history, mark } = await call(ADMIN, 'thpt_admin_question', { p_question_id: 'GIAT-03-Q01' });
    await call(ADMIN, 'thpt_admin_restore_question', { p_question_id: 'GIAT-03-Q01', p_history: history.at(-1).id, p_mark: mark });
    const [again] = (await call(ADMIN, 'admin_reports', { p_state: 'open', p_search: 'GIAT-03-Q01' })).items;
    assert.deepEqual([again.id, again.status, again.returned], [found.id, 'fixed', true]);
    await calm();
    await report(THREE, await begin(THREE, 'GIAT-03'), 1, 'formula');
    const { status, reopened, events } = await detail(found.id);
    assert.deepEqual([status, reopened, events.at(-1).changes], ['reopened', 1, { status: 'reopened' }]);
  });

  test('báo sai: đóng là không xác nhận được, bỏ chặn, giữ nhật ký; cần bổ sung thì học sinh gửi thêm được', async () => {
    await update(found.id, { status: 'need_info', reply: 'Em chỉ rõ chỗ sai giúp thầy' }, 'chưa rõ');
    await calm();
    const attempt = (await call(THREE, 'my_reports'))[0].attempt_id;
    assert.equal((await report(THREE, attempt, 1, 'formula', { p_note: 'Dòng một' })).status, 'checking');
    await update(found.id, { status: 'rejected' }, 'Đề đúng như bản in');
    const closed = await detail(found.id);
    assert.deepEqual([closed.status, closed.blocking, closed.events.length >= 6], ['rejected', false, true]);
    assert.equal((await call(ADMIN, 'admin_reports', { p_state: 'open', p_search: 'GIAT-03-Q01' })).items.some((item) => item.id === found.id), false);
    await assert.rejects(call(ADMIN, 'admin_update_report_case', { p_id: found.id, p_mark: '2020-01-01', p_changes: { severity: 'low' } }), /tải lại/);
  });

  test('đề đã cất: học sinh vẫn báo được từ bài cũ, nội dung sau sửa là hồ sơ riêng', async () => {
    await rows("update private.thpt_exams set status = 'archived' where id = 'GIAT-04'");
    await calm();
    const attempt = (await call(TWO, 'my_reports')).find((item) => item.position === 1).attempt_id;
    await call(TWO, 'thpt_submit', { p_attempt_id: attempt });
    await report(TWO, attempt, 1, 'solution');
    const [created] = (await cases({ p_kind: 'solution' }));
    assert.deepEqual([created.code, created.status], ['GIAT-03-Q01', 'received']);
  });
});

describe('ngân hàng chung (Vật lý)', () => {
  let attempt;
  before(async () => {
    const uploads = new Map();
    const { packageDir, reviewDir } = writePhysicsPackage();
    await importPackage({ content: readPhysicsPackage(packageDir, reviewDir), apply: true, log: () => {}, client: { rpc, hash: async (bucket, name) => uploads.get(name) ?? null,
      upload: async (bucket, name, data) => { uploads.set(name, createHash('sha256').update(data).digest('hex')); } } });
    for (let position = 1; position <= 28; position += 1) {
      const { proposals } = await call(ADMIN, 'admin_question', { p_question: bankId(1, position) });
      await call(ADMIN, 'admin_finish_review', { p_question: bankId(1, position), p_proposal: proposals[0].id, p_checked: ['a', 'b', 'c', 'd'] });
    }
    await call(ADMIN, 'admin_confirm_exam_note', { p_exam: 'VL26-01', p_text: 'Cho biết: $R = 8{,}31$' });
    await call(ADMIN, 'admin_confirm_rights', { p_exam: 'VL26-01' });
    await call(ADMIN, 'admin_set_exam_status', { p_exam: 'VL26-01', p_status: 'published', p_confirm_settings: true });
    await call(ADMIN, 'admin_set_course_status', { p_course: 'vat-ly-2026', p_status: 'active' });
    for (const who of [ONE, TWO]) await call(ADMIN, 'admin_grant_course', { p_course: 'vat-ly-2026', p_student: who });
    attempt = await call(ONE, 'start_attempt', { p_exam: 'VL26-01', p_client_id: randomUUID() });
    await calm();
  });

  test('báo lúc đang thi; xác nhận lỗi nặng chặn phát hành nhưng đề mở và bài đang làm vẫn chạy', async () => {
    const { items } = await call(ONE, 'attempt_content', { p_attempt: attempt });
    const { position } = items.find((item) => item.position === 1);
    await report(ONE, attempt, position, 'answer', { p_note: 'Không có phương án đúng' });
    const [found] = await cases({ p_subject: 'vat-ly' });
    assert.deepEqual([found.places, found.open_places, found.status], [1, 1, 'received']);
    await update(found.id, { blocking: true, status: 'checking' }, 'Đã đối chiếu');
    const { problems } = await call(ADMIN, 'admin_readiness', { p_resource: 'standard:exam:VL26-01' });
    assert.ok(problems.some((item) => item.code === 'reported_error' && item.question_id === found.code));
    assert.ok(await call(TWO, 'start_attempt', { p_exam: 'VL26-01', p_client_id: randomUUID() }), 'đề đang mở không tự ngừng');
    assert.equal((await call(ONE, 'attempt_content', { p_attempt: attempt })).items.length, 28);
    await denied(update(found.id, { status: 'fixed' }, 'x'), 409);
  });

  test('sửa thành phiên bản mới: chỉ đóng được khi đề đã dùng bản mới; bài cũ và điểm giữ nguyên', async () => {
    const [found] = await cases({ p_subject: 'vat-ly' });
    await call(ONE, 'submit_attempt', { p_attempt: attempt });
    const result = async () => ({ ...await call(ONE, 'attempt_result', { p_attempt: attempt }), server_now: null });
    const old = await result();
    const question = await call(ADMIN, 'admin_question', { p_question: found.code });
    await call(ADMIN, 'admin_edit_question', { p_question: found.code, p_stem: [{ kind: 'text', text: 'Đề bài đã sửa' }], p_parts: question.parts.map(({ kind, key, content }) => ({ kind, key, content })) });
    await denied(update(found.id, { status: 'fixed' }, 'x'), 409);
    const { proposals } = await call(ADMIN, 'admin_question', { p_question: found.code });
    await call(ADMIN, 'admin_finish_review', { p_question: found.code, p_proposal: proposals[0].id });
    await update(found.id, { status: 'fixed' }, 'Đã sửa và duyệt lại');
    assert.deepEqual(await result(), old);
    assert.equal((await call(ADMIN, 'admin_report_impact', { p_id: found.id })).total, 1);
    assert.equal((await call(ADMIN, 'admin_report_stats')).kinds.find((item) => item.kind === 'answer').fixed, 1);
  });
});
