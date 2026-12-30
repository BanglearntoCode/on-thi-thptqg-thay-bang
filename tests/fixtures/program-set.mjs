/** Đề trọn bộ giả cho kỳ thi TSA: ba phần, câu tự đặt, không lấy từ đề thật. Ghi thẳng vào database kiểm thử. */
const uuid = (group, n) => `${group}-0000-0000-0000-${String(n).padStart(12, '0')}`;
export const PARTS = ['tsa-toan', 'tsa-doc-hieu', 'tsa-khoa-hoc'];
const text = (value) => [{ kind: 'text', text: value }];

/** Mỗi dạng: các phần của câu, đáp án, một câu trả lời đúng. */
export const SAMPLES = {
  single_choice: { parts: ['A', 'B', 'C', 'D'].map((key) => ['option', key]), answer: { option: 'B' }, right: { option: 'B' }, wrong: { option: 'A' } },
  multiple_choice: { parts: ['A', 'B', 'C', 'D'].map((key) => ['option', key]), answer: { options: ['A', 'C'] }, right: { options: ['C', 'A'] }, wrong: { options: ['A'] } },
  true_false_group: { parts: ['a', 'b', 'c'].map((key) => ['statement', key]), answer: { statements: { a: true, b: false, c: true } }, right: { statements: { a: true, b: false, c: true } }, wrong: { statements: { a: true, b: true, c: true } } },
  fill_blank: { parts: [['blank', '1'], ['blank', '2']], answer: { blanks: { 1: ['6,6'], 2: ['Hà Nội', 'Thủ đô'] } }, right: { blanks: { 1: '6.6', 2: ' hà   nội ' } }, wrong: { blanks: { 1: '6,6', 2: 'Ha Noi' } } },
  drag_drop: { parts: [['blank', '1'], ['blank', '2'], ['option', 'c1'], ['option', 'c2'], ['option', 'c3']], answer: { blanks: { 1: ['c3'], 2: ['c1'] } }, right: { blanks: { 1: 'c3', 2: 'c1' } }, wrong: { blanks: { 1: 'c3', 2: 'c2' } } },
};

/**
 * plan: danh sách dạng câu của từng phần, ví dụ [['single_choice', 'drag_drop'], [...], [...]].
 * Trả về mã đề, mã các đề con. Đề và kỳ thi đã mở, chưa cấp quyền cho ai.
 */
export async function createSet(rows, { code = 'GIA27-01', plan, minutes = [60, 30, 60], open = true, grouped = false } = {}) {
  const serial = Number(/(\d+)$/.exec(code)[1]) * 1000;
  const [{ id: program }] = await rows("select id from public.programs where code = 'tsa'");
  if (open) await rows("update public.programs set status = 'active' where id = $1", [program]);
  const [{ id: set }] = await rows('insert into public.exam_sets (program_id, code, title) values ($1, $2, $3) returning id', [program, code, `Đề giả số ${serial / 1000}`]);
  const exams = [];
  let n = serial;
  for (const [index, types] of plan.entries()) {
    const slot = index + 1;
    const subject = PARTS[index];
    const [{ id: subjectId }] = await rows('select id from public.subjects where code = $1', [subject]);
    await rows(`insert into private.source_documents (external_id, subject_id, title, file_name, sha256, page_count) values ($1, $2, 'Nguồn giả', 'gia.pdf', $3, 20) on conflict do nothing`, [`${subject}-gia`, subjectId, String(slot).repeat(64)]);
    await rows("insert into public.courses (subject_id, code, title, kind, status) values ($1, $2, 'Khóa giả', 'exam', 'active') on conflict do nothing", [subjectId, `${subject}-gia`]);
    await rows("insert into public.topics (subject_id, code, title, position) values ($1, $2, 'Chủ đề giả một', 1), ($1, $3, 'Chủ đề giả hai', 2) on conflict do nothing", [subjectId, `${subject}-mot`, `${subject}-hai`]);
    await rows('insert into public.course_topics (course_id, topic_id, subject_id, position) select c.id, t.id, t.subject_id, t.position from public.courses c join public.topics t on t.subject_id = c.subject_id where c.code = $1 and t.code = any($2) on conflict do nothing', [`${subject}-gia`, [`${subject}-mot`, `${subject}-hai`]]);
    const exam = `${code}-P${slot}`;
    await rows(`insert into public.exams (id, subject_id, course_id, mode, title, duration_seconds, code, settings_confirmed_at) select $1, $2, c.id, 'fixed', $3, $4, $5, now() from public.courses c where c.code = $6`,
      [uuid('5a000000', serial + slot), subjectId, `Đề giả ${code}, phần ${slot}`, minutes[index] * 60, exam, `${subject}-gia`]);
    const section = uuid('6a000000', serial + slot);
    await rows(`insert into public.exam_sections (id, exam_id, position, title, scoring) values ($1, $2, 1, $3, '{"points_per_question": 1, "all_or_nothing": true}')`, [section, uuid('5a000000', serial + slot), `Phần ${slot}`]);
    let groupVersion = null;
    if (grouped && slot > 1) {
      const group = uuid('2a000000', serial + slot);
      groupVersion = uuid('2b000000', serial + slot);
      await rows(`insert into private.question_groups (id, external_id, subject_id, kind, source_document_id, page_start, page_end) select $1, $2, $3, 'reading', d.id, 1, 1 from private.source_documents d where d.external_id = $4`, [group, `gia-${serial + slot}-nhom`, subjectId, `${subject}-gia`]);
      await rows('insert into private.question_group_versions (id, group_id, version, stimulus, content_hash, sealed_at) values ($1, $2, 1, $3, $4, now())', [groupVersion, group, JSON.stringify([1, 2, 3, 4].map((k) => ({ kind: 'text', text: `[${k}] Đoạn văn giả thứ ${k}. ${'Câu này chỉ để cho đủ dài. '.repeat(12)}` }))), String(slot).repeat(64)]);
    }
    for (const [at, type] of types.entries()) {
      n += 1;
      const sample = SAMPLES[type];
      const [question, version] = [uuid('3a000000', n), uuid('4a000000', n)];
      const inGroup = groupVersion !== null;
      await rows(`insert into private.questions (id, external_id, subject_id, type, group_id, group_position, level) values ($1, $2, $3, $4, $5, $6, $7)`,
        [question, `gia-${n}`, subjectId, type, inGroup ? uuid('2a000000', serial + slot) : null, inGroup ? at + 1 : null, ['nhan_biet', 'thong_hieu', 'van_dung'][at % 3]]);
      const blanks = sample.parts.filter(([kind]) => kind === 'blank').map(([, key]) => `ô [[${key}]]`).join(' và ');
      await rows('insert into private.question_versions (id, question_id, version, group_version_id, stem, content_hash) values ($1, $2, 1, $3, $4, $5)', [version, question, groupVersion, JSON.stringify(text(`Câu giả số ${n}${blanks ? `: ${blanks}` : ''}.`)), String(n).padStart(64, '0')]);
      const order = {};
      for (const [kind, key] of sample.parts) {
        order[kind] = (order[kind] ?? 0) + 1;
        await rows('insert into private.question_parts (question_version_id, kind, key, content, position) values ($1, $2, $3, $4, $5)', [version, kind, key, kind === 'blank' ? null : JSON.stringify(text(`Nội dung giả ${key}`)), order[kind]]);
      }
      await rows(`insert into private.answer_keys (question_version_id, status, answer, source_document_id, page_start, page_end) select $1, 'from_source', $2, d.id, 1, 1 from private.source_documents d where d.external_id = $3`, [version, JSON.stringify({ type, ...sample.answer }), `${subject}-gia`]);
      await rows(`insert into private.solutions (question_version_id, origin, content) values ($1, 'teacher', $2)`, [version, JSON.stringify(text(`Lời giải giả của câu ${n}.`))]);
      await rows(`insert into private.question_sources (question_id, source_document_id, page_start, page_end) select $1, d.id, 1, 1 from private.source_documents d where d.external_id = $2`, [question, `${subject}-gia`]);
      await rows('insert into private.question_topics (question_id, topic_id, subject_id, is_primary) select $1, t.id, t.subject_id, true from public.topics t where t.code = $2', [question, `${subject}-${at % 2 ? 'hai' : 'mot'}`]);
      await rows('update private.question_versions set sealed_at = now() where id = $1', [version]);
      await rows("update private.questions set current_version_id = $1, conversion_status = 'converted' where id = $2", [version, question]);
      await rows("update private.questions set review_status = 'approved' where id = $1", [question]);
      await rows('insert into private.exam_items (exam_id, exam_section_id, question_id, question_version_id, position) values ($1, $2, $3, $4, $5)', [uuid('5a000000', serial + slot), section, question, version, at + 1]);
    }
    await rows('insert into public.exam_set_parts (set_id, slot, exam_id) values ($1, $2, $3)', [set, slot, uuid('5a000000', serial + slot)]);
    if (open) await rows("update public.exams set status = 'published' where code = $1", [exam]);
    exams.push(exam);
  }
  if (open) await rows("update public.exam_sets set status = 'published' where id = $1", [set]);
  return { code, set, exams };
}

/** Cấp quyền cả ba phần cho một học sinh. */
export const grantSet = (rows, student) => rows("insert into public.access_rules (student_id, subject_id) select $1, s.id from public.subjects s where s.program_id is not null", [student]);
