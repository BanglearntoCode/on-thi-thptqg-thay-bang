/** Dữ liệu giả đủ các vai trò để chụp ảnh giao diện và thử các khu quản trị, giáo viên, học sinh. Mọi thao tác đi qua hàm SQL thật. */
import { randomUUID } from 'node:crypto';
import { readPhysicsPackage } from '../../tools/import-physics.mjs';
import { imageTopic, KEYS as MATH_KEYS, textExam } from '../fixtures/image-exam.mjs';
import { id, writePhysicsPackage } from '../fixtures/physics-package.mjs';
import { readingExam } from '../fixtures/reading-exam.mjs';
import { createBankBackend } from './bank-backend.mjs';
import { ADMIN, createReadingBackend } from './reading-backend.mjs';

const person = (n) => `00000000-0000-0000-0000-0000000001${String(n).padStart(2, '0')}`;
export { ADMIN };
export const TEACHER = '00000000-0000-0000-0000-0000000000f1';
/** Học sinh trong lớp, học sinh vừa đăng nhập chưa có mã. */
export const STUDENT = person(1);
export const NEWCOMER = '00000000-0000-0000-0000-0000000000b1';
const NAMES = ['Nguyễn Minh Anh', 'Trần Gia Bảo', 'Lê Thu Cúc', 'Phạm Tiến Dũng', 'Hoàng Ngân Giang', 'Vũ Đức Huy', 'Đặng Khánh Linh', 'Bùi Quang Nam', 'Đỗ Hồng Ngọc', 'Ngô Hải Phong', 'Dương Thảo Vy', 'Lý Nhật Quân'];
const DAY = 86_400_000;
export const PHYSICS_TRIAL = [1, 2, 4, 5, 7, 8, 10, 11, 19, 20, 23, 24].map((position) => id(1, position));

export async function createDemo() {
  const exam = (code, sort, title) => { const item = textExam(code, { sort }); item.exam.exam.title = title; for (const question of item.exam.questions) question.content.blocks[0].text += ` (${code})`; return item; };
  const topic = (code, sort, title) => { const item = imageTopic(code); Object.assign(item.exam.exam, { sort, title }); return item; };
  const english = [1, 2].map((n) => { const item = readingExam(`GIA26-0${n}`, { sort: n }); item.exam.exam.title = `Đề Tiếng Anh giả số ${n}`; return item; });
  const math = [3, 4, 5, 6, 7].map((n) => exam(`GIAT-0${n}`, 5000 + n, `Đề Toán giả số ${n}`));
  const reading = await createReadingBackend(english, { mathExams: [...math, topic('GIAT-CD01', 4001, 'Hàm số (giả)'), topic('GIAT-CD02', 4002, 'Nguyên hàm (giả)')] });
  const { db, rows } = reading;
  const { packageDir, reviewDir } = writePhysicsPackage();
  const bank = await createBankBackend({ db, content: readPhysicsPackage(packageDir, reviewDir) });
  const { rpc } = bank;
  const admin = (name, args) => rpc(ADMIN, name, args);
  await db.exec('alter table auth.users add column if not exists email text, add column if not exists email_confirmed_at timestamptz');
  await rows('insert into auth.users (id) select unnest($1::uuid[]) on conflict do nothing', [[TEACHER, NEWCOMER, ...NAMES.map((_, index) => person(index + 1))]]);
  const named = async (user, name, email) => {
    await rows('update auth.users set email = $2, email_confirmed_at = now() where id = $1', [user, email]);
    await rows('update public.profiles set full_name = $2 where user_id = $1', [user, name]);
  };
  await named(ADMIN, 'Quản trị giả', 'quantri@example.com');
  await named(TEACHER, 'Cô Hạnh (giả)', 'gv.hanh@example.com');
  await named(NEWCOMER, 'Học sinh mới (giả)', 'moi@example.com');
  for (const [index, name] of NAMES.entries()) await named(person(index + 1), name, `hs${index + 1}@example.com`);
  await rows("insert into public.user_roles (user_id, role) values ($1, 'teacher')", [TEACHER]);
  await rows("update private.thpt_answers set review_status = 'ok'");
  await rows("insert into storage.objects (bucket_id, name) select 'thpt-media', x #>> '{}' from private.thpt_questions q, jsonb_path_query(jsonb_build_array(q.content, q.options), 'strict $.**.path') x union select 'thpt-media', content ->> 'img' from private.thpt_questions where content is not null");
  await rows("update private.thpt_exams set status = 'published'");
  await rows('update private.source_documents set rights_confirmed_at = now()');
  await rows('update private.review_issues set resolved_at = now()');
  await rows("update private.exam_notes set confirmed_at = now(), content = private.text_blocks('Cho biết: R = 8,31 J/(mol.K)')");
  await rows("select private.batch_approve_standard('demo', 'Dữ liệu giả', $1)", [['VL26-01', 'VL26-02']]);
  await rows("select private.batch_open_standard('demo', 'Dữ liệu giả', $1)", [['VL26-01', 'VL26-02']]);
  await rows("update public.courses set status = 'active' where engine = 'reading' or code = 'vat-ly-2026'");
  for (const [subject, engine, list] of [['toan', 'reading', ['GIAT-03-Q01', 'GIAT-03-Q02', 'GIAT-03-Q05', 'GIAT-03-Q06']], ['tieng-anh', 'reading', [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `GIA26-01-Q0${n}`)], ['vat-ly', 'standard', PHYSICS_TRIAL]]) {
    await rows('insert into private.trial_sets (subject_id, engine, questions) select id, $2, $3 from public.subjects where code = $1', [subject, engine, list]);
  }
  await rows("insert into private.free_exams (subject_id, resource_id) select id, x.r from public.subjects s join (values ('toan', 'reading:exam:GIAT-04'), ('tieng-anh', 'reading:exam:GIA26-02'), ('vat-ly', 'standard:exam:VL26-02')) x(s, r) on x.s = s.code");

  // Hai lớp: 12A1 đủ quyền và có giáo viên, 12A2 chưa có quyền.
  await admin('admin_create_class', { p_name: '12A1 (giả)', p_year: '2026-2027' });
  await admin('admin_create_class', { p_name: '12A2 (giả)', p_year: '2026-2027' });
  const [{ id: klass }] = await rows("select id from public.classes where name like '12A1%'");
  const [{ id: other }] = await rows("select id from public.classes where name like '12A2%'");
  for (const index of NAMES.keys()) await rows('insert into public.class_students (class_id, student_id) values ($1, $2)', [index < 10 ? klass : other, person(index + 1)]);
  for (const subject of ['toan', 'vat-ly']) await admin('admin_grant_subject', { p_subject: subject, p_class: klass, p_student: null, p_expires_at: null });
  for (const subject of ['toan', 'vat-ly']) await admin('admin_assign_teacher', { p_class: klass, p_teacher: TEACHER, p_subject: subject });
  await rows('update public.class_teachers set can_assign = true');
  await admin('admin_create_codes', { p_class: klass, p_count: 3, p_days: 30 });
  await rows("insert into private.waiting_members (class_id, email) values ($1, 'cho1@example.com'), ($1, 'cho2@example.com')", [klass]).catch(() => {});

  /** Làm một đề Toán với số câu đúng cho trước, nộp cách đây vài ngày. */
  const solve = async (user, code, right, daysAgo) => {
    const { id: attempt, sections } = await rpc(user, 'thpt_start_exam', { p_exam_id: code, p_client_id: randomUUID() });
    const questions = sections.flatMap((section) => section.questions);
    for (const [index, question] of questions.entries()) {
      const key = MATH_KEYS[index];
      const wrong = key.length === 4 ? 'FTTF' : /^[A-D]$/.test(key) ? 'D' : '7';
      await rpc(user, 'thpt_save_answer', { p_attempt_id: attempt, p_question_id: question.id, p_choice: index < right ? key : wrong });
    }
    await rpc(user, 'thpt_submit', { p_attempt_id: attempt });
    await rows("update private.thpt_attempts set started_at = started_at - make_interval(days => $2), submitted_at = submitted_at - make_interval(days => $2) where id = $1", [attempt, daysAgo]);
  };
  const task = async (resource, opens, due, note = '') => rpc(TEACHER, 'save_task', { p_id: randomUUID(), p_class: klass, p_resource: resource, p_opens_at: new Date(Date.now() + opens * DAY).toISOString(), p_due_at: new Date(Date.now() + due * DAY).toISOString(), p_late: 'block', p_note: note });
  const past = async (resource, opens, due) => { // bài đã quá hạn: giao rồi lùi ngày
    const made = await task(resource, 0, 1);
    await rows('update public.assignments set opens_at = now() + make_interval(days => $2), due_at = now() + make_interval(days => $3) where resource_id = $1', [resource, opens, due]);
    return made;
  };
  await past('reading:exam:GIAT-03', -9, -4);
  await past('reading:exam:GIAT-04', -5, 1);
  await task('reading:exam:GIAT-05', 0, 2, 'Làm hết 3 phần');
  await task('standard:exam:VL26-01', 0, 5);
  for (let index = 0; index < 8; index += 1) await solve(person(index + 1), 'GIAT-03', [6, 5, 4, 2, 3, 1, 5, 4][index], index === 5 ? 3 : 6);
  for (let index = 0; index < 5; index += 1) await solve(person(index + 1), 'GIAT-04', [5, 6, 3, 1, 4][index], 2);
  for (const [user, right] of [[4, 1], [4, 2], [6, 1], [6, 0]]) await solve(person(user), 'GIAT-06', right, 1);
  await solve(person(1), 'GIAT-06', 3, 1);
  const open = await rpc(STUDENT, 'thpt_start_exam', { p_exam_id: 'GIAT-05', p_client_id: randomUUID() });
  await rpc(STUDENT, 'thpt_save_answer', { p_attempt_id: open.id, p_question_id: open.sections[0].questions[0].id, p_choice: 'A' });
  await rpc(STUDENT, 'save_study_choice', { p_subjects: ['vat-ly', 'tieng-anh'] });
  await rpc(STUDENT, 'save_study_goals', { p_goals: { toan: 8 }, p_minutes: 45 });
  const [{ id: seen }] = await rows('select id from private.thpt_attempts where user_id = $1 and submitted_at is not null limit 1', [person(2)]);
  await rpc(person(2), 'report_question', { p_attempt: seen, p_position: 1, p_kind: 'answer', p_client_id: randomUUID(), p_part: null, p_note: 'Em ra đáp án khác' });

  /** Mọi yêu cầu của một trang đi qua một trong hai máy chủ giả: cùng một database. */
  return { db, rows, rpc, klass, other, open: open.id, connect: (context, userId) => (userId ? reading.connect(context, userId) : reading.connect(context, null)) };
}
