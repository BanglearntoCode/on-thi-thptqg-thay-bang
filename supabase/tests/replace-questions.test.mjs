/** Đánh giá đề và thay câu có vấn đề: không trùng trong đề, dùng lại ở đề khác, giữ thang điểm, thiếu ứng viên thì giữ chặn, hoàn tác từng đề. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { id, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { writeReleasePackage } from '../../tests/fixtures/release-package.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { readRelease } from '../../tools/import-release.mjs';
import { applyPlan, contentMark, planReplacements, readPool, toCsv } from '../../tools/replace-questions.mjs';
import { createDatabase } from './database.mjs';

const ADMIN = '00000000-0000-0000-0000-0000000000d1';
const STUDENT = '00000000-0000-0000-0000-0000000000a1';
let db; let rows; let packageDir;
const uploads = new Map();

async function call(userId, name, args = {}, role = 'authenticated') {
  const keys = Object.keys(args);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1' }) : '']);
    await tx.exec(`set local role ${role}`);
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
  });
}
const rpc = (name, args) => call(null, name, args, 'service_role');
const client = { rpc, hash: async (bucket, name) => uploads.get(name) ?? null, upload: async (bucket, name, data) => { uploads.set(name, createHash('sha256').update(data).digest('hex')); } };
const quiet = () => {};
const runImport = () => importPackage({ client, content: readRelease(packageDir), apply: true, log: quiet });
const itemsOf = async (exam) => (await call(ADMIN, 'admin_exam', { p_exam: exam })).items;
const scoringOf = (exam) => rows('select s.scoring, s.question_type from public.exam_sections s join public.exams e on e.id = s.exam_id where e.code = $1 order by s.position', [exam]);
const readiness = (resource) => call(ADMIN, 'admin_readiness', { p_resource: resource });
const versions = () => rpc('import_question_versions', { p_codes: [1, 2].flatMap((exam) => Array.from({ length: 28 }, (_, index) => id(exam, index + 1))) });

const item = (exam, slot, more = {}) => ({ id: `${exam}-${slot}`, exam, slot, type: 'single_choice', skill: 'nh-01', level: 'thong_hieu', difficulty: 2, parts: 4, group: null, score: 0.25,
  near: [`${exam}-${slot}`], cluster: `${exam}-${slot}`, mark: `${exam}-${slot}`, ready: true, ...more });
const bad = { verdict: 'thay', reason: 'Đề in sai' };

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(`insert into auth.users values ('${ADMIN}'), ('${STUDENT}'); insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin');`);
  packageDir = writeReleasePackage(writePhysicsPackage());
  await runImport();
});

describe('chọn câu thay', () => {
  test('dấu nội dung không đổi khi đảo phương án, đổi khi khác dữ kiện chung hoặc khác hình', () => {
    const text = (value) => [{ kind: 'text', text: value }];
    const parts = ['1', '2', '3'].map((value, index) => ({ kind: 'option', key: 'ABC'[index], content: text(value) }));
    const base = { stem: text('Tính $x$'), parts };
    const flipped = [...parts].reverse().map((part, index) => ({ ...part, key: 'ABC'[index] }));
    assert.equal(contentMark(base), contentMark({ stem: text('Tính  $x$.'), parts: flipped }));
    assert.notEqual(contentMark(base), contentMark({ ...base, group: text('Bảng 1') }));
    const figure = (code) => ({ stem: [...base.stem, { kind: 'media', media_id: code }], parts, hashOf: new Map([['a', 'x'], ['b', 'x'], ['c', 'y']]) });
    assert.equal(contentMark(figure('a')), contentMark(figure('b')));
    assert.notEqual(contentMark(figure('a')), contentMark(figure('c')));
  });

  test('câu đã có trong đề, bản đảo phương án và câu gần trùng đều bị loại; đề khác vẫn dùng được', () => {
    const pool = [
      item('A', 1, { mark: 'Q12' }), item('A', 2, { ready: false }), item('A', 3, { near: ['A-3', 'C-3'] }),
      item('B', 1, { ready: false }), item('B', 2, { type: 'short_answer', parts: 0 }),
      item('C', 1, { mark: 'Q12' }), item('C', 2, { cluster: 'A-3' }), item('C', 3, { near: ['C-3', 'A-3'] }), item('C', 4, { difficulty: 3 }), item('C', 5, { group: 'nhóm' }), item('C', 6, { level: 'van_dung' }),
    ];
    const plan = planReplacements(pool, { 'A-2': bad, 'B-1': bad });
    assert.deepEqual(plan.map((row) => [row.old_id, row.candidate_id, row.status]), [['A-2', 'C-4', 'cho_duyet'], ['B-1', 'A-1', 'cho_duyet']]);
    assert.deepEqual(planReplacements([...pool].reverse(), { 'B-1': bad, 'A-2': bad }), plan, 'thứ tự đọc không đổi kết quả');
    assert.match(toCsv(plan), /^\uFEFFexam_id,slot,old_id/);
  });

  test('hai chỗ trong một đề không nhận cùng một câu; hết câu thì giữ chặn, không hạ điều kiện', () => {
    const plan = planReplacements([item('A', 1, { ready: false }), item('A', 2, { ready: false }), item('B', 1), item('B', 2, { score: 1 }), item('B', 3, { parts: 3 }), item('B', 4, { skill: 'nh-02' }), item('B', 5, { ready: false })], { 'A-1': bad, 'A-2': bad });
    assert.deepEqual(plan.map((row) => [row.candidate_id, row.status]), [['B-1', 'cho_duyet'], ['', 'giu_chan']]);
    assert.throws(() => planReplacements([item('A', 1)], { 'X-1': bad }), /không có trong gói/);
  });
});

describe('ghi vào đề nháp', () => {
  let plan; let attempt; let original;
  const send = (apply, list = plan) => applyPlan({ rpc, rows: list, apply, log: quiet });

  test('đánh giá đề nêu lý do theo từng câu, tách ba mức', async () => {
    const report = await readiness('standard:exam:VL26-02');
    assert.deepEqual([report.technical_ok, report.review_ok, report.release_ok], [false, false, false]);
    assert.deepEqual(report.problems.filter((row) => row.question_id === id(2, 3) && row.stage !== 'release').map((row) => row.code), ['no_answer', 'no_solution', 'not_approved', 'open_issue']);
    const other = await readiness('standard:exam:VL26-01');
    assert.deepEqual([other.technical_ok, other.review_ok, other.release_ok], [true, true, false]);
    await assert.rejects(readiness('standard:exam:KHONG-CO'), /Không tìm thấy/);
    await assert.rejects(call(STUDENT, 'admin_readiness', { p_resource: 'standard:exam:VL26-01' }));
    await assert.rejects(call(ADMIN, 'import_replace_items', { p_exam: 'VL26-01', p_rows: [], p_apply: true }), /permission denied/);
  });

  test('chạy thử không đổi gì; áp dụng giữ vị trí, thang điểm; bài đang làm giữ câu cũ', async () => {
    original = { one: await itemsOf('VL26-01'), two: await itemsOf('VL26-02'), scoring: await scoringOf('VL26-02') };
    plan = planReplacements(readPool(packageDir), { [id(2, 3)]: bad, [id(2, 19)]: bad, [id(1, 23)]: bad }, await versions());
    assert.ok(plan.every((row) => row.candidate_id));
    attempt = await call(ADMIN, 'start_attempt', { p_exam: 'VL26-02', p_client_id: randomUUID(), p_preview: true }).catch((error) => error.message);
    assert.deepEqual(await send(false), { replaced: 3, skipped: 0, failed: [] });
    assert.deepEqual(await itemsOf('VL26-02'), original.two);
    assert.deepEqual(await send(true), { replaced: 3, skipped: 0, failed: [] });
    const now = await itemsOf('VL26-02');
    assert.equal(now[2], plan.find((row) => row.old_id === id(2, 3)).candidate_id);
    assert.deepEqual(now.filter((code, index) => code !== original.two[index]).length, 2);
    assert.equal(new Set(now).size, 28);
    assert.deepEqual(await scoringOf('VL26-02'), original.scoring);
    const report = await readiness('standard:exam:VL26-02');
    assert.deepEqual([report.technical_ok, report.release_ok], [true, false], 'câu thay chưa duyệt nên chưa phát hành được');
    assert.deepEqual(await send(true), { replaced: 0, skipped: 3, failed: [] });
  });

  test('bài làm thử trước khi thay vẫn hiện câu cũ', async () => {
    const content = JSON.stringify(await call(ADMIN, 'attempt_content', { p_attempt: attempt }));
    assert.match(content, /Câu chuẩn hóa 19, đề 2/);
    const next = await call(ADMIN, 'start_attempt', { p_exam: 'VL26-02', p_client_id: randomUUID(), p_preview: true });
    assert.equal(next, attempt, 'bài dở được mở tiếp, không tạo lượt mới');
  });

  test('nhập lại gói gốc giữ câu đã thay; thu hồi gói thì phải hoàn tác thay câu trước', async () => {
    const before = await itemsOf('VL26-02');
    await runImport();
    assert.deepEqual(await itemsOf('VL26-02'), before);
    await assert.rejects(rpc('restore_release', { p_release: 'VL26-V3', p_apply: true }), /hoàn tác việc thay câu trước/);
  });

  test('database tự chặn câu trùng, khác kiểu, câu đang bị chặn và phiên bản đã đổi', async () => {
    const now = await versions();
    const row = (slot, old, next, version = now[next]) => ({ exam_id: 'VL26-02', slot, old_id: old, old_version: now[old], candidate_id: next, candidate_version: version, reason: 'thử' });
    const message = async (one) => (await rpc('import_replace_items', { p_exam: one.exam_id, p_rows: [{ slot: one.slot, old: one.old_id, old_version: one.old_version, new: one.candidate_id, new_version: one.candidate_version, reason: one.reason }] }))[0].message;
    assert.match(await message(row(8, id(2, 8), id(2, 9))), /đã có câu này/);
    assert.match(await message(row(8, id(2, 8), id(1, 24))), /khác kiểu/);
    assert.match(await message(row(8, id(2, 8), id(2, 3))), /bị chặn/);
    assert.match(await message(row(8, id(2, 8), id(1, 9), '0'.repeat(64))), /sửa sau khi lập kế hoạch/);
    // Một dòng lỗi thì cả đề giữ nguyên.
    const before = await itemsOf('VL26-02');
    const result = await send(true, [row(8, id(2, 8), id(1, 9)), row(9, id(2, 9), id(1, 9))]);
    assert.deepEqual([result.replaced, result.failed], [0, ['VL26-02']]);
    assert.deepEqual(await itemsOf('VL26-02'), before);
  });

  test('hoàn tác đề này không đổi đề khác', async () => {
    const one = await itemsOf('VL26-01');
    assert.equal((await rpc('import_undo_replacements', { p_exam: 'VL26-02' })).length, 2);
    assert.notDeepEqual(await itemsOf('VL26-02'), original.two);
    await rpc('import_undo_replacements', { p_exam: 'VL26-02', p_apply: true });
    assert.deepEqual(await itemsOf('VL26-02'), original.two);
    assert.deepEqual(await itemsOf('VL26-01'), one);
    assert.notDeepEqual(one, original.one);
    await rpc('import_undo_replacements', { p_exam: 'VL26-01', p_apply: true });
    assert.deepEqual(await itemsOf('VL26-01'), original.one);
  });
});
