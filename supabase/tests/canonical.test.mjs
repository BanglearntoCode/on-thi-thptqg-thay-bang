/** Nhập gói thật của từng môn vào database thử. Đặt CANONICAL_PACKAGES là thư mục chứa các gói đã giải nén; không đặt thì bỏ qua. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import { expectedCanonical, readCanonical } from '../../tools/import-canonical.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { compareRelease } from '../../tools/import-release.mjs';
import { createDatabase } from './database.mjs';

const ROOT = process.env.CANONICAL_PACKAGES;
const ADMIN = '00000000-0000-0000-0000-0000000000e1';
const STUDENT = '00000000-0000-0000-0000-0000000000e2';
const NEW = [['cong-nghe', 'Công nghệ'], ['tin-hoc', 'Tin học'], ['gdktpl', 'Giáo dục kinh tế và pháp luật']];
let db;
let rows;
const uploads = new Map();

const as = (role, sub, name, args) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub, role, aal: 'aal2' })]);
  await tx.exec(`set local role ${role}`);
  const list = keys.map((key, index) => `${key} => $${index + 1}`).join(', ');
  return (await tx.query(`select public.${name}(${list}) as value`, values)).rows[0].value;
});
const client = {
  rpc: (name, args) => as('service_role', null, name, args),
  hash: async (bucket, name) => uploads.get(name) ?? null,
  upload: async (bucket, name, data) => { uploads.set(name, createHash('sha256').update(data).digest('hex')); },
};
const run = (content, apply) => importPackage({ client, content, apply, log: () => {} });
const sum = (totals, key) => Object.values(totals).reduce((total, count) => total + (count[key] ?? 0), 0);

describe('gói chuẩn', { skip: !ROOT }, () => {
  before(async () => {
    ({ db, rows } = await createDatabase());
    await rows('insert into auth.users values ($1), ($2)', [ADMIN, STUDENT]);
    await rows("insert into public.user_roles (user_id, role) values ($1, 'admin')", [ADMIN]);
    // Khi website đã có đủ mười môn trong subjects.sql thì vòng này không thêm gì.
    for (const [index, [code, name]] of NEW.entries()) {
      await rows(`insert into public.subjects select (jsonb_populate_record(s, $1)).* from public.subjects s
        where s.code = 'lich-su' and not exists (select 1 from public.subjects x where x.code = $2)`, [JSON.stringify({ id: randomUUID(), code, name, position: 90 + index }), code]);
    }
  });

  for (const name of ROOT ? readdirSync(ROOT) : []) {
    test(name, async () => {
      const content = readCanonical(path.join(ROOT, name));
      const codes = Object.fromEntries(content.steps).exam.map((row) => row.code);
      const count = async (sql) => (await rows(sql, [codes]))[0].n;

      const dry = await run(content, false);
      assert.equal(sum(dry, 'error'), 0, JSON.stringify(dry));
      assert.equal(await count('select count(*)::int as n from public.exams where code = any ($1)'), 0, 'chạy thử không được ghi');
      const first = await run(content, true);
      assert.equal(sum(first, 'error'), 0, JSON.stringify(first));
      const report = await client.rpc('release_report', { p_release: content.release });
      assert.deepEqual(compareRelease(expectedCanonical(content), report).filter((row) => !row.same), []);
      const again = await run(content, true);
      assert.equal(sum(again, 'error') + sum(again, 'insert') + sum(again, 'update'), 0, JSON.stringify(again));

      assert.equal(await count("select count(*)::int as n from public.exams where code = any ($1) and status <> 'draft'"), 0, 'đề phải là nháp');

      // Quản trị lọc được câu AI soạn thay và câu lệch nguồn, đúng số trong gói.
      const bank = Object.fromEntries(content.steps).release_question;
      const listed = async (issue) => (await as('authenticated', ADMIN, 'admin_questions', { p_course: content.course, p_issue: issue })).total;
      for (const issue of ['generated_replacement', 'editor_note', 'answer_format']) assert.equal(await listed(issue), bank.filter((row) => row.issues.some((item) => item.issue === issue)).length, issue);
      assert.equal(await listed('answer_differs'), bank.filter((row) => !row.is_vetted).length);
      assert.equal(await listed('any'), 0, 'ghi chú của gói không phải cờ chặn');
      await assert.rejects(as('authenticated', STUDENT, 'start_attempt', { p_exam: codes[0], p_client_id: randomUUID() }));

      // Giả lập quyết định của chủ dự án để thử mở đề, chỉ trong database thử.
      await rows('update private.source_documents set rights_confirmed_at = now()');
      await rows('select private.batch_approve_standard($1, $2, $3, $4)', [`thu-${name}`, 'Thử', codes, []]);
      const { opened, kept } = (await rows('select private.batch_open_standard($1, $2, $3) as v', [`thu-${name}`, 'Thử', codes]))[0].v;
      console.log(`${name}: mở được ${opened.length}/${codes.length}`, JSON.stringify(Object.entries(kept).slice(0, 3)));

      // Làm đúng hết theo đáp án của gói, đề đầu tiên của mỗi học phần: máy phải chấm 10 điểm.
      const step = Object.fromEntries(content.steps);
      const keyOf = new Map(step.answer.map((row) => [row.question, Array.isArray(row.answer) ? row.answer[0] : row.answer]));
      const response = { single_choice: (key) => ({ option: key }), true_false_group: (key) => ({ statements: key }), short_answer: (key) => ({ text: String(key) }) };
      for (const { code: module } of step.module) {
        const exam = step.exam.find((row) => row.module === module);
        const order = exam.sections.flatMap((section) => section.items.map(([question]) => question));
        const attempt = await as('authenticated', ADMIN, 'start_attempt', { p_exam: exam.code, p_client_id: randomUUID(), p_preview: true });
        const paper = await as('authenticated', ADMIN, 'attempt_content', { p_attempt: attempt });
        assert.equal(paper.items.length, order.length);
        assert.doesNotMatch(JSON.stringify(paper), /explanation|"correct|provenance/, 'đề đang làm không được kèm đáp án');
        for (const [index, item] of paper.items.entries()) {
          await as('authenticated', ADMIN, 'save_response', { p_attempt: attempt, p_item: item.id, p_answer: response[item.type](keyOf.get(order[index])), p_revision: item.revision ?? 0 });
        }
        await as('authenticated', ADMIN, 'submit_attempt', { p_attempt: attempt });
        const result = await as('authenticated', ADMIN, 'attempt_result', { p_attempt: attempt });
        assert.equal(Number(result.score), 10, `${exam.code}: ${JSON.stringify(Object.fromEntries(Object.entries(result).filter(([, value]) => typeof value !== 'object')))}`);
      }
      await rows('select private.undo_batch($1)', [`thu-${name}`]);

      // Gói có một câu được sửa: chỉ câu đó đổi. Sau đó quay lại rồi nhập lại: số liệu khớp, không sinh đề trùng.
      const same = async (label) => assert.deepEqual(compareRelease(expectedCanonical(content), await client.rpc('release_report', { p_release: content.release })).filter((row) => !row.same), [], label);
      step.release_question[0].stem.push({ kind: 'text', text: 'Bản sửa thử.' });
      const fixed = await run(content, true);
      assert.deepEqual([sum(fixed, 'error'), sum(fixed, 'insert'), fixed.answer.insert], [0, 1, 1], 'câu sửa có phiên bản mới nên cần bản nháp đáp án mới, ngoài ra không thêm gì');
      assert.equal(fixed.release_question.update, 1, JSON.stringify(fixed));
      await client.rpc('restore_release', { p_release: content.release, p_apply: true });
      assert.equal(await count("select count(*)::int as n from public.exams where code = any ($1) and status = 'published'"), 0);
      const redo = await run(content, true);
      assert.equal(sum(redo, 'error'), 0, JSON.stringify(redo));
      await same('sau khi quay lại và nhập lại');
      assert.equal(await count('select count(*)::int as n from public.exams where code = any ($1)'), codes.length);
    });
  }
});
