/** Kiểm thử thay học liệu bằng gói đã chuẩn hóa, quay lại và duyệt cả đề, bằng hai gói Vật lý giả. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { id, KEYS, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { writeReleasePackage } from '../../tests/fixtures/release-package.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { compareRelease, expectedRelease, readRelease } from '../../tools/import-release.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, ONE] = ['d1', 'a1'].map(user);
const COURSE = 'vat-ly-2026';
const RELEASE = 'VL26-V3';
const TEXT_ARRAYS = new Set(['p_questions', 'p_checked']);
let db; let rows; let old; let release; let packageDir; let original; let counts;
const uploads = new Map();

async function call(userId, name, args = {}, { role = userId ? 'authenticated' : 'anon' } = {}) {
  const keys = Object.keys(args);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && !TEXT_ARRAYS.has(key) ? JSON.stringify(args[key]) : args[key]));
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1' }) : '']);
    await tx.exec(`set local role ${role}`);
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
  });
}
const client = {
  rpc: (name, args) => call(null, name, args, { role: 'service_role' }),
  hash: async (bucket, name) => uploads.get(name) ?? null,
  upload: async (bucket, name, data) => { uploads.set(name, createHash('sha256').update(data).digest('hex')); },
};
const runImport = (content, apply = true) => importPackage({ client, content, apply, log: () => {} });
const sum = (totals, key) => Object.values(totals).reduce((total, count) => total + count[key], 0);
const restore = (apply) => client.rpc('restore_release', { p_release: RELEASE, p_apply: apply });
const mismatches = async (content) => compareRelease(expectedRelease(content), await client.rpc('release_report', { p_release: RELEASE })).filter((row) => !row.same);
const question = (code) => call(ADMIN, 'admin_question', { p_question: code });

/** Mọi thứ học sinh và người duyệt nhìn thấy, để so trước và sau khi quay lại. */
const state = async () => ({
  questions: await rows(`select q.external_id, q.review_status, q.current_version_id, q.group_id, q.group_position, q.difficulty, q.level, q.is_vetted, q.duplicate_cluster, q.conversion_status,
      (select jsonb_agg(topic_id) from private.question_topics t where t.question_id = q.id) as topics,
      (select jsonb_agg(i.id order by i.id) from private.review_issues i where i.question_id = q.id and i.resolved_at is null) as issues,
      (select jsonb_agg(e.question_version_id order by e.exam_id) from private.exam_items e where e.question_id = q.id) as versions
    from private.questions q order by 1`),
  exams: await rows('select code, status from public.exams order by 1'),
  notes: await rows('select exam_id, content from private.exam_notes order by 1'),
  topics: await rows('select topic_id, position from public.course_topics order by 1'),
});

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(`insert into auth.users values ('${ADMIN}'), ('${ONE}'); insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin');`);
  const files = writePhysicsPackage();
  old = readPhysicsPackage(files.packageDir, files.reviewDir);
  packageDir = writeReleasePackage(files);
  release = readRelease(packageDir);
  await runImport(old);
  original = await state();
});

describe('thay bằng gói đã chuẩn hóa', () => {
  test('chạy thử không ghi gì', async () => {
    assert.equal((await runImport(release, false)).release_question.update, 56);
    assert.deepEqual(await state(), original);
    assert.deepEqual(await rows('select * from private.content_releases'), []);
  });

  test('ghi thật: khớp số lượng, giữ mã câu, cất đề ngoài gói; chạy lại không đổi gì', async () => {
    counts = (await rows('select count(*)::int as n from private.questions'))[0].n;
    assert.equal(sum(await runImport(release), 'error'), 0);
    assert.deepEqual(await mismatches(release), []);
    assert.equal((await rows('select count(*)::int as n from private.questions'))[0].n, counts, 'không xóa, không tạo câu trùng');
    assert.deepEqual((await rows("select code, status from public.exams where mode = 'fixed' order by 1")).map((row) => row.status), ['draft', 'draft', 'archived', 'archived']);
    const again = await runImport(release);
    assert.deepEqual([sum(again, 'insert'), sum(again, 'update'), sum(again, 'error')], [0, 0, 0]);
  });

  test('nội dung mới, dữ kiện chung mới, ảnh cũ còn để đối chiếu, cờ của gói cũ đã đóng', async () => {
    const first = await question(id(1, 1));
    assert.deepEqual([first.stem[1].kind, first.version, first.references.prompt.media], ['table', 2, `${id(1, 1)}.DE`]);
    assert.equal(first.proposals.at(0).provenance, 'Lời giải soạn lại');
    assert.deepEqual((await question(id(1, 5))).context.content[0].text, 'Dữ kiện chuẩn hóa của đề 1');
    assert.equal((await call(ADMIN, 'admin_exam', { p_exam: 'VL26-01' })).note.text, 'Cho biết: $R=8{,}31$');
    const figure = await question(id(1, 3));
    assert.equal(figure.media[`${id(1, 3)}.F1`].caption, 'Hình 1');
    assert.deepEqual(await rows("select usage, count(*)::int as n from private.media_assets where external_id ~ '^VL26-0[12]' group by 1 order by 1"), [{ usage: 'display', n: 2 }, { usage: 'source_only', n: 114 }]);
    const blocked = await question(id(2, 3));
    assert.equal(blocked.status, 'needs_review');
    assert.deepEqual(blocked.issues.filter((issue) => !issue.resolved_at).map((issue) => issue.detail), ['Đề gốc in thiếu đơn vị Đề xuất: Thêm mol']);
  });

  test('làm riêng một câu thì không đụng đề nào', () => {
    const one = readRelease(packageDir, { only: [id(1, 3)] });
    assert.deepEqual(one.steps.find(([kind]) => kind === 'release_question')[1].map((row) => row.code), [id(1, 3)]);
    assert.ok(!one.steps.some(([kind]) => ['exam', 'release_hide'].includes(kind)));
    assert.throws(() => readRelease(packageDir, { only: ['khong-co'] }), /Không có câu nào/);
  });

  test('chỉ khóa secret gọi được lệnh thay và quay lại', async () => {
    for (const who of [null, ONE, ADMIN]) {
      await assert.rejects(call(who, 'restore_release', { p_release: RELEASE }), /permission denied/);
      await assert.rejects(call(who, 'release_report', { p_release: RELEASE }), /permission denied/);
    }
  });
});

describe('lọc câu theo ghi chú của gói', () => {
  test('ghi chú đã xử lý vẫn lọc được theo loại, nhưng không tính là cờ; đáp án lệch nguồn có bộ lọc riêng', async () => {
    const total = async (issue) => (await call(ADMIN, 'admin_questions', { p_course: COURSE, p_issue: issue })).total;
    const flags = await total('any');
    await rows(`insert into private.review_issues (question_id, code, detail, resolved_at) select id, 'generated_replacement', 'Thử', now() from private.questions where external_id = '${id(1, 2)}'`);
    assert.equal(await total('generated_replacement'), 1);
    assert.equal(await total('any'), flags);
    const [{ n }] = await rows("select count(distinct q.id)::int as n from private.questions q join private.exam_items i on i.question_id = q.id join public.exams e on e.id = i.exam_id join public.courses c on c.id = e.course_id where c.code = 'vat-ly-2026' and not q.is_vetted and q.conversion_status <> 'pending'");
    assert.ok(n > 0);
    assert.equal(await total('answer_differs'), n);
    await rows("delete from private.review_issues where detail = 'Thử' and code = 'generated_replacement'");
  });
});

describe('quay lại', () => {
  test('xem trước không đổi gì; quay lại thì y như trước khi thay; áp dụng lại không tạo phiên bản thừa', async () => {
    const applied = await state();
    assert.deepEqual(await restore(false), { release: RELEASE, applied: false, questions: 56, added: 0, exams: 2 });
    assert.deepEqual(await state(), applied);
    await restore(true);
    assert.deepEqual(await state(), original);
    await assert.rejects(restore(true), /Không có bản phát hành/);

    const versions = async () => (await rows('select count(*)::int as n from private.question_versions'))[0].n;
    const total = await versions();
    await runImport(release);
    assert.deepEqual(await mismatches(release), []);
    assert.deepEqual(await state(), applied);
    assert.equal(await versions(), total);
  });
});

describe('duyệt cả đề', () => {
  const approve = (who, exam, apply) => call(who, 'admin_approve_exam', { p_exam: exam, p_apply: apply });

  test('chỉ quản trị; chỉ câu trùng nguồn, không có cờ; xem trước không ghi', async () => {
    await assert.rejects(approve(ONE, 'VL26-02', true), (error) => error.code === 'PT403');
    const preview = await approve(ADMIN, 'VL26-02', false);
    assert.equal(preview.count, 26);
    assert.ok(![id(2, 3), id(2, 4)].some((code) => preview.questions.includes(code)));
    assert.equal((await question(id(2, 1))).status, 'normalized');
    await approve(ADMIN, 'VL26-02', true);
    assert.deepEqual([(await question(id(2, 1))).key.answer.option, (await question(id(2, 19))).key.answer.statements], [KEYS.single, KEYS.tf]);
    assert.deepEqual([(await question(id(2, 3))).status, (await question(id(2, 4))).status], ['needs_review', 'normalized']);
    assert.equal((await approve(ADMIN, 'VL26-02', true)).count, 0);
  });

  test('nhập lại gói không làm mất phần đã duyệt', async () => {
    assert.equal(sum(await runImport(release), 'update'), 0);
    assert.equal((await question(id(2, 1))).status, 'approved');
  });

  test('học sinh làm đề đã mở: có bảng, hình, dữ kiện; không có đáp án hay ảnh gốc', async () => {
    await approve(ADMIN, 'VL26-01', true);
    const { proposals: [proposal] } = await question(id(1, 4));
    await call(ADMIN, 'admin_finish_review', { p_question: id(1, 4), p_proposal: proposal.id, p_checked: [] });
    await call(ADMIN, 'admin_confirm_exam_note', { p_exam: 'VL26-01', p_text: 'Cho biết: $R = 8{,}31$' });
    await call(ADMIN, 'admin_confirm_rights', { p_exam: 'VL26-01' });
    await call(ADMIN, 'admin_set_exam_status', { p_exam: 'VL26-01', p_status: 'published', p_confirm_settings: true });
    await call(ADMIN, 'admin_set_course_status', { p_course: COURSE, p_status: 'active' });
    await call(ADMIN, 'admin_grant_course', { p_course: COURSE, p_student: ONE });
    const attempt = await call(ONE, 'start_attempt', { p_exam: 'VL26-01', p_client_id: randomUUID(), p_preview: false });
    const content = await call(ONE, 'attempt_content', { p_attempt: attempt });
    const text = JSON.stringify(content);
    for (const word of ['Bước một', 'Lời giải soạn lại', '.LG', '.DE"', 'accepted', 'Chữ thô', '"2.5"']) assert.ok(!text.includes(word), word);
    assert.deepEqual([content.items.length, content.items[0].stem[1].kind, Object.keys(content.items[2].media).length], [28, 'table', 1]);
    await call(ONE, 'save_response', { p_attempt: attempt, p_item: content.items[0].id, p_answer: { option: KEYS.single }, p_revision: 0 });
    await call(ONE, 'submit_attempt', { p_attempt: attempt });
    const result = await call(ONE, 'attempt_result', { p_attempt: attempt });
    assert.match(result.items[0].solution[0].text, /^Bước một.*\nBước hai/);
  });

  test('quay lại khi đề đã có học sinh làm: đóng đề, giữ nguyên bài làm', async () => {
    await restore(true);
    assert.deepEqual(await rows("select status from public.exams where code = 'VL26-01'"), [{ status: 'archived' }]);
    assert.equal((await rows("select count(*)::int as n from public.attempts where status = 'submitted'"))[0].n, 1);
    const [{ id: attempt }] = await rows('select id from public.attempts');
    assert.match((await call(ONE, 'attempt_result', { p_attempt: attempt })).items[0].stem[0].text, /chuẩn hóa/, 'bài đã nộp vẫn hiện đúng đề lúc làm');
  });
});
