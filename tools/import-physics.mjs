/**
 * Nhập gói Vật lý V2 (SQLite, ảnh hình vẽ, ảnh đối chiếu q/ và s/):
 *   npm run import:physics -- --package <thư mục VatLy_V2> --review <thư mục DoiChieu_V2>
 *
 * Mặc định chỉ chạy thử. Thêm --apply để ghi. Chạy lại nhiều lần cho cùng kết quả, không đè bản sửa tay.
 * Gói không kèm PDF gốc. Mọi câu nhập vào là bản nháp, kể cả câu gói đánh dấu checked. Chi tiết: docs/PHYSICS_2026_IMPORT.md.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { connectFromEnv, importPackage, webpSize } from './import-content.mjs';

const COURSE = 'vat-ly-2026';
const EXAMS = 'VL26-DE';
const GENERATED = 'VL26-TH';
export const TYPES = { single: 'single_choice', tf: 'true_false_group', short: 'short_answer' };
export const SECTIONS = [
  ['single', 'Phần I. Trắc nghiệm nhiều phương án lựa chọn'],
  ['tf', 'Phần II. Trắc nghiệm đúng sai'],
  ['short', 'Phần III. Trắc nghiệm trả lời ngắn'],
];
export const COURSE_ROW = { code: COURSE, subject: 'vat-ly', title: 'Luyện thi Vật lý 2026', kind: 'exam', position: 1 };
export const MODULE_ROWS = [
  { code: EXAMS, course: COURSE, title: 'Đề thi thử các trường và sở', position: 1, is_topic: false },
  { code: GENERATED, course: COURSE, title: 'Đề tự tạo theo cấu trúc 2026', position: 2, is_topic: false },
];
const NO_EXPLANATION = 'Đề gốc chưa tách được diễn giải.';
const WATERMARK_REPEATS = 20;
const CHECKS = {
  pdf_cyan: 'đáp án tô màu trong PDF lời giải', recomputed: 'tính lại khi biên tập', solution_read: 'đọc từ lời giải', source: 'chữ trong tài liệu nguồn',
};
const ABBREVIATIONS = new Set(['THPT', 'KHTN', 'HCM', 'HP', 'QN', 'MĐ', 'II', 'TNTHPT']);

const pad = (value) => String(value).padStart(2, '0');
const examCode = (id) => `VL26-${pad(id)}`;
const text = (value) => [{ kind: 'text', text: value }];

/** Chữ thường không dấu, dùng làm mã chuyên đề. */
export function slug(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').replaceAll(/[đĐ]/g, 'd').toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '');
}

/** "Phần 2/19. CHUYÊN HẠ LONG - QUẢNG NINH - [Thi thử ...].pdf" thành "Đề 19: Chuyên Hạ Long - Quảng Ninh". */
export function examTitle(id, source) {
  const name = path.posix.basename(source).normalize('NFC').replaceAll('_', ' ')
    .replace(/^\d+\s*\.?\s*(Đề thi thử TNTHPT|Đề|KSCL)?\s*/iu, '')
    .replace(/[\s[-]*Thi thử.*$/iu, '')
    .replaceAll(/\bL(\d+)\b/g, 'lần $1')
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/\p{L}+/gu, (word) => (word === word.toUpperCase() && !ABBREVIATIONS.has(word) ? word[0] + word.slice(1).toLowerCase() : word))
    .trim();
  return `Đề ${id}: ${name[0].toUpperCase()}${name.slice(1)}`;
}

/** Các dòng hằng số ở đầu đề, từ "Cho biết" tới trước "Phần I". */
export function headerNote(header) {
  return /Cho biết[\s\S]*?(?=\n\s*PHẦN\s*(?:I|1)\b|$)/iu.exec(header.normalize('NFC'))?.[0].trim() ?? null;
}

export const scoringOf = (kind, points) => ({ points_per_question: points.at(-1), ...(kind === 'tf' ? { true_false_scale: points.slice(1) } : {}) });

function issuesOf(row, { hasFigure, unsplit, check, note, oldAnswer }) {
  const flags = new Set(row.flags.split(',').filter(Boolean));
  const issues = [];
  if (note) issues.push(['package_note', note]);
  if (flags.has('math') || /[\uE000-\uF8FF]/u.test(row.stem)) issues.push(['formula_check', 'Công thức tách từ PDF có thể thiếu hoặc sai ký hiệu']);
  if (flags.has('visual')) issues.push(hasFigure ? ['figure_check', 'Kiểm tra hình đã cắt đúng và đủ'] : ['figure_missing', 'Đề nhắc tới hình nhưng gói chưa cắt được hình']);
  if (row.status !== 'blocked' && row.status !== 'checked') {
    issues.push(['answer_unverified', `Đáp án lấy từ ${CHECKS[check] ?? check}${oldAnswer ? `. Khóa cũ ghi ${oldAnswer}` : ''}`]);
  }
  if (unsplit) issues.push(['solution_unsplit', 'Lời giải chưa tách được thành chữ, đang dùng ảnh trang lời giải']);
  if (flags.has('group')) issues.push(['shared_context', 'Kiểm tra dữ kiện dùng chung với câu bên cạnh']);
  return issues;
}

/**
 * Gói tách nhầm vùng đóng dấu của trang chia sẻ tài liệu thành hình minh họa. Các vùng này có đúng một cỡ lặp lại
 * ở rất nhiều đề, còn hình thật gần như không bao giờ trùng cỡ nhau.
 */
function splitWatermarks(rows, root) {
  const sizes = Map.groupBy(rows, (row) => Object.values(webpSize(readFileSync(path.join(root, row.path)), row.path)).join('x'));
  const watermarks = [...sizes.values()].filter((list) => list.length >= WATERMARK_REPEATS).flat();
  const excluded = new Set(watermarks);
  return { watermarks, figures: Map.groupBy(rows.filter((row) => !excluded.has(row)), (row) => row.qid) };
}

/** Đọc gói và chuyển sang đúng dạng mà hàm import_content nhận. Không gọi mạng, không sửa gói. */
export function readPhysicsPackage(packageDir, reviewDir) {
  const file = path.join(packageDir, 'VatLy_V2.sqlite');
  if (!existsSync(file)) throw new Error(`Không thấy VatLy_V2.sqlite trong ${packageDir}`);
  const db = new DatabaseSync(file, { readOnly: true });
  const all = (sql) => db.prepare(sql).all();
  if (all('pragma integrity_check')[0].integrity_check !== 'ok' || all('pragma foreign_key_check').length > 0) throw new Error('Tệp SQLite bị hỏng');

  const exams = all('select * from exams order by id');
  const rows = all('select q.*, i.exam_id, i.position, i.section, i.printed_no from questions q join exam_items i on i.qid = q.id order by q.id');
  const byQuestion = (list) => Map.groupBy(list, (row) => row.qid);
  const parts = byQuestion(all('select * from parts order by qid, label'));
  const keys = byQuestion(all('select * from keys order by qid, label'));
  const { figures, watermarks } = splitWatermarks(all('select * from media order by qid, page, path'), packageDir);
  const solutions = new Map(all('select * from solutions').map((row) => [row.qid, row]));
  const audits = new Map(all('select * from audit').map((row) => [row.qid, row]));

  // Ảnh giống hệt nhau chỉ lưu một lần.
  const media = [];
  const codeByHash = new Map();
  const addMedia = (code, root, relative, source, page, alt) => {
    if (path.isAbsolute(relative) || relative.split('/').includes('..')) throw new Error(`Đường dẫn ảnh không hợp lệ: ${relative}`);
    const local = path.join(root, relative);
    if (!existsSync(local)) throw new Error(`Thiếu ảnh ${relative}`);
    const data = readFileSync(local);
    const hash = createHash('sha256').update(data).digest('hex');
    if (codeByHash.has(hash)) return codeByHash.get(hash);
    codeByHash.set(hash, code);
    media.push({ code, sha256: hash, file_name: path.basename(relative), storage_path: `VL26/${hash.slice(0, 16)}/${relative}`, local, ...webpSize(data, relative),
      mime_type: 'image/webp', alt, source, page });
    return code;
  };

  const groupPosition = new Map();
  const groupSource = new Map();
  for (const row of rows.filter((item) => item.stimulus_id).sort((a, b) => a.exam_id - b.exam_id || a.position - b.position)) {
    const members = groupPosition.get(row.stimulus_id) ?? groupPosition.set(row.stimulus_id, []).get(row.stimulus_id);
    members.push(row.id);
    groupSource.set(row.stimulus_id, examCode(row.exam_id));
  }
  const groupCode = (id) => `VL26-DK-${id}`;
  const skillCode = (row) => [row.chapter, row.topic, row.skill].map(slug).join('.');

  const questions = [];
  const references = [];
  const issues = [];
  const answers = [];
  for (const row of rows) {
    const code = row.id;
    const source = examCode(row.exam_id);
    const kind = TYPES[row.kind];
    const solution = solutions.get(code);
    const audit = audits.get(code);
    const stemImages = (figures.get(code) ?? []).map((item, index) => ({ kind: 'media',
      media_id: addMedia(`${code}.H${index + 1}`, packageDir, item.path, source, item.page, `Hình của câu ${row.printed_no}`) }));
    const promptImage = addMedia(`${code}.DE`, reviewDir, row.prompt_ref, source, row.page, `Ảnh đề gốc câu ${row.printed_no}`);
    const solutionImage = addMedia(`${code}.LG`, reviewDir, solution.private_ref, source, solution.page, `Ảnh lời giải gốc câu ${row.printed_no}`);

    questions.push({
      code, source, topic: skillCode(row), type: kind, status: row.status === 'blocked' ? 'needs_review' : 'normalized',
      stem: [...text(row.stem.trim()), ...stemImages],
      parts: (parts.get(code) ?? []).map((part) => ({ kind: row.kind === 'tf' ? 'statement' : 'option', key: part.label, content: text(part.body.trim()) })),
      search_text: row.stem, difficulty: row.difficulty, seconds: row.seconds, cluster: row.duplicate_cluster, is_vetted: row.status === 'checked',
      group: row.stimulus_id ? groupCode(row.stimulus_id) : null, group_position: row.stimulus_id ? groupPosition.get(row.stimulus_id).indexOf(code) + 1 : null,
      label: String(row.printed_no), unit: SECTIONS[row.section - 1][1], ordinal: row.position, regions: null, page_start: row.page, page_end: row.end_page,
    });
    references.push(
      { code: `${code}#prompt`, question: code, role: 'prompt', media: promptImage, text: row.raw_text, position: { page: row.page, y: row.y, end_page: row.end_page, end_y: row.end_y } },
      { code: `${code}#solution`, question: code, role: 'solution', media: solutionImage, text: solution.source_text, position: { page: solution.page, y: solution.y } },
    );

    const key = keys.get(code);
    const unsplit = solution.explanation.startsWith(NO_EXPLANATION);
    const old = JSON.parse(audit?.old_keys ?? '{}');
    const changed = key?.some((item) => item.label in old && old[item.label] !== item.value);
    for (const [issue, detail] of issuesOf(row, { hasFigure: stemImages.length > 0, unsplit, check: audit?.source_check, note: audit?.note,
      oldAnswer: changed ? Object.entries(old).map(([label, value]) => `${label}${label && ' '}${value}`).join(', ') : null })) {
      issues.push({ code: `${code}#${issue}`, question: code, issue, detail });
    }
    if (key) {
      const value = row.kind === 'tf' ? Object.fromEntries(key.map((item) => [item.label, item.value === '1'])) : key[0].value;
      // Diễn giải tự tách của câu nháp hay vỡ công thức, nên dùng ảnh lời giải gốc cho tới khi có người biên tập.
      const explanation = row.status === 'checked' ? solution.explanation : `[ảnh ${solutionImage}]`;
      answers.push({ code: `${code}#1`, question: code, answer: value, explanation, provenance: `Gói Vật lý V2, ${CHECKS[audit?.source_check] ?? 'không rõ nguồn'}` });
    }
  }

  const variants = all('select v.*, q.duplicate_cluster, q.chapter, q.topic, q.skill, q.difficulty, q.seconds, q.page, q.end_page, i.exam_id from variants v join questions q on q.id = v.parent join exam_items i on i.qid = q.id');
  for (const row of variants) {
    const code = `VL26-${row.id}`;
    questions.push({ code, source: examCode(row.exam_id), topic: skillCode(row), type: 'short_answer', status: 'normalized', stem: text(row.stem), parts: [], search_text: row.stem,
      difficulty: row.difficulty, seconds: row.seconds, cluster: row.duplicate_cluster, is_vetted: false, group: null, group_position: null,
      label: row.id, unit: null, ordinal: 1000, regions: null, page_start: row.page, page_end: row.end_page });
    issues.push({ code: `${code}#package_note`, question: code, issue: 'package_note', detail: `Biến thể có dữ kiện giả định, soạn vì câu ${row.parent} thiếu hình. Không thay cho câu gốc.` });
    answers.push({ code: `${code}#1`, question: code, answer: row.answer, explanation: row.explanation, provenance: 'Gói Vật lý V2, biến thể soạn thêm' });
  }

  // Cây chuyên đề: chương, chuyên đề, dạng bài. Thứ tự theo topic_id của gói.
  const topics = new Map();
  const siblings = new Map();
  const order = all('select chapter, topic, skill from questions group by chapter, topic, skill order by min(topic_id), chapter, topic, skill');
  for (const row of order) {
    let parent = null;
    for (const title of [row.chapter, row.topic, row.skill]) {
      const code = parent ? `${parent}.${slug(title)}` : slug(title);
      if (!topics.has(code)) {
        siblings.set(parent, (siblings.get(parent) ?? 0) + 1);
        topics.set(code, { code, subject: 'vat-ly', course: COURSE, parent, title, position: siblings.get(parent) });
      }
      parent = code;
    }
  }

  const blueprint = new Map(all('select * from blueprint').map((row) => [row.kind, row]));
  const scoring = (kind) => scoringOf(kind, JSON.parse(blueprint.get(kind).points_json));
  const itemsOf = Map.groupBy([...rows].sort((a, b) => a.position - b.position), (row) => row.exam_id);

  const sources = exams.map((row) => ({ code: examCode(row.id), subject: 'vat-ly', title: examTitle(row.id, row.source), author: null,
    file_name: path.posix.basename(row.source).normalize('NFC'), sha256: null, page_count: row.pages, answers: 'in_document', needs_rights_check: true,
    rights_note: 'Đề của trường, sở; lời giải tải từ trang chia sẻ, một số tệp có tên cho thấy đã bị xóa hoặc đóng lại dấu bản quyền. Cần xác nhận quyền sử dụng.' }));

  return {
    watermarks: watermarks.length, subject: 'vat-ly', source: 'VL26', sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), course: COURSE,
    steps: [
      ['source', sources],
      ['course', [COURSE_ROW]],
      ['module', MODULE_ROWS],
      ['topic', [...topics.values()]],
      ['media', media],
      ['group', all('select * from stimuli order by id').map((row) => ({ code: groupCode(row.id), source: groupSource.get(row.id), content: text(row.body.trim()), page: row.page }))],
      ['question', questions],
      ['reference', references],
      ['issue', issues],
      ['answer', answers],
      ['duplicate', all('select * from duplicates order by a, b').map((row) => ({ code: `${row.a}~${row.b}`, a: row.a, b: row.b, score: row.similarity }))],
      ['exam', exams.map((row) => ({
        code: examCode(row.id), module: EXAMS, title: examTitle(row.id, row.source), position: row.id, kind: 'exam', duration_seconds: row.minutes * 60,
        sections: SECTIONS.map(([kind, title], index) => ({ title, type: TYPES[kind], scoring: scoring(kind),
          items: itemsOf.get(row.id).filter((item) => item.section === index + 1).map((item) => [item.id, item.position, true]) })),
      }))],
      ['generated_exam', [{ code: `${GENERATED}-01`, module: GENERATED, title: 'Đề ngẫu nhiên theo cấu trúc 2026', position: 1, duration_seconds: exams[0].minutes * 60,
        sections: SECTIONS.map(([kind, title]) => ({ title, type: TYPES[kind], scoring: scoring(kind), count: blueprint.get(kind).quota })) }]],
      ['note', exams.map((row) => ({ code: examCode(row.id), text: headerNote(row.header) })).filter((row) => row.text)],
    ],
  };
}

/** Số lượng tính từ gói, để so với import_course_counts đếm lại trong database. */
export function expectedPhysicsCounts(content) {
  const step = Object.fromEntries(content.steps);
  return {
    sources: step.source.length, topics: step.topic.length, exams: step.exam.length,
    exam_items: step.exam.flatMap((exam) => exam.sections.flatMap((section) => section.items)).length,
    questions: step.question.length, vetted: step.question.filter((row) => row.is_vetted).length, blocked: step.question.filter((row) => row.status === 'needs_review').length,
    parts: step.question.flatMap((row) => row.parts).length, groups: step.group.length, answers: step.answer.length, issues: step.issue.length,
    references: step.reference.length, duplicates: step.duplicate.length, notes: step.note.length, media: step.media.length, media_verified: step.media.length,
    types: Object.fromEntries([...Map.groupBy(step.question, (row) => row.type)].map(([type, list]) => [type, list.length])),
  };
}

const sameCount = (a, b) => (typeof a === 'object' && a ? Object.keys(a).length === Object.keys(b ?? {}).length && Object.keys(a).every((key) => a[key] === b[key]) : a === b);

export function reconcile(expected, actual) {
  return Object.entries(expected).map(([name, value]) => ({ name, expected: value, actual: actual[name], same: sameCount(value, actual[name]) }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { package: { type: 'string' }, review: { type: 'string' }, apply: { type: 'boolean', default: false } } });
  if (!values.package || !values.review) throw new Error('Cần --package <thư mục VatLy_V2> và --review <thư mục DoiChieu_V2>');
  const { client, ref } = connectFromEnv();
  const content = readPhysicsPackage(values.package, values.review);
  console.log(`${values.apply ? 'NHẬP THẬT' : 'CHẠY THỬ, không ghi'} vào ${ref}, gói ${content.source}`);
  if (content.watermarks > 0) console.log(`Bỏ ${content.watermarks} ảnh chỉ là dấu bản quyền của trang chia sẻ, không phải hình minh họa`);
  const totals = await importPackage({ client, content, apply: values.apply });
  if (Object.values(totals).some((count) => count.error > 0)) process.exitCode = 1;
  if (values.apply) {
    // Sau khi quản trị duyệt hoặc bỏ chặn, số "blocked" thay đổi là bình thường.
    for (const row of reconcile(expectedPhysicsCounts(content), await client.rpc('import_course_counts', { p_course: content.course }))) {
      console.log(`${row.same ? 'KHỚP ' : 'LỆCH '} ${row.name}: gói ${JSON.stringify(row.expected)}, database ${JSON.stringify(row.actual)}`);
      if (!row.same) process.exitCode = 1;
    }
  }
}
