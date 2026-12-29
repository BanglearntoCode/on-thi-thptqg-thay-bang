/** Quyền học, 15 lượt, lộ trình, trang quản lý học liệu, phát hành, sửa và khôi phục câu. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { imageTopic, KEYS, textExam } from '../../tests/fixtures/image-exam.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, ONE, TWO, PART] = ['d1', 'a1', 'a2', 'b1'].map(user);
let db; let rows;

async function call(userId, name, args = {}, { aal = userId === ADMIN ? 'aal2' : 'aal1', role = 'authenticated' } = {}) {
  const keys = Object.keys(args);
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal }) : '']);
    await tx.exec(`set local role ${role}`);
    const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && key !== 'p_resources' ? JSON.stringify(args[key]) : args[key]));
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
  });
}
const rpc = (name, args) => call(null, name, args, { role: 'service_role' });
const denied = (promise, code, message) => assert.rejects(promise, (error) => error.code === `PT${code}` && (!message || message.test(error.message)));
const access = async (who, resource) => (await call(who, 'study_access', { p_resources: [resource] }))[0];
const startSet = (who, set, client = randomUUID()) => call(who, 'thpt_start_set', { p_set_key: set, p_client_id: client });
const startExam = (who, exam, client = randomUUID()) => call(who, 'thpt_start_exam', { p_exam_id: exam, p_client_id: client });
const submit = (who, id) => call(who, 'thpt_submit', { p_attempt_id: id });
const save = (who, id, question, choice) => call(who, 'thpt_save_answer', { p_attempt_id: id, p_question_id: question, p_choice: choice });
const countOf = async (who, resource) => (await rows('select count(*)::int as n from private.thpt_attempts where user_id = $1 and resource_id = $2', [who, resource]))[0].n;
const TOPIC = 'reading:topic:TOAN-CD01'; const SECOND = 'reading:topic:TOAN-CD02'; const EXAM = 'reading:exam:GIAT-03'; const OTHER = 'reading:exam:GIAT-04';
const SET = 'TOAN-CD01-S1#1';

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(`insert into auth.users select ('00000000-0000-0000-0000-0000000000' || s)::uuid from unnest(array['a1','a2','b1','d1']) s; insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin');`);
  const asText = (item, sort) => { item.exam.exam.sort = sort; for (const question of item.exam.questions) { question.content = { ...question.content, format: 'text', blocks: [{ kind: 'text', text: `Câu giả ${question.id}.` }] }; question.options.forEach((option) => { option.content = [{ kind: 'text', text: option.text }]; }); } return item; };
  await importMath({ rpc, apply: true, log: () => {}, exams: [asText(imageTopic('TOAN-CD01'), 4001), asText(imageTopic('TOAN-CD02'), 4002), textExam('GIAT-03'), textExam('GIAT-04', { sort: 5004 })] });
  await rows("update private.thpt_exams set status = 'published'");
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update public.courses set status = 'active' where engine = 'reading'");
  await rows(`insert into storage.objects (bucket_id, name) select 'thpt-media', x #>> '{}' from private.thpt_questions q, jsonb_path_query(jsonb_build_array(q.content, q.options), 'strict $.**.path') x
    union select 'thpt-media', content ->> 'img' from private.thpt_questions`);
  for (const who of [ONE, TWO]) await rows("insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code in ('toan-de-thi-2026', 'toan-theo-chuyen-de-2026')", [who]);
});

describe('15 lượt', () => {
  test('0 lượt: xem không tạo lượt; gửi lại, tiếp tục không trừ thêm', async () => {
    assert.deepEqual(await access(ONE, TOPIC), { resource_id: TOPIC, title: 'Chuyên đề giả', release_state: 'released', access_reason: 'ok', allowed_actions: ['start', 'study'], consumed: 0, remaining: 15, limit: 15, resume_attempt_id: null, missing_topics: [] });
    await call(ONE, 'thpt_topic', { p_topic_id: 'TOAN-CD01' });
    assert.equal(await countOf(ONE, TOPIC), 0);
    const client = randomUUID();
    const first = await startSet(ONE, SET, client);
    assert.equal((await startSet(ONE, SET, client)).id, first.id, 'gửi lại cùng yêu cầu');
    assert.equal((await startSet(ONE, SET)).id, first.id, 'mở lại bài dở');
    const state = await access(ONE, TOPIC);
    assert.deepEqual([state.consumed, state.remaining, state.resume_attempt_id, state.allowed_actions], [1, 14, first.id, ['resume', 'start', 'study']]);
    await submit(ONE, first.id);
    assert.equal((await startSet(ONE, SET, client)).id, first.id, 'gửi lại sau khi nộp vẫn là lượt cũ');
  });

  test('14 lượt còn một: hai yêu cầu khác nhau chỉ tạo một; lượt 15 còn dở thì tiếp tục được; khác bộ câu vẫn chung hạn mức', async () => {
    for (let round = await countOf(ONE, TOPIC); round < 14; round += 1) await submit(ONE, (await startSet(ONE, SET)).id);
    assert.equal((await access(ONE, TOPIC)).remaining, 1);
    const results = await Promise.allSettled([startSet(ONE, SET), startSet(ONE, 'TOAN-CD01-S1#2'), call(ONE, 'thpt_start_practice', { p_skill: 'toan_cd01', p_count: 5, p_client_id: randomUUID() })]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.ok(results.filter((result) => result.status === 'rejected').every(({ reason }) => /hết 15 lượt/.test(reason.message)));
    const last = await access(ONE, TOPIC);
    assert.deepEqual([last.consumed, last.access_reason, last.allowed_actions], [15, 'no_attempts_left', ['resume', 'study', 'review']]);
    assert.equal((await startSet(ONE, SET)).id, last.resume_attempt_id);
    await submit(ONE, last.resume_attempt_id);
    await denied(startSet(ONE, SET), 409, /hết 15 lượt/);
    assert.equal(await countOf(ONE, TOPIC), 15);
  });

  test('học sinh khác, chuyên đề khác, đề khác có hạn mức riêng; đổi phiên bản không cấp lại lượt', async () => {
    assert.equal((await access(TWO, TOPIC)).remaining, 15);
    assert.equal((await access(ONE, SECOND)).remaining, 15);
    await submit(ONE, (await startExam(ONE, 'GIAT-03')).id);
    assert.deepEqual([(await access(ONE, EXAM)).consumed, (await access(ONE, OTHER)).consumed], [1, 0]);
    await rows("update private.thpt_exams set version = version + 1 where id = 'TOAN-CD01'");
    assert.equal((await access(ONE, TOPIC)).consumed, 15);
  });

  test('giao dịch lỗi không trừ lượt; quản trị làm thử không trừ lượt', async () => {
    await assert.rejects(db.transaction(async (tx) => {
      await tx.query('insert into private.thpt_attempts (user_id, client_id, mode, exam_id, exam_version, question_ids, answer_key, points_per_question) select $1, gen_random_uuid(), \'exam\', id, 1, \'{}\', \'{}\', 1 from private.thpt_exams where id = \'GIAT-04\'', [TWO]);
      throw new Error('mất mạng');
    }), /mất mạng/);
    assert.equal((await access(TWO, OTHER)).consumed, 0);
    for (let round = 0; round < 17; round += 1) await submit(ADMIN, (await startSet(ADMIN, SET)).id);
    assert.equal((await access(ADMIN, TOPIC)).consumed, 0);
  });

  test('loại lượt trống bị trùng, có ghi lý do, tính lại được; không dùng để cho thêm lượt thật', async () => {
    const ids = (await rows('select id from private.thpt_attempts where user_id = $1 and resource_id = $2 order by started_at', [ONE, TOPIC])).map((row) => row.id);
    await save(TWO, (await startSet(TWO, SET)).id, 'TOAN-CD01-Q001', 'A');
    const [real] = await rows('select id from private.thpt_attempts where user_id = $1', [TWO]);
    await submit(TWO, real.id);
    await denied(call(ADMIN, 'admin_correct_attempt', { p_attempt: real.id, p_reason: 'xin thêm' }), 409, /trống bị tạo trùng/);
    await denied(call(ADMIN, 'admin_correct_attempt', { p_attempt: ids[14], p_reason: ' ' }), 400);
    await denied(call(ONE, 'admin_correct_attempt', { p_attempt: ids[14], p_reason: 'x' }), 403);
    await call(ADMIN, 'admin_correct_attempt', { p_attempt: ids[14], p_reason: 'Mạng chập chờn' });
    assert.equal((await access(ONE, TOPIC)).consumed, 14);
    await call(ADMIN, 'admin_correct_attempt', { p_attempt: ids[14], p_undo: true });
    assert.equal((await access(ONE, TOPIC)).consumed, 15);
    const report = await call(ADMIN, 'admin_attempts', { p_only: 'problem' });
    const row = report.items.find((item) => item.user_id === ONE && item.resource_id === TOPIC);
    assert.deepEqual(row.flags, ['duplicate', 'exhausted_not_done'], 'hết lượt mà chưa có bài nào có câu trả lời');
    assert.equal((await call(ADMIN, 'admin_attempt_list', { p_user: ONE, p_resource: TOPIC })).length, 15);
  });
});

describe('quyền và lộ trình', () => {
  test('mỗi quyền chỉ dành cho một lớp hoặc một học sinh', async () => {
    await assert.rejects(rows('insert into public.access_rules (resource_id) values ($1)', [TOPIC]), /check constraint/);
  });

  test('cấp một phần: chỉ mở đúng chuyên đề được cấp', async () => {
    assert.equal((await access(PART, TOPIC)).access_reason, 'no_access');
    await call(ADMIN, 'admin_grant_resource', { p_resource: SECOND, p_student: PART });
    assert.deepEqual([(await access(PART, SECOND)).access_reason, (await access(PART, TOPIC)).access_reason, (await access(PART, EXAM)).access_reason], ['ok', 'no_access', 'no_access']);
    assert.deepEqual((await call(PART, 'thpt_topic_list', { p_subject: 'toan' })).map((topic) => [topic.id, topic.access.access_reason]), [['TOAN-CD02', 'ok']]);
    await assert.rejects(startSet(PART, SET), /KHONG_CO_CAU_HOI/);
    await submit(PART, (await startSet(PART, 'TOAN-CD02-S1#1')).id);
    await denied(call(PART, 'admin_grant_resource', { p_resource: TOPIC, p_student: PART }), 403);
  });

  test('lộ trình thiếu chuyên đề hoặc còn chuyên đề đang đóng thì không bật được; chưa bật thì không khóa ai', async () => {
    await denied(call(ONE, 'admin_learning_path', { p_subject: 'toan' }), 403);
    const { active, catalog } = await call(ADMIN, 'admin_learning_path', { p_subject: 'toan' });
    assert.equal(active, null);
    assert.deepEqual(catalog.map((item) => item.resource_id), [TOPIC, SECOND]);
    const draft = await call(ADMIN, 'admin_save_learning_path', { p_subject: 'toan', p_items: [{ resource_id: TOPIC, required: true }] });
    assert.match(draft.problems[0], /Chưa xếp chuyên đề/);
    await denied(call(ADMIN, 'admin_activate_learning_path', { p_subject: 'toan', p_version: 1 }), 409, /Chưa bật được/);
    await call(ADMIN, 'admin_save_learning_path', { p_subject: 'toan', p_items: [] });
    await denied(call(ADMIN, 'admin_activate_learning_path', { p_subject: 'toan', p_version: 1 }), 409, /chưa có chuyên đề bắt buộc/);
    assert.equal((await access(TWO, OTHER)).access_reason, 'ok');
  });

  test('bật lộ trình: thiếu chuyên đề thì khóa đề và nêu tên; danh sách, chi tiết và lúc tạo cùng một lý do; đủ thì mở', async () => {
    await call(ADMIN, 'admin_save_learning_path', { p_subject: 'toan', p_items: [TOPIC, SECOND].map((resource_id) => ({ resource_id, required: true })) });
    await denied(call(ADMIN, 'admin_activate_learning_path', { p_subject: 'toan', p_version: 7 }), 409, /tải lại/);
    await call(ADMIN, 'admin_activate_learning_path', { p_subject: 'toan', p_version: 1 });
    // TWO đã nộp một bài có trả lời ở chuyên đề 1, chưa làm chuyên đề 2.
    const locked = await access(TWO, OTHER);
    assert.deepEqual([locked.access_reason, locked.allowed_actions, locked.missing_topics.map((topic) => [topic.resource_id, topic.state])], ['locked', [], [[SECOND, 'new']]]);
    assert.equal((await call(TWO, 'thpt_exam_list', { p_subject: 'toan' })).find((exam) => exam.id === 'GIAT-04').access.access_reason, 'locked');
    await denied(startExam(TWO, 'GIAT-04'), 403, /hoàn thành 1 chuyên đề nữa/);
    const empty = await startSet(TWO, 'TOAN-CD02-S1#1');
    assert.equal((await access(TWO, OTHER)).missing_topics[0].state, 'doing');
    await submit(TWO, empty.id);
    assert.equal((await access(TWO, OTHER)).access_reason, 'locked', 'nộp bài trống không tính là hoàn thành');
    const done = await startSet(TWO, 'TOAN-CD02-S1#1');
    await save(TWO, done.id, 'TOAN-CD02-Q001', 'B');
    await submit(TWO, done.id);
    assert.equal((await access(TWO, OTHER)).access_reason, 'ok', 'làm sai vẫn hoàn thành, không có điểm sàn');
    await submit(TWO, (await startExam(TWO, 'GIAT-04')).id);
    const stuck = await access(ONE, OTHER);
    assert.deepEqual(stuck.missing_topics.map((topic) => topic.state), ['exhausted', 'new']);
  });

  test('phiên bản lộ trình mới không khóa lại học sinh đang học; tắt lộ trình thì đề mở theo quyền', async () => {
    await rows(`insert into private.thpt_exams (id, sort, title, school, province, round, school_year, question_count, points_per_question, status, source_files, subject, kind, collection, credit, course_id)
      select 'TOAN-CD03', 4003, 'Chuyên đề mới', '', '', '', '', 0, 0.25, 'published', '{}', 'toan', 'topic', '', 'x', course_id from private.thpt_exams where id = 'TOAN-CD01'`);
    await call(ADMIN, 'admin_save_learning_path', { p_subject: 'toan', p_items: ['TOAN-CD01', 'TOAN-CD02', 'TOAN-CD03'].map((id) => ({ resource_id: `reading:topic:${id}`, required: true })) });
    await call(ADMIN, 'admin_activate_learning_path', { p_subject: 'toan', p_version: 2 });
    assert.equal((await access(TWO, OTHER)).access_reason, 'ok');
    await call(ADMIN, 'admin_grant_course', { p_course: 'toan-de-thi-2026', p_student: PART });
    assert.equal((await access(PART, OTHER)).missing_topics.length, 3, 'học sinh chưa làm đề nào thì theo bản mới; nộp bài trống không tính; chuyên đề chưa được cấp vẫn được nêu');
    await call(ADMIN, 'admin_activate_learning_path', { p_subject: 'toan', p_version: null });
    assert.equal((await access(PART, OTHER)).access_reason, 'ok');
  });

  test('lưu trữ, đóng khóa và đề nháp có lý do riêng, bài dở vẫn tiếp tục được', async () => {
    const open = await startExam(TWO, 'GIAT-03');
    await rows("update private.thpt_exams set status = 'archived' where id = 'GIAT-03'");
    assert.deepEqual([(await access(TWO, EXAM)).access_reason, (await access(TWO, EXAM)).allowed_actions], ['archived', ['resume']]);
    assert.equal((await call(TWO, 'thpt_get_attempt', { p_attempt_id: open.id })).id, open.id);
    await submit(TWO, open.id);
    await rows("update private.thpt_exams set status = 'draft' where id = 'GIAT-03'");
    assert.equal((await access(TWO, EXAM)).access_reason, 'not_released');
    assert.equal((await access(TWO, 'reading:exam:khong-co')).access_reason, 'not_found');
    await assert.rejects(call(null, 'study_access', { p_resources: [EXAM] }, { role: 'anon' }), /permission denied/);
  });
});

describe('trang chủ của học sinh', () => {
  const home = async (who, subject = 'toan') => Object.fromEntries((await call(who, 'study_home', { p_subject: subject }, who ? {} : { role: 'anon' })).map((item) => [item.kind, item]));

  test('trạng thái theo từng người: khách, chưa có quyền, một phần, bài dở, thiếu chuyên đề', async () => {
    await rows("update private.thpt_exams set status = 'published'");
    assert.deepEqual(Object.values(await home(null)).map((item) => [item.kind, item.state, item.units, item.granted]), [['topic', 'guest', 3, 0], ['exam', 'guest', 2, 0]]);
    const stranger = user('c1');
    await rows('insert into auth.users values ($1)', [stranger]);
    assert.equal((await home(stranger)).topic.state, 'code');
    await call(ADMIN, 'admin_grant_resource', { p_resource: SECOND, p_student: stranger });
    const part = await home(stranger);
    assert.deepEqual([part.topic.state, part.topic.granted, part.exam.state], ['open', 1, 'code']);
    const open = await startSet(stranger, 'TOAN-CD02-S1#1');
    assert.deepEqual((await home(stranger)).topic.resume, { id: open.id, title: 'Chuyên đề giả', engine: 'reading' });
    const recent = (await call(stranger, 'my_learning')).attempts;
    assert.deepEqual([recent.length, recent[0].engine, recent[0].status, recent[0].subject], [1, 'reading', 'in_progress', 'toan']);
    await submit(stranger, open.id);
    await call(ADMIN, 'admin_grant_course', { p_course: 'toan-de-thi-2026', p_student: stranger });
    await call(ADMIN, 'admin_save_learning_path', { p_subject: 'toan', p_items: ['TOAN-CD01', 'TOAN-CD02', 'TOAN-CD03'].map((id) => ({ resource_id: `reading:topic:${id}`, required: true })) });
    const { version } = (await call(ADMIN, 'admin_learning_path', { p_subject: 'toan' })).draft;
    await call(ADMIN, 'admin_activate_learning_path', { p_subject: 'toan', p_version: version });
    assert.deepEqual([(await home(stranger)).exam.state, (await home(stranger)).exam.missing], ['locked', 3]);
    await call(ADMIN, 'admin_activate_learning_path', { p_subject: 'toan', p_version: null });
    await rows("update public.courses set status = 'draft' where code = 'toan-de-thi-2026'");
    assert.equal((await home(stranger)).exam.state, 'preparing');
    await rows("update public.courses set status = 'active' where code = 'toan-de-thi-2026'");
    assert.deepEqual(await call(null, 'study_home', { p_subject: 'khong-co' }, { role: 'anon' }), []);
    await rows("update private.thpt_exams set status = 'draft' where id = 'GIAT-03'");
  });
});

describe('quản lý học liệu', () => {
  const library = (state, more = {}) => call(ADMIN, 'admin_library', { p_subject: 'toan', p_kind: 'exam', p_state: state, ...more });
  const release = (items, action, apply = false) => call(ADMIN, 'admin_release', { p_items: items, p_action: action, p_apply: apply });

  test('bốn trạng thái loại trừ nhau, số đếm khớp tìm kiếm, nhãn lỗi dẫn tới đúng câu', async () => {
    await denied(call(ONE, 'admin_library', { p_subject: 'toan', p_kind: 'exam' }), 403);
    await denied(call(ADMIN, 'admin_library', { p_subject: 'toan', p_kind: 'exam' }, { aal: 'aal1' }), 403);
    await rows("update private.thpt_answers set correct = null, key_source = 'chua_co', review_status = 'can_duyet' where question_id = 'GIAT-03-Q02'");
    const { counts, items } = await library('todo', { p_search: 'giat-0' });
    assert.deepEqual(counts, { todo: 1, ready: 0, released: 1, admin_only: 0, archived: 0 });
    assert.deepEqual([items[0].code, items[0].questions, items[0].release_ok], ['GIAT-03', 6, false]);
    assert.deepEqual(items[0].problems.filter((problem) => problem.blocking).map((problem) => [problem.code, problem.count, problem.first]), [['no_answer', 1, 'GIAT-03-Q02']]);
    assert.equal((await library('todo', { p_search: 'không có đề này' })).total, 0);
  });

  test('phát hành: chưa đủ thì bỏ qua kèm lý do; xem trước không ghi; nội dung đổi sau khi xem thì phải xem lại', async () => {
    const [before1] = (await library('todo')).items;
    assert.match((await release([before1], 'publish', true))[0].reason, /GIAT-03-Q02: Chưa có đáp án/);
    await rows("update private.thpt_answers set correct = 'B', key_source = 'de_xuat', review_status = 'ok' where question_id = 'GIAT-03-Q02'");
    assert.match((await release([before1], 'publish', true))[0].reason, /đã đổi/);
    const [fresh] = (await library('ready')).items;
    assert.equal((await release([fresh], 'publish'))[0].ok, true);
    assert.equal((await library('ready')).total, 1, 'xem trước không ghi');
    const both = await release([fresh, { id: OTHER, mark: 'cũ' }], 'publish', true);
    assert.deepEqual(both.map((item) => item.ok), [true, false]);
    assert.deepEqual((await library(null)).counts, { todo: 0, ready: 0, released: 2, admin_only: 0, archived: 0 });
    assert.equal((await rows("select count(*)::int as n from public.audit_logs where target_type = 'thpt_exams' and target_id = 'GIAT-03' and actor_id = $1", [ADMIN]))[0].n, 1);
    await denied(call(ONE, 'admin_release', { p_items: [fresh], p_action: 'publish', p_apply: true }), 403);
  });

  test('sửa câu: giữ hình và đủ phương án, đáp án phải duyệt lại, đề đang mở hiện cảnh báo, khôi phục được', async () => {
    const id = 'GIAT-04-Q03';
    const question = await call(ADMIN, 'thpt_admin_question', { p_question_id: id });
    await rows("update private.thpt_answers set reviewed_at = now(), reviewed_by = $1 where question_id = $2", [ADMIN, id]);
    const options = Object.fromEntries(question.options.map((option) => [option.id, option.content]));
    const edit = (blocks, more = {}) => call(ADMIN, 'thpt_admin_save_question', { p_question_id: id, p_blocks: blocks, p_options: options, p_mark: question.mark, ...more });
    await denied(edit([{ kind: 'text', text: 'Thiếu dấu $x' }]), 400, /dấu/);
    await denied(edit([{ kind: 'media', path: 'toan/khac.webp' }]), 400, /Hình/);
    await denied(edit(question.content.blocks, { p_options: { A: options.A } }), 400, /đủ các phương án/);
    await denied(call(ONE, 'thpt_admin_question', { p_question_id: id }).catch((error) => { throw Object.assign(error, { code: error.message === 'KHONG_CO_QUYEN' ? 'PT403' : error.code }); }), 403);
    await edit([{ kind: 'text', text: 'Đề mới $y$' }, question.content.blocks.find((block) => block.kind === 'media')]);
    await denied(edit(question.content.blocks), 409, /vừa có người sửa/);
    const changed = await call(ADMIN, 'thpt_admin_question', { p_question_id: id });
    assert.equal(changed.content.text, 'Đề mới $y$');
    const live = (await library('released', { p_search: 'GIAT-04' })).items[0];
    assert.deepEqual([live.status, live.release_ok, live.problems.find((problem) => problem.blocking).first], ['published', false, id]);
    await call(ADMIN, 'thpt_admin_restore_question', { p_question_id: id, p_history: changed.history[0].id, p_mark: changed.mark });
    assert.deepEqual((await call(ADMIN, 'thpt_admin_question', { p_question_id: id })).content.blocks, question.content.blocks);
    assert.equal((await rows('select review_status from private.thpt_answers where question_id = $1', [id]))[0].review_status, 'can_duyet', 'khôi phục cũng phải duyệt lại');
    assert.equal(KEYS.length, 6);
  });
});

describe('tổng quan học liệu', () => {
  const report = () => call(ADMIN, 'admin_library_report', { p_subject: 'toan' });

  test('chỉ quản trị xem được; câu duyệt cả loạt không bị tính là có người duyệt', async () => {
    await denied(call(ONE, 'admin_library_report', { p_subject: 'toan' }), 403);
    await denied(call(ADMIN, 'admin_library_report', { p_subject: 'toan' }, { aal: 'aal1' }), 403);
    const total = ({ questions }, key) => Object.values(questions).reduce((sum, state) => sum + state[key], 0);
    const before = await report();
    const [{ n }] = await rows("select count(*)::int as n from private.thpt_questions q join private.thpt_exams e on e.id = q.exam_id where e.subject = 'toan'");
    assert.equal(total(before, 'total'), n + (await rows("select count(*)::int as n from private.questions q join public.subjects s on s.id = q.subject_id where s.code = 'toan'"))[0].n);
    assert.equal(total(before, 'approved'), total(before, 'by_person') + total(before, 'by_batch') + total(before, 'by_import'));

    await rows("update private.thpt_answers set correct = 'B', key_source = 'de_xuat', review_status = 'can_duyet', reviewed_by = null, review_note = 'Cần thầy xác nhận: thử' where question_id = 'GIAT-03-Q02'");
    const waiting = await report();
    await rows("select private.batch_open_reading('dot-tong-quan', 'Mở theo yêu cầu', array['GIAT-03'])");
    const after = await report();
    assert.equal(total(after, 'by_batch'), total(waiting, 'by_batch') + 1);
    assert.equal(total(after, 'by_person'), total(waiting, 'by_person'));
    assert.match(after.history.find((event) => event.detail === 'Mở theo yêu cầu').title, /Duyệt cả loạt 1 câu/);
    assert.equal(total(after, 'needs_look') >= 1, true);
    assert.doesNotMatch(JSON.stringify(after), /"correct"/);
    await rows("select private.undo_batch('dot-tong-quan')");
    assert.equal(total(await report(), 'by_batch'), total(waiting, 'by_batch'));
  });
});
