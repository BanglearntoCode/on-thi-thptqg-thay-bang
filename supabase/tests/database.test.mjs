import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { SUBJECTS } from '../../public/assets/js/config/subjects.js';
import { buildSubjectSeed, SEED_FILE } from '../../tools/build-seed.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [A1, A2, B1, LEFT, SUSPENDED, MATH, PHYSICS, ADMIN] = ['a1', 'a2', 'b1', 'e1', 'f1', 'c1', 'c2', 'd1'].map(user);
const Q = (n) => `30000000-0000-0000-0000-00000000000${n}`;
const V = (n) => `40000000-0000-0000-0000-00000000000${n}`;
const DOC = '20000000-0000-0000-0000-000000000001';
const EXAM = '50000000-0000-0000-0000-000000000001';
const SECTION = '60000000-0000-0000-0000-000000000001';
const ATTEMPT = '70000000-0000-0000-0000-0000000000a1';

let rows, as, trial;
before(async () => {
  const database = await createDatabase();
  ({ rows, as, trial } = database);
  await database.db.exec(readFileSync(new URL('fixtures.sql', import.meta.url), 'utf8'));
});

/** Mỗi câu lệnh phải bị từ chối với đúng lý do, tính từ trạng thái ban đầu. */
const rejects = (statements, reason) => trial(async (sql) => {
  const list = [statements].flat();
  for (const statement of list.slice(0, -1)) await sql(statement);
  await sql('savepoint attempt');
  await assert.rejects(sql(list.at(-1)), reason, list.at(-1));
  await sql('rollback to savepoint attempt');
});
const count = async (userId, table, options) => (await as(userId, `select * from ${table}`, options)).length;

describe('cấu trúc an toàn', () => {
  test('mọi bảng ở public và private bật RLS', async () => {
    assert.deepEqual(await rows(`select c.oid::regclass::text as name from pg_class c
      where relnamespace in ('public'::regnamespace, 'private'::regnamespace) and relkind in ('r', 'p') and not relrowsecurity`), []);
  });

  test('trình duyệt chỉ có quyền đọc ở public, không có quyền nào ở private; khách không có quyền nào', async () => {
    const grants = await rows(`select distinct n.nspname as schema, r.rolname as role, p.privilege
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      cross join (values ('anon'), ('authenticated')) r(rolname)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(privilege)
      where n.nspname in ('public', 'private') and c.relkind in ('r', 'p', 'v', 'm')
        and has_table_privilege(r.rolname, c.oid, p.privilege)`);
    assert.deepEqual(grants, [{ schema: 'public', role: 'authenticated', privilege: 'SELECT' }]);
    const [schemas] = await rows(`select has_schema_privilege('authenticated', 'private', 'USAGE') as student,
      has_schema_privilege('anon', 'private', 'USAGE') as guest, has_schema_privilege('anon', 'app', 'USAGE') as guest_app`);
    assert.deepEqual(schemas, { student: false, guest: false, guest_app: false });
  });

  test('hàm security definer đặt search_path rỗng; khách chỉ chạy được hàm xem danh mục khóa, bài thử và link thách đấu', async () => {
    const functions = await rows(`select p.oid::regprocedure::text as name, p.prosecdef as definer, p.prokind as kind, p.proconfig as config,
        has_function_privilege('anon', p.oid, 'EXECUTE') as guest
      from pg_proc p where pronamespace in ('public'::regnamespace, 'private'::regnamespace, 'app'::regnamespace)`);
    assert.ok(functions.length > 20);
    for (const fn of functions) {
      assert.equal(fn.guest, ['challenge_name(text,text,text)', 'challenge_report(text)', 'challenge_start(text)', 'challenge_submit(text,text,jsonb)', 'challenge_view(text)', 'course_catalog(text)', 'exam_day()', 'entry_step(integer,text)', 'mock_next()', 'mock_view(uuid)', 'news_list(text,boolean,integer)', 'order_share(text)', 'practice_topic_count(text)', 'program_free()', 'program_list()', 'shop_catalog(boolean)', 'shop_info()', 'study_home(text)', 'trial_home()', 'trial_content(text,text)', 'trial_count(text,text)', 'trial_submit(text,jsonb,text)'].includes(fn.name), fn.name);
      // Hàm gộp không đặt được search_path; hàm bước của nó thì có.
      if (fn.kind !== 'a') assert.ok(fn.config?.includes('search_path=""'), fn.name);
    }
  });

  test('mọi khóa ngoại có chỉ mục', async () => {
    assert.deepEqual(await rows(`select conrelid::regclass::text as table, conname from pg_constraint c
      where contype = 'f' and connamespace in ('public'::regnamespace, 'private'::regnamespace) and not exists (
        select 1 from pg_index i where i.indrelid = c.conrelid and i.indpred is null
          and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)] @> c.conkey)`), []);
  });

  test('mọi bucket là riêng tư', async () => {
    const buckets = await rows('select id, public from storage.buckets order by id');
    assert.deepEqual(buckets, [{ id: 'question-media', public: false }, { id: 'source-documents', public: false }, { id: 'thpt-media', public: false }]);
  });
});

describe('danh mục môn', () => {
  test('seed khớp subjects.js và chạy lại không tạo dòng trùng', async () => {
    assert.equal(readFileSync(SEED_FILE, 'utf8'), buildSubjectSeed(), 'Chạy npm run seed:build');
    const actual = await trial(async (sql) => {
      await sql(buildSubjectSeed());
      return sql('select code, name, status from public.subjects where program_id is null order by position');
    });
    assert.deepEqual(actual, SUBJECTS.map(({ code, name, status }) => ({ code, name, status })));
  });

  test('chuyên đề không tạo vòng và không lẫn môn', async () => {
    const add = (id, code, subject, parent) => `insert into public.topics (id, subject_id, code, title, parent_id)
      select '9000000${id}-0000-0000-0000-000000000000', id, '${code}', 'x', ${parent ? `'9000000${parent}-0000-0000-0000-000000000000'` : 'null'}
      from public.subjects where code = '${subject}'`;
    await rejects([add(1, 'c1', 'toan'), add(2, 'c2', 'toan', 1),
      "update public.topics set parent_id = '90000002-0000-0000-0000-000000000000' where code = 'c1'"], /nằm trong chính nó/);
    await rejects([add(1, 'c1', 'toan'), add(2, 'c2', 'vat-ly', 1)], /foreign key/);
  });
});

describe('quyền đọc', () => {
  test('khách không đọc được gì', async () => {
    for (const table of ['public.subjects', 'public.exams', 'public.profiles', 'private.questions']) {
      await assert.rejects(as(null, `select * from ${table}`), /permission denied/, table);
    }
  });

  test('không ai đọc được ngân hàng câu hỏi hay đáp án, kể cả quản trị', async () => {
    for (const id of [A1, MATH, ADMIN]) {
      for (const table of ['questions', 'question_versions', 'question_parts', 'answer_keys', 'solutions', 'exam_items', 'attempt_items']) {
        await assert.rejects(as(id, `select * from private.${table}`, { aal: 'aal2' }), /permission denied/, table);
      }
    }
  });

  test('không ai ghi thẳng được vào bảng điểm, quyền, lớp', async () => {
    for (const sql of [
      `update public.attempts set score = 10 where student_id = '${A1}'`,
      `insert into public.user_roles (user_id, role) values ('${A1}', 'admin')`,
      'delete from public.class_students',
      "update public.profiles set status = 'active'",
      "insert into public.responses (attempt_item_id, attempt_id, student_id, answer) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), '{}')",
    ]) await assert.rejects(as(A1, sql), /permission denied/, sql);
  });

  test('học sinh chỉ thấy hồ sơ, lớp, bài làm của mình', async () => {
    assert.deepEqual((await as(A1, 'select user_id from public.profiles')).map((row) => row.user_id), [A1]);
    assert.equal(await count(A1, 'public.classes'), 1);
    assert.equal(await count(A1, 'public.class_students'), 1);
    assert.deepEqual((await as(A1, 'select student_id from public.attempts')).map((row) => row.student_id), [A1]);
    assert.equal(await count(A1, 'public.responses'), 1);
    assert.equal(await count(A2, 'public.responses'), 0);
    assert.equal(await count(A1, 'public.audit_logs'), 0);
  });

  test('đề chỉ hiện với học sinh có quyền học', async () => {
    assert.equal(await count(A1, 'public.exams'), 1);
    assert.equal(await count(A1, 'public.exam_sections'), 1);
    assert.equal(await count(B1, 'public.exams'), 0);
    assert.equal(await count(B1, 'public.exam_sections'), 0);
    assert.equal(await count(LEFT, 'public.exams'), 0);
  });

  test('quyền học hết hạn, đề nháp thì không thấy', async () => {
    const visible = (change) => trial(async (sql) => {
      await sql("delete from public.attempts where student_id = $1", [A2]);
      await sql(change);
      await sql("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A2 })]);
      return (await sql(`select app.can_open_exam('${EXAM}') as ok`))[0].ok;
    });
    assert.equal(await visible('select 1'), true);
    assert.equal(await visible("update public.access_rules set starts_at = now() - interval '2 days', expires_at = now() - interval '1 day'"), false);
    assert.equal(await visible("update public.access_rules set starts_at = now() + interval '1 day'"), false);
    assert.equal(await visible("update public.exams set status = 'archived'"), false);
  });

  test('giáo viên thấy học sinh lớp mình, và chỉ bài làm môn mình dạy', async () => {
    assert.equal(await count(MATH, 'public.attempts'), 2);
    assert.equal(await count(PHYSICS, 'public.attempts'), 0);
    assert.equal(await count(PHYSICS, 'public.exams'), 0);
    const names = (await as(MATH, 'select user_id from public.profiles')).map((row) => row.user_id);
    assert.ok(names.includes(A1) && !names.includes(B1) && !names.includes(LEFT));
  });

  test('quản trị cần xác thực hai lớp', async () => {
    assert.equal(await count(ADMIN, 'public.attempts'), 0);
    assert.equal(await count(ADMIN, 'public.attempts', { aal: 'aal2' }), 2);
    assert.ok(await count(ADMIN, 'public.audit_logs', { aal: 'aal2' }) > 0);
  });

  test('tài khoản bị khóa không thấy học liệu', async () => {
    for (const table of ['subjects', 'exams', 'classes']) assert.equal(await count(SUSPENDED, `public.${table}`), 0, table);
  });

  test('bài giao chỉ hiện với lớp được giao, khi đã phát hành', async () => {
    const seen = (status, viewer) => trial(async (sql) => {
      const [{ id }] = await sql(`insert into public.assignments (exam_id, title, status) values ('${EXAM}', 'Bài giả', '${status}') returning id`);
      await sql(`insert into public.assignment_targets (assignment_id, class_id) values ('${id}', '10000000-0000-0000-0000-00000000000a')`);
      await sql("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: viewer })]);
      await sql('set local role authenticated');
      const seenRows = [(await sql('select 1 from public.assignments')).length, (await sql('select 1 from public.assignment_targets')).length];
      await sql('reset role');
      return seenRows;
    });
    assert.deepEqual(await seen('published', A1), [1, 1]);
    assert.deepEqual(await seen('draft', A1), [0, 1]);
    assert.deepEqual(await seen('published', B1), [0, 0]);
    assert.deepEqual(await seen('published', MATH), [1, 1]);
    assert.deepEqual(await seen('published', PHYSICS), [0, 0]);
  });
});

describe('mở kết quả từng câu', () => {
  const gradesSeen = (...changes) => trial(async (sql) => {
    for (const change of changes) await sql(change);
    await sql("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A1 })]);
    await sql('set local role authenticated');
    const seen = (await sql('select * from public.response_grades')).length;
    await sql('reset role');
    return seen;
  });
  const submit = `update public.attempts set status = 'submitted', submitted_at = now(), score = 0, max_score = 0.25 where id = '${ATTEMPT}'`;

  test('đang làm thì không thấy, nộp rồi thì thấy', async () => {
    assert.equal(await gradesSeen('select 1'), 0);
    assert.equal(await gradesSeen(submit), 1);
  });

  test('chính sách manual và after_due giữ kín cho tới khi được phép', async () => {
    assert.equal(await gradesSeen("update public.exams set answer_policy = 'manual'", submit), 0);
    assert.equal(await gradesSeen("update public.exams set answer_policy = 'after_due'", submit), 0);
    assert.equal(await gradesSeen("update public.exams set answer_policy = 'manual', answers_released_at = now()", submit), 1);
  });

  test('nộp trống không mở', async () => {
    assert.equal(await gradesSeen('delete from public.responses', submit), 0);
  });
});

describe('ngân hàng câu hỏi', () => {
  const newVersion = `insert into private.question_versions (id, question_id, version, stem, content_hash)
    values ('${V(9)}', '${Q(1)}', 2, '[{"kind": "text", "text": "Sửa"}]', repeat('9', 64))`;

  test('phiên bản đã khóa và các phần của nó không đổi được', async () => {
    await rejects(`update private.question_versions set stem = '[{"kind": "text", "text": "x"}]' where id = '${V(1)}'`, /đã khóa/);
    await rejects(`update private.question_parts set position = 9 where question_version_id = '${V(1)}' and key = 'A'`, /đã khóa/);
    await rejects(`delete from private.question_parts where question_version_id = '${V(1)}'`, /đã khóa/);
    await rejects(`insert into private.question_parts (question_version_id, kind, key, content, position)
      values ('${V(1)}', 'option', 'D', '[{"kind": "text", "text": "x"}]', 4)`, /đã khóa/);
  });

  test('không khóa được câu sai cấu trúc', async () => {
    await rejects([newVersion, `update private.question_versions set sealed_at = now() where id = '${V(9)}'`], /ít nhất hai phương án/);
  });

  test('nội dung mới phải duyệt lại; mã, dạng không đổi được', async () => {
    await rejects([newVersion, `update private.questions set current_version_id = '${V(9)}' where id = '${Q(1)}'`], /duyệt lại/);
    await rejects(`update private.questions set external_id = 'toan-gia.c999' where id = '${Q(1)}'`, /Không đổi mã/);
    await rejects(`update private.questions set type = 'numeric' where id = '${Q(1)}'`, /Không đổi mã/);
  });

  test('không duyệt được câu thiếu nguồn hoặc sai số trang', async () => {
    const pending = `update private.questions set review_status = 'needs_review' where id = '${Q(1)}'`;
    const approve = `update private.questions set review_status = 'approved' where id = '${Q(1)}'`;
    await rejects([pending, `delete from private.question_sources where question_id = '${Q(1)}'`, approve], /chưa có nguồn/);
    await rejects([pending, `update private.question_sources set page_end = 11 where question_id = '${Q(1)}'`, approve], /chưa có nguồn/);
  });

  test('đáp án phải khớp câu hỏi và có nguồn', async () => {
    const set = (answer, version = 1) => `update private.answer_keys set answer = '${answer}' where question_version_id = '${V(version)}'`;
    await rejects(set('{"type": "single_choice", "option": "Z"}'), /không khớp/);
    await rejects(set('{"type": "single_choice"}'), /không khớp/);
    await rejects(set('{"type": "numeric", "value": 1, "tolerance": 0}'), /không cùng dạng/);
    await rejects(set('{"type": "true_false_group", "statements": {"a": true}}', 2), /không khớp/);
    await rejects(`update private.answer_keys set status = 'from_source' where question_version_id = '${V(3)}'`, /check constraint/);
    await rejects(`update private.answer_keys set page_start = null where question_version_id = '${V(1)}'`, /check constraint/);
  });

  test('điền khuyết: phương án thuộc ô, đáp án thuộc phương án của ô', async () => {
    const build = (answer) => [
      `insert into private.questions (id, external_id, subject_id, type) select '${Q(5)}', 'toan-gia.c005', id, 'fill_blank' from public.subjects where code = 'toan'`,
      `insert into private.question_versions (id, question_id, version, stem, content_hash) values ('${V(5)}', '${Q(5)}', 1, '[{"kind": "text", "text": "x"}]', repeat('5', 64))`,
      `insert into private.question_parts (question_version_id, kind, key, parent_key, content, position) values
        ('${V(5)}', 'blank', '1', null, null, 1), ('${V(5)}', 'blank', '2', null, null, 2),
        ('${V(5)}', 'option', 'A', '1', '[{"kind": "text", "text": "x"}]', 1), ('${V(5)}', 'option', 'B', '1', '[{"kind": "text", "text": "y"}]', 2)`,
      `insert into private.answer_keys (question_version_id, status, answer, confirmed_by) values ('${V(5)}', 'teacher_confirmed', '${answer}', 'gv-gia')`,
      `update private.question_versions set sealed_at = now() where id = '${V(5)}'`,
    ];
    await trial(async (sql) => { for (const statement of build('{"type": "fill_blank", "blanks": {"1": ["A"], "2": ["tự điền"]}}')) await sql(statement); });
    await rejects(build('{"type": "fill_blank", "blanks": {"1": ["C"], "2": ["x"]}}'), /không khớp/);
    await rejects(build('{"type": "fill_blank", "blanks": {"1": ["A"]}}'), /không khớp/);
  });

  test('media nhắc tới trong câu phải được gắn', async () => {
    await rejects([
      `insert into private.questions (id, external_id, subject_id, type) select '${Q(6)}', 'toan-gia.c006', id, 'numeric' from public.subjects where code = 'toan'`,
      `insert into private.question_versions (question_id, version, stem, content_hash, sealed_at) values ('${Q(6)}', 1, '[{"kind": "media", "media_id": "toan-gia.h01"}]', repeat('6', 64), now())`,
    ], /media chưa được gắn/);
  });

  test('nội dung chỉ nhận các khối hợp lệ', async () => {
    const valid = async (value) => (await rows('select app.is_content($1::jsonb) as ok', [JSON.stringify(value)]))[0].ok;
    assert.equal(await valid([{ kind: 'text', text: 'x' }, { kind: 'formula', latex: 'x^2' }, { kind: 'table', rows: [['1']] }]), true);
    for (const bad of [[], {}, 'x', [{ kind: 'html', html: '<b>' }], [{ kind: 'text' }], ['x']]) assert.equal(await valid(bad), false, JSON.stringify(bad));
  });

  test('ghi lịch sử kiểm duyệt; xóa câu chưa dùng thì được, câu trong đề thì không', async () => {
    assert.deepEqual(await rows(`select from_status, to_status from private.review_events where question_id = '${Q(2)}' order by created_at, from_status nulls first`),
      [{ from_status: null, to_status: 'extracted' }, { from_status: 'extracted', to_status: 'approved' }]);
    await trial((sql) => sql(`delete from private.questions where id = '${Q(2)}'`));
    await rejects([`delete from private.questions where id = '${Q(1)}'`], /foreign key|không bỏ đáp án/);
  });
});

describe('đề và lượt làm', () => {
  const draft = [
    `insert into public.exams (id, subject_id, mode, title) select '50000000-0000-0000-0000-000000000002', id, 'fixed', 'Nháp' from public.subjects where code = 'toan'`,
    `insert into public.exam_sections (id, exam_id, position, title, scoring) values ('60000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000002', 1, 'I', '{"points_per_question": 1}')`,
  ];
  const addItem = (n, position = n) => `insert into private.exam_items (exam_id, exam_section_id, question_id, question_version_id, position)
    values ('50000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000002', '${Q(n)}', '${V(n)}', ${position})`;

  test('một câu dùng cho nhiều đề, nhưng không lặp trong một đề', async () => {
    await trial(async (sql) => { for (const statement of [...draft, addItem(1), addItem(2)]) await sql(statement); });
    await rejects([...draft, addItem(1), addItem(1, 2)], /duplicate key/);
  });

  test('đề nháp chứa được câu chưa xong, nhưng không phát hành được', async () => {
    const publish = "update public.exams set status = 'published' where title = 'Nháp'";
    await rejects([...draft, addItem(3), publish], /toan-gia\.c003: Chưa có đáp án/);
    await rejects([...draft, `update private.questions set review_status = 'needs_review' where id = '${Q(1)}'`, addItem(1), publish], /toan-gia\.c001: Nội dung chưa duyệt/);
    await rejects([...draft, addItem(1), `insert into private.review_issues (question_id, code, detail) values ('${Q(1)}', 'x', 'x')`, publish], /Còn cờ kiểm duyệt/);
    await trial(async (sql) => { for (const statement of [...draft, addItem(1), publish]) await sql(statement); });
  });

  test('không phát hành đề rỗng, không sửa cấu trúc đề đã phát hành', async () => {
    await rejects([...draft, "update public.exams set status = 'published' where title = 'Nháp'"], /chưa có câu hỏi/);
    await rejects('delete from private.exam_items', /không đổi cấu trúc/);
    await rejects(`update public.exam_sections set scoring = '{"points_per_question": 9}' where id = '${SECTION}'`, /không đổi cấu trúc/);
    await rejects("update public.exams set status = 'draft'", /không đưa về nháp/);
  });

  test('không bỏ đáp án của câu đang nằm trong đề', async () => {
    await rejects(`delete from private.answer_keys where question_version_id = '${V(1)}'`, /không bỏ đáp án/);
  });

  test('hết giờ hoặc đã nộp thì không lưu được câu trả lời', async () => {
    const save = `update public.responses set answer = '{"option": "B"}'`;
    await trial((sql) => sql(save));
    await rejects([`update public.attempts set expires_at = started_at + interval '1 microsecond'`, save], /hết giờ/);
    await rejects([`update public.attempts set status = 'submitted', submitted_at = now() where id = '${ATTEMPT}'`, save], /hết giờ/);
  });

  test('không đổi giờ bắt đầu, không mở lại bài đã nộp, không có hai lượt cùng mở', async () => {
    await rejects("update public.attempts set started_at = now() + interval '1 minute'", /Không đổi giờ/);
    await rejects(["update public.attempts set status = 'expired', submitted_at = now()", "update public.attempts set status = 'in_progress', submitted_at = null"], /không mở lại/);
    await rejects(`insert into public.attempts (student_id, subject_id, kind, exam_id, client_id)
      select student_id, subject_id, kind, exam_id, gen_random_uuid() from public.attempts where id = '${ATTEMPT}'`, /attempts_one_open/);
  });

  test('gửi lại cùng client_id không tạo lượt thứ hai', async () => {
    await rejects(["update public.attempts set status = 'submitted', submitted_at = now()", `insert into public.attempts (student_id, subject_id, kind, exam_id, client_id)
      select student_id, subject_id, kind, exam_id, client_id from public.attempts where id = '${ATTEMPT}'`], /client_id/);
  });
});

describe('nhật ký và xóa dữ liệu', () => {
  test('nhật ký chỉ thêm, và không chứa đáp án', async () => {
    await rejects('delete from public.audit_logs', /chỉ được thêm/);
    await rejects("update public.audit_logs set action = 'x'", /chỉ được thêm/);
    await rejects('truncate public.audit_logs', /chỉ được thêm/);
    const logs = await rows("select changes from public.audit_logs where target_type = 'answer_keys'");
    assert.equal(logs.length, 3);
    assert.ok(!JSON.stringify(logs).includes('single_choice'));
  });

  test('xóa tài khoản học sinh xóa hết bài làm, giữ nhật ký', async () => {
    const left = await trial(async (sql) => {
      await sql('delete from auth.users where id = $1', [A1]);
      return (await sql(`select (select count(*)::int from public.profiles where user_id = $1) as profiles,
        (select count(*)::int from public.attempts where student_id = $1) as attempts,
        (select count(*)::int from public.responses where student_id = $1) as responses,
        (select count(*)::int from public.audit_logs where changes::text like '%' || $1 || '%') > 0 as logged`, [A1]))[0];
    });
    assert.deepEqual(left, { profiles: 0, attempts: 0, responses: 0, logged: true });
  });

  test('máy chủ (service_role) đọc ghi được ngân hàng câu hỏi', async () => {
    const [row] = await as(A1, 'select count(*)::int as total from private.answer_keys', { role: 'service_role' });
    assert.equal(row.total, 3);
    await assert.rejects(as(A1, 'delete from public.audit_logs', { role: 'service_role' }), /permission denied/);
    await trial(async (sql) => {
      await sql('set local role service_role');
      await sql(`insert into private.questions (id, external_id, subject_id, type) select '${Q(7)}', 'toan-gia.c007', id, 'numeric' from public.subjects where code = 'toan'`);
      await sql(`insert into private.question_versions (id, question_id, version, stem, content_hash) values ('${V(7)}', '${Q(7)}', 1, '[{"kind": "text", "text": "x"}]', repeat('7', 64))`);
      await sql(`insert into private.answer_keys (question_version_id, status, answer, confirmed_by) values ('${V(7)}', 'teacher_confirmed', '{"type": "numeric", "value": 1.5, "tolerance": 0.1}', 'gv-gia')`);
      await sql(`insert into private.question_sources (question_id, source_document_id, page_start, page_end) values ('${Q(7)}', '${DOC}', 3, 3)`);
      await sql(`update private.question_versions set sealed_at = now() where id = '${V(7)}'`);
      const [question] = await sql(`update private.questions set current_version_id = '${V(7)}', review_status = 'approved' where id = '${Q(7)}' returning review_status`);
      assert.equal(question.review_status, 'approved');
      await sql('reset role');
    });
  });
});
