/**
 * Gói chuyên đề Vật lý: bài lý thuyết dạng chữ, câu soạn thêm và bài kiểm tra chuyên đề lấy câu từ các đề đã chuẩn hóa.
 *   node tools/physics-topics.mjs --bank <gói VL26-V3> --questions cau.json --lessons bai.json --labels nhan.json --out <thư mục gói>
 * Ghi <out>/chuyen-de.json. Nhập, đếm lại và quay lại bằng `npm run import:release -- --package <out>`, không đụng tới khóa đề thi.
 *
 * cau.json: "loi-giai-1", câu tự soạn có mã VL26-BS-…  bai.json: [{ form, title, text }]  nhan.json: { "mã câu": "dạng đúng" }.
 * Gói là dữ liệu riêng, không đưa vào Git.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { blocksOf, explanationLines, plainText } from './build-math-package.mjs';
import { checkSolutions, FORMS } from './check-solutions.mjs';
import { SECTIONS, scoringOf, TYPES } from './import-physics.mjs';

export const TOPIC_FORMAT = 'vat-ly-chuyen-de-1';
export const TOPIC_FILE = 'chuyen-de.json';
const SOURCE = 'VL26-BS';
const COURSE = { code: 'vat-ly-chuyen-de-2026', subject: 'vat-ly', title: 'Vật lý theo chuyên đề 2026', kind: 'topic', position: 2 };
const TYPE = { single_choice: 'single_choice', true_false: 'true_false_group', short_answer: 'short_answer' };
const QUOTA = [18, 4, 6];
const DIFFICULTY = { nhan_biet: 1, thong_hieu: 2, van_dung: 3 };
const SECONDS = { single_choice: 75, true_false: 180, short_answer: 150 };
/** Kiến thức lớp 10, 11 chỉ có bài ôn và câu luyện, không có bài kiểm tra riêng. */
const NO_TEST = 'vl_khac';

const prefixOf = (form) => form.split('-')[0];
const topicOf = (code) => `vly-${code.slice(3).replaceAll('_', '-')}`;
const digest = (value) => createHash('sha256').update(value).digest('hex');
export const formTopic = (form) => {
  const parent = Object.keys(FORMS['vat-ly']).find((key) => FORMS['vat-ly'][key].forms[form]);
  if (!parent) throw new Error(`Không có dạng ${form} trong danh mục Vật lý`);
  return `${topicOf(parent)}.${form.toLowerCase()}`;
};

/** Câu tự soạn sang đúng dạng của ngân hàng chung. */
function questionRow(item, release) {
  const statement = item.type === 'true_false';
  const stem = plainText(item.stem);
  return {
    code: item.id, release, source: SOURCE, topic: formTopic(item.form), type: TYPE[item.type], status: 'normalized', stem: blocksOf(item.stem),
    parts: Object.entries(item.options).map(([key, text]) => ({ kind: statement ? 'statement' : 'option', key, content: blocksOf(text) })),
    search_text: stem, level: item.level, difficulty: DIFFICULTY[item.level], seconds: SECONDS[item.type], cluster: item.id, is_vetted: false, conversion: 'converted',
    group: null, group_position: null, label: item.id, unit: item.form, ordinal: Number(/\d+$/.exec(item.id)[0]), regions: null, page_start: 1, page_end: 1,
    issues: item.issue ? [{ code: `${item.id}.note`, issue: 'editor_note', detail: item.issue, blocking: item.confidence !== 'chac' }] : [],
  };
}

const answerRow = (item, release) => ({
  code: `${item.id}#${release}`, question: item.id, explanation: explanationLines(item).join('\n'), provenance: 'Claude soạn, đã tính lại bằng máy khi có số liệu',
  answer: item.type === 'true_false' ? Object.fromEntries(Object.entries(item.statements).map(([key, { answer }]) => [key, answer])) : item.answer,
});

/** Chọn câu cho bài kiểm tra: xoay vòng qua các dạng, không lấy hai câu cùng cụm. Cùng kho câu thì luôn ra cùng một bài. */
export function pickTest(pool, quota) {
  const used = new Set();
  return quota.map((count, index) => {
    const ofType = pool.filter((row) => row.type === Object.values(TYPE)[index]).sort((a, b) => digest(a.id).localeCompare(digest(b.id)));
    const queues = [...Map.groupBy(ofType, (row) => row.topic)].sort(([a], [b]) => a.localeCompare(b)).map(([, list]) => list);
    const picks = [];
    while (picks.length < count && queues.some((list) => list.length > 0)) {
      for (const list of queues) {
        const row = list.shift();
        if (!row || picks.length === count || used.has(row.cluster)) continue;
        used.add(row.cluster);
        picks.push(row);
      }
    }
    if (picks.length < count) throw new Error(`Chỉ đủ ${picks.length} trên ${count} câu ${SECTIONS[index][1]}`);
    return picks.sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id)).map((row) => row.id);
  });
}

/** bank: các dòng câu của gói đề { id, topic, type, difficulty, cluster, usable }. */
export function buildTopicPackage({ bank, questions, lessons, labels = {}, release = 'VL26-CD1' }) {
  const forms = FORMS['vat-ly'];
  const { errors } = checkSolutions({ format: 'loi-giai-1', subject: 'vat-ly', batch: SOURCE, questions }, new Map(questions.map((row) => [row.id, { type: row.type, text: row.stem, correct: null }])));
  if (errors.length > 0) throw new Error(`Câu soạn thêm có lỗi: ${errors.slice(0, 5).map((row) => `${row.id} ${row.message}`).join('; ')}`);
  const known = new Set(bank.map((row) => row.id));
  for (const id of Object.keys(labels)) if (!known.has(id)) throw new Error(`Gán dạng cho câu không có trong gói đề: ${id}`);
  const pool = [
    ...bank.filter((row) => row.usable).map((row) => ({ ...row, topic: labels[row.id] ? formTopic(labels[row.id]) : row.topic })),
    ...questions.filter((row) => row.confidence === 'chac').map((row) => ({ id: row.id, topic: formTopic(row.form), type: TYPE[row.type], difficulty: DIFFICULTY[row.level], cluster: row.id })),
  ];
  const modules = Object.entries(forms).map(([key, value], index) => ({ code: `VL26-CD-${prefixOf(Object.keys(value.forms)[0])}`, topic: topicOf(key), title: value.name, position: index + 1, key }));
  const text = new Map(lessons.map((row) => [row.form, row]));
  return {
    format: TOPIC_FORMAT, release, course: COURSE,
    modules: modules.map(({ key, ...row }) => row),
    lessons: modules.flatMap((module) => Object.keys(forms[module.key].forms).filter((form) => text.has(form)).map((form, index) => ({
      code: `VL26-LT-${form}`, module: module.code, form, title: text.get(form).title, position: index + 1, content: blocksOf(text.get(form).text) }))),
    questions, labels,
    tests: modules.filter((module) => module.key !== NO_TEST).map((module) => ({
      code: `VL26-KT-${prefixOf(Object.keys(forms[module.key].forms)[0])}`, module: module.code, title: `Kiểm tra chuyên đề ${module.title}`, minutes: 50,
      sections: pickTest(pool.filter((row) => row.topic.startsWith(`${module.topic}.`)), QUOTA) })),
  };
}

/** Các bước import_content, cùng dạng với readRelease để dùng chung lệnh nhập, đếm lại và quay lại. */
export function topicSteps(data, sha256) {
  if (data.format !== TOPIC_FORMAT) throw new Error(`Gói có định dạng ${data.format}, công cụ này cần ${TOPIC_FORMAT}`);
  const { release, course } = data;
  const points = { single: [0, 0.25], tf: [0, 0.1, 0.25, 0.5, 1], short: [0, 0.25] };
  return {
    release, course: course.code, subject: 'vat-ly', source: release, sha256, partial: false,
    steps: [
      ['source', [{ code: SOURCE, subject: 'vat-ly', title: 'Bài lý thuyết và câu hỏi soạn thêm theo chuyên đề', author: null, file_name: 'bien-soan', sha256: null, page_count: 1,
        answers: 'in_document', needs_rights_check: false, rights_note: 'Nội dung tự soạn cho website, chờ thầy duyệt.' }]],
      ['course', [course]],
      ['release', [{ code: release, course: course.code, title: 'Vật lý theo chuyên đề, bản nháp' }]],
      ['topic_module', data.modules.map((row) => ({ ...row, course: course.code }))],
      ['topic_lesson', data.lessons.map((row) => ({ ...row, source: SOURCE }))],
      ['release_question', data.questions.map((row) => questionRow(row, release))],
      ['answer', data.questions.map((row) => answerRow(row, release))],
      ['topic_label', Object.entries(data.labels).map(([code, form]) => ({ code, topic: formTopic(form) }))],
      ['exam', data.tests.map((test, index) => ({ code: test.code, module: test.module, title: test.title, position: index + 1, kind: 'exam', duration_seconds: test.minutes * 60,
        sections: SECTIONS.map(([kind, title], section) => ({ title, type: TYPES[kind], scoring: scoringOf(kind, points[kind]), items: test.sections[section].map((id, item) => [id, item + 1, true]) })) }))],
    ],
  };
}

export function readTopicPackage(packageDir) {
  const data = readFileSync(path.join(packageDir, TOPIC_FILE));
  return topicSteps(JSON.parse(data), digest(data));
}

/** Câu của gói đề đã chuẩn hóa. Câu bị chặn không được dùng; câu chung dữ kiện để lại cho phần luyện tập, vì phải đi cả nhóm. */
export function readBank(packageDir) {
  const db = new DatabaseSync(path.join(packageDir, readdirSync(packageDir).find((file) => file.endsWith('.sqlite'))), { readOnly: true });
  return db.prepare(`select id, topic, type, difficulty, duplicate_cluster as cluster, group_code is null and review_status <> 'needs_review' and conversion_status = 'converted'
    and not exists (select 1 from review_issues i where i.question = questions.id and i.blocking = 1) as usable from questions order by id`).all().map((row) => ({ ...row, usable: row.usable === 1 }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const one = { type: 'string' };
  const { values } = parseArgs({ options: { bank: one, questions: one, lessons: one, labels: one, release: one, out: one } });
  for (const name of ['bank', 'questions', 'lessons', 'out']) if (!values[name]) throw new Error(`Cần --${name}`);
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const data = buildTopicPackage({ bank: readBank(values.bank), questions: read(values.questions).questions, lessons: read(values.lessons), labels: values.labels ? read(values.labels) : {}, release: values.release });
  mkdirSync(values.out, { recursive: true });
  writeFileSync(path.join(values.out, TOPIC_FILE), JSON.stringify(data, null, 1));
  console.log(`${data.modules.length} chuyên đề, ${data.lessons.length} bài lý thuyết, ${data.questions.length} câu soạn thêm, ${data.tests.length} bài kiểm tra`);
}
