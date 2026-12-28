/** Gói chuyên đề Vật lý: câu rời đề gốc vẫn đủ dữ kiện, hằng số không lẫn giữa hai đề, nhập lặp và quay lại không đụng khóa đề thi. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { before, describe, test } from 'node:test';
import { id, KEYS, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { writeReleasePackage } from '../../tests/fixtures/release-package.mjs';
import { fingerprint } from '../../tools/check-coverage.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { compareRelease, expectedRelease, readRelease } from '../../tools/import-release.mjs';
import { physicsReport, readPhysicsBank } from '../../tools/physics-coverage.mjs';
import { pickTest, TOPIC_FORMAT, topicSteps } from '../../tools/physics-topics.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, ONE] = ['d1', 'a1'].map(user);
const TOPICS = 'vat-ly-chuyen-de-2026';
const TEST = 'VL26-KT-NH';
let db; let rows; let packageDir; let pack; let content;
const uploads = new Map();

async function call(userId, name, args = {}, { role = 'authenticated' } = {}) {
  const keys = Object.keys(args);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && key !== 'p_checked' ? JSON.stringify(args[key]) : args[key]));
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
const runImport = (steps, apply = true) => importPackage({ client, content: steps, apply, log: () => {} });
const sum = (totals, key) => Object.values(totals).reduce((total, count) => total + count[key], 0);
const examCourse = () => rows(`select e.code, e.status from public.exams e join public.courses c on c.id = e.course_id where c.code = 'vat-ly-2026' order by 1`);

const extra = {
  id: 'VL26-BS-NH01-01', type: 'single_choice', form: 'NH-01', topic: 'vl_nhiet', stem: 'Câu soạn thêm: tính $x^2$', options: { A: '$1$.', B: '$2$.', C: '$3$.', D: '$4$.' }, answer: 'B',
  idea: 'Nhìn $x<2$.', steps: ['Bước một.'], statements: null, wrong_options: { A: 'x', C: 'y', D: 'z' }, conclusion: 'Chọn B.', knowledge: ['Ý'], common_mistake: '', quick_way: '', check: 'Đúng.',
  level: 'nhan_biet', confidence: 'chac', issue: '', source_match: 'khong_co', source_note: '', context: '', figure: '',
};

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(`insert into auth.users values ('${ADMIN}'), ('${ONE}'); insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin');`);
  packageDir = writeReleasePackage(writePhysicsPackage());
  await runImport(readRelease(packageDir));
  pack = {
    format: TOPIC_FORMAT, release: 'VL26-CD1', course: { code: TOPICS, subject: 'vat-ly', title: 'Vật lý theo chuyên đề', kind: 'topic', position: 2 },
    modules: [{ code: 'VL26-CD-NH', topic: 'vly-nhiet', title: 'Vật lí nhiệt', position: 1 }],
    lessons: [{ code: 'VL26-LT-NH-01', module: 'VL26-CD-NH', form: 'NH-01', title: 'Bài giả', position: 1, content: [{ kind: 'text', text: 'Nội dung $a$' }] }],
    questions: [extra], labels: {},
    // Câu 6 của đề 1 là câu thứ hai trong nhóm chung đồ thị; câu 7 của đề 2 lấy từ đề có hằng số khác.
    tests: [{ code: TEST, module: 'VL26-CD-NH', title: 'Kiểm tra chuyên đề', minutes: 50, sections: [[id(1, 6), id(2, 7), extra.id], [id(1, 19)], [id(2, 23)]] }],
  };
  content = topicSteps(pack, 'thu');
});

describe('nhập gói chuyên đề', () => {
  test('chạy thử không ghi; ghi thật khớp số lượng; nhập lặp không đổi; khóa đề thi giữ nguyên', async () => {
    const exams = await examCourse();
    await runImport(content, false);
    assert.equal((await rows('select count(*)::int as n from public.courses where code = $1', [TOPICS]))[0].n, 0);
    assert.equal(sum(await runImport(content), 'error'), 0);
    const again = await runImport(content);
    assert.deepEqual([sum(again, 'insert'), sum(again, 'update')], [0, 0]);
    assert.deepEqual(compareRelease(expectedRelease(content), await client.rpc('release_report', { p_release: pack.release })).filter((row) => !row.same), []);
    assert.deepEqual(await examCourse(), exams);
    const [{ explanation }] = await rows("select p.explanation from private.answer_proposals p join private.questions q on q.current_version_id = p.question_version_id where q.external_id = $1", [extra.id]);
    assert.match(explanation, /^Hướng giải: Nhìn \$x<2\$/, 'lời giải giữ nguyên dấu bé hơn trong công thức');
  });

  test('bài nháp nhận nội dung mới, bài đã mở thì giữ nguyên', async () => {
    const changed = structuredClone(pack);
    changed.lessons[0].content = [{ kind: 'text', text: 'Bản sửa' }];
    assert.equal((await runImport(topicSteps(changed, 'thu'))).topic_lesson.update, 1);
    await call(ADMIN, 'admin_set_lesson_status', { p_lesson: 'VL26-LT-NH-01', p_status: 'published' });
    assert.equal((await runImport(content)).topic_lesson.skip, 1);
    assert.equal((await call(ADMIN, 'lesson_detail', { p_lesson: 'VL26-LT-NH-01' })).content[0].text, 'Bản sửa');
  });

  test('nhãn dạng bài đổi được khi chưa duyệt, và nhập lại gói đề không đưa về nhãn cũ', async () => {
    await db.exec("insert into public.topics (subject_id, parent_id, code, title, position) select subject_id, id, 'vly-nhiet.nh-05', 'Dạng thử', 5 from public.topics where code = 'vly-nhiet'");
    const step = { ...content, steps: [['topic_label', [{ code: id(2, 8), topic: 'vly-nhiet.nh-05' }]]] };
    assert.equal((await runImport(step)).topic_label.update, 1);
    assert.equal((await runImport(step)).topic_label.skip, 1);
    assert.equal(sum(await runImport(readRelease(packageDir)), 'update'), 0);
  });

  test('học sinh và quản trị không gọi được công cụ nhập', async () => {
    for (const who of [ONE, ADMIN]) await assert.rejects(call(who, 'import_content', { p_kind: 'topic_module', p_rows: [] }), /permission denied/);
  });
});

describe('câu rời khỏi đề gốc', () => {
  const NOTES = { 1: 'Cho biết: $g=10\\ \\mathrm{m/s^2}$', 2: 'Cho biết: $g=9{,}8\\ \\mathrm{m/s^2}$' };
  const noteOf = (item) => item.note?.map((block) => block.text).join('');
  const openTest = () => call(ADMIN, 'admin_set_exam_status', { p_exam: TEST, p_status: 'published', p_confirm_settings: true });
  const check = (item, exam) => assert.equal(noteOf(item), NOTES[exam]);

  test('chưa xác nhận hằng số của đề gốc thì không mở được bài kiểm tra', async () => {
    for (const exam of ['VL26-01', 'VL26-02']) await call(ADMIN, 'admin_approve_exam', { p_exam: exam, p_apply: true });
    const { proposals: [proposal] } = await call(ADMIN, 'admin_question', { p_question: extra.id });
    await call(ADMIN, 'admin_finish_review', { p_question: extra.id, p_proposal: proposal.id, p_checked: [] });
    for (const exam of ['VL26-01', 'VL26-02']) await call(ADMIN, 'admin_confirm_rights', { p_exam: exam });
    await assert.rejects(openTest(), /hằng số/);
    await call(ADMIN, 'admin_confirm_exam_note', { p_exam: 'VL26-01', p_text: NOTES[1] });
    await assert.rejects(openTest(), /hằng số/);
    await call(ADMIN, 'admin_confirm_exam_note', { p_exam: 'VL26-02', p_text: NOTES[2] });
    await openTest();
    await call(ADMIN, 'admin_set_course_status', { p_course: TOPICS, p_status: 'active' });
    await call(ADMIN, 'admin_grant_course', { p_course: TOPICS, p_student: ONE });
  });

  test('bài kiểm tra: câu thứ hai của nhóm có đủ đồ thị, mỗi câu giữ giá trị g của đề mình, không lộ câu thứ nhất', async () => {
    const attempt = await call(ONE, 'start_attempt', { p_exam: TEST, p_client_id: randomUUID(), p_preview: false });
    const { items } = await call(ONE, 'attempt_content', { p_attempt: attempt });
    const [second, other, own] = items;
    assert.deepEqual([second.context.content[0].text, second.context.content[1].kind, Object.keys(second.media).length], ['Dữ kiện chuẩn hóa của đề 1', 'media', 1]);
    check(second, 1);
    check(other, 2);
    assert.equal(own.note ?? null, null, 'câu soạn thêm không mượn hằng số của đề khác');
    assert.ok(!JSON.stringify(items).match(/Bước một|Câu chuẩn hóa 5, đề 1/));
    await call(ONE, 'save_response', { p_attempt: attempt, p_item: second.id, p_answer: { option: KEYS.single }, p_revision: 0 });
    await call(ONE, 'submit_attempt', { p_attempt: attempt });
    const result = await call(ONE, 'attempt_result', { p_attempt: attempt });
    assert.deepEqual([result.items[0].context.content[1].kind, Object.keys(result.items[0].media).length], ['media', 1]);
    check(result.items[0], 1);
    check(result.items[1], 2);
    assert.ok(!JSON.stringify(result).includes('Câu chuẩn hóa 5, đề 1'));
  });

  test('luyện chuyên đề chỉ trúng câu thứ hai của nhóm: vẫn đủ đồ thị và hằng số', async () => {
    await db.exec(`update private.questions set difficulty = 3 where external_id = '${id(1, 6)}'`);
    const attempt = await call(ONE, 'start_practice', { p_course: TOPICS, p_client_id: randomUUID(), p_filter: { topic: 'vly-nhiet', type: 'single_choice', difficulty: [3], count: 1 } });
    const { items } = await call(ONE, 'attempt_content', { p_attempt: attempt });
    assert.deepEqual([items.length, items[0].context.content[1].kind], [1, 'media']);
    check(items[0], 1);
    await call(ONE, 'submit_attempt', { p_attempt: attempt });
  });

  test('quay lại: đóng khóa chuyên đề, giữ bài đã nộp, khóa đề thi không đổi; áp dụng lại thì câu trở về chờ duyệt', async () => {
    const exams = await examCourse();
    await client.rpc('restore_release', { p_release: pack.release, p_apply: true });
    assert.deepEqual(await examCourse(), exams);
    assert.deepEqual(await rows(`select c.status as course, e.status as exam, l.status as lesson from public.courses c join public.exams e on e.course_id = c.id
      join public.course_modules m on m.course_id = c.id join public.lessons l on l.module_id = m.id where c.code = $1`, [TOPICS]), [{ course: 'draft', exam: 'archived', lesson: 'draft' }]);
    const [{ id: attempt }] = await rows("select id from public.attempts where kind <> 'practice' and status = 'submitted'");
    check((await call(ONE, 'attempt_result', { p_attempt: attempt })).items[0], 1);
    await runImport(content);
    assert.deepEqual(await rows('select review_status from private.questions where external_id = $1', [extra.id]), [{ review_status: 'normalized' }]);
  });
});

describe('độ phủ chặn dữ kiện hỏng dù công thức vẫn hiển thị được', () => {
  const scope = { source: { name: 'thử' }, curriculum: [{ id: 'A', title: 'A', forms: ['NH-01', 'NH-05'] }] };
  const kinds = (bank, ledger, code) => physicsReport({ bank, topic: pack, ledger, scope }).issues.filter((row) => row.id === code && row.block).map((row) => row.kind);
  const copy = (change) => {
    const folder = mkdtempSync(path.join(tmpdir(), 'goi-hong-'));
    cpSync(packageDir, folder, { recursive: true });
    const sqlite = new DatabaseSync(path.join(folder, 'goi.sqlite'));
    change(folder, sqlite);
    sqlite.close();
    return readPhysicsBank(folder);
  };
  let bank; let ledger;
  before(() => {
    bank = readPhysicsBank(packageDir);
    ledger = Object.fromEntries(bank.exams.flatMap(({ exam }) => exam.questions).map((question) => [question.id, { hash: fingerprint(question), method: 'thử' }]));
  });

  test('gói đúng: không câu nào bị rơi; dạng chưa có bài được báo riêng', () => {
    const { rows: table, issues } = physicsReport({ bank, topic: pack, ledger, scope });
    assert.deepEqual(issues.filter((row) => row.kind === 'chua_doi_chieu' || row.kind === 'thieu_hinh'), []);
    assert.deepEqual(table.map((row) => row.blockers.length > 0), [false, true]);
  });
  test('đồ thị bị thay (mất nhãn trục): chặn cả hai câu dùng chung', () => {
    const broken = copy((folder) => writeFileSync(path.join(folder, 'media', 'hinh', 'VL26-V3-DK-01-05.F1.webp'), 'anh khac'));
    for (const code of [id(1, 5), id(1, 6)]) assert.deepEqual(kinds(broken, ledger, code).sort(), ['chua_doi_chieu', 'thieu_hinh']);
    assert.deepEqual(kinds(broken, ledger, id(1, 7)), []);
  });
  test('bảng đảo hai cột', () => {
    const broken = copy((folder, sqlite) => sqlite.exec(`update questions set stem = replace(replace(stem, '["1","180"]', '["180","1"]'), '["2","360"]', '["360","2"]') where id = '${id(1, 1)}'`));
    assert.deepEqual(kinds(broken, ledger, id(1, 1)), ['chua_doi_chieu']);
  });
  test('đổi giá trị hằng số ở đầu đề', () => {
    const broken = copy((folder, sqlite) => sqlite.exec("update exams set note = 'Cho biết: $R=8{,}3$' where code = 'VL26-02'"));
    assert.deepEqual([kinds(broken, ledger, id(2, 7)), kinds(broken, ledger, id(1, 7))], [['chua_doi_chieu'], []]);
  });
  test('đổi số mũ, chỉ số dưới, đơn vị', () => {
    for (const [from, to] of [['x^2', 'x^{-2}'], ['x^2', 'x_2'], ['x^2', 'x\\\\ \\\\mathrm{m/s^2}']]) {
      const broken = copy((folder, sqlite) => sqlite.exec(`update questions set stem = replace(stem, '${from}', '${to}') where id = '${id(1, 9)}'`));
      assert.deepEqual(kinds(broken, ledger, id(1, 9)), ['chua_doi_chieu'], to);
    }
  });
});

test('chọn câu cho bài kiểm tra: đủ dạng, không trùng cụm, thiếu câu thì dừng', () => {
  const pool = Array.from({ length: 12 }, (_, index) => ({ id: `Q${index}`, topic: `t.${index % 3}`, type: 'single_choice', difficulty: 1, cluster: index < 2 ? 'chung' : `Q${index}` }));
  const [picked] = pickTest(pool, [6, 0, 0]);
  assert.deepEqual([picked, new Set(picked.map((code) => Number(code.slice(1)) % 3)).size], [pickTest([...pool].reverse(), [6, 0, 0])[0], 3]);
  assert.equal(pickTest(pool, [11, 0, 0])[0].filter((code) => ['Q0', 'Q1'].includes(code)).length, 1);
  assert.throws(() => pickTest(pool, [12, 0, 0]), /Chỉ đủ 11 trên 12/);
});
