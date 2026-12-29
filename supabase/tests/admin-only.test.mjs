/** Đề chỉ quản trị viên: chặn ở database với học sinh đã có quyền và giáo viên; quản trị làm được, mở được, hoàn tác được. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, describe, test } from 'node:test';
import { writePhysicsPackage } from '../../tests/fixtures/physics-package.mjs';
import { ADMIN, createBankBackend, STUDENT } from '../../tests/ui/bank-backend.mjs';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { createDatabase } from './database.mjs';

const TEACHER = '00000000-0000-0000-0000-0000000000f1';
const COURSE = 'vat-ly-2026';
const NOTE = 'Duyệt cả loạt theo quyết định của thầy, chưa có người soát từng câu';
const [OPEN, HIDDEN, DROPPED] = ['VL26-01', 'VL26-02', 'VL26-03'];
let db; let rows; let rpc; let module; let codes;

const denied = (promise, code) => assert.rejects(promise, (error) => error.code === `PT${code}`);
const status = async (code) => (await rows('select status, restricted_at is not null as hidden from public.exams where code = $1', [code]))[0];
const start = (who, exam, preview = false) => rpc(who, 'start_attempt', { p_exam: exam, p_client_id: randomUUID(), p_preview: preview });
const release = async (action, exam = HIDDEN) => {
  const [{ mark }] = await rows('select private.release_mark($1) as mark', [`standard:exam:${exam}`]);
  return (await rpc(ADMIN, 'admin_release', { p_items: [{ id: `standard:exam:${exam}`, mark }], p_action: action, p_apply: true }))[0];
};
/** Đọc thẳng bảng như trình duyệt của người đó. */
const visible = (who) => db.transaction(async (tx) => {
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who, role: 'authenticated', aal: 'aal2' })]);
  await tx.exec('set local role authenticated');
  return (await tx.query('select code from public.exams where code = $1', [HIDDEN])).rows.length + (await tx.query('select s.id from public.exam_sections s where s.exam_id = (select id from public.exams where code = $1)', [HIDDEN])).rows.length;
});
const poolOfHidden = async () => (await rows(`select count(*)::int as n from public.courses c cross join lateral private.practice_pool(c.id, false) p
  join private.exam_items i on i.question_id = p.question_id join public.exams e on e.id = i.exam_id where c.code = $1 and e.code = $2`, [COURSE, HIDDEN]))[0].n;

before(async () => {
  ({ db } = await createDatabase());
  const { packageDir, reviewDir } = writePhysicsPackage();
  ({ rows, rpc } = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) }));
  codes = (await rows("select code from public.exams where mode = 'fixed' order by code")).map((row) => row.code);
  assert.ok(codes.includes(DROPPED), codes.join());
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows('update private.exam_notes set confirmed_at = now()');
  await rows("select private.batch_approve_standard('mo', 'Thử', $1)", [[OPEN]]);
  await rows("select private.batch_open_standard('mo', 'Thử', $1)", [[OPEN]]);
  await rows("update public.courses set status = 'active' where code = $1", [COURSE]);
  await rows('insert into public.access_rules (student_id, course_id) select $1, id from public.courses where code = $2', [STUDENT, COURSE]);
  await rows('insert into auth.users values ($1)', [TEACHER]);
  await rows("insert into public.user_roles (user_id, role) values ($1, 'teacher')", [TEACHER]);
  const [{ id: year }] = await rows("insert into public.academic_years (code, starts_on, ends_on) values ('2098-2099', '2098-09-01', '2099-08-31') returning id");
  const [{ id: classId }] = await rows("insert into public.classes (academic_year_id, name) values ($1, 'Lớp giả') returning id", [year]);
  await rows("insert into public.class_teachers (class_id, teacher_id, subject_id) select $1, $2, id from public.subjects where code = 'vat-ly'", [classId, TEACHER]);
  [{ code: module }] = await rows('select m.code from public.course_modules m join public.exams e on e.module_id = m.id where e.code = $1', [HIDDEN]);
});

describe('đề chỉ quản trị viên', () => {
  test('chuyển cả loạt: đề chưa duyệt câu thì giữ nháp kèm lý do; duyệt rồi thì chuyển, đề bị bỏ thì cất', async () => {
    const restrict = async () => (await rows('select private.batch_restrict_standard($1, $2, $3, $4) as v', ['kin', NOTE, [HIDDEN], codes.includes(DROPPED) ? [DROPPED] : []]))[0].v;
    const early = await restrict();
    assert.deepEqual(early.admin_only, []);
    assert.ok(early.kept[HIDDEN]);
    await rows('select private.batch_approve_standard($1, $2, $3)', ['kin', NOTE, [HIDDEN]]);
    assert.deepEqual((await restrict()).admin_only, [HIDDEN]);
    assert.deepEqual(await status(HIDDEN), { status: 'admin_only', hidden: true });
    if (codes.includes(DROPPED)) assert.equal((await status(DROPPED)).status, 'archived');
  });

  test('học sinh đã có quyền và giáo viên bộ môn: không thấy trong danh sách, số đếm, bảng, đường dẫn trực tiếp', async () => {
    for (const who of [STUDENT, TEACHER]) {
      const list = await rpc(who, 'list_exams', { p_module: module, p_limit: 50 });
      assert.ok(!JSON.stringify(list).includes(HIDDEN));
      assert.equal((await rpc(who, 'course_outline', { p_course: COURSE })).modules.find((item) => item.code === module).exams, list.total);
      await denied(rpc(who, 'exam_intro', { p_exam: HIDDEN }), 404);
      await denied(start(who, HIDDEN), 404);
      await denied(start(who, HIDDEN, true), 404);
      await denied(rpc(who, 'admin_exam', { p_exam: HIDDEN }), 403);
      const [access] = await rpc(who, 'study_access', { p_resources: [`standard:exam:${HIDDEN}`] });
      assert.deepEqual([access.access_reason, access.title, access.allowed_actions], ['not_found', null, []]);
      assert.equal(await visible(who), 0);
    }
    assert.ok(await start(STUDENT, OPEN), 'đề đã mở vẫn làm được');
  });

  test('cấp riêng đúng đề đó cũng không mở được; câu của đề không lọt vào luyện ngẫu nhiên', async () => {
    await rpc(ADMIN, 'admin_grant_resource', { p_resource: `standard:exam:${HIDDEN}`, p_student: STUDENT });
    await denied(start(STUDENT, HIDDEN), 404);
    assert.equal(await poolOfHidden(), 0);
  });

  test('quản trị: thấy nhãn, làm và nộp được, có ghi chú duyệt cả loạt', async () => {
    const list = await rpc(ADMIN, 'list_exams', { p_module: module, p_limit: 50 });
    assert.equal(list.items.find((item) => item.code === HIDDEN).admin_only, true);
    assert.ok(await visible(ADMIN) > 0);
    const attempt = await start(ADMIN, HIDDEN, true);
    const paper = await rpc(ADMIN, 'attempt_content', { p_attempt: attempt });
    assert.equal(paper.items.length, 28);
    await rpc(ADMIN, 'submit_attempt', { p_attempt: attempt });
    assert.equal(Number((await rpc(ADMIN, 'attempt_result', { p_attempt: attempt })).score), 0);
    const exam = await rpc(ADMIN, 'admin_exam', { p_exam: HIDDEN });
    assert.equal(exam.approval_note, NOTE);
    assert.equal((await rpc(ADMIN, 'admin_question', { p_question: exam.items[0] })).approval_note, NOTE);
    const library = await rpc(ADMIN, 'admin_library', { p_subject: 'vat-ly', p_kind: 'exam', p_state: 'admin_only' });
    assert.deepEqual([library.counts.admin_only, library.items.map((item) => item.code)], [1, [HIDDEN]]);
    const report = await rpc(ADMIN, 'admin_library_report', { p_subject: 'vat-ly' });
    assert.equal(report.units.exams_admin_only, 1);
    assert.equal(report.questions.admin_only.total, 28);
  });

  test('kết quả giải lại: thêm cờ mới, giữ cờ cũ và đáp án; câu chưa chắc chặn mở đề; hoàn tác chỉ bỏ phần đã thêm', async () => {
    const [first, second] = (await rpc(ADMIN, 'admin_exam', { p_exam: HIDDEN })).items;
    const dump = () => rows(`select (select jsonb_agg(to_jsonb(r) order by r.id) from private.review_issues r where r.code not like 'answer\\_clear' and r.code <> 'answer_unsure') as issues,
      (select jsonb_agg(to_jsonb(k) order by k.question_version_id) from private.answer_keys k) as keys, (select jsonb_agg(to_jsonb(e) order by e.code) from public.exams e) as exams`);
    const check = (results, archive = [], mark = []) => rows('select private.batch_answer_check($1, $2, $3, $4, $5) as v', ['soat', 'Giải lại tự động', JSON.stringify(results), archive, mark]);
    const old = await dump();
    await denied(check([{ question: first, code: 'answer_clear', detail: ' ' }]), 400);
    await denied(check([{ question: 'KHONG-CO', code: 'answer_clear', detail: 'x' }]), 400);
    await denied(check([], ['KHONG-CO']), 404);
    const results = [{ question: first, code: 'answer_clear', detail: 'Căn cứ' }, { question: second, code: 'answer_unsure', detail: 'Hai đáp án' }];
    assert.deepEqual((await check(results, [], [HIDDEN]))[0].v, { added: 2, archived: [], marked: 1 });
    assert.deepEqual((await check(results, [], [HIDDEN]))[0].v, { added: 0, archived: [], marked: 0 }, 'chạy lại không thêm lần nữa');
    assert.deepEqual(await dump(), old, 'cờ cũ, đáp án, đề không đổi');
    for (const issue of ['answer_clear', 'answer_unsure']) assert.equal((await rpc(ADMIN, 'admin_questions', { p_issue: issue })).total, 1, issue);
    assert.equal((await rpc(ADMIN, 'admin_exam', { p_exam: HIDDEN })).approval_note, 'Giải lại tự động');
    assert.notEqual((await release('publish')).ok, true, 'câu chưa chắc chặn mở đề');
    await rows("select private.undo_batch('soat')");
    assert.deepEqual(await dump(), old);
    assert.equal((await rows("select count(*)::int as n from private.review_issues where external_id like 'soat:%'"))[0].n, 0);
    await rows("select private.batch_answer_check('cat', 'Cất', '[]', $1)", [[HIDDEN]]);
    assert.equal((await status(HIDDEN)).status, 'archived');
    await rows("select private.undo_batch('cat')");
    assert.deepEqual(await status(HIDDEN), { status: 'admin_only', hidden: true });
  });

  test('đóng về nháp thì đề và câu vẫn ẩn; mở cho học sinh thì làm được; thu lại thì lại ẩn', async () => {
    assert.equal((await release('close')).ok, true);
    assert.deepEqual(await status(HIDDEN), { status: 'draft', hidden: true });
    await denied(rpc(STUDENT, 'exam_intro', { p_exam: HIDDEN }), 404);
    assert.equal(await poolOfHidden(), 0);
    assert.equal((await release('publish')).ok, true);
    assert.deepEqual(await status(HIDDEN), { status: 'published', hidden: false });
    assert.ok(await start(STUDENT, HIDDEN));
    assert.ok(await poolOfHidden() > 0);
    assert.equal((await release('restrict')).ok, true);
    await denied(rpc(STUDENT, 'exam_intro', { p_exam: HIDDEN }), 404);
  });

  test('hoàn tác cả đợt: đề và câu về trạng thái cũ, đề khác giữ nguyên', async () => {
    await rows('delete from public.attempts where exam_id = (select id from public.exams where code = $1)', [HIDDEN]);
    await rows("select private.undo_batch('kin')");
    assert.deepEqual(await status(HIDDEN), { status: 'draft', hidden: false });
    if (codes.includes(DROPPED)) assert.equal((await status(DROPPED)).status, 'draft');
    assert.equal((await status(OPEN)).status, 'published');
    assert.equal((await rows(`select count(*)::int as n from private.questions q join private.exam_items i on i.question_id = q.id join public.exams e on e.id = i.exam_id
      where e.code = $1 and q.review_status = 'approved'`, [HIDDEN]))[0].n, 0);
  });
});
