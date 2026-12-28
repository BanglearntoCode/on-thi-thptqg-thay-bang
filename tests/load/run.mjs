/**
 * Đo tải trên Supabase chạy ở máy này, với dữ liệu giả từ fixture.sql. Từ chối mọi địa chỉ khác.
 *   node tests/load/run.mjs [--students 30] [--rounds 10] [--out ket-qua.json]
 * Nạp fixture.sql vào database mới tạo trước. Hệ thống thật tắt JIT, nên trên máy cũng tắt: alter database postgres set jit = off.
 * Cần SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_JWT_SECRET (lấy bằng `supabase status`).
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { parseArgs } from 'node:util';

const { values: options } = parseArgs({ options: { students: { type: 'string', default: '30' }, rounds: { type: 'string', default: '10' }, out: { type: 'string' } } });
const { SUPABASE_URL: base = '', SUPABASE_PUBLISHABLE_KEY: apikey, SUPABASE_JWT_SECRET: secret } = process.env;
if (!URL.canParse(base) || !['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Chỉ đo trên Supabase chạy ở máy này');
if (!apikey || !secret) throw new Error('Thiếu SUPABASE_PUBLISHABLE_KEY hoặc SUPABASE_JWT_SECRET');
const students = Math.min(Number(options.students), 100);
const rounds = Math.min(Number(options.rounds), 50);
const deadline = Date.now() + 5 * 60_000; // không bao giờ chạy quá 5 phút

/** Cùng công thức với pg_temp.uid trong fixture.sql. */
const uid = (key) => createHash('md5').update(`do-tai:${key}`).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function tokenOf(key) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: uid(key), role: 'authenticated', aud: 'authenticated', aal: 'aal2', iat: now, exp: now + 3600 })}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

const samples = new Map();
async function call(user, name, args = {}, label = name) {
  if (Date.now() > deadline) throw new Error('Quá 5 phút, dừng đo');
  if (!samples.has(label)) samples.set(label, { times: [], bytes: 0, errors: new Map() });
  const sample = samples.get(label);
  const started = performance.now();
  const response = await fetch(`${base}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args), headers: { apikey, Authorization: `Bearer ${user}`, 'Content-Type': 'application/json' } });
  const text = await response.text();
  sample.times.push(performance.now() - started);
  sample.bytes += Buffer.byteLength(text);
  if (!response.ok) {
    const message = `${response.status} ${text.slice(0, 160)}`;
    sample.errors.set(message, (sample.errors.get(message) ?? 0) + 1);
    return null;
  }
  return text ? JSON.parse(text) : null;
}
const at = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * share) - 1)];
function report() {
  const rows = [...samples].map(([name, { times, bytes, errors }]) => {
    const sorted = times.toSorted((a, b) => a - b);
    return { name, calls: times.length, p50: Math.round(at(sorted, 0.5)), p95: Math.round(at(sorted, 0.95)), kb: Number((bytes / times.length / 1024).toFixed(1)), errors: Object.fromEntries(errors) };
  });
  samples.clear();
  return rows;
}

// 1. Từng trang, một người, lần đầu bỏ đi để bộ nhớ đệm đã ấm.
const [busy, normal, teacher, admin] = ['hs1', 'hs2', 'gv1', 'qt1'].map(tokenOf);
const reading = ['toan', 'anh'];
const pages = [
  [normal, 'course_catalog', { p_subject: null }], [normal, 'study_home', { p_subject: null }], [busy, 'study_home', { p_subject: null }, 'study_home (làm nhiều)'],
  [normal, 'my_learning'], [busy, 'my_learning', {}, 'my_learning (làm nhiều)'], [normal, 'my_tasks'],
  ...reading.map((p_subject) => [normal, 'thpt_exam_list', { p_subject }, `thpt_exam_list ${p_subject}`]),
  [normal, 'thpt_topic_list', { p_subject: 'toan' }], [normal, 'thpt_topic', { p_topic_id: 'TOAN-CD01' }], [normal, 'thpt_skill_list', { p_subject: 'anh' }],
  [normal, 'study_access', { p_resources: Array.from({ length: 49 }, (_, i) => `reading:exam:DOTAI-T${String(i + 1).padStart(2, '0')}`) }, 'study_access 49 đề'],
  [normal, 'course_outline', { p_course: 'do-tai-vat-ly' }], [normal, 'practice_options', { p_course: 'do-tai-vat-ly' }], [normal, 'exam_intro', { p_exam: 'DOTAI-1-01' }],
  [normal, 'study_stats', { p_subject: 'toan' }], [busy, 'study_stats', { p_subject: 'toan' }, 'study_stats (làm nhiều)'], [busy, 'study_history', { p_subject: null, p_offset: 0 }, 'study_history (làm nhiều)'],
  [busy, 'notebook', { p_subject: 'toan' }, 'notebook (làm nhiều)'],
  [teacher, 'teacher_classes'], [teacher, 'class_board', { p_class: uid('lop1'), p_subject: 'toan' }], [teacher, 'class_stats', { p_class: uid('lop1'), p_subject: 'toan' }],
  [admin, 'admin_overview'], [admin, 'admin_library', { p_subject: 'toan', p_kind: 'exam', p_state: 'released' }], [admin, 'admin_library', { p_subject: 'vat-ly', p_kind: 'exam', p_state: 'released' }, 'admin_library vat-ly'],
  [admin, 'admin_questions', { p_search: 'DOTAI' }], [admin, 'thpt_admin_key_progress', { p_subject: 'toan' }], [admin, 'admin_people', { p_search: '', p_offset: 0 }], [admin, 'admin_attempts', { p_search: '', p_only: 'all', p_offset: 0 }], [admin, 'admin_classes'],
];
for (const page of pages) await call(...page);
samples.clear();
for (let round = 0; round < rounds; round += 1) for (const page of pages) await call(...page);
const single = report();

// 2. Cả lớp vào phòng thi cùng lúc: mở đề, trả lời từng câu, nộp. Nửa làm bộ thpt_*, nửa làm ngân hàng chung.
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
async function sit(index) {
  const user = tokenOf(`hs${100 + index}`);
  await pause(Math.random() * 2000);
  if (index % 2) {
    const opened = await call(user, 'thpt_start_exam', { p_exam_id: 'DOTAI-T01', p_client_id: randomUUID() });
    if (!opened) return;
    const attempt = await call(user, 'thpt_get_attempt', { p_attempt_id: opened.id });
    for (const section of attempt?.sections ?? []) {
      const choice = { true_false: 'TFTF', short_answer: '12' }[section.type] ?? 'B';
      for (const question of section.questions) {
        await pause(Math.random() * 200);
        await call(user, 'thpt_save_answer', { p_attempt_id: attempt.id, p_question_id: question.id, p_choice: choice, p_flagged: false });
      }
    }
    await call(user, 'thpt_submit', { p_attempt_id: opened.id });
  } else {
    const opened = await call(user, 'start_attempt', { p_exam: 'DOTAI-1-01', p_client_id: randomUUID() });
    if (!opened) return;
    const id = opened.id ?? opened;
    const attempt = await call(user, 'attempt_content', { p_attempt: id });
    const answers = { single_choice: { option: 'B' }, true_false_group: { statements: { a: true, b: true, c: true, d: true } }, short_answer: { text: '2.5' } };
    for (const item of attempt?.items ?? []) {
      await pause(Math.random() * 200);
      await call(user, 'save_response', { p_attempt: id, p_item: item.id, p_answer: answers[item.type], p_revision: item.revision ?? 0 });
    }
    await call(user, 'submit_attempt', { p_attempt: id });
    await call(user, 'attempt_result', { p_attempt: id });
  }
}
const from = Date.now();
await Promise.all(Array.from({ length: students }, (_, index) => sit(index)));
const seconds = (Date.now() - from) / 1000;
const crowd = report();

const result = { at: new Date().toISOString(), machine: `${cpus().length} nhân, ${Math.round(totalmem() / 2 ** 30)} GB`, students, rounds, seconds: Math.round(seconds), requestsPerSecond: Math.round(crowd.reduce((sum, row) => sum + row.calls, 0) / seconds), single, crowd };
for (const [title, rows] of [['Từng trang, một người', single], [`${students} người thi cùng lúc, ${result.seconds} giây, ${result.requestsPerSecond} yêu cầu mỗi giây`, crowd]]) {
  console.log(`\n${title}`);
  console.table(rows.map(({ errors, ...row }) => ({ ...row, errors: Object.values(errors).reduce((sum, n) => sum + n, 0) })));
  for (const row of rows) for (const [message, n] of Object.entries(row.errors)) console.log(`  LỖI ${row.name} x${n}: ${message}`);
}
if (options.out) writeFileSync(options.out, JSON.stringify(result, null, 1));
