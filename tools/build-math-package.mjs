/**
 * Dựng gói nhập Toán từ tệp lời giải "loi-giai-1":
 *   node tools/build-math-package.mjs --frame khung.json --solutions <thư mục> --figures <anh/hinh-da-cat.json> [--lessons bai-hoc.json] [--replacements cau-thay.json] --out <thư mục gói>
 *
 * khung.json: { base: [{ exam, key }], frames: [{ exam, sections, lessons }] }. base là đề đang dùng, giữ nguyên câu cũ và chỉ nối thêm câu mới.
 * bai-hoc.json: [{ exam, title, text }], bài lý thuyết dạng chữ nối sau các bài có sẵn; bảng viết kiểu Markdown.
 * cau-thay.json: tệp loi-giai-1 gồm câu biên soạn thay cho câu gốc bị lỗi, giữ nguyên mã và vị trí. Chỉ nhận câu mà bản gốc ghi "khong_giai_duoc".
 * Ghi <out>/de/<mã đề>.json, đọc được bằng readMathPackage. Không gọi mạng. Gói là dữ liệu riêng, không đưa vào Git.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { normalizeAnswer } from './check-solutions.mjs';

const FRAME = 542;
const FIGURE = '[hình]';
export const SELF_MADE = 'bien_soan';

/** Chữ thay cho hình, dành cho trình đọc màn hình: bỏ dấu $ và lệnh LaTeX thường gặp. */
export const plainText = (text) => text
  .replace(/^\s*\|[\s|:-]+\|\s*$/gm, '').replace(/^\s*\||\|\s*$/gm, '').replace(/ \| /g, ', ')
  .replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2').replace(/\\d?frac(\w)(\w)/g, '$1/$2').replace(/\\sqrt\{([^{}]*)\}/g, '√$1').replace(/\\sqrt(\w)/g, '√$1')
  .replace(/\^\{?\\prime\}?/g, '′').replace(/\^\{?\\circ\}?/g, '°').replace(/\\infty/g, '∞').replace(/\\pi\b/g, 'π').replace(/\\alpha/g, 'α').replace(/\\times/g, '×').replace(/\\(?:overrightarrow|mathrm|left|right)/g, '')
  .replace(/\\[a-zA-Z]+/g, ' ').replace(/[${}\\]/g, '').replace(/\s+/g, ' ').trim();

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());

/** Chữ có bảng Markdown và dòng [hình] thành các khối, mỗi dòng một đoạn. Hình không có chỗ đánh dấu thì đặt cuối. */
export function blocksOf(text, figures = []) {
  const blocks = [];
  const waiting = [...figures];
  const all = text.split('\n');
  for (let index = 0; index < all.length; index += 1) {
    if (all[index].trim() === FIGURE) {
      if (waiting.length === 0) throw new Error('có chỗ đánh dấu hình nhưng không có hình');
      blocks.push(waiting.shift());
    } else if (/^\s*\|/.test(all[index]) && /^\s*\|(\s*:?-+:?\s*\|)+\s*$/.test(all[index + 1] ?? '')) {
      const table = { kind: 'table', header: cells(all[index]), rows: [] };
      for (index += 2; /^\s*\|/.test(all[index] ?? ''); index += 1) table.rows.push(cells(all[index]));
      index -= 1;
      blocks.push(table);
    } else if (all[index].trim()) blocks.push({ kind: 'text', text: all[index].trim() });
  }
  return [...blocks, ...waiting];
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const line = (label, text) => (text ? [`${label}: ${text}`] : []);

/** Các dòng lời giải, theo thứ tự trang kết quả đang hiển thị. */
export function explanationLines(item) {
  return [
    ...line('Hướng giải', item.idea), ...item.steps,
    ...Object.entries(item.statements ?? {}).map(([key, { answer, reason }]) => `${key}) ${answer ? 'Đúng' : 'Sai'}. ${reason}`),
    ...(item.type === 'true_false' ? [] : line('Kết luận', item.conclusion)), ...line('Cách nhanh', item.quick_way),
    ...Object.entries(item.wrong_options ?? {}).map(([key, reason]) => `Vì sao ${key} sai: ${reason}`),
    ...line('Kiến thức', item.knowledge.map((text) => text.replace(/\.$/, '')).join('; ')), ...line('Lỗi hay gặp', item.common_mistake), ...line('Kiểm tra lại', item.check),
  ];
}

export const explanationOf = (item) => explanationLines(item).map(escape);

const NOTES = { chac: '', can_xem: 'Cần thầy xác nhận: ', khong_giai_duoc: 'Đề lỗi, chưa có đáp án: ' };

/** Một câu của gói. image: { width, height, figures } hoặc undefined với câu tự soạn. */
export function questionOf(item, { examId, sectionId, number, image }) {
  const alt = plainText(item.figure || 'Hình của câu hỏi');
  const figures = (part) => (image?.figures ?? []).filter((figure) => figure.part === part).map(({ path: name, width, height }) => ({ kind: 'media', path: name, width, height, alt }));
  const text = plainText(item.stem.replaceAll(FIGURE, ''));
  const content = {
    ...(image ? { img: `toan/${examId}/${item.id}.webp`, w: FRAME, h: Math.round(image.height * FRAME / image.width * 10) / 10 } : {}),
    stem: [], text, format: 'text', blocks: blocksOf(item.stem, figures('stem')), source: image ? 'source_only' : SELF_MADE,
  };
  const options = Object.entries(item.options).map(([id, value]) => ({ id, blocks: [], text: plainText(value.replaceAll(FIGURE, '')), content: blocksOf(value, figures(id)) }));
  const correct = item.confidence === 'khong_giai_duoc' ? null : normalizeAnswer(item.type, item.answer);
  const note = [image ? '' : item.replaces ? `Câu biên soạn thay câu gốc bị lỗi (${item.replaces}) ` : 'Câu biên soạn thêm cho dạng còn thiếu bài luyện. ', item.issue ? `${NOTES[item.confidence]}${item.issue}` : ''].join('').trim();
  return {
    question: { id: item.id, exam_id: examId, section_id: sectionId, number, skill: item.topicSkill, stem_html: '', arrange: null, copied_from: null, skill_auto: false, content, options },
    answer: {
      question_id: item.id, correct, explanation: correct ? explanationOf(item) : [], stem_vi: '', key_source: correct ? 'de_xuat' : 'chua_co',
      explanation_source: correct ? 'bien_soan' : 'khong_co', review_status: 'can_duyet', review_note: note,
    },
  };
}

const numberOf = (id) => Number(/-Q(\d+)$/.exec(id)[1]);
const examOf = (id) => id.replace(/-Q\d+$/, '');

/** Nối câu mới vào khung đề. Câu mới phải nối tiếp đúng số thứ tự, thiếu một số là dừng. */
export function buildExam({ exam, sections, lessons = [], questions = [], answers = [] }, items, images, instructions) {
  const result = { exam: { exam: { ...exam }, sections: structuredClone(sections), lessons, questions: [...questions] }, key: { exam_id: exam.id, translations: {}, answers: [...answers] } };
  const skill = exam.id.replace(/^TOAN-CD/, 'toan_cd');
  for (const item of [...items].sort((left, right) => numberOf(left.id) - numberOf(right.id))) {
    const number = numberOf(item.id);
    if (number !== result.exam.questions.length + 1) throw new Error(`${exam.id}: thiếu câu trước ${item.id}`);
    let section = result.exam.sections.find((entry) => entry.first_no <= number && number <= entry.last_no);
    if (!section) {
      section = result.exam.sections.at(-1);
      if (section?.type === item.type) section.last_no = number;
      else {
        const position = (section?.position ?? 0) + 1;
        section = { id: `${exam.id}-S${position}`, type: item.type, position, passage_id: null, first_no: number, last_no: number, instruction: instructions[item.type] };
        result.exam.sections.push(section);
      }
    }
    if (section.type !== item.type) throw new Error(`${item.id}: dạng câu không khớp phần ${section.id}`);
    const { question, answer } = questionOf({ ...item, topicSkill: skill }, { examId: exam.id, sectionId: section.id, number, image: images[item.id] });
    result.exam.questions.push(question);
    result.key.answers.push(answer);
  }
  result.exam.exam.question_count = result.exam.questions.length;
  return result;
}

/** Nối bài lý thuyết dạng chữ vào chuyên đề. */
export function addLessons(built, lessons) {
  const { exam, lessons: list } = built.exam;
  for (const lesson of lessons.filter((item) => item.exam === exam.id)) {
    const position = list.length + 1;
    list.push({ id: `${exam.id}-LT${String(position).padStart(2, '0')}`, position, title: lesson.title, pages: [{ source: SELF_MADE, blocks: blocksOf(lesson.text) }] });
  }
  return built;
}

/** Đổi câu gốc bị lỗi thành câu biên soạn cùng mã, cùng dạng bài, cùng kiểu trả lời. */
export function replaceBroken(solutions, replacements) {
  const waiting = new Map(replacements.map((item) => [item.id, item]));
  const result = solutions.map((file) => ({ ...file, questions: file.questions.map((old) => {
    const item = waiting.get(old.id);
    if (!item) return old;
    waiting.delete(old.id);
    if (old.confidence !== 'khong_giai_duoc') throw new Error(`${old.id}: câu gốc không bị lỗi, không thay`);
    if (item.type !== old.type || item.form !== old.form || item.level !== old.level) throw new Error(`${old.id}: câu thay khác kiểu, khác dạng hoặc khác mức`);
    return { ...item, replaces: old.issue };
  }) }));
  if (waiting.size > 0) throw new Error(`Không có câu gốc cho ${[...waiting.keys()].join(', ')}`);
  return result;
}

export function buildPackage({ frame, solutions: files, images: pictures, lessons = [], replacements = [] }) {
  const solutions = replaceBroken(files, replacements);
  const images = Object.fromEntries(Object.entries(pictures).filter(([id]) => !replacements.some((item) => item.id === id)));
  const items = Map.groupBy(solutions.flatMap((file) => file.questions), (item) => examOf(item.id));
  const base = frame.base.map(({ exam, key }) => ({ ...exam, answers: key.answers }));
  const known = [...base, ...frame.frames];
  const instructions = Object.fromEntries(known.flatMap((exam) => exam.sections).map((section) => [section.type, section.instruction]));
  const lost = [...items.keys()].filter((id) => !known.some((exam) => exam.exam.id === id));
  if (lost.length > 0) throw new Error(`Không có khung cho ${lost.join(', ')}`);
  return known.map((exam) => {
    const built = addLessons(buildExam({ ...exam, lessons: [...(exam.lessons ?? [])] }, items.get(exam.exam.id) ?? [], images, instructions), lessons);
    if (exam.exam.question_count > built.exam.questions.length) throw new Error(`${exam.exam.id}: cần ${exam.exam.question_count} câu, mới có ${built.exam.questions.length}`);
    return built;
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { frame: { type: 'string' }, solutions: { type: 'string' }, figures: { type: 'string' }, lessons: { type: 'string' }, replacements: { type: 'string' }, out: { type: 'string' } } });
  if (!values.frame || !values.solutions || !values.figures || !values.out) throw new Error('Cần --frame, --solutions, --figures, --out');
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const files = readdirSync(values.solutions).filter((name) => name.endsWith('.json')).map((name) => read(path.join(values.solutions, name))).filter((data) => data.format === 'loi-giai-1');
  const exams = buildPackage({ frame: read(values.frame), solutions: files, images: read(values.figures), lessons: values.lessons ? read(values.lessons) : [],
    replacements: values.replacements ? read(values.replacements).questions : [] });
  mkdirSync(path.join(values.out, 'de'), { recursive: true });
  for (const item of exams) writeFileSync(path.join(values.out, 'de', `${item.exam.exam.id}.json`), JSON.stringify(item));
  console.log(`${exams.length} chuyên đề, ${exams.reduce((sum, { exam }) => sum + exam.questions.length, 0)} câu`);
}
