/** Bài kiểm tra đầu vào: nhập câu, làm bài, lưu kết quả, lựa chọn môn. Đặt CAU_DAU_VAO=<tệp thật> để kiểm cả 96 câu thật; bỏ trống thì dùng câu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { entrySource, rightAnswers } from '../../tests/fixtures/entry-sets.mjs';
import { textExam } from '../../tests/fixtures/image-exam.mjs';
import { writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { createReadingBackend } from '../../tests/ui/reading-backend.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { BATCH, buildEntrySets, NOTE } from '../../tools/import-entry.mjs';

const OTHER = '00000000-0000-0000-0000-0000000000a2';
const source = process.env.CAU_DAU_VAO ? JSON.parse(readFileSync(process.env.CAU_DAU_VAO, 'utf8')) : entrySource();
const sets = buildEntrySets(source);
const total = sets.length * 12;
let db; let rows; let rpc;
const guest = (name, args = {}) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', '', true)");
  await tx.exec('set local role anon');
  const keys = Object.keys(args);
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && key !== 'p_subjects' ? JSON.stringify(args[key]) : args[key])))).rows[0].v;
});
const denied = (promise, code, message) => assert.rejects(promise, (error) => (error.code === `PT${code}` || error.code === String(code)) && (!message || message.test(error.message)));
const load = async (apply) => (await rows('select private.import_entry_sets($1, $2, $3, $4) as v', [BATCH, NOTE, JSON.stringify(sets), apply]))[0].v;
const choose = (subjects, more = {}, who = STUDENT) => rows('select 1').then(() => rpc(who, 'save_study_choice', { p_subjects: `{${subjects.join(',')}}`, ...more }));
const chemistry = source.find((set) => set.mon === 'hoa-hoc');

before(async () => {
  const reading = await createReadingBackend([], { mathExams: [textExam('GIAT-03')] });
  db = reading.db;
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("update public.courses set status = 'active' where engine = 'reading'");
  await rows("insert into private.trial_sets (subject_id, engine, questions) select id, 'reading', '{GIAT-03-Q01,GIAT-03-Q02,GIAT-03-Q05}' from public.subjects where code = 'toan'");
  await rows('insert into auth.users values ($1)', [OTHER]);
});

describe('nhập câu đầu vào', () => {
  test('chạy thử không ghi; nhập hai lần không tạo câu trùng; mọi bộ đều mở', async () => {
    assert.equal((await load(false)).added, total);
    assert.equal((await rows('select count(*)::int as n from private.entry_questions'))[0].n, 0);
    const first = await load(true);
    assert.deepEqual([first.added, first.sets_added], [total, sets.length]);
    const again = await load(true);
    assert.deepEqual([again.added, again.same, again.differ, again.sets_added, again.topics_added], [0, total, [], 0, 0]);
    assert.equal((await rows('select count(*)::int as n from private.entry_questions'))[0].n, total);
    assert.deepEqual(await rows('select s.code, p.* from private.trial_sets t join public.subjects s on s.id = t.subject_id cross join lateral private.trial_problems(t.subject_id, t.engine, t.questions) p'), []);
    const home = Object.fromEntries((await guest('trial_home')).map((item) => [item.subject, item]));
    assert.equal(home['hoa-hoc'].trial.questions, 12);
    assert.deepEqual(home['cong-nghe'].tracks.map((item) => [item.code, item.trial.questions]), [['cong-nghiep', 12], ['nong-nghiep', 12]]);
  });

  test('làm bằng đúng đáp án thì đúng cả 12 câu; không đọc được đáp án trước khi nộp; chữ có thẻ giữ nguyên', async () => {
    for (const set of source) {
      const args = { p_subject: set.mon, p_track: set.dinh_huong };
      const paper = await guest('trial_content', args);
      assert.equal(paper.items.length, 12, set.bo);
      assert.doesNotMatch(JSON.stringify(paper), /"(answer|solution|is_correct|points|difficulty)":/, set.bo);
      assert.deepEqual(paper.items.map((item) => item.stem[0].text), set.cau.map((item) => item.de));
      const result = await guest('trial_submit', { ...args, p_answers: rightAnswers(set) });
      assert.equal(result.correct, 12, set.bo);
      assert.ok(result.items.every((item) => item.solution && item.difficulty && item.topic));
    }
  });

  test('câu đầu vào không vào kho luyện và không tính là câu của môn', async () => {
    const [{ id: course }] = await rows("insert into public.courses (subject_id, academic_year_id, code, title, kind, status) select s.id, (select id from public.academic_years limit 1), 'hoa-thu', 'Hóa thử', 'exam', 'active' from public.subjects s where s.code = 'hoa-hoc' limit 1 returning id");
    await rows("insert into public.course_topics (course_id, topic_id, subject_id) select $1, t.id, t.subject_id from public.topics t join public.subjects s on s.id = t.subject_id where s.code = 'hoa-hoc'", [course]);
    assert.equal((await rows('select count(*)::int as n from private.practice_pool($1, false)', [course]))[0].n, 0);
    assert.equal((await rows('select count(*)::int as n from private.practice_pool($1, true)', [course]))[0].n, 0);
    const [{ id: subject }] = await rows("select id from public.subjects where code = 'hoa-hoc'");
    assert.equal((await rows("select count(*)::int as n from private.library_questions($1) where state = 'published'", [subject]))[0].n, 0);
  });

  test('quản trị đổi một câu thì khách thấy bộ mới; câu ngoài điều kiện bị chặn', async () => {
    const [a, b] = sets.filter((set) => set.subject === 'cong-nghe');
    const list = a.questions.map((item) => item.code);
    const view = await rpc(ADMIN, 'admin_trial_set', { p_subject: 'cong-nghe', p_track: a.track });
    assert.ok(view.questions.every((item) => item.problems.length === 0 && item.is_entry && item.text));
    const change = (questions, who = ADMIN) => rpc(who, 'admin_set_trial', { p_subject: 'cong-nghe', p_track: a.track, p_questions: questions });
    await denied(change(list, STUDENT), 403);
    await denied(change(list.slice(1)), 400, /12 câu/);
    await denied(change([list[1], ...list.slice(1)]), 400);
    await denied(change(['VL26-01-01', ...list.slice(1)]), 409, /Không có câu này trong môn/);
    await change([b.questions[0].code, ...list.slice(1)]);
    assert.equal((await guest('trial_content', { p_subject: 'cong-nghe', p_track: a.track })).items[0].id, b.questions[0].code);
    await denied(guest('trial_submit', { p_subject: 'cong-nghe', p_track: a.track, p_answers: { [list[0]]: { option: 'A' } } }), 409);
    await change(list);
  });
});

describe('lựa chọn môn và kết quả đầu vào', () => {
  test('chỉ lưu được đúng hai môn khác nhau ngoài Toán; lựa chọn trên máy không ghi đè tài khoản', async () => {
    for (const list of [['hoa-hoc'], ['hoa-hoc', 'vat-ly', 'dia-ly'], ['hoa-hoc', 'hoa-hoc'], ['toan', 'vat-ly'], ['ngu-van', 'vat-ly']]) await denied(choose(list), 400);
    await denied(choose(['cong-nghe', 'vat-ly'], { p_tracks: { 'hoa-hoc': 'x' } }), 400);
    await denied(guest('save_study_choice', { p_subjects: '{vat-ly,hoa-hoc}' }), 42501);
    const saved = await choose(['vat-ly', 'hoa-hoc'], { p_block: 'A00' });
    assert.deepEqual([saved.choice.block, saved.choice.subjects], ['A00', ['vat-ly', 'hoa-hoc']]);
    assert.deepEqual((await choose(['lich-su', 'dia-ly'], { p_block: 'C00', p_keep: true })).choice.block, 'A00');
    await denied(rpc(STUDENT, 'save_study_goals', { p_goals: { 'lich-su': 8 }, p_minutes: 30 }), 400);
    await denied(rpc(STUDENT, 'save_study_goals', { p_goals: { toan: 11 }, p_minutes: 30 }), 400);
    await rpc(STUDENT, 'save_study_goals', { p_goals: { toan: 8, 'hoa-hoc': 7.5 }, p_minutes: 45 });
    assert.deepEqual((await rpc(STUDENT, 'entry_state')).choice.goals, { toan: 8, 'hoa-hoc': 7.5 });
  });

  test('máy chủ chấm lại câu trả lời ở cả hai kho câu, gửi hai lần không tạo hai kết quả, không nhận điểm tự gửi', async () => {
    const results = [
      { client_id: randomUUID(), subject: 'toan', answers: { 'GIAT-03-Q01': 'A' }, seconds: 300, correct: 3 },
      { client_id: randomUUID(), subject: 'hoa-hoc', answers: { ...rightAnswers(chemistry), [chemistry.cau[0].ma]: { option: 'A' } }, seconds: 500, score: 10 },
    ];
    if (chemistry.cau[0].dap_an === 'A') results[1].answers[chemistry.cau[0].ma] = { option: 'B' };
    const saved = await rpc(STUDENT, 'entry_save', { p_results: results });
    assert.deepEqual([saved.saved, saved.skipped], [['toan', 'hoa-hoc'], []]);
    const of = (code) => saved.results.find((item) => item.subject === code);
    assert.deepEqual([of('toan').correct, of('toan').count, of('hoa-hoc').correct, of('hoa-hoc').count], [1, 3, 11, 12]);
    assert.ok(saved.results.every((item) => item.items.length === item.count && item.items.every((row) => Number(row.max_points) > 0 && row.format && !('answer' in row))));
    assert.equal(of('toan').items.filter((item) => item.blank).length, 2);
    await rpc(STUDENT, 'entry_save', { p_results: results });
    const early = await rpc(STUDENT, 'entry_save', { p_results: [{ ...results[1], client_id: randomUUID() }] });
    assert.deepEqual(early.skipped, [{ subject: 'hoa-hoc', reason: 'too_soon' }]);
    assert.equal((await rows('select count(*)::int as n from private.entry_results'))[0].n, 2);
    assert.deepEqual((await rpc(OTHER, 'entry_state')).results, [], 'không thấy kết quả của người khác');
    assert.equal((await rpc(STUDENT, 'study_stats', { p_subject: 'hoa-hoc' })).attempts.exam.submitted, 0, 'không tính vào thống kê đề');
  });

  test('sau 14 ngày làm lại được, vẫn giữ kết quả đầu tiên làm mốc; bộ câu đã đổi thì bỏ qua, không hỏng cả lần gửi', async () => {
    await rows("update private.entry_results set created_at = now() - interval '15 days'");
    const again = await rpc(STUDENT, 'entry_save', { p_results: [{ client_id: randomUUID(), subject: 'hoa-hoc', answers: rightAnswers(chemistry), seconds: 400 }, { client_id: randomUUID(), subject: 'tin-hoc', answers: { 'KHONG-CO': { option: 'A' } }, seconds: 1 }] });
    assert.deepEqual(again.skipped, [{ subject: 'tin-hoc', reason: 'changed' }]);
    const latest = again.results.find((item) => item.subject === 'hoa-hoc');
    assert.deepEqual([latest.correct, latest.first.correct], [12, 11]);
    await denied(guest('entry_save', { p_results: [] }), 42501);
    await denied(rpc(STUDENT, 'entry_save', { p_results: [] }), 400);
  });

  test('đề miễn phí theo từng định hướng', async () => {
    const list = await rpc(ADMIN, 'admin_free_exams');
    assert.deepEqual(list.filter((item) => item.subject === 'cong-nghe').map((item) => item.track), ['cong-nghiep', 'nong-nghiep']);
    await rpc(ADMIN, 'admin_set_free_exam', { p_subject: 'toan', p_resource: 'reading:exam:GIAT-03' }).catch((error) => assert.match(error.message, /Chưa đặt miễn phí được/));
    await denied(rpc(ADMIN, 'admin_set_free_exam', { p_subject: 'cong-nghe', p_resource: null, p_track: 'X Y' }), 400);
  });

  test('hoàn tác đợt nhập thì bài đầu vào của các môn đó tự đóng', async () => {
    await rows('select private.undo_batch($1)', [BATCH]);
    await denied(guest('trial_content', { p_subject: 'hoa-hoc' }), 409);
    assert.equal((await guest('trial_content', { p_subject: 'toan' })).count, 3);
  });
});
