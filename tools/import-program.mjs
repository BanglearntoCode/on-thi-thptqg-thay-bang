/**
 * Nhập đề của kỳ thi riêng (định dạng thay-bang-ky-thi-1: mỗi tệp de-XX.json là một đề trọn bộ) vào ngân hàng câu hỏi chung.
 *   npm run import:program -- --package <thư mục>                      chạy thử, không ghi; in tỷ lệ trùng của mỗi đề
 *   npm run import:program -- --package <thư mục> --only 1             chỉ đề số 1 (nhiều đề: 1,2,3)
 *   npm run import:program -- --package <thư mục> --offline            chỉ kiểm tra gói, không cần database
 *   npm run import:program -- --package <thư mục> --batch <mã> --apply ghi thật, chạy lại cho cùng kết quả
 *   npm run import:program -- --undo <mã đợt> [--apply]                hoàn tác một đợt
 *
 * Câu có đáp án chưa soát (tu_giai, theo_bang_dap_an) vào ở trạng thái cần duyệt. Công cụ không duyệt câu và không mở đề.
 * Gói đề không bao giờ đưa lên Git.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { programByCode } from '../public/assets/js/config/programs.js';
import { connectFromEnv, importPackage } from './import-content.mjs';
import { PROGRAM_TOPICS, topicCode } from './program-topics.mjs';

const FORMAT = 'thay-bang-ky-thi-1';
const CHECKS = ['khop_hai_noi', 'theo_bang_dap_an', 'tu_giai', 'soan_moi'];
const UNCHECKED = ['theo_bang_dap_an', 'tu_giai'];
const LEVELS = ['nhan_biet', 'thong_hieu', 'van_dung'];
const COMPLEX = /số phức|phần ảo|mô-?đun của số|\\mathbb\s*\{?\s*C\s*\}?(?![a-zA-Z])/iu;
const NEAR = 0.6; // từ mức này thì đưa vào danh sách chờ duyệt
export const OVERLAP_SCORE = 0.9; // từ mức này coi là trùng khi tính tỷ lệ của đề, giống private.exam_overlap
export const OVERLAP_LIMIT = 0.2;
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

const katex = (() => {
  const module = { exports: {} };
  new Function('module', 'exports', readFileSync(new URL('../public/assets/vendor/katex-0.19.3/katex.min.js', import.meta.url), 'utf8'))(module, module.exports);
  return module.exports;
})();
const mathCache = new Set();
function mathProblem(text) {
  if (text.replace(/\$[^$\n]+\$/g, '').includes('$')) return 'công thức thiếu dấu $ đóng hoặc bị xuống dòng'; // cùng cách tách với components/content-view.js
  for (const [, latex] of text.matchAll(/\$([^$\n]+)\$/g)) {
    if (mathCache.has(latex)) continue;
    try {
      katex.renderToString(latex.replace(/(?<!\\)%/g, '\\%'), { throwOnError: true, strict: false, trust: false, maxExpand: 200 });
      mathCache.add(latex);
    } catch (error) { return `công thức lỗi, ${error.message}`; }
  }
  return null;
}

const textsOf = (blocks = []) => blocks.flatMap((block) => (block.kind === 'text' ? [block.text] : block.kind === 'table' ? [...(block.header ?? []), ...block.rows.flat()] : []));
const mediaOf = (blocks = []) => blocks.filter((block) => block.kind === 'media').map((block) => block.media_id);
const contentsOf = (question) => [question.stem, ...(question.options ?? question.statements ?? []).map((part) => part.content)];
export const plainText = (blocks) => textsOf(blocks).join(' ').normalize('NFC').toLowerCase().replace(/\[\[\d+\]\]/g, ' ').replace(/[\s$.,;:!?(){}\\]+/g, ' ').trim();

const PART_KEYS = { single_choice: 'options', multiple_choice: 'options', true_false_group: 'statements', fill_blank: 'blanks', drag_drop: 'blanks' };
function answerProblem(question) {
  const { type, answer, options = [], statements = [], blanks = [] } = question;
  const keys = (list) => list.map((item) => item.key);
  const same = (given, wanted) => JSON.stringify([...given].sort()) === JSON.stringify([...wanted].sort());
  if (!PART_KEYS[type]) return `dạng câu ${type} chưa hỗ trợ`;
  if (!answer || Object.keys(answer).length === 0) return 'thiếu đáp án';
  if ((type === 'single_choice' || type === 'multiple_choice') && options.length < 2) return 'cần ít nhất hai phương án';
  if (type === 'single_choice') return keys(options).includes(answer.option) ? null : 'đáp án không phải một phương án';
  if (type === 'multiple_choice') return Array.isArray(answer.options) && answer.options.length > 0 && answer.options.every((key) => keys(options).includes(key)) ? null : 'đáp án không khớp các phương án';
  if (type === 'true_false_group') {
    if (statements.length < 1 || statements.length > 6) return 'câu đúng sai phải có 1 đến 6 ý';
    return same(Object.keys(answer.statements ?? {}), keys(statements)) && Object.values(answer.statements).every((value) => typeof value === 'boolean') ? null : 'đáp án không đủ các ý';
  }
  const written = [...textsOf(question.stem).join(' ').matchAll(/\[\[(\w+)\]\]/g)].map((match) => match[1]);
  if (blanks.length === 0 || !same(new Set(written), blanks) || written.length !== blanks.length) return 'ô trống trong đề khác danh sách ô';
  if (!same(Object.keys(answer.blanks ?? {}), blanks) || !Object.values(answer.blanks).every((list) => Array.isArray(list) && list.length > 0 && list.every((item) => typeof item === 'string' && item.trim()))) return 'đáp án không đủ các ô';
  if (type === 'fill_blank') return options.length === 0 ? null : 'câu điền không có phương án';
  if (!Object.values(answer.blanks).flat().every((key) => keys(options).includes(key))) return 'đáp án dùng thẻ không có';
  return options.length >= blanks.length || question.reuse_options ? null : 'số thẻ ít hơn số ô';
}

/** Chủ đề chính là mục sâu nhất trong topics; kỹ năng gắn thêm phía sau. */
function topicsOf(subject, question, group) {
  const catalog = PROGRAM_TOPICS[subject];
  const known = new Set(catalog.topics.flatMap((topic) => [topic.code, ...topic.children.map((child) => child.code)]));
  const skills = new Set(catalog.skills.map(([code]) => code));
  const listed = [...(question.topics ?? []), ...(question.skills ?? [])];
  const main = listed.filter((code) => known.has(code)).at(-1) ?? (known.has(group?.field) ? group.field : null);
  if (!main) return { problem: group && !group.field ? `bài đọc ${group.id} chưa phân loại (field)` : `không có chủ đề ${listed.join(', ')} trong danh mục` };
  const strange = listed.find((code) => !known.has(code) && !skills.has(code) && !group?.field);
  if (strange) return { problem: `không có chủ đề ${strange} trong danh mục` };
  return { topics: [main, ...new Set(listed.filter((code) => skills.has(code)))].map((code) => topicCode(subject, code)) };
}

/** Đọc và kiểm tra gói. Trả về các đề đã kiểm tra, danh sách ảnh và mọi lỗi. Không gọi mạng. */
export function readProgram(packageDir, only = null) {
  const names = readdirSync(packageDir).filter((name) => /^de-\d+\.json$/.test(name)).sort();
  if (names.length === 0) throw new Error(`Không thấy tệp de-XX.json trong ${packageDir}`);
  const files = names.map((name) => ({ ...JSON.parse(readFileSync(path.join(packageDir, name), 'utf8')), number: Number(/\d+/.exec(name)[0]) })).filter((exam) => !only || only.includes(exam.number));
  const library = new Map(JSON.parse(readFileSync(path.join(packageDir, 'media.json'), 'utf8')).map((item) => [item.id, item]));
  const problems = [];
  const fail = (where, message) => { problems.push(`${where}: ${message}`); };
  const ids = new Set();
  const media = new Map();
  const byHash = new Map(); // ảnh giống hệt nhau chỉ lưu một lần, lấy mã của ảnh gặp trước
  const alias = new Map();
  const useMedia = (id, where, subject, source) => {
    const item = library.get(id);
    if (!item) return fail(where, `thiếu hình ${id}`);
    if (alias.has(id)) { if (media.get(alias.get(id)).subject !== subject) fail(where, `hình ${id} dùng ở hai môn`); return undefined; }
    if (path.isAbsolute(item.file) || item.file.split('/').includes('..')) return fail(where, `đường dẫn hình không hợp lệ ${item.file}`);
    const local = path.join(packageDir, item.file);
    let data;
    try { data = readFileSync(local); } catch { return fail(where, `thiếu tệp hình ${item.file}`); }
    if (sha256(data) !== item.sha256) return fail(where, `hình ${id} sai mã băm`);
    if (!item.alt?.trim()) fail(where, `hình ${id} thiếu mô tả`);
    const first = byHash.get(item.sha256);
    if (first && media.get(first).subject !== subject) return fail(where, `hình ${id} giống hệt hình ${first} của môn khác`);
    alias.set(id, first ?? id);
    if (!first) { byHash.set(item.sha256, id); media.set(id, { ...item, local, subject, source }); }
    return undefined;
  };
  const checkText = (where, text) => {
    const problem = mathProblem(text);
    if (problem) fail(where, problem);
    if (COMPLEX.test(text)) fail(where, 'có nội dung số phức');
  };

  for (const exam of files) {
    const name = exam.set?.code ?? `Đề ${exam.number}`;
    const program = programByCode(exam.program);
    if (exam.format !== FORMAT || !program) { fail(name, `định dạng ${exam.format} hoặc kỳ thi ${exam.program} không hỗ trợ`); continue; }
    const sources = new Set((exam.sources ?? []).filter((source) => source.id && source.title && source.rights_note).map((source) => source.id));
    if (exam.parts.map((part) => part.subject).join() !== program.parts.map((part) => part.code).join()) fail(name, 'sai thứ tự hoặc thiếu phần thi');
    for (const [index, part] of exam.parts.entries()) {
      const form = program.parts[index];
      if (part.slot !== index + 1 || part.minutes !== form?.minutes) fail(name, `phần ${index + 1} sai thứ tự hoặc thời gian`);
      if (part.questions.length !== form?.questions) fail(name, `phần ${index + 1} có ${part.questions.length} câu, phải là ${form?.questions}`);
      const groups = new Map((part.groups ?? []).map((group) => [group.id, group]));
      const owner = (list) => list.find((question) => sources.has(question.source?.id))?.source.id ?? [...sources][0];
      for (const group of groups.values()) {
        const members = part.questions.filter((question) => question.group === group.id);
        if (ids.has(group.id)) fail(group.id, 'trùng mã'); ids.add(group.id);
        if (members.length === 0) fail(group.id, 'ngữ liệu không có câu nào');
        if (!group.stimulus?.length) fail(group.id, 'ngữ liệu trống');
        group.source = owner(members);
        for (const text of textsOf(group.stimulus)) checkText(group.id, text);
        for (const id of mediaOf(group.stimulus)) useMedia(id, group.id, part.subject, group.source);
      }
      part.questions.forEach((question, at) => {
        const where = question.id ?? `${name}, phần ${index + 1}, câu ${at + 1}`;
        if (!question.id || ids.has(question.id)) fail(where, 'thiếu mã hoặc trùng mã'); ids.add(question.id);
        if (question.number !== at + 1) fail(where, 'số thứ tự không liên tiếp');
        if (!sources.has(question.source?.id) || !(question.source.exam ?? exam.number) || !(question.source.question ?? question.number)) fail(where, 'thiếu nguồn');
        const problem = answerProblem(question);
        if (problem) fail(where, problem);
        if (!question.stem?.length) fail(where, 'thiếu đề bài');
        if (!question.solution?.length) fail(where, 'thiếu lời giải');
        if (!CHECKS.includes(question.check)) fail(where, 'thiếu mức đối chiếu đáp án');
        if (!LEVELS.includes(question.level)) fail(where, 'thiếu mức độ');
        if (question.group && !groups.has(question.group)) fail(where, `không có ngữ liệu ${question.group}`);
        const { topics, problem: topicProblem } = topicsOf(part.subject, question, groups.get(question.group));
        if (topicProblem) fail(where, topicProblem);
        question.topicCodes = topics;
        const contents = [...contentsOf(question), question.solution ?? []];
        for (const text of contents.flatMap(textsOf)) checkText(where, text);
        for (const id of contents.flatMap(mediaOf)) useMedia(id, where, part.subject, question.source?.id);
      });
    }
  }
  return { exams: files, media, alias, problems };
}

const trigrams = (text) => { const set = new Set(); for (let index = 0; index + 3 <= text.length; index += 1) set.add(text.slice(index, index + 3)); return set; };
const alike = (a, b) => { if (a.size === 0 || b.size === 0) return 0; let both = 0; for (const item of a) if (b.has(item)) both += 1; return both / (a.size + b.size - both); };

/** Cặp câu trùng hẳn và gần trùng giữa các đề của gói, cùng tỷ lệ trùng cao nhất của mỗi đề con. */
export function findDuplicates(exams) {
  const exact = new Map(); // mã câu → mã câu đứng trước giống hệt
  const near = [];
  const parts = [];
  for (const subject of new Set(exams.flatMap((exam) => exam.parts.map((part) => part.subject)))) {
    const rows = exams.flatMap((exam) => exam.parts.filter((part) => part.subject === subject).flatMap((part) => {
      const groups = new Map((part.groups ?? []).map((group) => [group.id, trigrams(plainText(group.stimulus))]));
      return part.questions.map((question) => {
        const stimulus = part.groups?.find((group) => group.id === question.group)?.stimulus ?? null;
        return { id: question.id, exam: exam.number, group: groups.get(question.group) ?? null, set: trigrams(contentsOf(question).map(plainText).join(' ')),
          whole: sha256(JSON.stringify([stimulus && plainText(stimulus), mediaOf(stimulus ?? []), question.type, contentsOf(question).map((blocks) => [plainText(blocks), textsOf(blocks).join(' ').replace(/\s+/g, ''), mediaOf(blocks)]), question.answer])) };
      });
    }));
    const pairs = [];
    rows.forEach((row, index) => rows.slice(0, index).forEach((other) => {
      if (row.exam === other.exam) return;
      if (row.whole === other.whole) { if (!exact.has(row.id)) exact.set(row.id, exact.get(other.id) ?? other.id); pairs.push([row, other, 1]); return; }
      if (row.set.size > other.set.size * 2 || other.set.size > row.set.size * 2) return;
      // Câu theo ngữ liệu hay hỏi giống nhau, nên chỉ coi là gần trùng khi ngữ liệu cũng giống.
      const context = row.group && other.group ? alike(row.group, other.group) : row.group || other.group ? 0 : null;
      if (context !== null && context < NEAR) return;
      const own = alike(row.set, other.set);
      const score = context === null ? own : (own + context) / 2;
      if (score >= NEAR) { pairs.push([row, other, score]); near.push({ a: other.id, b: row.id, score: Math.min(0.999, Math.round(score * 1000) / 1000) }); }
    }));
    for (const exam of exams) {
      const total = rows.filter((row) => row.exam === exam.number).length;
      const shares = exams.filter((other) => other !== exam).map((other) => [other.number, new Set(pairs.filter(([a, b, score]) => score >= OVERLAP_SCORE && [a.exam, b.exam].includes(exam.number) && [a.exam, b.exam].includes(other.number)).map(([a, b]) => (a.exam === exam.number ? a.id : b.id))).size / total]);
      const [worst, share] = shares.sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
      parts.push({ exam: exam.number, subject, worst, share });
    }
  }
  return { exact, near: near.sort((a, b) => b.score - a.score), parts };
}

const strip = (title) => title.replace(/\s+/g, ' ').trim();
const mediaCode = (program, id) => `${program}-${id}`;

/** Chuyển các đề đã kiểm tra sang các bước của import_content. */
export function toSteps({ exams, media, alias }, batch, duplicates) {
  const [program] = [...new Set(exams.map((exam) => exam.program))];
  const { parts: forms } = programByCode(program);
  const blocks = (list) => list.map((block) => (block.kind === 'media' ? { ...block, media_id: mediaCode(program, alias.get(block.media_id)) } : block));
  const sourceCode = (subject, id) => `${subject}.${id}`;
  const sources = new Map();
  const groups = [];
  const questions = [];
  const papers = [];
  const sets = [];
  for (const exam of exams) {
    const codes = [];
    for (const [index, part] of exam.parts.entries()) {
      for (const source of exam.sources) sources.set(sourceCode(part.subject, source.id), { code: sourceCode(part.subject, source.id), subject: part.subject, title: source.title, author: null, file_name: source.id, sha256: null, page_count: 99, answers: 'in_document', needs_rights_check: false, rights_note: source.rights_note });
      const groupHash = new Map();
      for (const group of part.groups ?? []) {
        if (part.questions.every((question) => question.group !== group.id || duplicates.exact.has(question.id))) continue;
        const content = blocks(group.title ? [{ kind: 'text', text: strip(group.title), heading: true }, ...group.stimulus] : group.stimulus);
        groupHash.set(group.id, sha256(JSON.stringify(content)));
        groups.push({ code: group.id, batch, kind: group.kind, source: sourceCode(part.subject, group.source), page: exam.number, content });
      }
      const place = new Map();
      for (const question of part.questions) {
        if (duplicates.exact.has(question.id)) continue;
        if (question.group) place.set(question.group, (place.get(question.group) ?? 0) + 1);
        const kinds = [['option', question.options], ['statement', question.statements]].flatMap(([kind, list]) => (list ?? []).map((item) => ({ kind, key: item.key, content: blocks(item.content) })));
        const body = {
          type: question.type, stem: blocks(question.stem), parts: [...(question.blanks ?? []).map((key) => ({ kind: 'blank', key, content: null })), ...kinds],
          answer_input: question.reuse_options ? { reuse_options: true } : null, answer: question.answer, solution: blocks(question.solution), topics: question.topicCodes, level: question.level,
          level_draft: question.level_status === 'tam', check: question.check, original: question.goc ?? null, evidence: question.evidence ?? null, review: question.review ?? null,
          group: question.group ?? null, group_position: question.group ? place.get(question.group) : null, source: sourceCode(part.subject, question.source.id), page: question.source.exam ?? exam.number,
          label: `Đề ${question.source.exam ?? exam.number}, câu ${question.source.question ?? question.number}`, status: UNCHECKED.includes(question.check) && !question.review ? 'needs_review' : 'normalized',
          search_text: contentsOf(question).map(plainText).join(' ').slice(0, 4000),
        };
        questions.push({ code: question.id, batch, hash: sha256(JSON.stringify([body, groupHash.get(question.group) ?? null])), ...body });
      }
      const code = `${exam.set.code}-P${part.slot}`;
      codes.push(code);
      papers.push({ code, batch, course: PROGRAM_TOPICS[part.subject].course.code, title: `Đề ${exam.number}: ${forms[index].shortName}`, position: exam.number, seconds: part.minutes * 60, section: forms[index].name,
        scoring: { points_per_question: 1, all_or_nothing: true }, items: part.questions.map((question) => duplicates.exact.get(question.id) ?? question.id) });
    }
    sets.push({ code: exam.set.code, batch, program, title: strip(exam.set.title), position: exam.number, exams: codes });
  }
  const kept = new Set(questions.map((question) => question.code));
  const images = [...media.values()].map((item) => ({ code: mediaCode(program, item.id), sha256: item.sha256, file_name: path.posix.basename(item.file), storage_path: `${program}/${item.sha256.slice(0, 16)}/${path.posix.basename(item.file)}`, local: item.local,
    width: item.width, height: item.height, mime_type: 'image/webp', alt: item.alt, source: sourceCode(item.subject, item.source), page: 1 }));
  return {
    subject: exams[0].parts[0].subject, source: batch, sha256: sha256(JSON.stringify(questions.map((row) => row.hash))),
    steps: [['source', [...sources.values()]], ['media', images], ['program_group', groups], ['program_question', questions], ['program_exam', papers], ['program_set', sets],
      ['program_duplicate', duplicates.near.filter((row) => kept.has(row.a) && kept.has(row.b)).map((row) => ({ code: `${row.a}|${row.b}`, batch, ...row }))]],
  };
}

export function overlapLines({ parts }) {
  const percent = (share) => `${Math.round(share * 1000) / 10}%`;
  return parts.sort((a, b) => a.exam - b.exam).map((row) => `Đề ${row.exam}, ${programName(row.subject)}: ${row.share > 0 ? `trùng nhiều nhất ${percent(row.share)} với đề ${row.worst}` : 'không trùng'}${row.share > OVERLAP_LIMIT ? '  QUÁ MỨC, không phát hành được' : ''}`);
}
const programName = (subject) => ['tsa', 'hsa'].flatMap((code) => programByCode(code).parts).find((part) => part.code === subject)?.shortName ?? subject;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { package: { type: 'string' }, only: { type: 'string' }, batch: { type: 'string' }, undo: { type: 'string' }, offline: { type: 'boolean', default: false }, apply: { type: 'boolean', default: false } } });
  if (values.undo) {
    const { client, ref } = connectFromEnv();
    console.log(`${values.apply ? 'HOÀN TÁC' : 'CHẠY THỬ hoàn tác'} đợt ${values.undo} trên ${ref}`, await client.rpc('undo_program_import', { p_batch: values.undo, p_apply: values.apply }));
  } else {
    if (!values.package) throw new Error('Cần --package <thư mục có de-XX.json và media.json>');
    if (values.apply && !values.batch) throw new Error('Ghi thật cần --batch <mã đợt> để hoàn tác được');
    const only = values.only?.split(',').map(Number) ?? null;
    // Dò trùng trên cả gói dù chỉ nhập một đề, để câu dùng chung luôn mang mã của đề đứng trước.
    const whole = readProgram(values.package);
    for (const line of whole.problems) console.log(`LỖI  ${line}`);
    const duplicates = findDuplicates(whole.exams);
    console.log(`${whole.exams.length} đề, ${whole.exams.flatMap((exam) => exam.parts.flatMap((part) => part.questions)).length} câu, ${whole.media.size} hình, ${whole.problems.length} lỗi. Trùng hẳn ${duplicates.exact.size}, gần trùng ${duplicates.near.length} cặp`);
    for (const line of overlapLines(duplicates)) console.log(`  ${line}`);
    for (const [id, other] of duplicates.exact) console.log(`  dùng chung: ${id} là ${other}`);
    for (const row of duplicates.near) console.log(`  gần trùng ${row.score}: ${row.a} với ${row.b}`);
    if (whole.problems.length > 0) process.exitCode = 1;
    else if (!values.offline) {
      const picked = only ? readProgram(values.package, only) : whole;
      const { client, ref } = connectFromEnv();
      const content = toSteps(picked, values.batch ?? 'chay-thu', duplicates);
      console.log(`${values.apply ? 'GHI THẬT' : 'CHẠY THỬ, không ghi'} trên ${ref}`);
      const totals = await importPackage({ client, content, apply: values.apply });
      if (Object.values(totals).some((count) => count.error > 0)) process.exitCode = 1;
      if (values.apply) {
        const report = await client.rpc('program_report', { p_program: whole.exams[0].program });
        for (const row of Object.fromEntries(content.steps).program_exam) {
          const now = report[row.code];
          const same = now?.questions === row.items.length && now.answers === now.questions && now.solutions === now.questions && now.media_missing === 0;
          console.log(`${same ? 'KHỚP ' : 'LỆCH '} ${row.code}: ${JSON.stringify(now)}`);
          if (!same) process.exitCode = 1;
          const twins = await client.rpc('program_bank_duplicates', { p_exam: row.code, p_apply: true });
          if (twins.length > 0) console.log(`  giống câu của môn tốt nghiệp: ${twins.map((pair) => `${pair.a} với ${pair.b} (${pair.score})`).join(', ')}`);
        }
      }
    }
  }
}
