/**
 * Kiểm tra tệp lời giải do công cụ ngoài soạn, trước khi nhập làm bản nháp:
 *   npm run check:solutions -- --package <goi-toan> --file <tệp hoặc thư mục .json> [--file …]
 *   npm run check:solutions -- --known <danh-sach-cau.json> --file …   (Vật lý, hoặc khi không có gói)
 *
 * Nhận hai loại tệp: "loi-giai-1" (lời giải) và "kiem-tra-1" (đáp án giải độc lập, để đối chiếu).
 * Không gọi mạng, không ghi gì. Định dạng ở docs/loi-giai/PROMPT_GIAI_*.md.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { cleanNumber } from '../public/assets/js/services/reading-service.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
export const FORMS = Object.fromEntries(['toan', 'vat-ly'].map((subject) => [subject, JSON.parse(read(`docs/loi-giai/dang-bai-${subject}.json`))]));

const KEYS = { single_choice: 'ABCD', true_false: 'abcd', short_answer: '' };
const LEVELS = ['nhan_biet', 'thong_hieu', 'van_dung'];
const CONFIDENCE = ['chac', 'can_xem', 'khong_giai_duoc'];
const TEXTS = ['stem', 'figure', 'idea', 'conclusion', 'common_mistake', 'quick_way', 'check', 'issue'];
// Vật lý có sẵn đáp án và lời giải nguồn, nên thêm dữ kiện dùng chung và kết quả so với nguồn.
const SOURCE_TEXTS = ['context', 'source_note'];
const SOURCE_MATCH = ['khop', 'lech', 'khong_co'];
const REQUIRED = ['stem', 'idea', 'conclusion', 'check'];

// KaTeX là tệp cho trình duyệt (UMD), nên nạp qua một module giả.
const katex = (() => {
  const module = { exports: {} };
  new Function('module', 'exports', read('public/assets/vendor/katex-0.19.3/katex.min.js'))(module, module.exports);
  return module.exports;
})();

/** Đáp án về dạng lưu trong database: B, TFFT, -4.41. Sai dạng thì trả null. */
export function normalizeAnswer(type, raw) {
  const text = String(raw ?? '').replace(/\s/g, '');
  if (type === 'single_choice') return /^[A-D]$/.test(text) ? text : null;
  if (type === 'true_false') return /^[TF]{4}$/.test(text) ? text : null;
  const number = cleanNumber(text);
  if (number === null) return null;
  const [whole, fraction = ''] = number.replace(',', '.').split('.');
  const kept = fraction.replace(/0+$/, '');
  return kept ? `${whole}.${kept}` : whole;
}

/** Lỗi trong một chuỗi chữ có công thức giữa hai dấu $. */
export function textErrors(text) {
  if (/[\u0000-\u0009\u000b-\u001f]/.test(text)) return ['có ký tự điều khiển, thường do LaTeX bị hỏng khi ghi JSON'];
  if (/\$\$|\\\(|\\\[/.test(text)) return ['công thức phải đặt giữa hai dấu $ đơn'];
  const parts = text.split('$');
  if (parts.length % 2 === 0) return ['thiếu một dấu $'];
  const errors = [];
  parts.forEach((part, index) => {
    if (index % 2 === 0) {
      if (/\\[a-zA-Z]+/.test(part)) errors.push(`lệnh LaTeX nằm ngoài dấu $: ${part.match(/\\[a-zA-Z]+/)[0]}`);
      if (/<\/?[a-z][^>]*>/i.test(part)) errors.push('có thẻ HTML');
      return;
    }
    if (part.includes('\n')) { errors.push('công thức bị xuống dòng'); return; }
    try {
      katex.renderToString(part.replace(/(?<!\\)%/g, '\\%'), { throwOnError: true, strict: false, trust: false, maxExpand: 200 });
    } catch (error) { errors.push(`công thức sai: ${part.slice(0, 60)} (${error.message.slice(0, 80)})`); }
  });
  return errors;
}

const words = (text) => new Set(text.normalize('NFC').toLowerCase().replace(/\$[^$]*\$/g, ' ').match(/\p{L}{2,}/gu) ?? []);
/** Tỉ lệ chữ của đề chép lại có trong chữ trích từ PDF: thấp nghĩa là có thể chép nhầm câu. */
export function overlap(copy, source) {
  const left = words(copy);
  const right = words(source);
  if (left.size < 4 || right.size < 4) return 1;
  return [...left].filter((word) => right.has(word)).length / left.size;
}

/** known: Map mã câu -> { type, text, correct }. Trả về { errors, warnings }, mỗi dòng là { id, message }. */
export function checkSolutions(data, known) {
  const errors = [];
  const warnings = [];
  if (data.format !== 'loi-giai-1' || !Array.isArray(data.questions) || !FORMS[data.subject]) return { errors: [{ id: data.batch ?? '?', message: 'sai định dạng ngoài cùng' }], warnings };
  const forms = FORMS[data.subject];
  const hasSource = data.subject === 'vat-ly';
  const seen = new Set();
  for (const question of data.questions) {
    const id = String(question.id);
    const fail = (message) => errors.push({ id, message });
    const warn = (message) => warnings.push({ id, message });
    const source = known.get(id);
    if (!source) { fail('mã câu không có trong gói'); continue; }
    if (seen.has(id)) { fail('mã câu bị lặp'); continue; }
    seen.add(id);
    if (question.type !== source.type) { fail(`dạng câu phải là ${source.type}`); continue; }

    const list = (value) => (Array.isArray(value) ? value : []);
    const dictionary = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
    const options = dictionary(question.options);
    const statements = dictionary(question.statements);
    const wrong = dictionary(question.wrong_options);
    const texts = [...[...TEXTS, ...(hasSource ? SOURCE_TEXTS : [])].map((name) => [name, question[name]]), ...list(question.steps).map((text, index) => [`steps ${index + 1}`, text]),
      ...list(question.knowledge).map((text) => ['knowledge', text]), ...Object.entries(options).map(([key, text]) => [`options ${key}`, text]),
      ...Object.entries(statements).map(([key, item]) => [`statements ${key}`, item?.reason]), ...Object.entries(wrong).map(([key, text]) => [`wrong_options ${key}`, text])];
    for (const [name, text] of texts) {
      if (typeof text !== 'string') fail(`${name} phải là chữ`);
      else for (const message of textErrors(text)) fail(`${name}: ${message}`);
    }
    if (Object.keys(options).join('') !== KEYS[source.type]) fail('thiếu hoặc thừa phương án');
    if (!forms[question.topic]?.forms[question.form]) fail(`chuyên đề hoặc dạng bài không có trong danh mục: ${question.topic}, ${question.form}`);
    if (!LEVELS.includes(question.level)) fail(`mức độ không hợp lệ: ${question.level}`);
    if (!CONFIDENCE.includes(question.confidence)) fail(`confidence không hợp lệ: ${question.confidence}`);

    if (hasSource && !SOURCE_MATCH.includes(question.source_match)) fail(`source_match không hợp lệ: ${question.source_match}`);
    if (hasSource && question.source_match === 'lech') {
      if (!question.source_note) fail('lệch với nguồn thì phải giải thích ở source_note');
      warn(`lệch với nguồn: ${question.source_note}`);
    }

    if (question.answer === null || question.confidence === 'khong_giai_duoc') {
      if (question.answer !== null) fail('không giải được thì answer phải là null');
      if (!question.issue) fail('không có đáp án thì phải ghi lý do ở issue');
      warn(`chưa có đáp án: ${question.issue}`);
      continue;
    }
    for (const name of REQUIRED) if (!String(question[name] ?? '').trim()) fail(`${name} để trống`);
    const answer = normalizeAnswer(source.type, question.answer);
    if (!answer) { fail(`đáp án sai dạng: ${question.answer}`); continue; }
    if (source.type === 'true_false') {
      if (Object.keys(statements).join('') !== 'abcd') fail('statements phải đủ bốn ý a, b, c, d');
      else if ([...'abcd'].map((key) => (statements[key].answer === true ? 'T' : statements[key].answer === false ? 'F' : '?')).join('') !== answer) fail('answer không khớp với statements');
    } else if (list(question.steps).length === 0) fail('không có bước giải');
    else if (question.steps.length === 1 && question.level !== 'nhan_biet') warn('chỉ có một bước giải');
    if (source.type === 'single_choice') {
      if (Object.keys(wrong).join('') !== KEYS.single_choice.replace(answer, '')) fail('wrong_options phải có đúng ba phương án còn lại');
      const chosen = /[Cc]họn\s+(?:đáp án\s+|phương án\s+)?([A-D])(?![\p{L}])/u.exec(question.conclusion)?.[1];
      if (chosen && chosen !== answer) fail(`conclusion chọn ${chosen} nhưng answer là ${answer}`);
    }
    if (source.type === 'short_answer' && answer.length > 4) warn(`đáp án ${answer} dài hơn 4 ô của phiếu trả lời`);
    if (question.confidence === 'can_xem') warn(`cần xem: ${question.issue || 'không ghi lý do'}`);
    else if (question.issue) warn(`ghi chú: ${question.issue}`);
    if (source.correct && source.correct !== answer) warn(`khác đáp án đang có: ${answer} và ${source.correct}`);
    if (overlap(question.stem, source.text) < 0.6) warn('đề chép lại khác nhiều so với đề gốc, có thể nhầm câu');
  }
  const batch = [...known.keys()].filter((id) => known.get(id).batch === data.batch);
  for (const id of batch) if (!seen.has(id)) errors.push({ id, message: 'thiếu câu này trong tệp' });
  return { errors, warnings };
}

/** So đáp án lời giải với tệp giải độc lập. Trả về các câu lệch và số câu khớp. */
export function compareAnswers(data, second, known) {
  const result = { same: 0, different: [] };
  for (const question of data.questions) {
    const type = known.get(question.id)?.type;
    if (!type) continue;
    const first = normalizeAnswer(type, question.answer);
    const other = normalizeAnswer(type, second.answers?.[question.id]?.answer);
    if (first && first === other) result.same += 1;
    else result.different.push({ id: question.id, message: `lời giải ${first ?? 'không có'}, giải lại ${other ?? 'không có'}` });
  }
  return result;
}

/** Danh sách câu trong gói Toán. Chuyên đề chia đợt 20 câu, mỗi đề là một đợt. */
export function listKnown(exams) {
  const known = new Map();
  for (const { exam, key } of exams) {
    const types = new Map(exam.sections.map((section) => [section.id, section.type]));
    const correct = new Map(key.answers.map((answer) => [answer.question_id, answer.correct]));
    for (const question of exam.questions) {
      known.set(question.id, {
        type: types.get(question.section_id), correct: correct.get(question.id) ?? null, text: question.content.text, number: question.number,
        image: question.content.img, batch: exam.exam.kind === 'topic' ? `${exam.exam.id}-S${Math.ceil(question.number / 20)}` : exam.exam.id,
      });
    }
  }
  return known;
}

const collect = (target) => (statSync(target).isDirectory() ? readdirSync(target).filter((name) => name.endsWith('.json')).sort().map((name) => path.join(target, name)) : [target]);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { package: { type: 'string' }, known: { type: 'string' }, file: { type: 'string', multiple: true } } });
  if (!(values.package || values.known) || !values.file) throw new Error('Cần --package <goi-toan> hoặc --known <danh-sach-cau.json>, và --file <tệp hoặc thư mục>');
  const loadPackage = async () => listKnown(await (await import('./import-math.mjs')).readMathPackage(values.package));
  const known = values.known ? new Map(Object.entries(JSON.parse(readFileSync(values.known, 'utf8')))) : await loadPackage();
  const solutions = [];
  const seconds = new Map();
  let failed = 0;
  for (const file of values.file.flatMap(collect)) {
    let data;
    try { data = JSON.parse(readFileSync(file, 'utf8')); } catch (error) { console.log(`✗ ${path.basename(file)}: không đọc được JSON (${error.message})`); failed += 1; continue; }
    if (data.format === 'kiem-tra-1') seconds.set(data.batch, data);
    else solutions.push([path.basename(file), data]);
  }
  for (const [name, data] of solutions) {
    const { errors, warnings } = checkSolutions(data, known);
    failed += errors.length;
    console.log(`\n${errors.length === 0 ? '✓' : '✗'} ${name}: ${data.questions?.length ?? 0} câu, ${errors.length} lỗi, ${warnings.length} chỗ cần xem`);
    for (const { id, message } of errors) console.log(`  lỗi  ${id}: ${message}`);
    for (const { id, message } of warnings) console.log(`  xem  ${id}: ${message}`);
    const second = seconds.get(data.batch);
    if (!second || !Array.isArray(data.questions)) continue;
    const { same, different } = compareAnswers(data, second, known);
    console.log(`  Đối chiếu với lần giải độc lập: khớp ${same}, lệch ${different.length}`);
    for (const { id, message } of different) console.log(`  lệch ${id}: ${message}`);
  }
  process.exitCode = failed > 0 ? 1 : 0;
}
