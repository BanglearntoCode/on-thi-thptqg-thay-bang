/**
 * Bảng độ phủ môn Vật lý, từ gói đề đã chuẩn hóa và gói chuyên đề:
 *   node tools/physics-coverage.mjs --bank <gói VL26-V3> --package <gói chuyên đề> --ledger doi-chieu.json --out <thư mục riêng> [--record cach-doi-chieu.json]
 *
 * Mỗi câu được tính cùng dữ kiện chung, hằng số đầu đề và mã băm của từng hình. Hình bị thay (mất nhãn trục), bảng đảo cột hay hằng số đổi giá trị
 * đều làm câu rơi về "chưa đối chiếu", dù công thức vẫn hiển thị được. --record: {"mã câu": "cách đối chiếu"}, chỉ dùng ngay sau khi đã đối chiếu thật.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { SELF_MADE } from './build-math-package.mjs';
import { coverage, findIssues, fingerprint, writeReport } from './check-coverage.mjs';
import { FORMS } from './check-solutions.mjs';
import { formTopic, TOPIC_FILE, topicSteps } from './physics-topics.mjs';

const FORM_OF = new Map(Object.values(FORMS['vat-ly']).flatMap((topic) => Object.keys(topic.forms)).map((form) => [formTopic(form), form]));
export const codeOf = (exam, number) => (exam === 'VL26-BS' ? null : `${exam}-${String(number).padStart(2, '0')}`);

/** Gói đề về dạng chung của bảng độ phủ. Trả về { exams, forms: mã câu -> dạng, blocked, groups, missing: ảnh không khớp mã băm }. */
export function readPhysicsBank(packageDir) {
  const db = new DatabaseSync(path.join(packageDir, readdirSync(packageDir).find((file) => file.endsWith('.sqlite'))), { readOnly: true });
  const all = (sql) => db.prepare(sql).all();
  const missing = new Set();
  const media = new Map(all("select code, path, sha256 from media where usage = 'display'").map((row) => {
    const file = path.join(packageDir, 'media', row.path);
    const hash = existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'khong-co';
    if (hash !== row.sha256) missing.add(`${row.code}@${hash.slice(0, 16)}`);
    return [row.code, `${row.code}@${hash.slice(0, 16)}`];
  }));
  const blocks = (json) => JSON.parse(json ?? '[]').map((block) => (block.kind === 'media' ? { kind: 'media', path: media.get(block.media_id) ?? block.media_id }
    : block.kind === 'table' ? { ...block, header: block.header ?? [] } : block));
  const groups = new Map(all('select code, content from groups').map((row) => [row.code, blocks(row.content)]));
  const answers = new Map(all('select question, answer, explanation from answers').map((row) => [row.question, row]));
  const list = all('select * from questions order by position');
  const exams = all('select code, note from exams order by position').map((exam) => {
    const questions = list.filter((row) => row.exam === exam.code);
    return {
      exam: {
        exam: { id: exam.code, kind: 'exam' }, lessons: [],
        questions: questions.map((row) => ({ id: row.id, content: { format: 'text', blocks: [...(exam.note ? [{ kind: 'text', text: exam.note }] : []), ...(groups.get(row.group_code) ?? []), ...blocks(row.stem)] },
          options: JSON.parse(row.parts).map((part) => ({ content: blocks(JSON.stringify(part.content)) })) })),
      },
      key: { answers: questions.map((row) => ({ question_id: row.id, correct: answers.get(row.id)?.answer ?? null, explanation: answers.get(row.id)?.explanation ?? '', review_status: 'can_duyet' })) },
    };
  });
  return {
    exams, missing, forms: new Map(list.map((row) => [row.id, FORM_OF.get(row.topic)])), groups: new Set(list.filter((row) => row.group_code).map((row) => row.id)),
    flags: all('select question, code, detail, blocking from review_issues order by question, id'),
  };
}

/** Câu soạn thêm và bài lý thuyết của gói chuyên đề, cùng dạng. */
export function readTopicExam(data) {
  const steps = Object.fromEntries(topicSteps(data, '').steps);
  return {
    exam: { exam: { id: 'VL26-BS', kind: 'topic' }, lessons: data.lessons.map((row) => ({ id: row.code, pages: [{ blocks: row.content }] })),
      questions: steps.release_question.map((row) => ({ id: row.code, content: { format: 'text', source: SELF_MADE, blocks: row.stem }, options: row.parts })) },
    key: { answers: steps.answer.map((row) => ({ question_id: row.question, correct: row.answer, explanation: row.explanation, review_status: 'can_duyet' })) },
  };
}

export function physicsReport({ bank, topic, ledger, scope }) {
  const extra = readTopicExam(topic);
  const exams = [...bank.exams, extra];
  const issues = [
    ...bank.flags.map((row) => ({ id: row.question, kind: row.blocking === 1 ? `co_${row.code}` : 'ghi_chu', detail: row.detail, block: row.blocking === 1 })),
    ...findIssues({ exams, expected: Object.fromEntries(bank.exams.map(({ exam }) => [exam.exam.id, 28])), ledger, codeOf, hasImage: (name) => name.includes('@') && !bank.missing.has(name) })
      .filter((row) => !(row.kind === 'sai_vi_tri' && row.id.startsWith('VL26-BS'))),
  ];
  const formOf = new Map([...bank.forms, ...Object.entries(topic.labels), ...topic.questions.map((row) => [row.id, row.form])]);
  const tested = new Set(topic.tests.flatMap((test) => test.sections.flat()));
  const rows = coverage({ exams, issues, formOf, forms: FORMS['vat-ly'], lessons: new Set(topic.lessons.map((row) => row.code)),
    scope: { ...scope, lessons: Object.fromEntries(Object.values(FORMS['vat-ly']).flatMap((parent) => Object.keys(parent.forms)).map((form) => [form, [`VL26-LT-${form}`]])) },
    // Luyện theo dạng lấy câu từ cả kho; đánh giá là câu của đề thi hoặc của bài kiểm tra chuyên đề.
    usesOf: (question, kind) => (kind === 'exam' || tested.has(question.id) ? ['topic', 'exam'] : ['topic']) });
  return { exams, issues, rows };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const one = { type: 'string' };
  const { values } = parseArgs({ options: { bank: one, package: one, ledger: one, out: one, record: one } });
  for (const name of ['bank', 'package', 'ledger', 'out']) if (!values[name]) throw new Error(`Cần --${name}`);
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const bank = readPhysicsBank(values.bank);
  const ledger = existsSync(values.ledger) ? read(values.ledger) : {};
  if (values.record) {
    const methods = read(values.record);
    for (const { exam } of bank.exams) for (const question of exam.questions) if (methods[question.id]) ledger[question.id] ??= { hash: fingerprint(question), method: methods[question.id] };
    writeFileSync(values.ledger, JSON.stringify(ledger));
  }
  const scope = read(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/loi-giai/do-phu-vat-ly.json'));
  writeReport({ out: values.out, scope, ...physicsReport({ bank, topic: read(path.join(values.package, TOPIC_FILE)), ledger, scope }) });
}
