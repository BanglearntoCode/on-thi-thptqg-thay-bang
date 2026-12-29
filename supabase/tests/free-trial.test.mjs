/** Bài thử cho khách và đề miễn phí: khách chỉ đọc đúng bộ câu, không thấy đáp án trước khi nộp; người không có mã chỉ làm được đề miễn phí. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { textExam } from '../../tests/fixtures/image-exam.mjs';
import { id, KEYS, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { keyOf, readingExam } from '../../tests/fixtures/reading-exam.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { createReadingBackend } from '../../tests/ui/reading-backend.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';

const [FREE, OTHER, HIDDEN] = ['VL26-02', 'VL26-01', 'VL26-03'];
const ENROLLED = '00000000-0000-0000-0000-0000000000a2'; const TEACHER = '00000000-0000-0000-0000-0000000000f1';
const PHYSICS = [id(1, 1), id(1, 2), id(1, 19), id(1, 23)];
const ENGLISH = ['GIA26-01-Q01', 'GIA26-01-Q02', 'GIA26-01-Q05', 'GIA26-01-Q06'];
const MATH = ['GIAT-03-Q01', 'GIAT-03-Q02', 'GIAT-03-Q05'];
let db; let rows; let rpc;

/** Gọi hàm như khách. headers: phần đầu yêu cầu mà máy chủ nhận được. */
const guest = (name, args = {}, headers = { 'cf-connecting-ip': '203.0.113.7' }) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', '', true), set_config('request.headers', $1, true)", [headers ? JSON.stringify(headers) : '']);
  await tx.exec('set local role anon');
  const keys = Object.keys(args);
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].v;
});
const denied = (promise, code, message) => assert.rejects(promise, (error) => (error.code === `PT${code}` || error.code === String(code)) && (!message || message.test(error.message)));
const home = async (who = null) => Object.fromEntries((await (who ? rpc(who, 'trial_home') : guest('trial_home'))).map((item) => [item.subject, item]));
const setTrial = (subject, engine, list) => rows('insert into private.trial_sets (subject_id, engine, questions) select id, $2, $3 from public.subjects where code = $1 on conflict (subject_id, track) do update set questions = excluded.questions', [subject, engine, list]);
const problems = async (subject, engine, list) => (await rows('select p.problem from public.subjects s cross join lateral private.trial_problems(s.id, $2, $3) p where s.code = $1', [subject, engine, list])).map((row) => row.problem);
const startStandard = (who, exam) => rpc(who, 'start_attempt', { p_exam: exam, p_client_id: randomUUID() });
const startReading = (who, exam) => rpc(who, 'thpt_start_exam', { p_exam_id: exam, p_client_id: randomUUID() });
const access = async (who, resource) => (await rpc(who, 'study_access', { p_resources: [resource] }))[0];
const SECRETS = /"(correct|answer|explanation|solution|stem_vi|translation|is_correct|points|detail)":/;

before(async () => {
  const reading = await createReadingBackend([readingExam(), readingExam('GIA26-02', { sort: 2 })], { mathExams: [textExam('GIAT-03'), textExam('GIAT-04', { sort: 5004 })] });
  db = reading.db;
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows("update private.exam_notes set confirmed_at = now(), content = private.text_blocks('Cho biết: R = 8,31')");
  await rows("select private.batch_approve_standard('mo', 'Thử', $1)", [[FREE, OTHER, HIDDEN]]);
  await rows("select private.batch_open_standard('mo', 'Thử', $1)", [[FREE, OTHER]]);
  await rows("select private.batch_restrict_standard('kin', 'Thử', $1)", [[HIDDEN]]);
  await rows("update public.courses set status = 'active' where engine = 'reading' or code = 'vat-ly-2026'");
  await rows('insert into auth.users values ($1), ($2)', [ENROLLED, TEACHER]);
  await rows("insert into public.user_roles (user_id, role) values ($1, 'teacher')", [TEACHER]);
  await rows("insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code in ('vat-ly-2026', 'toan-de-thi-2026', 'anh-luyen-de-2026')", [ENROLLED]);
  await setTrial('vat-ly', 'standard', PHYSICS);
  await setTrial('tieng-anh', 'reading', ENGLISH);
  await setTrial('toan', 'reading', MATH);
});

describe('bài thử', () => {
  test('khách thấy môn nào có bài thử; đọc đúng bộ câu, đúng thứ tự, không kèm đáp án hay lời giải', async () => {
    assert.deepEqual(await problems('vat-ly', 'standard', PHYSICS), []);
    assert.deepEqual((await home())['vat-ly'], { subject: 'vat-ly', trial: { questions: 4, minutes: 15 }, free: null });
    for (const [subject, list] of [['vat-ly', PHYSICS], ['tieng-anh', ENGLISH], ['toan', MATH]]) {
      const data = await guest('trial_content', { p_subject: subject });
      const items = data.items ?? data.sections.flatMap((section) => section.questions);
      assert.deepEqual(items.map((item) => item.id), list);
      assert.deepEqual(items.map((item) => item.position), list.map((_, index) => index + 1));
      assert.doesNotMatch(JSON.stringify(data), SECRETS, subject);
      assert.ok(items.every((item) => item.topic), `${subject}: thiếu tên chuyên đề`);
    }
    await denied(guest('trial_content', { p_subject: 'hoa-hoc' }), 404);
  });

  test('nộp thì máy chủ chấm, trả đáp án, lời giải và chuyên đề nên xem lại; không ghi bài làm nào', async () => {
    const physics = await guest('trial_submit', { p_subject: 'vat-ly', p_answers: { [PHYSICS[0]]: { option: KEYS.single }, [PHYSICS[1]]: { option: 'A' }, [PHYSICS[2]]: { statements: KEYS.tf }, [PHYSICS[3]]: { text: '2,5' } } });
    assert.deepEqual([physics.correct, physics.answered, physics.count], [3, 4, 4]);
    assert.ok(physics.items.every((item) => item.answer && item.solution));
    assert.ok(physics.items.every((item) => Number(item.max_points) > 0 && 'difficulty' in item));
    assert.equal(physics.topics.reduce((sum, topic) => sum + topic.total, 0), 4);
    const english = await guest('trial_submit', { p_subject: 'tieng-anh', p_answers: { [ENGLISH[0]]: keyOf(1), [ENGLISH[2]]: 'D' } });
    assert.deepEqual([english.correct, english.answered], [1, 2]);
    assert.ok(english.sections.flatMap((section) => section.questions).every((item) => item.correct && item.explanation.length && Number(item.max_points) > 0));
    const math = await guest('trial_submit', { p_subject: 'toan', p_answers: { [MATH[0]]: 'A', [MATH[2]]: ' −4,41 ' } });
    assert.equal(math.correct, 2);
    assert.deepEqual(await rows('select (select count(*) from public.attempts)::int + (select count(*) from private.thpt_attempts)::int as n'), [{ n: 0 }]);
  });

  test('chặn bài trống, câu lạ, dữ liệu sai kiểu và dữ liệu quá lớn', async () => {
    const submit = (answers, subject = 'vat-ly') => guest('trial_submit', { p_subject: subject, p_answers: answers });
    await denied(submit({}), 400, /ít nhất một câu/);
    await denied(submit({ [PHYSICS[0]]: {} }), 400, /ít nhất một câu/);
    await denied(submit({ [id(2, 1)]: { option: 'A' } }), 409);
    await denied(submit({ [PHYSICS[0]]: { option: 'Z' } }), 400);
    await denied(submit({ [PHYSICS[3]]: { text: 'x'.repeat(5000) } }), 400, /quá dài/);
    await denied(submit({ [MATH[0]]: { a: 1 } }, 'toan'), 400);
    await denied(submit([1]), 400);
  });

  test('câu có hình, đề chưa mở, đề chỉ quản trị viên, câu có cờ hoặc có lỗi đã xác nhận thì không dùng được, bài thử tự đóng', async () => {
    assert.deepEqual(await problems('toan', 'reading', MATH), []);
    assert.deepEqual(await problems('toan', 'reading', ['GIAT-03-Q03']), ['Câu có hình, khách không xem được']);
    assert.deepEqual(await problems('toan', 'reading', ENGLISH.slice(0, 1)), ['Không có câu này trong môn']);
    assert.ok((await problems('vat-ly', 'standard', [id(3, 1)])).includes('Câu thuộc đề chỉ quản trị viên'));
    const undo = Symbol('undo');
    const changed = async (sql, args, subject) => { // thử rồi hoàn tác
      await assert.rejects(db.transaction(async (tx) => {
        await tx.query(sql, args);
        await tx.query("select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true)");
        const list = (await tx.query('select public.trial_home() as v')).rows[0].v;
        assert.equal(list.find((item) => item.subject === subject)?.trial ?? null, null, sql);
        await assert.rejects(tx.query('select public.trial_content($1)', [subject]), (error) => error.code === 'PT409');
        throw undo;
      }), (error) => error === undo);
    };
    await changed("update private.thpt_answers set review_status = 'can_duyet' where question_id = $1", [MATH[0]], 'toan');
    await changed("update private.thpt_exams set status = 'archived' where id = 'GIAT-03'", [], 'toan');
    await changed("insert into private.error_cases (engine, subject_id, question, version, code, kind, blocking) select 'reading', id, $1, private.thpt_mark($1), $1, 'answer', true from public.subjects where code = 'toan'", [MATH[0]], 'toan');
    await changed("insert into private.error_cases (engine, subject_id, question, version, code, kind, blocking) select 'standard', q.subject_id, q.id::text, private.bank_mark(q.current_version_id), q.external_id, 'answer', true from private.questions q where q.external_id = $1", [PHYSICS[0]], 'vat-ly');
    await changed("update public.exams set status = 'admin_only' where code = $1", [OTHER], 'vat-ly');
  });

  test('chống gọi dồn dập theo mạng, cả lớp chung mạng vẫn làm được, không lưu địa chỉ mạng', async () => {
    const network = { 'x-forwarded-for': '198.51.100.9, 10.0.0.1' };
    for (let turn = 0; turn < 5; turn += 1) await guest('trial_content', { p_subject: 'toan' }, network);
    const [row] = await rows('select network, hits from private.trial_hits order by hits limit 1');
    assert.match(row.network, /^[0-9a-f]{64}$/);
    assert.equal(row.hits, 5);
    await rows('update private.trial_hits set hits = 800 where network = $1', [row.network]); // một lớp 45 em làm đủ ba môn
    await guest('trial_content', { p_subject: 'toan' }, network);
    await rows('update private.trial_hits set hits = 1500 where network = $1', [row.network]);
    await denied(guest('trial_content', { p_subject: 'toan' }, network), 429);
    await denied(guest('trial_submit', { p_subject: 'toan', p_answers: { [MATH[0]]: 'A' } }, network), 429);
    await guest('trial_content', { p_subject: 'toan' }, { 'cf-connecting-ip': '203.0.113.99' });
    await rows("insert into private.trial_hits values (date_bin('10 minutes', now(), 'epoch'), 'khac', 20001)");
    await denied(guest('trial_content', { p_subject: 'toan' }, null), 429);
    await rows("update private.trial_hits set slot = slot - interval '2 hours'");
    await guest('trial_content', { p_subject: 'toan' }, null);
    assert.deepEqual(await rows('select network from private.trial_hits'), [{ network: 'khong-ro' }], 'dòng cũ bị xóa');
  });

  test('khách không gọi được hàm đọc đề, làm đề, kết quả hay quản trị', async () => {
    for (const [name, args] of [['thpt_exam_list', { p_subject: 'toan' }], ['exam_intro', { p_exam: FREE }], ['start_attempt', { p_exam: FREE, p_client_id: randomUUID() }], ['thpt_start_exam', { p_exam_id: 'GIAT-03', p_client_id: randomUUID() }], ['admin_free_exams', {}], ['thpt_media_ok', { p_name: 'toan/GIAT-03/GIAT-03-Q03.webp' }]]) await denied(guest(name, args), 42501);
  });
});

describe('đề miễn phí', () => {
  const setFree = (subject, resource, who = ADMIN) => rpc(who, 'admin_set_free_exam', { p_subject: subject, p_resource: resource });

  test('chỉ quản trị đặt, chỉ nhận đề đang mở, không cờ, đúng môn', async () => {
    for (const who of [STUDENT, TEACHER]) { await denied(setFree('vat-ly', `standard:exam:${FREE}`, who), 403); await denied(rpc(who, 'admin_free_exams'), 403); }
    await denied(setFree('vat-ly', `standard:exam:${HIDDEN}`), 409);
    await denied(setFree('toan', `standard:exam:${FREE}`), 409);
    await denied(setFree('toan', 'reading:exam:KHONG-CO'), 409);
    const refused = () => denied(setFree('toan', 'reading:exam:GIAT-04'), 409, /Chưa đặt miễn phí được/);
    await rows("update private.thpt_answers set explanation = '[]' where question_id = 'GIAT-04-Q01'");
    await rows("insert into storage.objects (bucket_id, name) select 'thpt-media', x #>> '{}' from private.thpt_questions q, jsonb_path_query(jsonb_build_array(q.content, q.options), 'strict $.**.path') x union select 'thpt-media', content ->> 'img' from private.thpt_questions where content is not null");
    await refused();
    await rows("update private.thpt_answers set explanation = '[\"Lời giải giả.\"]' where question_id = 'GIAT-04-Q01'");
    await rows("update private.thpt_exams set title = 'Đề toán giả 4' where id = 'GIAT-04'");
    const reason = (await rows("select private.free_problem(s.id, 'reading:exam:GIAT-04') as v from public.subjects s where code = 'toan'"))[0].v;
    if (reason) { assert.match(reason, /Trùng nội dung/); await rows("update private.thpt_questions set content = jsonb_set(content, '{blocks,0,text}', to_jsonb('Câu riêng ' || id)) where exam_id = 'GIAT-04'"); }
    await setFree('toan', 'reading:exam:GIAT-04');
    await setFree('tieng-anh', 'reading:exam:GIA26-02');
    await setFree('vat-ly', `standard:exam:${FREE}`);
    const list = await rpc(ADMIN, 'admin_free_exams');
    const physics = list.find((item) => item.subject === 'vat-ly');
    assert.deepEqual([physics.current, physics.problem, physics.options.map((option) => option.code), physics.trial.questions], [`standard:exam:${FREE}`, null, [OTHER, FREE], PHYSICS]);
    assert.equal((await rows("select count(*)::int as n from public.audit_logs where action = 'free_exam'"))[0].n, 3);
  });

  test('tài khoản không có mã chỉ làm được đúng đề đó; đề khác, đề chỉ quản trị viên, luyện tập, chuyên đề đều bị chặn', async () => {
    const mine = await home(STUDENT);
    assert.deepEqual([mine['vat-ly'].free.code, mine.toan.free.code, mine['tieng-anh'].free.access.access_reason], [FREE, 'GIAT-04', 'ok']);
    assert.equal((await home()).toan.free.access, undefined);
    const attempt = await startStandard(STUDENT, FREE);
    assert.ok(attempt);
    await denied(startStandard(STUDENT, OTHER), 403);
    await denied(startStandard(STUDENT, HIDDEN), 404);
    assert.ok((await startReading(STUDENT, 'GIAT-04')).id);
    await denied(startReading(STUDENT, 'GIAT-03'), 42501);
    await denied(startReading(STUDENT, 'GIA26-01'), 42501);
    assert.deepEqual((await rpc(STUDENT, 'thpt_exam_list', { p_subject: 'toan' })).map((exam) => [exam.id, exam.is_free]), [['GIAT-04', true]]);
    assert.deepEqual([await access(STUDENT, 'reading:exam:GIAT-03'), await access(STUDENT, `standard:exam:${OTHER}`)].map((item) => item.access_reason), ['no_access', 'no_access']);
    assert.equal((await access(STUDENT, `standard:exam:${HIDDEN}`)).title, null);
    await denied(rpc(STUDENT, 'thpt_start_practice', { p_skill: 'toan_cd08', p_count: 5, p_client_id: randomUUID(), p_type: null, p_has_key: false }), 42501).catch(async () => {
      const picked = await rpc(STUDENT, 'thpt_skill_list', { p_subject: 'toan' });
      assert.ok(picked.every((skill) => !skill.total && !skill.available), JSON.stringify(picked[0]));
    });
    await assert.rejects(rpc(STUDENT, 'start_practice', { p_course: 'vat-ly-2026', p_client_id: randomUUID(), p_filter: {}, p_seed: null, p_preview: false }));
    // Trang chủ vẫn mời nhập mã: đề miễn phí không tính là đã được mở khóa.
    const entries = await rpc(STUDENT, 'study_home', { p_subject: 'vat-ly' });
    assert.equal(entries.find((entry) => entry.kind === 'exam').granted, 0);
    const visible = await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: STUDENT, role: 'authenticated', aal: 'aal1' })]);
      await tx.exec('set local role authenticated');
      return (await tx.query('select code from public.exams order by code')).rows.map((row) => row.code);
    });
    assert.deepEqual(visible, [FREE]);
    assert.equal(await rpc(STUDENT, 'thpt_media_ok', { p_name: 'toan/GIAT-03/GIAT-03-Q03.h1.webp' }), false);
    assert.equal(await rpc(STUDENT, 'thpt_media_ok', { p_name: 'toan/GIAT-04/GIAT-04-Q03.h1.webp' }), true);
    assert.doesNotMatch(JSON.stringify((await rpc(STUDENT, 'attempt_content', { p_attempt: attempt }))), /"(solution|is_correct)":/);
  });

  test('vẫn giữ 15 lượt; người có mã không đổi gì; tài khoản bị khóa không làm được', async () => {
    await rows('update public.attempts set status = $1, submitted_at = now(), score = 0, max_score = 10 where student_id = $2', ['submitted', STUDENT]);
    for (let turn = 1; turn < 15; turn += 1) { const made = await startStandard(STUDENT, FREE); await rows("update public.attempts set status = 'submitted', submitted_at = now(), score = 0, max_score = 10 where id = $1", [made]); }
    await denied(startStandard(STUDENT, FREE), 409, /hết/);
    assert.ok(await startStandard(ENROLLED, OTHER));
    assert.equal((await rpc(ENROLLED, 'thpt_exam_list', { p_subject: 'toan' })).length, 2);
    await rows("update public.profiles set status = 'suspended' where user_id = $1", [TEACHER]);
    await denied(startReading(TEACHER, 'GIAT-04'), 42501);
  });

  test('đổi, tắt, hoặc đề chuyển sang chỉ quản trị viên thì quyền miễn phí mất ngay', async () => {
    await setFree('vat-ly', `standard:exam:${OTHER}`);
    assert.equal((await access(STUDENT, `standard:exam:${FREE}`)).access_reason, 'no_access');
    assert.equal((await access(STUDENT, `standard:exam:${OTHER}`)).access_reason, 'ok');
    await rows("update public.exams set status = 'admin_only' where code = $1", [OTHER]);
    assert.equal((await home(STUDENT))['vat-ly']?.free ?? null, null);
    await denied(startStandard(STUDENT, OTHER), 404);
    await setFree('toan', null);
    assert.equal((await home())['toan'].free, null);
    await denied(startReading(STUDENT, 'GIA26-01'), 42501);
  });
});
