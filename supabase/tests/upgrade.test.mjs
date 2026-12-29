/** Cập nhật từ bản đang dùng và cài mới trên hai database tách biệt: cùng cấu trúc, bài đã làm và điểm không đổi. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { textExam } from '../../tests/fixtures/image-exam.mjs';
import { readingExam } from '../../tests/fixtures/reading-exam.mjs';
import { importEnglish } from '../../tools/import-english.mjs';
import { importMath } from '../../tools/import-math.mjs';
import { createDatabase } from './database.mjs';

/** Bản được nghiệm thu ở lần A. */
const BASE = '20261228170000';
const [ADMIN, STUDENT] = ['d1', 'a1'].map((suffix) => `00000000-0000-0000-0000-0000000000${suffix}`);
const TABLES = ['private.thpt_attempts', 'private.thpt_questions', 'private.thpt_answers', 'private.thpt_exams', 'public.access_rules'];
const SCHEMAS = "('public', 'private', 'app')";
let old; let fresh; let saved; let attempts;

const call = (userId, name, args = {}) => old.db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [userId ? JSON.stringify({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1' }) : '']);
  await tx.exec(`set local role ${userId ? 'authenticated' : 'service_role'}`);
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as value`,
    keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].value;
});
const start = (exam) => call(STUDENT, 'thpt_start_exam', { p_exam_id: exam, p_client_id: randomUUID() });
/** Nộp lại trả về kết quả cũ. */
const result = (attempt) => call(STUDENT, 'thpt_submit', { p_attempt_id: attempt });

/** Dữ liệu của các cột có từ trước khi cập nhật. */
const snapshot = async (columns) => {
  const seen = {};
  for (const table of TABLES) seen[table] = await old.rows(`select md5(string_agg(x::text, '|' order by x::text)) as hash, count(*)::int as n from (select ${columns[table]} from ${table}) x`);
  return seen;
};
const structure = async ({ rows }) => ({
  columns: await rows(`select table_schema, table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema in ${SCHEMAS} order by 1, 2, 3`),
  functions: await rows(`select p.oid::regprocedure::text as name, md5(pg_get_functiondef(p.oid)) as body, p.proacl::text as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ${SCHEMAS} and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') order by 1`),
  indexes: await rows(`select schemaname, tablename, indexdef from pg_indexes where schemaname in ${SCHEMAS} order by 1, 2, 3`),
  policies: await rows('select schemaname, tablename, policyname, cmd, roles::text, qual, with_check from pg_policies order by 1, 2, 3'),
  constraints: await rows("select conrelid::regclass::text as name, pg_get_constraintdef(oid) as rule from pg_constraint where connamespace in ('public'::regnamespace, 'private'::regnamespace) order by 1, 2"),
});

before(async () => {
  [old, fresh] = await Promise.all([createDatabase({ until: BASE }), createDatabase()]);
  await old.db.exec(`insert into auth.users (id) values ('${ADMIN}'), ('${STUDENT}'); insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin');`);
  const rpc = (name, args) => call(null, name, args);
  await importEnglish({ rpc, exams: [readingExam()], apply: true, log: () => {} });
  await importMath({ rpc, exams: [textExam('GIAT-03')], apply: true, log: () => {} });
  await old.rows("update private.thpt_answers set review_status = 'ok'");
  await old.rows("update public.courses set status = 'active' where engine = 'reading'");
  for (const course of ['toan-de-thi-2026', 'anh-luyen-de-2026']) await call(ADMIN, 'admin_grant_course', { p_course: course, p_student: STUDENT });
  attempts = [];
  for (const { id: exam } of await old.rows('select id from private.thpt_exams order by id')) {
    const { id: attempt } = await start(exam);
    await result(attempt);
    attempts.push(attempt);
  }
  const columns = {};
  for (const table of TABLES) {
    const [{ list }] = await old.rows("select string_agg(quote_ident(column_name), ', ' order by column_name) as list from information_schema.columns where table_schema || '.' || table_name = $1", [table]);
    columns[table] = list;
  }
  const seen = await snapshot(columns);
  const results = [];
  for (const attempt of attempts) results.push(await result(attempt));
  await old.upgrade();
  saved = { seen, columns, results };
});

describe('cập nhật từ bản đang dùng', () => {
  test('cấu trúc sau cập nhật giống hệt bản cài mới', async () => {
    const [upgraded, installed] = await Promise.all([structure(old), structure(fresh)]);
    for (const part of Object.keys(installed)) assert.deepEqual(upgraded[part], installed[part], part);
  });

  test('bài đã làm, câu hỏi, đáp án, đề và quyền học không đổi', async () => {
    assert.equal(attempts.length, 2);
    assert.deepEqual(await snapshot(saved.columns), saved.seen);
    for (const [index, attempt] of attempts.entries()) assert.deepEqual((await result(attempt)).score, saved.results[index].score);
  });

  test('học sinh cũ làm tiếp được, lượt cũ vẫn được tính', async () => {
    assert.ok((await start('GIAT-03')).id);
    const [{ n }] = await old.rows("select count(*)::int as n from private.thpt_attempts where user_id = $1 and exam_id = 'GIAT-03'", [STUDENT]);
    assert.equal(n, 2);
  });
});

test('các tệp hoàn tác ở docs/upgrade/hoan-tac chạy ngược thứ tự thì trả cấu trúc về đúng bản trước', async () => {
  const folder = new URL('../../docs/upgrade/hoan-tac/', import.meta.url);
  const files = readdirSync(folder).filter((file) => file.endsWith('.sql')).sort().reverse();
  const [current, before] = await Promise.all([createDatabase(), createDatabase({ until: '20261229130000' })]);
  for (const file of files) await current.db.exec(readFileSync(new URL(file, folder), 'utf8'));
  const [undone, wanted] = await Promise.all([structure(current), structure(before)]);
  for (const part of Object.keys(wanted)) assert.deepEqual(undone[part], wanted[part], part);
});
