/** Kiểm thử hàm máy chủ: quyền học, làm bài, chấm, duyệt, import. Dữ liệu giả, database chạy trong Node. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, ONE, TWO, TEACHER, OTHER_TEACHER] = ['d1', 'a1', 'a2', 'c1', 'c2'].map(user);
let db; let rows; let trial;

/** Gọi hàm qua đúng vai trò trình duyệt, giữ lại kết quả ghi. */
async function call(userId, name, args = {}, { aal = userId === ADMIN ? 'aal2' : 'aal1', role = userId ? 'authenticated' : 'anon' } = {}) {
  const keys = Object.keys(args);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && !Array.isArray(args[key]) || (Array.isArray(args[key]) && !['p_questions', 'p_checked'].includes(key)) ? JSON.stringify(args[key]) : args[key]));
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal }) : '']);
    await tx.exec(`set local role ${role}`);
    const result = await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values);
    return result.rows[0].value;
  });
}
const importRows = (kind, list, apply = true) => call(null, 'import_content', { p_kind: kind, p_rows: list, p_apply: apply }, { role: 'service_role' });
const denied = (promise, code, message) => assert.rejects(promise, (error) => error.code === `PT${code}` && (!message || message.test(error.message)));

const TYPES = [...Array(12).fill('single_choice'), ...Array(4).fill('true_false_group'), ...Array(6).fill('short_answer')];
const code = (exam, index) => `GIA-${exam}-${String(index + 1).padStart(3, '0')}`;
const letters = { single_choice: ['A', 'B', 'C', 'D'], true_false_group: ['a', 'b', 'c', 'd'], short_answer: [] };
const keyOf = { single_choice: 'B', true_false_group: { a: false, b: true, c: false, d: true }, short_answer: '-4.41' };
const rightAnswer = { single_choice: { option: 'B' }, true_false_group: { statements: keyOf.true_false_group }, short_answer: { text: '−4,41' } };

const question = (exam, type, index, text = `Câu giả ${index + 1}`) => ({
  code: code(exam, index), source: 'GIA', module: exam === 'DE' ? 'GIA-DE' : 'GIA-CD', type, status: 'normalized',
  stem: [{ kind: 'text', text }, ...(index === 0 ? [{ kind: 'media', media_id: `GIA-${exam}.01` }] : [])],
  parts: letters[type].map((key) => ({ kind: type === 'single_choice' ? 'option' : 'statement', key, content: null })),
  search_text: text, label: String(index + 1), unit: exam, ordinal: index + 1, regions: [[1, 0, 0, 9, 9]], page_start: 1, page_end: 2,
});
const media = (exam, index) => ({ code: `GIA-${exam}.01`, sha256: String(index).repeat(64), file_name: '01.webp', storage_path: `GIA/${exam}/01.webp`, mime_type: 'image/webp', width: 10, height: 10, alt: 'x', source: 'GIA', page: 1, verified: true });
const scale = [0.1, 0.25, 0.5, 1];
const section = (title, type, items, scoring) => ({ title, type, items, scoring });
const examRow = {
  code: 'GIA-DE01', module: 'GIA-DE', title: 'Đề 01 – Trường Lượng Giác', position: 1, kind: 'exam', duration_seconds: 5400,
  sections: [
    section('Phần I', 'single_choice', TYPES.slice(0, 12).map((_, index) => [code('DE', index), index + 1, true]), { points_per_question: 0.25 }),
    section('Phần II', 'true_false_group', TYPES.slice(12, 16).map((_, index) => [code('DE', index + 12), index + 13, true]), { points_per_question: 1, true_false_scale: scale }),
    section('Phần III', 'short_answer', [...TYPES.slice(16).map((_, index) => [code('DE', index + 16), index + 17, true]), [code('DE', 22), 23, false]], { points_per_question: 0.5 }),
  ],
};
const practiceRow = {
  code: 'GIA-LUYEN', module: 'GIA-CD', title: 'Luyện trắc nghiệm', position: 1, kind: 'practice', duration_seconds: null,
  sections: [section('Trắc nghiệm', 'single_choice', [0, 1, 2].map((index) => [code('CD', index), index + 1, true]), { points_per_question: 1 })],
};
const content = [
  ['source', [{ code: 'GIA', subject: 'toan', title: 'Nguồn giả', author: 'x', file_name: 'gia.pdf', sha256: 'f'.repeat(64), page_count: 9 }]],
  ['course', [{ code: 'gia-cd', subject: 'toan', title: 'Chuyên đề', kind: 'topic', position: 1 }, { code: 'gia-de', subject: 'toan', title: 'Luyện đề', kind: 'exam', position: 2 }]],
  ['module', [{ code: 'GIA-CD', course: 'gia-cd', title: 'Lượng giác', position: 1, is_topic: true }, { code: 'GIA-DE', course: 'gia-de', title: 'Đề trường', position: 1, is_topic: false }]],
  ['media', [media('DE', 1), media('CD', 2), media('LT', 3)]],
  ['lesson', [{ code: 'GIA-LT1', module: 'GIA-CD', title: 'Bài 1', position: 1, source: 'GIA', content: [{ kind: 'media', media_id: 'GIA-LT.01' }], page_start: 1, page_end: 1 }]],
  ['question', [...TYPES, 'short_answer'].map((type, index) => question('DE', type, index)).concat([0, 1, 2].map((index) => question('CD', 'single_choice', index)))],
  ['issue', [{ code: 'GIA-CD-003-x', question: code('CD', 2), issue: 'page_break', detail: 'x' }]],
  ['answer', [...TYPES.map((type, index) => ({ code: code('DE', index), question: code('DE', index), answer: keyOf[type], explanation: 'Vì thế', provenance: 'Bản nháp giả' })), { code: code('CD', 0), question: code('CD', 0), answer: 'A', explanation: 'Vì thế', provenance: 'Bản nháp giả' }]],
  ['exam', [examRow, practiceRow]],
];

const approve = async (question) => {
  const detail = await call(ADMIN, 'admin_question', { p_question: question });
  await call(ADMIN, 'admin_review_question', { p_question: question, p_status: 'approved' });
  await call(ADMIN, 'admin_set_answer_status', { p_proposal: detail.proposals[0].id, p_status: 'approved', p_checked: ['a', 'b', 'c', 'd'] });
};
const start = (who, exam = 'GIA-DE01', extra = {}) => call(who, 'start_attempt', { p_exam: exam, p_client_id: randomUUID(), ...extra });
const answerAll = async (who, attempt, pick) => {
  const { items } = await call(who, 'attempt_content', { p_attempt: attempt });
  for (const item of items) {
    const answer = pick(item);
    if (answer) assert.equal((await call(who, 'save_response', { p_attempt: attempt, p_item: item.id, p_answer: answer, p_revision: item.revision })).status, 'saved');
  }
  return items;
};

before(async () => {
  const database = await createDatabase();
  ({ db, rows, trial } = database);
  await db.exec(`insert into auth.users select ('00000000-0000-0000-0000-0000000000' || s)::uuid from unnest(array['a1','a2','c1','c2','d1']) s;
    insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin'), ('${TEACHER}', 'teacher'), ('${OTHER_TEACHER}', 'teacher');`);
});

describe('import', () => {
  test('chạy thử không ghi gì; nhập thật; nhập lại bỏ qua hết', async () => {
    for (const [kind, list] of content) assert.ok((await importRows(kind, list, false)).every((entry) => entry.action === 'insert'), kind);
    assert.deepEqual(await rows("select count(*)::int as n from private.source_documents"), [{ n: 0 }]);
    for (const [kind, list] of content) await importRows(kind, list);
    for (const [kind, list] of content) assert.ok((await importRows(kind, list)).every((entry) => entry.action === 'skip'), kind);
    const counts = await call(null, 'import_counts', { p_source: 'GIA' }, { role: 'service_role' });
    assert.equal(counts.questions, 26);
    assert.equal(counts.included, 25);
    assert.equal(counts.answer_keys, 0, 'gói không bao giờ tạo đáp án đã duyệt');
    assert.equal(counts.approved, 0);
  });

  test('xung đột thì không ghi dòng nào', async () => {
    await assert.rejects(importRows('course', [{ code: 'gia-moi', subject: 'toan', title: 'Mới', kind: 'topic', position: 3 }, { code: 'gia-de', subject: 'toan', title: 'Tên khác', kind: 'exam', position: 2 }]), /xung đột/);
    assert.equal((await rows("select 1 from public.courses where code = 'gia-moi'")).length, 0);
  });

  test('trình duyệt không gọi được hàm import, kể cả quản trị', async () => {
    for (const who of [null, ONE, ADMIN]) await assert.rejects(call(who, 'import_content', { p_kind: 'course', p_rows: [] }), /permission denied/);
  });
});

describe('khi chưa duyệt', () => {
  test('học sinh thấy khóa đang khóa, không vào được bài hay lý thuyết', async () => {
    const catalog = (await call(null, 'course_catalog', { p_subject: 'toan' })).filter((course) => course.code.startsWith('gia-'));
    assert.deepEqual(catalog.map((course) => [course.code, course.is_open, course.has_access]), [['gia-cd', false, false], ['gia-de', false, false]]);
    assert.equal(catalog[1].questions, 22);
    await denied(start(ONE), 403, /chưa được mở/);
    await denied(start(ONE, 'GIA-DE01', { p_preview: true }), 403);
    await denied(call(ONE, 'lesson_detail', { p_lesson: 'GIA-LT1' }), 403);
  });

  test('hàm quản trị chỉ chạy với quản trị đã xác thực hai lớp', async () => {
    const names = (await rows("select proname, pronargs - pronargdefaults as needed from pg_proc where pronamespace = 'public'::regnamespace and proname like 'admin\\_%'"));
    assert.ok(names.length >= 25);
    for (const fn of ['admin_overview', 'admin_classes']) {
      await denied(call(ONE, fn), 403); await denied(call(TEACHER, fn), 403); await denied(call(ADMIN, fn, {}, { aal: 'aal1' }), 403);
    }
    // Hàm nào thiếu bước kiểm tra quyền thì lỗi ở đây.
    const missing = await rows("select proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'admin\\_%' and prosrc not like '%app.require_admin()%'");
    assert.deepEqual(missing, []);
  });

  test('quản trị làm thử được bằng đáp án nháp, không tính vào thống kê', async () => {
    const attempt = await start(ADMIN, 'GIA-DE01', { p_preview: true });
    await answerAll(ADMIN, attempt, (item) => rightAnswer[item.type]);
    await call(ADMIN, 'submit_attempt', { p_attempt: attempt });
    const result = await call(ADMIN, 'attempt_result', { p_attempt: attempt });
    assert.equal(Number(result.score), 10);
    assert.equal(result.is_preview, true);
    assert.equal((await call(ADMIN, 'exam_intro', { p_exam: 'GIA-DE01' })).attempts, 0);
    assert.equal((await rows('select 1 from public.mistakes')).length, 0);
  });

  test('không mở được đề khi còn câu chưa duyệt; danh sách lỗi có đủ câu', async () => {
    await assert.rejects(call(ADMIN, 'admin_set_exam_status', { p_exam: 'GIA-DE01', p_status: 'published', p_confirm_settings: true }), /Chưa phát hành được/);
    const { problems } = await call(ADMIN, 'admin_exam', { p_exam: 'GIA-DE01' });
    assert.equal(new Set(problems.map((entry) => entry.question)).size, 22);
  });
});

describe('duyệt', () => {
  test('câu còn cờ thì chưa duyệt được; chặn câu phải có lý do', async () => {
    await denied(call(ADMIN, 'admin_review_question', { p_question: code('CD', 2), p_status: 'approved' }), 409, /cờ/);
    await denied(call(ADMIN, 'admin_review_question', { p_question: code('CD', 2), p_status: 'needs_review' }), 400, /lý do/);
  });

  test('đáp án sai dạng bị từ chối; bản nháp không thành đáp án chấm', async () => {
    await assert.rejects(call(ADMIN, 'admin_save_answer', { p_question: code('CD', 1), p_answer: { type: 'single_choice', option: 'E' }, p_explanation: '', p_provenance: 'x' }), /không khớp/);
    await call(ADMIN, 'admin_save_answer', { p_question: code('CD', 1), p_answer: { type: 'single_choice', option: 'C' }, p_explanation: 'Vì thế', p_provenance: 'Giáo viên' });
    assert.equal((await rows('select 1 from private.answer_keys')).length, 0);
  });

  test('nhập đáp án theo tệp: xem trước, báo lỗi, chỉ ghi khi sạch', async () => {
    const good = { question_id: code('CD', 1), question_version: 1, answer: 'D', explanation: 'Vì thế' };
    const preview = await call(ADMIN, 'admin_import_answers', { p_rows: [good, good, { question_id: 'KHONG-CO', answer: 'A' }, { question_id: code('CD', 0), answer: { a: true } }], p_provenance: 'Tệp' });
    assert.deepEqual(preview.rows.map((row) => row.action), ['insert', 'error', 'error', 'error']);
    await denied(call(ADMIN, 'admin_import_answers', { p_rows: [good, good], p_provenance: 'Tệp', p_apply: true }), 400);
    assert.equal((await call(ADMIN, 'admin_import_answers', { p_rows: [good], p_provenance: 'Tệp', p_apply: true })).applied, true);
    assert.equal((await call(ADMIN, 'admin_question', { p_question: code('CD', 1) })).proposals.length, 2);
  });

  test('duyệt hàng loạt chỉ nhận bản đã kiểm tra', async () => {
    assert.equal(await call(ADMIN, 'admin_approve_answers', { p_questions: [code('CD', 0), code('CD', 1)] }), 0);
    const { proposals } = await call(ADMIN, 'admin_question', { p_question: code('CD', 1) });
    await call(ADMIN, 'admin_set_answer_status', { p_proposal: proposals[0].id, p_status: 'verified' });
    assert.equal(await call(ADMIN, 'admin_approve_answers', { p_questions: [code('CD', 0), code('CD', 1)] }), 1);
  });

  test('duyệt đủ thì mở được đề, nhưng phải xác nhận thang điểm; bài luyện mở được một phần', async () => {
    for (let index = 0; index < 22; index += 1) await approve(code('DE', index));
    await denied(call(ADMIN, 'admin_set_exam_status', { p_exam: 'GIA-DE01', p_status: 'published' }), 400, /xác nhận/);
    await call(ADMIN, 'admin_set_exam_status', { p_exam: 'GIA-DE01', p_status: 'published', p_confirm_settings: true });

    await denied(call(ADMIN, 'admin_create_subset', { p_exam: 'GIA-DE01' }), 400, /đủ câu/);
    await denied(call(ADMIN, 'admin_create_subset', { p_exam: 'GIA-LUYEN' }), 409);
    await approve(code('CD', 0));
    await call(ADMIN, 'admin_review_question', { p_question: code('CD', 1), p_status: 'approved' });
    const subset = await call(ADMIN, 'admin_create_subset', { p_exam: 'GIA-LUYEN' });
    assert.equal(subset, 'GIA-LUYEN.B1');
    assert.match((await call(ADMIN, 'admin_exam', { p_exam: subset })).title, /2 câu đã duyệt/);
    await call(ADMIN, 'admin_set_exam_status', { p_exam: subset, p_status: 'published', p_confirm_settings: true });
    await call(ADMIN, 'admin_set_lesson_status', { p_lesson: 'GIA-LT1', p_status: 'published' });
  });
});

describe('quyền học', () => {
  let classId;
  test('mã kích hoạt dùng một lần, đưa học sinh vào lớp', async () => {
    classId = await call(ADMIN, 'admin_create_class', { p_name: '12A', p_year: '2026-2027' });
    const [first] = await call(ADMIN, 'admin_create_codes', { p_class: classId, p_count: 2 });
    assert.match(first, /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    assert.equal(await call(ONE, 'redeem_code', { p_code: first.toLowerCase() }), '12A');
    await denied(call(TWO, 'redeem_code', { p_code: first }), 400);
    assert.ok(!JSON.stringify(await rows('select * from private.activation_codes')).includes(first));
  });

  test('chỉ vào được khóa đã cấp quyền và đang mở', async () => {
    await call(ADMIN, 'admin_grant_course', { p_course: 'gia-de', p_class: classId });
    await denied(start(ONE), 403); // khóa còn nháp
    for (const course of ['gia-de', 'gia-cd']) await call(ADMIN, 'admin_set_course_status', { p_course: course, p_status: 'active' });
    assert.equal((await call(ONE, 'exam_intro', { p_exam: 'GIA-DE01' })).state, 'open');
    assert.equal((await call(TWO, 'exam_intro', { p_exam: 'GIA-DE01' })).state, 'locked');
    await denied(start(TWO), 403, /cấp quyền/);
    await denied(start(ONE, 'GIA-LUYEN.B1'), 403); // khóa kia chưa cấp
    await denied(call(ONE, 'lesson_detail', { p_lesson: 'GIA-LT1' }), 403);
  });

  test('ảnh chỉ đọc được khi câu nằm trong lượt làm của mình', async () => {
    const canRead = (who, path) => trial(async (sql) => {
      await sql("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who, aal: 'aal1' })]);
      return (await sql('select app.can_read_media($1) as ok', [path]))[0].ok;
    });
    assert.equal(await canRead(ONE, 'GIA/DE/01.webp'), false);
    const attempt = await start(ONE);
    assert.equal(await canRead(ONE, 'GIA/DE/01.webp'), true);
    assert.equal(await canRead(TWO, 'GIA/DE/01.webp'), false);
    assert.equal(await canRead(ONE, 'GIA/CD/01.webp'), false);
    assert.equal(await canRead(ONE, 'GIA/LT/01.webp'), false);
    await call(ONE, 'submit_attempt', { p_attempt: attempt });
  });

  test('tìm đề không cần dấu; lọc theo tiến độ', async () => {
    const list = (args) => call(ONE, 'list_exams', { p_module: 'GIA-DE', ...args });
    assert.equal((await list({ p_search: 'luong giac' })).total, 1);
    assert.equal((await list({ p_search: 'hải phòng' })).total, 0);
    assert.equal((await list({ p_progress: 'done' })).total, 1);
    assert.equal((await list({ p_progress: 'new' })).total, 0);
  });

  test('thu hồi quyền thì không bắt đầu được nữa', async () => {
    const [klass] = await call(ADMIN, 'admin_classes');
    await call(ADMIN, 'admin_revoke_access', { p_rule: klass.access[0].id });
    await denied(start(ONE), 403);
    await call(ADMIN, 'admin_grant_course', { p_course: 'gia-de', p_class: classId });
    await call(ADMIN, 'admin_grant_course', { p_course: 'gia-cd', p_student: TWO });
  });

  test('đánh dấu lý thuyết đã học', async () => {
    assert.equal((await call(TWO, 'lesson_detail', { p_lesson: 'GIA-LT1' })).is_done, false);
    await call(TWO, 'mark_lesson', { p_lesson: 'GIA-LT1', p_done: true });
    assert.equal((await call(TWO, 'module_detail', { p_module: 'GIA-CD' })).done_lessons, 1);
    await denied(call(ONE, 'mark_lesson', { p_lesson: 'GIA-LT1', p_done: true }), 403);
  });
});

describe('làm bài', () => {
  test('nội dung gửi cho học sinh không chứa đáp án, lời giải, nguồn', async () => {
    const attempt = await start(ONE);
    const text = JSON.stringify(await call(ONE, 'attempt_content', { p_attempt: attempt }));
    for (const word of ['Vì thế', 'answer_key', 'accepted', 'provenance', 'search_text', 'solution', '-4.41', 'GIA-DE-001"']) assert.ok(!text.includes(word), word);
    await denied(call(TWO, 'attempt_content', { p_attempt: attempt }), 404);
    await denied(call(TWO, 'attempt_result', { p_attempt: attempt }), 404);
    await denied(call(TWO, 'submit_attempt', { p_attempt: attempt }), 404);
    assert.equal(await start(ONE), attempt, 'bấm bắt đầu lần nữa vẫn về lượt đang làm');
  });

  test('lưu nháp: đổi, bỏ chọn, phân biệt sai với bỏ trống, xung đột hai máy, dữ liệu lạ', async () => {
    const attempt = await start(ONE);
    const { items } = await call(ONE, 'attempt_content', { p_attempt: attempt });
    const save = (item, answer, revision) => call(ONE, 'save_response', { p_attempt: attempt, p_item: item.id, p_answer: answer, p_revision: revision });
    const [choice, statements, short] = [items[0], items[12], items[16]];
    assert.equal((await save(choice, { option: 'A' }, 0)).revision, 1);
    assert.equal((await save(choice, { option: null }, 1)).revision, 2);
    assert.equal((await save(choice, { option: 'C' }, 1)).status, 'conflict', 'máy cũ không ghi đè bản mới');
    assert.equal((await save(choice, { option: null }, 1)).status, 'saved', 'cùng nội dung thì không phải xung đột');
    await save(statements, { statements: { a: false, b: null } }, 0);
    await save(short, { text: '  ' }, 0);
    const again = (await call(ONE, 'attempt_content', { p_attempt: attempt })).items;
    assert.deepEqual([again[0].answer, again[12].answer, again[16].answer], [{}, { statements: { a: false } }, {}]);
    for (const [item, bad] of [[choice, { option: 'E' }], [choice, { option: 'A', score: 10 }], [statements, { statements: { a: 'true' } }], [statements, { statements: { z: true } }], [short, { text: 5 }], [short, { text: 'x'.repeat(101) }]]) {
      await denied(save(item, bad, 9), 400);
    }
    await denied(call(ONE, 'save_response', { p_attempt: attempt, p_item: randomUUID(), p_answer: {}, p_revision: 0 }), 400);
    await call(ONE, 'submit_attempt', { p_attempt: attempt });
    assert.equal((await save(choice, { option: 'B' }, 2)).status, 'closed');
  });

  test('đúng hết được 10, để trống được 0 và không mở đáp án; nộp hai lần cho một kết quả', async () => {
    const full = await start(ONE);
    await answerAll(ONE, full, (item) => rightAnswer[item.type]);
    await call(ONE, 'submit_attempt', { p_attempt: full });
    await call(ONE, 'submit_attempt', { p_attempt: full });
    const result = await call(ONE, 'attempt_result', { p_attempt: full });
    assert.deepEqual([Number(result.score), Number(result.max_score), result.answers_open], [10, 10, true]);
    assert.equal(result.items[0].solution[0].text, 'Vì thế');

    const empty = await start(ONE);
    await call(ONE, 'submit_attempt', { p_attempt: empty });
    const blank = await call(ONE, 'attempt_result', { p_attempt: empty });
    assert.deepEqual([Number(blank.score), blank.answers_open], [0, false]);
    assert.ok(!JSON.stringify(blank).includes('is_correct') && !JSON.stringify(blank).includes('Vì thế'));
  });

  test('sửa đáp án sau khi bắt đầu không đổi điểm lượt đang làm; lượt mới dùng đáp án mới', async () => {
    const old = await start(ONE);
    const id = await call(ADMIN, 'admin_save_answer', { p_question: code('DE', 0), p_answer: { type: 'single_choice', option: 'D' }, p_explanation: '', p_provenance: 'Sửa' });
    await call(ADMIN, 'admin_set_answer_status', { p_proposal: id, p_status: 'approved', p_checked: ['a', 'b', 'c', 'd'] });
    await answerAll(ONE, old, (item) => rightAnswer[item.type]);
    await call(ONE, 'submit_attempt', { p_attempt: old });
    assert.equal(Number((await call(ONE, 'attempt_result', { p_attempt: old })).score), 10);
    const next = await start(ONE);
    await answerAll(ONE, next, (item) => rightAnswer[item.type]);
    await call(ONE, 'submit_attempt', { p_attempt: next });
    assert.equal(Number((await call(ONE, 'attempt_result', { p_attempt: next })).score), 9.75);
    assert.deepEqual(await rows(`select revision from private.answer_key_revisions r join private.question_versions v on v.id = r.question_version_id
      join private.questions q on q.id = v.question_id where q.external_id = '${code('DE', 0)}' order by revision`), [{ revision: 1 }, { revision: 2 }]);
  });

  test('sửa nội dung câu tạo phiên bản mới: đề tạm ngừng, lượt đang làm giữ bản cũ, duyệt lại thì đề chạy tiếp', async () => {
    const running = await start(ONE);
    const version = await call(ADMIN, 'admin_edit_question', { p_question: code('DE', 1), p_stem: [{ kind: 'text', text: 'Đề đã sửa' }], p_parts: question('DE', 'single_choice', 1).parts });
    assert.equal(version, 2);
    assert.ok(!JSON.stringify(await call(ONE, 'attempt_content', { p_attempt: running })).includes('Đề đã sửa'));
    await call(ONE, 'submit_attempt', { p_attempt: running });
    await denied(start(ONE), 409, /chỉnh sửa/);
    const { proposals } = await call(ADMIN, 'admin_question', { p_question: code('DE', 1) });
    assert.equal(proposals[0].status, 'draft', 'đáp án cũ chỉ được chép thành bản nháp');
    await call(ADMIN, 'admin_set_answer_status', { p_proposal: proposals[0].id, p_status: 'approved', p_checked: ['a', 'b', 'c', 'd'] });
    await call(ADMIN, 'admin_review_question', { p_question: code('DE', 1), p_status: 'approved' });
    const fresh = await start(ONE);
    const content = await call(ONE, 'attempt_content', { p_attempt: fresh });
    assert.ok(JSON.stringify(content).includes('Đề đã sửa'));
    assert.equal(content.exam_version, 2);
    await call(ONE, 'submit_attempt', { p_attempt: fresh });
  });

  test('hết giờ: từ chối lưu, chốt bằng câu đã lưu, giờ nộp là lúc hết giờ', async () => {
    const attempt = await start(ONE);
    const { items } = await call(ONE, 'attempt_content', { p_attempt: attempt });
    await call(ONE, 'save_response', { p_attempt: attempt, p_item: items[1].id, p_answer: { option: 'B' }, p_revision: 0 });
    await db.exec(`alter table public.attempts disable trigger guard_attempt;
      update public.attempts set started_at = now() - interval '2 hours', expires_at = now() - interval '30 minutes' where id = '${attempt}';
      alter table public.attempts enable trigger guard_attempt;`);
    assert.equal((await call(ONE, 'save_response', { p_attempt: attempt, p_item: items[2].id, p_answer: { option: 'B' }, p_revision: 0 })).status, 'closed');
    const result = await call(ONE, 'attempt_result', { p_attempt: attempt });
    assert.deepEqual([result.status, Number(result.score), result.submitted_at], ['expired', 0.25, result.expires_at]);
  });

  test('sổ câu sai: luyện lại, làm đúng thì ra khỏi sổ', async () => {
    const before = (await call(ONE, 'my_learning')).mistakes[0];
    assert.ok(before.remaining > 0);
    const attempt = await call(ONE, 'start_mistake_practice', { p_subject: 'toan', p_client_id: randomUUID() });
    await answerAll(ONE, attempt, () => null);
    const { items } = await call(ONE, 'attempt_content', { p_attempt: attempt });
    const target = items.find((item) => item.type === 'short_answer');
    await call(ONE, 'save_response', { p_attempt: attempt, p_item: target.id, p_answer: rightAnswer.short_answer, p_revision: 0 });
    await call(ONE, 'submit_attempt', { p_attempt: attempt });
    assert.equal((await call(ONE, 'my_learning')).mistakes[0].remaining, before.remaining - 1);
  });

  test('sổ chung: tạo bộ luyện của ngân hàng chung, đúng lại thì đã khắc phục; chưa được xem đáp án thì không vào sổ', async () => {
    const book = (args = {}) => call(ONE, 'notebook', { p_subject: 'toan', ...args });
    const { topics, items } = await book();
    const topic = topics.find((item) => item.ready > 0);
    assert.ok(items.every((item) => ['wrong', 'partial', 'blank'].includes(item.state) && item.encounters.length > 0 && item.stem.length > 0));
    const args = { p_subject: 'toan', p_topic: topic.resource_id, p_count: 2, p_client_id: randomUUID() };
    const made = await call(ONE, 'start_notebook_practice', args);
    assert.deepEqual(await call(ONE, 'start_notebook_practice', { ...args, p_client_id: randomUUID() }), made);
    assert.equal(made.engine, 'standard');
    const keys = new Map((await rows('select id, answer_key from private.attempt_items where attempt_id = $1', [made.id])).map((item) => [item.id, item.answer_key]));
    const list = await answerAll(ONE, made.id, (item) => (item.type === 'single_choice' ? { option: keys.get(item.id).option } : rightAnswer[item.type]));
    assert.equal(list.length, Math.min(2, topic.ready));
    await call(ONE, 'submit_attempt', { p_attempt: made.id });
    const after_ = await book({ p_state: 'fixed' });
    assert.equal(after_.items.filter((item) => item.attempt_id === made.id).length, list.length);
    assert.equal(after_.topics.find((item) => item.resource_id === topic.resource_id).ready, topic.ready - list.length);
    await call(ONE, 'pin_question', { p_attempt: made.id, p_position: 1, p_on: true });
    assert.deepEqual(await call(ONE, 'pinned_positions', { p_attempt: made.id }), [1]);
    await denied(call(TWO, 'pin_question', { p_attempt: made.id, p_position: 1, p_on: true }), 404);

    await call(ADMIN, 'admin_update_exam', { p_exam: 'GIA-DE01', p_duration_seconds: 5400, p_max_attempts: null, p_answer_policy: 'manual' });
    const before_ = (await book({ p_state: 'all' })).items.flatMap((item) => item.encounters.map((entry) => entry.attempt_id));
    const hidden = await start(ONE);
    await answerAll(ONE, hidden, (item) => (item.type === 'single_choice' ? { option: 'A' } : null));
    await call(ONE, 'submit_attempt', { p_attempt: hidden });
    assert.ok(!(await book({ p_state: 'all' })).items.some((item) => item.encounters.some((entry) => entry.attempt_id === hidden)) && before_.length > 0);
    await call(ADMIN, 'admin_update_exam', { p_exam: 'GIA-DE01', p_duration_seconds: 5400, p_max_attempts: null, p_answer_policy: 'after_submit' });
  });

  test('chính sách "giáo viên mở" chỉ cho xem tổng điểm', async () => {
    await call(ADMIN, 'admin_update_exam', { p_exam: 'GIA-DE01', p_duration_seconds: 5400, p_max_attempts: null, p_answer_policy: 'manual' });
    const attempt = await start(ONE);
    await answerAll(ONE, attempt, (item) => rightAnswer[item.type]);
    await call(ONE, 'submit_attempt', { p_attempt: attempt });
    const closed = await call(ONE, 'attempt_result', { p_attempt: attempt });
    assert.ok(closed.score > 0 && !('is_correct' in closed.items[0]) && !('answer' in closed.items[0]));
    await call(ADMIN, 'admin_release_answers', { p_exam: 'GIA-DE01' });
    assert.ok('answer' in (await call(ONE, 'attempt_result', { p_attempt: attempt })).items[0]);
  });
});

describe('giáo viên', () => {
  test('chỉ xem lớp và môn được phân công', async () => {
    const [klass] = await call(ADMIN, 'admin_classes');
    await denied(call(TEACHER, 'class_report', { p_class: klass.id }), 403);
    await denied(call(ONE, 'teacher_classes'), 403);
    await call(ADMIN, 'admin_assign_teacher', { p_class: klass.id, p_teacher: TEACHER, p_subject: 'toan' });
    await call(ADMIN, 'admin_assign_teacher', { p_class: klass.id, p_teacher: OTHER_TEACHER, p_subject: 'vat-ly' });
    const report = await call(TEACHER, 'class_report', { p_class: klass.id });
    assert.ok(report.students[0].attempts.length > 3);
    assert.equal((await call(OTHER_TEACHER, 'class_report', { p_class: klass.id })).students[0].attempts.length, 0);
    const attempt = report.students[0].attempts[0].id;
    assert.ok('answer' in (await call(TEACHER, 'attempt_result', { p_attempt: attempt })).items[0]);
    await denied(call(OTHER_TEACHER, 'attempt_result', { p_attempt: attempt }), 404);
  });
});

describe('bộ chấm', () => {
  const grade = async (type, key, response, scoring) => {
    const [row] = await rows('select * from private.grade_answer($1, $2, $3, $4)', [type, JSON.stringify(key), JSON.stringify(response), JSON.stringify(scoring)]);
    return [row.is_correct, Number(row.points)];
  };
  test('đúng sai: điểm theo số ý đúng; ý trống không tính đúng', async () => {
    const key = { statements: { a: true, b: true, c: false, d: false } };
    const cases = [[{}, 0], [{ a: true }, 0.1], [{ a: true, c: false }, 0.25], [{ a: true, b: true, c: false, d: true }, 0.5], [{ a: true, b: true, c: false, d: false }, 1], [{ a: false, b: false, c: true, d: true }, 0]];
    for (const [statements, points] of cases) assert.equal((await grade('true_false_group', key, { statements }, { points_per_question: 1, true_false_scale: scale }))[1], points, JSON.stringify(statements));
    assert.equal((await grade('true_false_group', key, { statements: { a: true, b: true } }, { points_per_question: 1, true_false_scale: [0.25, 0.5, 0.75, 1] }))[1], 0.5);
  });
  test('trả lời ngắn: dấu phẩy, dấu âm, số 0, chữ', async () => {
    const right = [['4.41', '4,41'], ['4.41', ' 4.410 '], ['-25', '−25'], ['-5', '-5,0'], ['0', '0'], ['0.5', ',5'], ['Hà  Nội', 'hà nội']];
    const wrong = [['4.41', '4,4'], ['-25', '25'], ['0', ''], ['0', ' '], ['25', '25kg'], ['25', '5*5'], ['25', 'NaN'], ['1', 'Infinity'], ['0.5', '1/2'], ['5', '5 0']];
    for (const [key, text] of right) assert.deepEqual(await grade('short_answer', { accepted: [key] }, { text }, { points_per_question: 0.5 }), [true, 0.5], `${key} = ${text}`);
    for (const [key, text] of wrong) assert.deepEqual(await grade('short_answer', { accepted: [key] }, { text }, { points_per_question: 0.5 }), [false, 0], `${key} <> ${text}`);
  });
  test('trắc nghiệm', async () => {
    assert.deepEqual(await grade('single_choice', { option: 'B' }, { option: 'B' }, { points_per_question: 0.25 }), [true, 0.25]);
    assert.deepEqual(await grade('single_choice', { option: 'B' }, {}, { points_per_question: 0.25 }), [false, 0]);
  });
});
