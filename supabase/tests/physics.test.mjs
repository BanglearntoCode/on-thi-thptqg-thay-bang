/** Kiểm thử gói có dữ kiện chung, ảnh đối chiếu, luyện chuyên đề và đề tự tạo, bằng gói Vật lý giả. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { id, kindOf, KEYS, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { examTitle, expectedPhysicsCounts, headerNote, readPhysicsPackage, reconcile, slug } from '../../tools/import-physics.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, ONE, TWO] = ['d1', 'a1', 'a2'].map(user);
const COURSE = 'vat-ly-2026';
const GENERATED = 'VL26-TH-01';
const TEXT_ARRAYS = new Set(['p_questions', 'p_checked']);
const CHECKED = ['a', 'b', 'c', 'd'];
let db; let rows; let trial; let content;
const uploads = new Map();

async function call(userId, name, args = {}, { aal = userId === ADMIN ? 'aal2' : 'aal1', role = userId ? 'authenticated' : 'anon' } = {}) {
  const keys = Object.keys(args);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && !TEXT_ARRAYS.has(key) ? JSON.stringify(args[key]) : args[key]));
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal }) : '']);
    await tx.exec(`set local role ${role}`);
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
  });
}
const denied = (promise, code, message) => assert.rejects(promise, (error) => error.code === `PT${code}` && (!message || message.test(error.message)));
const client = {
  rpc: (name, args) => call(null, name, args, { role: 'service_role' }),
  hash: async (bucket, name) => uploads.get(name) ?? null,
  upload: async (bucket, name, data) => { uploads.set(name, createHash('sha256').update(data).digest('hex')); },
};
const runImport = (source, apply) => importPackage({ client, content: source, apply, log: () => {} });
const sum = (totals, key) => Object.values(totals).reduce((total, count) => total + count[key], 0);
const start = (who, exam, preview = false) => call(who, 'start_attempt', { p_exam: exam, p_client_id: randomUUID(), p_preview: preview });
const practice = (who, filter, { seed = null, preview = false } = {}) => call(who, 'start_practice', { p_course: COURSE, p_client_id: randomUUID(), p_filter: filter, p_seed: seed, p_preview: preview });
const itemsOf = async (who, attempt) => (await call(who, 'attempt_content', { p_attempt: attempt })).items;
const submit = async (who, attempt) => {
  await call(who, 'submit_attempt', { p_attempt: attempt });
  return call(who, 'attempt_result', { p_attempt: attempt });
};
const codesOf = async (attempt) => (await rows(`select q.external_id as code, i.section_title as section, coalesce(q.duplicate_cluster, q.external_id) as cluster, q.group_id, i.position
  from private.attempt_items i join private.question_versions v on v.id = i.question_version_id join private.questions q on q.id = v.question_id where i.attempt_id = $1 order by i.position`, [attempt]));
const ANSWERS = { single_choice: { option: KEYS.single }, true_false_group: { statements: KEYS.tf }, short_answer: { text: '2,50' } };
const answer = (who, attempt, item, value) => call(who, 'save_response', { p_attempt: attempt, p_item: item.id, p_answer: value, p_revision: 0 });
const finish = async (code) => {
  const { proposals } = await call(ADMIN, 'admin_question', { p_question: code });
  await call(ADMIN, 'admin_finish_review', { p_question: code, p_proposal: proposals[0].id, p_checked: CHECKED });
};

before(async () => {
  const database = await createDatabase();
  ({ db, rows, trial } = database);
  await db.exec(`insert into auth.users select ('00000000-0000-0000-0000-0000000000' || s)::uuid from unnest(array['a1','a2','d1']) s;
    insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin');`);
  const { packageDir, reviewDir } = writePhysicsPackage();
  content = readPhysicsPackage(packageDir, reviewDir);
});

describe('đọc gói Vật lý', () => {
  test('tên đề, mã chuyên đề, hằng số đầu đề', () => {
    assert.equal(examTitle(19, 'Phần 2/19. CHUYÊN HẠ LONG - QUẢNG NINH - [Thi thử Tốt Nghiệp THPT 2026 Môn VẬT LÝ ].Image.Marked.pdf'), 'Đề 19: Chuyên Hạ Long - Quảng Ninh');
    assert.equal(examTitle(53, 'phần 4/53_SỞ_PHÚ_THỌ_L2_Thi_thử_Tốt_Nghiệp_THPT_2026_Môn_VẬT (3)_removed.pdf'), 'Đề 53: Sở Phú Thọ lần 2');
    assert.equal(slug('Điện trường đều'), 'dien-truong-deu');
    assert.equal(headerNote('Mã đề 1\nCho biết: π = 3,14\n+ Không làm tròn\nPHẦN I. x'), 'Cho biết: π = 3,14\n+ Không làm tròn');
    assert.equal(headerNote('Không có gì'), null);
  });

  test('chạy thử không ghi; nhập thật khớp số lượng; nhập lại bỏ qua hết', async () => {
    assert.ok(sum(await runImport(content, false), 'insert') > 0);
    assert.deepEqual(await rows('select count(*)::int as n from private.questions'), [{ n: 0 }]);
    await runImport(content, true);
    const actual = await client.rpc('import_course_counts', { p_course: COURSE });
    assert.deepEqual(reconcile(expectedPhysicsCounts(content), actual).filter((row) => !row.same), []);
    assert.deepEqual([actual.exams, actual.exam_items, actual.questions, actual.vetted, actual.blocked, actual.approved], [4, 112, 113, 28, 1, 0]);
    const again = await runImport(content, true);
    assert.deepEqual([sum(again, 'insert'), sum(again, 'update'), sum(again, 'error')], [0, 0, 0]);
  });
});

describe('xem trước khi chưa duyệt', () => {
  test('học sinh không có gì để luyện; quản trị thử được bằng nhóm câu gói đã kiểm tra', async () => {
    await denied(start(ONE, 'VL26-01'), 403);
    await denied(practice(ONE, { count: 5 }), 403);
    await denied(practice(ONE, { count: 5 }, { preview: true }), 403);
    const options = await call(ADMIN, 'practice_options', { p_course: COURSE });
    assert.equal(options.preview_pool.reduce((total, row) => total + row.count, 0), 28);
    assert.deepEqual((await call(ONE, 'practice_options', { p_course: COURSE })).preview_pool, []);

    const attempt = await start(ADMIN, GENERATED, true);
    const codes = await codesOf(attempt);
    assert.equal(codes.length, 28);
    assert.ok(codes.every((row) => row.code.startsWith('VL26-01-')), 'không trộn câu nháp cho đủ số');
    const items = await itemsOf(ADMIN, attempt);
    for (const item of items) await answer(ADMIN, attempt, item, ANSWERS[item.type]);
    const result = await submit(ADMIN, attempt);
    assert.deepEqual([Number(result.score), Number(result.max_score), result.is_preview], [10, 10, true]);
  });

  test('quản trị mở được cả đề nháp, kèm dữ kiện chung và hằng số đầu đề', async () => {
    const attempt = await start(ADMIN, 'VL26-02', true);
    const items = await itemsOf(ADMIN, attempt);
    assert.deepEqual(items.filter((item) => item.context).map((item) => item.position), [5, 6]);
    assert.equal(items[4].context.id, items[5].context.id);
    assert.match(items[0].note[0].text, /8,31/);
    const { items: reviewed } = await submit(ADMIN, attempt);
    assert.equal(reviewed[0].solution[0].media_id, 'VL26-02-01.LG', 'câu nháp dùng ảnh trang lời giải');
    assert.ok('VL26-02-01.LG' in reviewed[0].media);
  });

  test('thiếu câu thì báo rõ còn thiếu gì', async () => {
    await denied(practice(ADMIN, { count: 5, type: 'true_false_group' }, { preview: true }), 409, /cần 5 câu, chỉ chọn được 4/);
    await assert.rejects(call(ADMIN, 'admin_set_exam_status', { p_exam: GENERATED, p_status: 'published', p_confirm_settings: true }), /Chưa đủ câu.*cần 18 câu, chỉ chọn được 0/);
  });
});

describe('duyệt câu', () => {
  test('trang duyệt có ảnh đối chiếu, dữ kiện, câu gần trùng, thứ tự ưu tiên', async () => {
    const detail = await call(ADMIN, 'admin_question', { p_question: id(2, 1) });
    assert.equal(detail.references.prompt.media, 'VL26-02-01.DE');
    assert.equal(detail.references.solution.media, 'VL26-02-01.LG');
    assert.ok(['VL26-02-01.DE', 'VL26-02-01.LG'].every((code) => code in detail.media));
    assert.deepEqual(detail.duplicates.map((row) => row.code), [id(3, 1)]);
    assert.match(detail.issues.find((issue) => issue.code === 'answer_unverified').detail, /Khóa cũ ghi C/);
    assert.equal(detail.topic, 'Vật lí nhiệt › Thang nhiệt độ › Đổi thang');
    const queue = await call(ADMIN, 'admin_questions', { p_course: COURSE, p_sort: 'priority', p_limit: 100 });
    assert.equal(queue.total, 112);
    assert.equal(queue.items[0].code, id(4, 28), 'câu có ghi chú của gói lên đầu');
    const figures = await call(ADMIN, 'admin_questions', { p_course: COURSE, p_issue: 'figure_missing' });
    assert.deepEqual(figures.items.map((row) => row.code), [1, 2, 3, 4].map((exam) => id(exam, 4)));
    const topic = await call(ADMIN, 'admin_questions', { p_topic: 'khi-li-tuong', p_difficulty: 1 });
    assert.ok(topic.total > 0 && topic.items.every((row) => row.difficulty === 1));
  });

  test('câu đúng sai phải đánh dấu đủ bốn ý; lỗi thì không ghi bước nào', async () => {
    const code = id(2, 19);
    const { proposals: [proposal] } = await call(ADMIN, 'admin_question', { p_question: code });
    await denied(call(ADMIN, 'admin_finish_review', { p_question: code, p_proposal: proposal.id, p_checked: ['a', 'b'] }), 409, /từng ý/);
    const still = await call(ADMIN, 'admin_question', { p_question: code });
    assert.equal(still.status, 'normalized');
    assert.ok(still.issues.every((issue) => !issue.resolved_at));
    await finish(code);
    const done = await call(ADMIN, 'admin_question', { p_question: code });
    assert.deepEqual([done.status, done.key.answer.statements], ['approved', KEYS.tf]);
    assert.equal(done.solution[0].media_id, `${code}.LG`);
  });

  test('câu bị chặn không duyệt được; biến thể là câu riêng, không nằm trong đề gốc', async () => {
    await denied(call(ADMIN, 'admin_finish_review', { p_question: id(4, 28) }), 409, /chặn/);
    assert.deepEqual((await call(ADMIN, 'admin_question', { p_question: id(4, 28) })).proposals, []);
    assert.deepEqual((await call(ADMIN, 'admin_question', { p_question: 'VL26-ALT-04-28' })).exams, []);
  });

  test('sửa rồi hoàn tác; nhập lại gói không đè bản sửa tay', async () => {
    const code = id(3, 7);
    const before = await call(ADMIN, 'admin_question', { p_question: code });
    await call(ADMIN, 'admin_edit_question', { p_question: code, p_stem: [{ kind: 'text', text: 'Sửa tay' }], p_parts: before.parts });
    assert.equal(sum(await runImport(content, true), 'update'), 0);
    const edited = await call(ADMIN, 'admin_question', { p_question: code });
    assert.deepEqual([edited.stem[0].text, edited.version, edited.versions[0].origin], ['Sửa tay', 2, 'teacher']);
    assert.equal(edited.proposals.length, 1, 'đáp án nháp đi theo bản sửa');
    await call(ADMIN, 'admin_restore_version', { p_question: code, p_version: 1 });
    const restored = await call(ADMIN, 'admin_question', { p_question: code });
    assert.deepEqual([restored.stem, restored.version], [before.stem, 3]);
    await denied(call(ADMIN, 'admin_restore_version', { p_question: code, p_version: 3 }), 404);
  });

  test('gói đổi nội dung một câu đã sửa tay thì giữ bản sửa tay', async () => {
    const changed = { ...content, steps: content.steps.map(([kind, list]) => [kind, kind === 'question'
      ? list.map((row) => ([id(3, 8), id(3, 9)].includes(row.code) ? { ...row, stem: [{ kind: 'text', text: 'Gói bản mới' }] } : row)) : list]) };
    const before = await call(ADMIN, 'admin_question', { p_question: id(3, 8) });
    await call(ADMIN, 'admin_edit_question', { p_question: id(3, 8), p_stem: [{ kind: 'text', text: 'Sửa tay' }], p_parts: before.parts });
    assert.equal((await runImport(changed, true)).question.update, 1);
    assert.equal((await call(ADMIN, 'admin_question', { p_question: id(3, 8) })).stem[0].text, 'Sửa tay');
    assert.equal((await call(ADMIN, 'admin_question', { p_question: id(3, 9) })).stem[0].text, 'Gói bản mới');
    assert.equal((await call(ADMIN, 'admin_question', { p_question: id(3, 9) })).proposals.length, 1, 'đáp án nháp gắn vào bản mới');
  });

  test('sửa dữ kiện chung thì cả nhóm có phiên bản mới và phải duyệt lại', async () => {
    await finish(id(3, 5));
    assert.equal(await call(ADMIN, 'admin_edit_context', { p_question: id(3, 6), p_content: [{ kind: 'text', text: 'Dữ kiện đã sửa' }] }), 2);
    const first = await call(ADMIN, 'admin_question', { p_question: id(3, 5) });
    assert.deepEqual([first.context.content[0].text, first.status, first.context_members], ['Dữ kiện đã sửa', 'normalized', [id(3, 5), id(3, 6)]]);
    await denied(call(ADMIN, 'admin_edit_context', { p_question: id(3, 1), p_content: [] }), 400);
  });
});

describe('mở cho học sinh', () => {
  test('duyệt đủ câu, xác nhận quyền dùng tài liệu và hằng số thì mới mở được đề', async () => {
    for (const exam of [1, 2, 3, 4]) {
      for (let position = 1; position <= 28; position += 1) {
        if (exam === 4 && position === 28) continue;
        if ((await call(ADMIN, 'admin_question', { p_question: id(exam, position) })).status !== 'approved') await finish(id(exam, position));
      }
    }
    const problems = async (exam) => (await call(ADMIN, 'admin_exam', { p_exam: exam })).problems.map((row) => row.problem);
    assert.deepEqual(await problems('VL26-01'), ['Chưa xác nhận các hằng số in ở đầu đề', 'Chưa xác nhận quyền sử dụng tài liệu nguồn']);
    for (const exam of ['VL26-01', 'VL26-02']) await call(ADMIN, 'admin_confirm_exam_note', { p_exam: exam, p_text: 'Cho biết: $R = 8{,}31$' });
    for (const exam of ['VL26-01', 'VL26-02', 'VL26-03', 'VL26-04']) await call(ADMIN, 'admin_confirm_rights', { p_exam: exam });
    assert.deepEqual(await problems('VL26-01'), []);
    assert.ok((await problems('VL26-04')).includes('Nội dung chưa duyệt'), 'câu bị chặn giữ cả đề ở trạng thái nháp');
    await call(ADMIN, 'admin_set_exam_status', { p_exam: 'VL26-01', p_status: 'published', p_confirm_settings: true });
    await call(ADMIN, 'admin_set_exam_status', { p_exam: GENERATED, p_status: 'published', p_confirm_settings: true });
    await call(ADMIN, 'admin_set_course_status', { p_course: COURSE, p_status: 'active' });
    await call(ADMIN, 'admin_grant_course', { p_course: COURSE, p_student: ONE });
    await denied(start(TWO, 'VL26-01'), 403, /cấp quyền/);
    await denied(practice(TWO, { count: 5 }), 403, /cấp quyền/);
  });

  test('đề tự tạo: đúng 18/4/6, không trùng nhóm, dữ kiện chung đi liền nhau, qua nhiều lần tạo', async () => {
    const orders = new Set();
    for (let round = 0; round < 25; round += 1) {
      const attempt = await start(ONE, GENERATED);
      const codes = await codesOf(attempt);
      const bySection = Map.groupBy(codes, (row) => row.section);
      assert.deepEqual([...bySection.values()].map((list) => list.length), [18, 4, 6]);
      assert.equal(new Set(codes.map((row) => row.cluster)).size, 28, 'hai câu gần trùng không cùng một đề');
      assert.ok(codes.every((row) => row.code !== id(4, 28)), 'câu bị chặn không bao giờ được chọn');
      for (const list of Map.groupBy(codes.filter((row) => row.group_id), (row) => row.group_id).values()) {
        assert.equal(list.length, 2);
        assert.equal(list[1].position - list[0].position, 1);
      }
      orders.add(codes.map((row) => row.code).join());
      await call(ONE, 'submit_attempt', { p_attempt: attempt });
      await rows('delete from public.attempts where id = $1', [attempt]); // thử nhiều hơn 15 lần, còn học sinh thật thì bị chặn
    }
    assert.equal(orders.size, 25);
  });

  test('ma trận theo chuyên đề do quản trị đặt', async () => {
    const set = (section, list) => call(ADMIN, 'admin_set_blueprint', { p_exam: GENERATED, p_section: section, p_rows: list });
    await denied(set(1, [{ topic: null, count: 17 }]), 400, /phải là 18/);
    await denied(set(1, [{ topic: 'khong-co', count: 18 }]), 400);
    await denied(set(3, [{ topic: 'khi-li-tuong', count: 6 }, { topic: 'khi-li-tuong', count: 0 }]), 400);
    await set(1, [{ topic: 'khi-li-tuong', count: 10 }, { topic: null, count: 8 }]);
    const attempt = await start(ONE, GENERATED);
    const chosen = await rows(`select count(*) filter (where t.code like 'khi-li-tuong%')::int as gas from private.attempt_items i join private.question_versions v on v.id = i.question_version_id
      join private.question_topics qt on qt.question_id = v.question_id join public.topics t on t.id = qt.topic_id where i.attempt_id = $1 and i.section_title like 'Phần I.%'`, [attempt]);
    assert.ok(chosen[0].gas >= 10);
    await call(ONE, 'submit_attempt', { p_attempt: attempt });
    await denied(set(2, [{ topic: 'khi-li-tuong', count: 4 }, { topic: null, count: 9 }]), 400, /phải là 4/);
    const { sections } = await call(ADMIN, 'admin_exam', { p_exam: GENERATED });
    assert.deepEqual(sections[0].blueprint, [{ topic: 'khi-li-tuong', count: 10 }, { topic: null, count: 8 }]);
  });

  test('ma trận không đủ câu thì không lưu khi đề đang mở', async () => {
    await denied(call(ADMIN, 'admin_set_blueprint', { p_exam: GENERATED, p_section: 2, p_rows: [{ topic: 'song', count: 4 }] }), 409, /chuyên đề Sóng: cần 4 câu, chỉ chọn được 1/);
    assert.deepEqual((await call(ADMIN, 'admin_exam', { p_exam: GENERATED })).sections[1].blueprint, [{ topic: null, count: 4 }]);
  });

  test('luyện chuyên đề: đúng bộ lọc, cùng hạt giống ra cùng bộ câu, còn dở thì phải nộp trước', async () => {
    const filter = { topic: 'vat-li-nhiet', type: 'single_choice', difficulty: [1, 2], count: 6 };
    const first = await practice(ONE, filter, { seed: 'abc' });
    await denied(practice(ONE, filter), 409, /chưa nộp/);
    const list = await codesOf(first);
    assert.equal(list.length, 6);
    const content = await call(ONE, 'attempt_content', { p_attempt: first });
    assert.deepEqual([content.title, content.seed, content.expires_at, content.practice_course], ['Luyện chuyên đề: Vật lí nhiệt', 'abc', null, COURSE]);
    assert.ok(content.items.every((item) => item.type === 'single_choice'));
    await call(ONE, 'submit_attempt', { p_attempt: first });
    const second = await practice(ONE, filter, { seed: 'abc' });
    assert.deepEqual((await codesOf(second)).map((row) => row.code), list.map((row) => row.code));
    const items = await itemsOf(ONE, second);
    await answer(ONE, second, items[0], { option: 'A' });
    await call(ONE, 'submit_attempt', { p_attempt: second });
    const wrong = await practice(ONE, { count: 1, mistakes: true, topic: 'vat-li-nhiet' });
    assert.ok(list.some((row) => row.code) && (await codesOf(wrong)).length === 1);
    await call(ONE, 'submit_attempt', { p_attempt: wrong });
    for (const bad of [{ count: 0 }, { count: 51 }, { count: '5; drop' }, { count: 5, difficulty: 'x' }, [], { count: 5, topic: 'khong-co' }]) await denied(practice(ONE, bad), 400);
  });

  test('nội dung gửi đi không có đáp án; ảnh lời giải chỉ đọc được sau khi nộp', async () => {
    const attempt = await start(ONE, 'VL26-01');
    const data = await call(ONE, 'attempt_content', { p_attempt: attempt });
    const text = JSON.stringify(data);
    for (const word of ['answer_key', 'accepted', 'provenance', 'solution', '.LG', '.DE"', 'Chữ thô', 'Lời giải thô', '"2.5"', 'VL26-01-01"', 'difficulty', 'cluster']) assert.ok(!text.includes(word), word);
    const canRead = (who, code) => trial(async (sql) => {
      await sql("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who, aal: 'aal1' })]);
      return (await sql('select app.can_read_media(storage_path) as ok from private.media_assets where external_id = $1', [code]))[0].ok;
    });
    assert.deepEqual([await canRead(ONE, 'VL26-01-03.H1'), await canRead(TWO, 'VL26-01-03.H1'), await canRead(ONE, 'VL26-01-01.DE')], [true, false, false]);
    // Lời giải của đề 1 là chữ; tạm đổi câu 1 sang ảnh để kiểm tra quyền đọc, bằng một học sinh chưa làm bài nào.
    await trial(async (sql) => {
      const [{ id: version }] = await sql("select current_version_id as id from private.questions where external_id = 'VL26-01-01'");
      await sql(`update private.solutions set content = '[{"kind":"media","media_id":"VL26-01-01.LG"}]' where question_version_id = $1`, [version]);
      await sql('insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code = $2', [TWO, COURSE]);
      await sql("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: TWO, aal: 'aal1' })]);
      const ask = async () => (await sql("select app.can_read_media(storage_path) as ok from private.media_assets where external_id = 'VL26-01-01.LG'"))[0].ok;
      const [{ id: own }] = await sql("select public.start_attempt('VL26-01', gen_random_uuid()) as id");
      const [{ data: mine }] = await sql('select public.attempt_content($1) as data', [own]);
      assert.equal(await ask(), false);
      await sql('select public.save_response($1, $2, $3, 0)', [own, mine.items[0].id, '{"option":"A"}']);
      await sql('select public.submit_attempt($1)', [own]);
      assert.equal(await ask(), true);
    });
    const plain = data.items.find((item) => item.type === 'short_answer');
    await answer(ONE, attempt, plain, { text: ' 2,5 ' });
    const statements = data.items.filter((item) => item.type === 'true_false_group');
    const levels = [{ a: true }, { a: true, b: false }, { a: true, b: false, c: true }, KEYS.tf];
    for (const [index, item] of statements.entries()) await answer(ONE, attempt, item, { statements: levels[index] });
    const result = await submit(ONE, attempt);
    assert.equal(Number(result.score), 0.25 + 0.1 + 0.25 + 0.5 + 1);
    assert.equal(result.items.filter((item) => item.context).length, 2);
  });

  test('báo cáo theo dạng bài có số câu làm căn cứ, không tính câu bỏ trống', async () => {
    const skills = await call(ONE, 'my_skills', { p_subject: 'vat-ly' });
    assert.ok(skills.length > 0);
    for (const row of skills) assert.ok(row.total_units >= row.correct_units && row.questions > 0 && row.chapter && row.title);
    assert.deepEqual(await call(TWO, 'my_skills', { p_subject: 'vat-ly' }), []);
  });
});

test('mọi loại câu trong gói giả có đáp án đúng dạng', () => {
  assert.deepEqual([kindOf(18), kindOf(19), kindOf(23)], ['single', 'tf', 'short']);
});
