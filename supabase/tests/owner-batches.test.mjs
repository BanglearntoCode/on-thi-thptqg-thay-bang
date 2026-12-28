/** Duyệt cả loạt theo quyết định của chủ dự án: chỉ câu có đáp án, đề còn lỗi giữ nguyên, có dấu vết, hoàn tác được. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { imageExam, imageTopic } from '../../tests/fixtures/image-exam.mjs';
import { writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { writeReleasePackage } from '../../tests/fixtures/release-package.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { readRelease } from '../../tools/import-release.mjs';
import { createDatabase } from './database.mjs';

const ADMIN = '00000000-0000-0000-0000-0000000000d1';
const NOTE = 'Chủ dự án yêu cầu mở, không giải lại';
let db; let rows; let exams;
const uploads = new Map();

const rpc = (name, args) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
  await tx.exec('set local role service_role');
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`, values)).rows[0].value;
});
const client = { rpc, hash: async (bucket, name) => uploads.get(name) ?? null, upload: async (bucket, name, data) => { uploads.set(name, createHash('sha256').update(data).digest('hex')); } };
const one = async (sql, params) => Object.values((await rows(sql, params))[0])[0];
const answers = (exam) => rows('select k.review_status, k.reviewed_by, k.correct from private.thpt_answers k join private.thpt_questions q on q.id = k.question_id where q.exam_id = $1', [exam]);
const openReading = (list) => one('select private.batch_open_reading($1, $2, $3)', ['dot-toan', NOTE, list]);
const approve = (cleared = []) => one('select private.batch_approve_standard($1, $2, $3, $4)', ['dot-ly', NOTE, exams, cleared]);
const openStandard = () => one('select private.batch_open_standard($1, $2, $3)', ['dot-ly', NOTE, exams]);

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(`insert into auth.users values ('${ADMIN}'); insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin');`);
  await importMath({ rpc, apply: true, log: () => {}, exams: [imageTopic(), imageExam('GIAT-01', { proposed: [1, 2, 3, 4, 5, 6] })] });
  await importPackage({ client, content: readRelease(writeReleasePackage(writePhysicsPackage())), apply: true, log: () => {} });
  exams = (await rows("select code from public.exams where mode = 'fixed' and status = 'draft' order by code")).map((row) => row.code);
});

describe('bộ đề Toán', () => {
  test('chỉ duyệt câu có đáp án, không ghi tên người duyệt, chạy lại không đổi thêm', async () => {
    const first = await openReading(['GIAT-01', 'GIAT-CD01']);
    const list = [...await answers('GIAT-01'), ...await answers('GIAT-CD01')];
    assert.ok(first.approved > 0);
    assert.ok(list.every((row) => (row.review_status === 'ok') === (row.correct !== null)));
    assert.ok(list.every((row) => row.reviewed_by === null));
    assert.equal((await openReading(['GIAT-01', 'GIAT-CD01'])).approved, 0);
  });
  test('đề nháp còn lỗi thì giữ nháp và nêu lý do', async () => {
    await rows("update private.thpt_exams set status = 'draft', question_count = question_count + 1 where id = 'GIAT-01'");
    const result = await openReading(['GIAT-01']);
    assert.deepEqual(result.opened, []);
    assert.ok(result.kept['GIAT-01']);
  });
  test('hoàn tác trả lại trạng thái chờ duyệt; mã đợt đã hoàn tác không dùng lại', async () => {
    await one('select private.undo_batch($1)', ['dot-toan']);
    assert.ok((await answers('GIAT-01')).every((row) => row.review_status === 'can_duyet'));
    await assert.rejects(openReading([]), /đã hoàn tác/);
  });
});

describe('ngân hàng chung', () => {
  test('câu còn cờ bị bỏ qua khi không có tên trong danh sách; đề chưa xác nhận quyền không mở được', async () => {
    const result = await approve();
    const flagged = (await rows(`select distinct q.external_id as id from private.questions q join private.exam_items i on i.question_id = q.id join public.exams e on e.id = i.exam_id
      where e.code = any ($1) and exists (select 1 from private.review_issues r where r.question_id = q.id and r.resolved_at is null)`, [exams])).map((row) => row.id);
    assert.ok(result.approved > 0);
    assert.ok(flagged.length > 0 && flagged.every((code) => result.skipped.includes(code)));
    assert.deepEqual((await openStandard()).opened, []);
  });
  test('xử lý xong cờ và quyền thì mở được, đáp án khớp bản nháp, hoàn tác đóng lại đề', async () => {
    await approve((await approve()).skipped);
    await rows('update private.source_documents set rights_confirmed_at = now()');
    const result = await openStandard();
    assert.ok(result.opened.length > 0, JSON.stringify(result.kept));
    assert.equal(await one("select count(*)::int from private.answer_keys k join private.answer_proposals p on p.question_version_id = k.question_version_id and p.status = 'approved' where k.answer <> p.answer"), 0);
    await one('select private.undo_batch($1)', ['dot-ly']);
    assert.equal(await one("select count(*)::int from public.exams where code = any ($1) and status = 'published'", [exams]), 0);
    assert.ok(await one('select count(*)::int from private.review_issues where resolved_at is null') > 0);
  });
  test('trình duyệt không gọi được hàm, không đọc được bảng của đợt duyệt', async () => {
    for (const sql of ["select private.undo_batch('dot-ly')", 'select * from private.approval_batches']) {
      await assert.rejects(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query(sql); }), /permission denied/);
    }
  });
});
