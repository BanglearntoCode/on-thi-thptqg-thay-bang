/** Chuyên đề tạm "Chưa phân chuyên đề": học sinh không thấy ở mục luyện, thống kê, sổ câu sai; không lẫn môn. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import { writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { createDatabase } from './database.mjs';

const COURSE = 'vat-ly-2026';
const EXAM = 'VL26-01';
const HIDDEN = /chua-phan-loai|Chưa phân chuyên đề/;
let rows; let rpc;

before(async () => {
  const { db } = await createDatabase();
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  // Hai môn dùng chung một mã chuyên đề tạm, như gói bảy môn.
  await rows("insert into public.topics (subject_id, code, title, position) select id, 'chua-phan-loai', 'Chưa phân chuyên đề', 1 from public.subjects where code in ('hoa-hoc', 'vat-ly')");
  const [{ id: topic }] = await rows("select t.id from public.topics t join public.subjects s on s.id = t.subject_id where t.code = 'chua-phan-loai' and s.code = 'vat-ly'");
  await rows('update private.question_topics set topic_id = $1 where is_primary', [topic]);
  await rows('delete from public.course_topics');
  await rows('insert into public.course_topics (course_id, topic_id, subject_id) select id, $2, subject_id from public.courses where code = $1', [COURSE, topic]);
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows('update private.exam_notes set confirmed_at = now()');
  await rows("select private.batch_approve_standard('thu', 'Thử', $1, '{}')", [[EXAM]]);
  const [{ v }] = await rows("select private.batch_open_standard('thu', 'Thử', $1) as v", [[EXAM]]);
  assert.deepEqual(v.opened, [EXAM], JSON.stringify(v.kept));
  await rows("update public.courses set status = 'active' where code = $1", [COURSE]);
  await rows('insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code = $2', [STUDENT, COURSE]);
});

test('khóa chỉ có chuyên đề tạm thì không có mục luyện theo chuyên đề', async () => {
  assert.equal((await rpc(STUDENT, 'course_outline', { p_course: COURSE })).has_practice, false);
  assert.deepEqual((await rpc(STUDENT, 'practice_options', { p_course: COURSE })).topics, []);
  assert.equal((await rows("select count(*)::int as n from public.subjects s cross join lateral private.topic_catalog(s.id) t where t.title ~ 'Chưa phân'"))[0].n, 0);
});

test('có thêm chuyên đề thật thì chỉ chuyên đề thật hiện ra', async () => {
  await rows("insert into public.topics (subject_id, code, title, position) select id, 'ly-that', 'Chuyên đề thật', 2 from public.subjects where code = 'vat-ly'");
  await rows("insert into public.course_topics (course_id, topic_id, subject_id) select c.id, t.id, c.subject_id from public.courses c, public.topics t where c.code = $1 and t.code = 'ly-that'", [COURSE]);
  assert.equal((await rpc(STUDENT, 'course_outline', { p_course: COURSE })).has_practice, true);
  assert.deepEqual((await rpc(STUDENT, 'practice_options', { p_course: COURSE })).topics.map((row) => row.code), ['ly-that']);
});

test('câu sai vào mục chưa xếp chuyên đề của đúng môn, luyện lại được, không hiện tên chuyên đề tạm', async () => {
  const attempt = await rpc(STUDENT, 'start_attempt', { p_exam: EXAM, p_client_id: randomUUID() });
  const paper = await rpc(STUDENT, 'attempt_content', { p_attempt: attempt });
  const picks = paper.items.filter((item) => item.type === 'single_choice');
  for (const item of picks) await rpc(STUDENT, 'save_response', { p_attempt: attempt, p_item: item.id, p_answer: { option: 'A' }, p_revision: 0 });
  await rpc(STUDENT, 'submit_attempt', { p_attempt: attempt });
  const args = { p_subject: 'vat-ly' };
  const seen = { stats: await rpc(STUDENT, 'study_stats', args), notebook: await rpc(STUDENT, 'notebook', args), skills: await rpc(STUDENT, 'my_skills', args), learning: await rpc(STUDENT, 'my_learning') };
  assert.equal(seen.stats.answers.answered, picks.length);
  for (const [name, value] of Object.entries(seen)) assert.doesNotMatch(JSON.stringify(value), HIDDEN, name);
  assert.deepEqual(seen.notebook.topics.map((row) => row.resource_id), ['standard:topic:vat-ly-khac']);
  const started = await rpc(STUDENT, 'start_notebook_practice', { ...args, p_topic: 'standard:topic:vat-ly-khac', p_count: 5, p_client_id: randomUUID() });
  assert.ok(started);
  // Quản trị vẫn thấy chuyên đề tạm để phân loại.
  assert.match(JSON.stringify(await rpc(ADMIN, 'admin_questions', { p_topic: 'chua-phan-loai' })), /VL26/);
});
