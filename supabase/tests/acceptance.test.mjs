/** Nghiệm thu tích hợp: ma trận quyền quét mọi hàm công khai, và điểm so với cách tính độc lập trên cả hai kho bài. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { KEYS as MATH_KEYS, textExam } from '../../tests/fixtures/image-exam.mjs';
import { id, KEYS, kindOf, writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { keyOf, readingExam } from '../../tests/fixtures/reading-exam.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { importEnglish } from '../../tools/import-english.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [ADMIN, ONE, TWO, TEACHER] = ['d1', 'a1', 'a2', 'f1'].map(user);
const TEXT_ARRAYS = new Set(['p_questions', 'p_checked', 'p_resources']);
let db; let rows;

async function as(userId, { aal = userId === ADMIN ? 'aal2' : 'aal1', role = userId ? 'authenticated' : 'anon' }, sql, values) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal }) : '']);
    await tx.exec(`set local role ${role}`);
    return (await tx.query(sql, values)).rows[0].value;
  });
}
const call = (userId, name, args = {}, options = {}) => {
  const keys = Object.keys(args);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && !TEXT_ARRAYS.has(key) ? JSON.stringify(args[key]) : args[key]));
  return as(userId, options, `select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values);
};
const rpc = (name, args) => call(null, name, args, { role: 'service_role' });

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(`insert into auth.users select ('00000000-0000-0000-0000-0000000000' || s)::uuid from unnest(array['a1','a2','d1','f1']) s;
    insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin'), ('${TEACHER}', 'teacher');`);
  await importEnglish({ rpc, exams: [readingExam()], apply: true, log: () => {} });
  await importMath({ rpc, exams: [textExam('GIAT-03')], apply: true, log: () => {} });
  const { packageDir, reviewDir } = writePhysicsPackage();
  const uploads = new Map();
  await importPackage({ content: readPhysicsPackage(packageDir, reviewDir), apply: true, log: () => {}, client: { rpc, hash: async (bucket, name) => uploads.get(name) ?? null,
    upload: async (bucket, name, data) => { uploads.set(name, createHash('sha256').update(data).digest('hex')); } } });
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update public.courses set status = 'active' where engine = 'reading'");
  for (let position = 1; position <= 28; position += 1) {
    const { proposals } = await call(ADMIN, 'admin_question', { p_question: id(1, position) });
    await call(ADMIN, 'admin_finish_review', { p_question: id(1, position), p_proposal: proposals[0].id, p_checked: ['a', 'b', 'c', 'd'] });
  }
  await call(ADMIN, 'admin_confirm_exam_note', { p_exam: 'VL26-01', p_text: 'Cho biết: $R = 8{,}31$' });
  await call(ADMIN, 'admin_confirm_rights', { p_exam: 'VL26-01' });
  await call(ADMIN, 'admin_set_exam_status', { p_exam: 'VL26-01', p_status: 'published', p_confirm_settings: true });
  await call(ADMIN, 'admin_set_course_status', { p_course: 'vat-ly-2026', p_status: 'active' });
  for (const course of ['vat-ly-2026', 'toan-de-thi-2026', 'anh-luyen-de-2026']) await call(ADMIN, 'admin_grant_course', { p_course: course, p_student: ONE });
});

describe('ma trận quyền', () => {
  /** Gọi mọi hàm với tham số rỗng. Trả về các hàm KHÔNG bị từ chối vì quyền. */
  const reachable = async (userId, pattern, options = {}) => {
    const list = await rows(`select p.oid::regprocedure::text as sig, p.proname as name, array(select format('null::%s', t::regtype) from unnest(p.proargtypes) t) as args
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ $1 and p.prorettype <> 'trigger'::regtype order by 1`, [pattern]);
    assert.ok(list.length > 0, pattern);
    const open = [];
    for (const item of list) {
      try {
        await as(userId, options, `select to_jsonb(public.${item.name}(${item.args.join(', ')})) as value`, []);
        open.push(item.name);
      } catch (error) {
        if (!['42501', 'PT401', 'PT403'].includes(error.code)) open.push(item.name);
      }
    }
    return { open, total: list.length };
  };
  const STAFF = '^(admin_|thpt_admin_|release_report|restore_release)';

  test('khách chỉ gọi được danh mục khóa, trang chủ, bài thử, link thách đấu, ngày thi và lịch thi thử', async () => {
    assert.deepEqual((await reachable(null, '.')).open, ['challenge_name', 'challenge_report', 'challenge_start', 'challenge_submit', 'challenge_view', 'course_catalog', 'entry_step', 'exam_day', 'mock_next', 'mock_view', 'news_list', 'order_share', 'practice_topic_count', 'program_free', 'program_list', 'shop_catalog', 'shop_info', 'study_home', 'trial_content', 'trial_count', 'trial_home', 'trial_submit']);
  });
  test('học sinh, giáo viên và quản trị chưa xác thực hai lớp không gọi được hàm quản trị nào', async () => {
    for (const who of [ONE, TEACHER]) assert.deepEqual((await reachable(who, STAFF)).open, []);
    assert.deepEqual((await reachable(ADMIN, STAFF, { aal: 'aal1' })).open, []);
    assert.ok((await reachable(ADMIN, STAFF)).open.length > 40, 'quản trị đủ xác thực thì gọi được');
  });
  test('không ai gọi được công cụ nhập từ trình duyệt; học sinh không gọi được hàm của giáo viên', async () => {
    for (const who of [ONE, TEACHER, ADMIN]) assert.deepEqual((await reachable(who, '^(import_|thpt_import)')).open, []);
    assert.deepEqual((await reachable(ONE, '^class_report')).open, []);
  });
});

describe('điểm khớp cách tính độc lập', () => {
  // Quyết định 764/QĐ-BGDĐT: câu đúng sai 1, 2, 3, 4 ý được 0,1; 0,25; 0,5; 1. Điểm mỗi câu của từng môn viết thẳng ở đây, không đọc từ mã đang kiểm thử.
  const TRUE_FALSE = [0, 0.1, 0.25, 0.5, 1];
  const round = (value) => Math.round(value * 100) / 100;
  let state = 20261228;
  const random = (n) => { state = (state * 48271) % 2147483647; return state % n; };
  const letter = () => ['A', 'B', 'C', 'D', null][random(5)];

  test('Vật lý: 14 bài ngẫu nhiên, có bỏ trống, đúng sai một phần, dấu phẩy và dấu chấm', async () => {
    const marks = ['2,5', '2.5', '2,50', ' 2.5 ', '-2,5', '25', '2,51', null];
    for (let round_ = 0; round_ < 14; round_ += 1) {
      const attempt = await call(ONE, 'start_attempt', { p_exam: 'VL26-01', p_client_id: randomUUID() });
      const { items } = await call(ONE, 'attempt_content', { p_attempt: attempt });
      let expected = 0;
      for (const [index, item] of items.entries()) {
        const kind = kindOf(index + 1);
        let answer = null;
        if (kind === 'single') { const option = letter(); if (option) answer = { option }; if (option === KEYS.single) expected += 0.25; }
        if (kind === 'tf') {
          const statements = Object.fromEntries(Object.keys(KEYS.tf).map((key) => [key, [true, false, null][random(3)]]).filter(([, value]) => value !== null));
          if (Object.keys(statements).length > 0) answer = { statements };
          expected += TRUE_FALSE[Object.entries(statements).filter(([key, value]) => KEYS.tf[key] === value).length];
        }
        if (kind === 'short') { const text = marks[random(marks.length)]; if (text) answer = { text }; if (text && Number(text.trim().replace(',', '.')) === 2.5) expected += 0.25; }
        if (answer) await call(ONE, 'save_response', { p_attempt: attempt, p_item: item.id, p_answer: answer, p_revision: 0 });
      }
      await call(ONE, 'submit_attempt', { p_attempt: attempt });
      await call(ONE, 'submit_attempt', { p_attempt: attempt }); // nộp lặp
      const [saved] = await rows('select score::float8 as score, max_score::float8 as max from public.attempts where id = $1', [attempt]);
      assert.deepEqual(saved, { score: round(expected), max: 10 }, `bài ${round_ + 1}`);
    }
  });

  test('Toán: 14 bài ngẫu nhiên, trả lời ngắn có số âm', async () => {
    const shorts = [['-4.41', '-4,41', '4,41', '-4,4', null], ['12', '12,0', '1.2', '-12', null]];
    for (let round_ = 0; round_ < 14; round_ += 1) {
      const attempt = await call(ONE, 'thpt_start_exam', { p_exam_id: 'GIAT-03', p_client_id: randomUUID() });
      let expected = 0;
      for (let number = 1; number <= 6; number += 1) {
        let choice; let points = 0;
        if (number <= 3) { choice = letter(); points = choice === MATH_KEYS[number - 1] ? 0.25 : 0; }
        else if (number === 4) { const marks = Array.from({ length: 4 }, () => 'TF-'[random(3)]); choice = marks.join(''); points = TRUE_FALSE[marks.filter((mark, index) => mark === MATH_KEYS[3][index]).length]; }
        else { choice = shorts[number - 5][random(5)]; points = choice && Number(choice.replace(',', '.')) === Number(MATH_KEYS[number - 1]) ? 0.5 : 0; }
        if (choice && choice !== '----') await call(ONE, 'thpt_save_answer', { p_attempt_id: attempt.id, p_question_id: `GIAT-03-Q0${number}`, p_choice: choice });
        expected += points;
      }
      const result = await call(ONE, 'thpt_submit', { p_attempt_id: attempt.id });
      assert.equal(Number(result.score), round(expected), `bài ${round_ + 1}`);
    }
  });

  test('Tiếng Anh: 14 bài ngẫu nhiên; nộp lại và xem lại không đổi điểm, không tạo lượt', async () => {
    for (let round_ = 0; round_ < 14; round_ += 1) {
      const attempt = await call(ONE, 'thpt_start_exam', { p_exam_id: 'GIA26-01', p_client_id: randomUUID() });
      let correct = 0;
      for (let number = 1; number <= 8; number += 1) {
        const choice = letter();
        if (choice) await call(ONE, 'thpt_save_answer', { p_attempt_id: attempt.id, p_question_id: `GIA26-01-Q0${number}`, p_choice: choice });
        if (choice === keyOf(number)) correct += 1;
      }
      const before_ = JSON.stringify(await call(ONE, 'thpt_get_attempt', { p_attempt_id: attempt.id }));
      assert.doesNotMatch(before_, /"correct"|"explanation"|"stem_vi"|"translation"/, 'lộ đáp án trước khi nộp');
      const result = await call(ONE, 'thpt_submit', { p_attempt_id: attempt.id });
      assert.equal(result.correct_count, correct);
      assert.equal(Number(result.score), round((correct * 10) / 8));
      assert.equal((await call(ONE, 'thpt_submit', { p_attempt_id: attempt.id })).score, result.score);
    }
    assert.equal((await rows("select count(*)::int as n from private.thpt_attempts where exam_id = 'GIA26-01'"))[0].n, 14);
  });

  test('bài của người khác: không đọc, không lưu, không nộp được ở cả hai kho', async () => {
    const [reading] = await rows('select id from private.thpt_attempts limit 1');
    const [standard] = await rows('select id from public.attempts limit 1');
    for (const [name, args] of [['thpt_get_attempt', { p_attempt_id: reading.id }], ['thpt_submit', { p_attempt_id: reading.id }], ['attempt_result', { p_attempt: standard.id }], ['attempt_content', { p_attempt: standard.id }], ['submit_attempt', { p_attempt: standard.id }]]) {
      for (const who of [TWO, TEACHER]) await assert.rejects(call(who, name, args), (error) => ['42501', 'PT403', 'PT404', 'P0002'].includes(error.code), name);
    }
  });

  test('chuyển mã tài nguyên chạy lần hai không đổi gì', async () => {
    const snapshot = async () => rows('select id, resource_id from public.attempts union all select id, resource_id from private.thpt_attempts order by id');
    const first = await snapshot();
    await rows('update private.thpt_attempts a set resource_id = private.thpt_attempt_resource(a)');
    await rows('alter table public.attempts disable trigger user');
    await rows('update public.attempts a set resource_id = private.attempt_resource(a)');
    await rows('alter table public.attempts enable trigger user');
    assert.deepEqual(await snapshot(), first);
  });
});
