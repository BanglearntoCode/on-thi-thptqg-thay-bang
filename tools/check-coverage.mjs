/**
 * Lập bảng độ phủ của một môn từ gói học liệu, để biết dạng nào thiếu bài học, bài luyện hoặc bài đánh giá:
 *   node tools/check-coverage.mjs --package <gói> [--package <gói>] --solutions <thư mục> [--solutions …] --scope docs/loi-giai/do-phu-toan.json
 *     --expected so-cau.json --ledger doi-chieu.json --images <anh> [--images …] --out <thư mục riêng> [--record <ghi chú cách đối chiếu>]
 *
 * so-cau.json: {"mã đề": số câu của nguồn}. doi-chieu.json: {"mã câu": {hash, method}} là bản ghi những câu đã đối chiếu với nguồn.
 * Câu đổi một ký tự so với lúc đối chiếu sẽ rơi về "chưa đối chiếu": công cụ không hiểu nghĩa, nên không tự nhận là đúng.
 * --record chỉ dùng ngay sau khi đã đối chiếu thật. Kết quả chứa mã câu nên để ở vùng riêng, không đưa vào Git.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { textErrors } from './check-solutions.mjs';

const partsOf = (question) => [question.content.blocks ?? [], ...question.options.map((option) => option.content ?? [])];
const bodyOf = (question) => partsOf(question).map((blocks) => blocks.map((block) => (block.kind === 'text' ? block.text.replace(/\s+/g, ' ').trim() : block.kind === 'table' ? [block.header, ...block.rows] : block.path)));
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** Dấu vân tay nội dung một câu: đề, phương án, bảng và tên hình. Đổi cận tích phân hay bỏ một điều kiện đều ra dấu khác. */
export const fingerprint = (question) => digest(bodyOf(question));
/** Dấu để tìm câu trùng: bỏ tên hình, vì hình của hai câu trùng vẫn khác mã. */
const twinKey = (question) => digest(partsOf(question).map((blocks) => blocks.map((block) => (block.kind === 'text' ? block.text.toLowerCase().replace(/[\s.,]+/g, '') : block.kind === 'table' ? block.rows : 'hinh'))));

const textsOf = (question) => partsOf(question).flat().flatMap((block) => (block.kind === 'text' ? [block.text] : block.kind === 'table' ? [...block.header, ...block.rows.flat()] : []));
const pad = (examId, number) => `${examId}-Q${String(number).padStart(examId.includes('-CD') ? 3 : 2, '0')}`;

/** Mọi vấn đề của gói, từng dòng { id, kind, detail }. block: câu đó chưa dùng để tính độ phủ. codeOf: cách ghép mã câu từ mã đề và số thứ tự. */
export function findIssues({ exams, expected, ledger, hasImage, codeOf = pad }) {
  const issues = [];
  const add = (id, kind, detail, block = true) => issues.push({ id, kind, detail, block });
  const twins = new Map();
  for (const { exam } of exams) for (const lesson of exam.lessons) {
    if (lesson.pages.some((page) => page.img)) add(lesson.id, 'bai_hoc_dang_anh', 'trang lý thuyết còn là ảnh', false);
    for (const page of lesson.pages) if (page.img && !hasImage(page.img)) add(lesson.id, 'thieu_hinh', page.img);
    const errors = lesson.pages.flatMap((page) => page.blocks ?? []).flatMap((block) => (block.kind === 'text' ? [block.text] : [...block.header, ...block.rows.flat()])).flatMap(textErrors);
    if (errors.length > 0) add(lesson.id, 'cong_thuc_loi', errors[0]);
  }
  for (const [examId, count] of Object.entries(expected)) {
    const exam = exams.find((item) => item.exam.exam.id === examId);
    if (!exam) { add(examId, 'thieu_de', 'không có trong gói'); continue; }
    const ids = exam.exam.questions.map((question) => question.id);
    for (let number = 1; number <= count; number += 1) if (!ids.includes(codeOf(examId, number))) add(codeOf(examId, number), 'thieu_cau', 'nguồn có câu này nhưng gói không có');
  }
  for (const { exam, key } of exams) {
    const answers = new Map(key.answers.map((answer) => [answer.question_id, answer]));
    const seen = new Set();
    exam.questions.forEach((question, index) => {
      const { id } = question;
      if (seen.has(id)) add(id, 'lap_ma', `mã câu lặp ở vị trí ${index + 1}`);
      seen.add(id);
      if (id !== codeOf(exam.exam.id, index + 1)) add(id, 'sai_vi_tri', `đứng ở vị trí ${index + 1}`);
      if (question.content.format !== 'text') { add(id, 'chi_co_anh', 'chưa chuyển sang dạng chữ'); return; }
      const errors = textsOf(question).flatMap(textErrors);
      if (errors.length > 0) add(id, 'cong_thuc_loi', errors[0]);
      for (const block of partsOf(question).flat()) if (block.kind === 'media' && !hasImage(block.path)) add(id, 'thieu_hinh', block.path);
      const twin = twinKey(question);
      const hasFigure = partsOf(question).flat().some((block) => block.kind === 'media');
      // Câu có hình chỉ trùng chữ thì chưa chắc trùng, vì công cụ không đọc hình.
      if (twins.has(twin)) add(id, hasFigure ? 'co_the_trung' : 'trung_noi_dung', `giống ${twins.get(twin)}`, !hasFigure);
      else twins.set(twin, id);
      const checked = ledger[id];
      if (question.content.source === 'bien_soan') { if (!checked) add(id, 'cho_doc_lai', 'câu tự soạn, chưa có người đọc lại', false); }
      else if (!checked) add(id, 'chua_doi_chieu', 'chưa đối chiếu với nguồn');
      else if (checked.hash !== fingerprint(question)) add(id, 'chua_doi_chieu', 'nội dung đã đổi so với lần đối chiếu gần nhất');
      const answer = answers.get(id);
      if (!answer?.correct) add(id, 'chua_co_dap_an', answer?.review_note ?? 'không có dòng đáp án');
      else if (answer.review_note) add(id, 'can_xac_nhan', answer.review_note, false);
      if (answer?.correct && !(answer.explanation?.length > 0)) add(id, 'thieu_loi_giai', '');
    });
  }
  return issues;
}

/** Bảng độ phủ theo từng dạng. Mỗi dạng phải có bài học, bài luyện và bài đánh giá dùng được. usesOf: câu dùng để luyện (topic) hay đánh giá (exam). */
export function coverage({ exams, scope, forms, formOf, issues, lessons, usesOf = (question, kind) => [kind] }) {
  const parentOf = (form) => Object.keys(forms).find((key) => forms[key].forms[form]);
  const blocked = new Set(issues.filter((issue) => issue.block).map((issue) => issue.id));
  const all = exams.flatMap(({ exam }) => exam.questions.map((question) => ({ id: question.id, uses: usesOf(question, exam.exam.kind), form: formOf.get(question.id) })));
  const required = [...scope.curriculum, scope.outside].filter(Boolean);
  return required.flatMap((item) => (item.forms.length > 0 ? item.forms : [null]).map((form) => {
    const items = all.filter((question) => form && question.form === form);
    const usable = items.filter((question) => !blocked.has(question.id));
    const pick = (kind) => usable.filter((question) => question.uses.includes(kind)).map((question) => question.id);
    const wanted = (form && scope.lessons[form]) || [];
    const read = wanted.filter((id) => lessons.has(id));
    const row = {
      curriculum_id: item.id, topic_id: form ? parentOf(form) : '', skill_id: form ?? '', skill: form ? forms[parentOf(form)].forms[form] : item.title,
      lesson_ids: read, practice_ids: pick('topic'), assessment_ids: pick('exam'), expected_items: items.length, normalized_items: usable.length, source_ref: item === scope.outside ? 'Tài liệu nguồn của thầy' : scope.source.name,
    };
    const blockers = form
      ? [read.length === 0 && 'thiếu bài lý thuyết', wanted.length > read.length && 'bài lý thuyết không có trong gói', row.practice_ids.length === 0 && 'thiếu bài luyện', row.assessment_ids.length === 0 && 'thiếu bài đánh giá']
      : ['nguồn không có nội dung này'];
    return { ...row, blockers: blockers.filter(Boolean) };
  }));
}

/** Bốn tỷ lệ báo riêng, không gộp thành một con số. */
export function rates({ exams, rows, issues }) {
  const questions = exams.flatMap(({ exam, key }) => exam.questions.map((question) => ({ question, answer: key.answers.find((answer) => answer.question_id === question.id) })));
  const blocked = new Set(issues.filter((issue) => issue.block).map((issue) => issue.id));
  return {
    phu_chuong_trinh: [rows.filter((row) => row.blockers.length === 0).length, rows.length],
    chuan_hoa_bai_hoc: [exams.flatMap(({ exam }) => exam.lessons).filter((lesson) => lesson.pages.every((page) => page.blocks)).length, exams.flatMap(({ exam }) => exam.lessons).length],
    chuan_hoa: [questions.filter(({ question }) => question.content.format === 'text' && !blocked.has(question.id)).length, questions.length],
    da_kiem_duyet: [questions.filter(({ answer }) => answer?.review_status === 'ok').length, questions.length],
    duoc_phat_hanh: [questions.filter(({ question, answer }) => answer?.review_status === 'ok' && !blocked.has(question.id)).length, questions.length],
  };
}

const cell = (value) => `"${(Array.isArray(value) ? value.join(' ') : String(value)).replace(/"/g, '""')}"`;
export const toCsv = (rows, columns) => `\ufeff${[columns.join(','), ...rows.map((row) => columns.map((name) => cell(row[name])).join(','))].join('\n')}\n`;
const COLUMNS = ['curriculum_id', 'topic_id', 'skill_id', 'skill', 'lesson_ids', 'practice_ids', 'assessment_ids', 'expected_items', 'normalized_items', 'source_ref', 'blockers'];

/** Ghi coverage.csv, issues.csv, manifest.json vào vùng riêng và in số tổng hợp. */
export function writeReport({ out, scope, exams, rows, issues }) {
  const summary = rates({ exams, rows, issues });
  const count = Object.fromEntries([...Map.groupBy(issues, (issue) => issue.kind)].map(([kind, list]) => [kind, list.length]));
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'coverage.csv'), toCsv(rows, COLUMNS));
  writeFileSync(path.join(out, 'issues.csv'), toCsv(issues, ['id', 'kind', 'detail', 'block']));
  writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({
    created_at: new Date().toISOString(), scope: scope.source, rates: summary, issues: count,
    exams: exams.map(({ exam }) => ({ id: exam.exam.id, questions: exam.questions.length, lessons: exam.lessons.length, hash: digest(exam.questions.map(fingerprint)) })),
  }, null, 1));
  for (const [name, [done, total]] of Object.entries(summary)) console.log(`${name}: ${done}/${total}`);
  console.log('Vấn đề:', JSON.stringify(count));
  for (const row of rows) if (row.blockers.length > 0) console.log(`  ${row.curriculum_id} ${row.skill_id} ${row.skill}: ${row.blockers.join(', ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const many = { type: 'string', multiple: true };
  const one = { type: 'string' };
  const { values } = parseArgs({ options: { package: many, solutions: many, images: many, scope: one, expected: one, ledger: one, out: one, record: one } });
  for (const name of ['package', 'solutions', 'images', 'scope', 'expected', 'ledger', 'out']) if (!values[name]) throw new Error(`Cần --${name}`);
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const { readMathPackage } = await import('./import-math.mjs');
  // Gói đứng trước thắng: bản mới của một chuyên đề thay bản cũ.
  const found = new Map();
  for (const folder of values.package) for (const exam of await readMathPackage(folder)) if (!found.has(exam.exam.exam.id)) found.set(exam.exam.exam.id, exam);
  const exams = [...found.values()];
  const scope = read(values.scope);
  const formOf = new Map(values.solutions.flatMap((folder) => readdirSync(folder).filter((name) => name.endsWith('.json')).map((name) => read(path.join(folder, name)))).flatMap((file) => file.questions ?? []).map((item) => [item.id, item.form]));
  const hasImage = (name) => values.images.some((folder) => existsSync(path.join(folder, name)));
  const ledger = existsSync(values.ledger) ? read(values.ledger) : {};
  if (values.record) {
    for (const { exam } of exams) for (const question of exam.questions) if (question.content.source !== 'bien_soan') ledger[question.id] ??= { hash: fingerprint(question), method: values.record };
    writeFileSync(values.ledger, JSON.stringify(ledger));
  }
  const issues = findIssues({ exams, expected: read(values.expected), ledger, hasImage });
  const lessons = new Set(exams.flatMap(({ exam }) => exam.lessons).filter((lesson) => lesson.pages.every((page) => page.blocks || hasImage(page.img))).map((lesson) => lesson.id));
  const forms = JSON.parse(readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/loi-giai/dang-bai-toan.json'), 'utf8'));
  const rows = coverage({ exams, scope, forms, formOf, issues, lessons });
  writeReport({ out: values.out, scope, exams, rows, issues });
}
