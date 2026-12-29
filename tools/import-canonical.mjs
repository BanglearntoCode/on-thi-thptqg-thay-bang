/**
 * Nhập gói học liệu định dạng thay-bang-web-1 (một môn mỗi gói) vào ngân hàng câu hỏi chung:
 *   npm run import:canonical -- --package <thư mục đã giải nén>              chạy thử, không ghi
 *   npm run import:canonical -- --package <thư mục đã giải nén> --apply      ghi thật, chạy lại cho cùng kết quả
 *   npm run import:canonical -- --package <thư mục đã giải nén> --check      đếm lại và so với gói
 *   npm run import:canonical -- --package <thư mục đã giải nén> --restore [--apply]   quay lại
 * Quay lại xong, hoặc gói có bản sửa, thì chạy lại --apply: câu đã sửa được cập nhật, câu quản trị đã duyệt giữ nguyên.
 *
 * Mọi câu vào ở trạng thái "đã chuẩn hóa, chờ duyệt", mọi đề là nháp. Công cụ không duyệt và không mở đề.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { connectFromEnv, importPackage, webpSize } from './import-content.mjs';
import { compareRelease } from './import-release.mjs';

const FORMAT = 'thay-bang-web-1';
const CANONICAL = 'thay-bang-canonical-v1';
const YEAR = 2026;
const SECTION_TITLES = {
  single_choice: 'Phần I. Trắc nghiệm nhiều phương án lựa chọn',
  true_false_group: 'Phần II. Trắc nghiệm đúng sai',
  short_answer: 'Phần III. Trắc nghiệm trả lời ngắn',
};
const TRACKS = [['cs', 'Khoa học máy tính'], ['ict', 'Tin học ứng dụng']];
const PART_KIND = { single_choice: 'option', true_false_group: 'statement' };
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const pad = (value) => String(value).padStart(2, '0');

/** Đáp án coi như nhau khi chỉ khác dấu phẩy, dấu chấm hay thứ tự khóa. */
const plain = (value) => (typeof value === 'object' && value ? JSON.stringify(Object.entries(value).sort()) : String(value).trim().replace(',', '.'));

/** Lời giải của ngân hàng chung là chữ: bảng thành các dòng ngăn bằng "|", ảnh thành dòng [ảnh mã]. */
const explanationText = (blocks, codeOf) => blocks.map((block) => {
  if (block.kind === 'media') return `[ảnh ${codeOf(block.media_id)}]`;
  if (block.kind === 'formula') return `$${block.latex}$`;
  if (block.kind === 'table') return [block.header, ...block.rows].filter(Boolean).map((row) => row.join(' | ')).join('\n');
  return block.text;
}).join('\n');

const katex = (() => {
  const module = { exports: {} };
  new Function('module', 'exports', readFileSync(new URL('../public/assets/vendor/katex-0.19.3/katex.min.js', import.meta.url), 'utf8'))(module, module.exports);
  return module.exports;
})();

/** Dừng khi có công thức KaTeX không vẽ được, tránh để học sinh thấy mã LaTeX thô. */
function checkMath(value, code) {
  if (typeof value === 'string') {
    for (const [, latex] of value.matchAll(/\$([^$\n]+)\$/g)) {
      try {
        katex.renderToString(latex.replace(/(?<!\\)%/g, '\\%'), { throwOnError: true, strict: false, trust: false, maxExpand: 200 });
      } catch (error) {
        throw new Error(`${code}: công thức lỗi, ${error.message}`);
      }
    }
  } else if (value && typeof value === 'object' && value.kind !== 'code') {
    for (const child of value.kind === 'formula' ? [`$${value.latex}$`] : Object.values(value)) checkMath(child, code);
  }
}

/** Đọc gói và chuyển sang các bước của import_content. Không gọi mạng, không sửa gói. */
export function readCanonical(packageDir) {
  const manifest = JSON.parse(readFileSync(path.join(packageDir, 'manifest.json'), 'utf8'));
  if (manifest.web_format !== FORMAT || manifest.format !== CANONICAL) throw new Error(`Gói có định dạng ${manifest.web_format}, công cụ này cần ${FORMAT}`);
  const file = (name) => {
    if (path.isAbsolute(name) || name.split('/').includes('..')) throw new Error(`Đường dẫn không hợp lệ: ${name}`);
    return path.join(packageDir, name);
  };
  for (const [name, info] of Object.entries(manifest.files)) if (sha256(readFileSync(file(name))) !== info.sha256) throw new Error(`${name} khác mã băm ghi trong gói`);

  const db = new DatabaseSync(file('goi.sqlite'), { readOnly: true });
  const all = (sql) => db.prepare(sql).all();
  if (all('pragma integrity_check')[0].integrity_check !== 'ok' || all('pragma foreign_key_check').length > 0) throw new Error('Tệp SQLite bị hỏng');
  const [{ code: subject, exam_prefix: prefix, name }] = all('select * from subjects');
  const course = `${subject}-${YEAR}`;
  const release = `${prefix}-C1`;
  const exams = all('select * from exams order by position');
  const examOf = new Map(exams.map((row) => [row.id, row]));
  const pageOf = (locator, exam) => JSON.parse(locator ?? 'null')?.page_start ?? JSON.parse(examOf.get(exam).source_locator).page_start;
  const locatorEnd = (locator, start) => Math.max(start, JSON.parse(locator ?? 'null')?.page_end ?? start);
  const bySection = Map.groupBy(all('select * from sections order by exam_id, position'), (row) => row.exam_id);

  // Ảnh giống hệt nhau chỉ lưu một lần, lấy mã của ảnh đầu tiên.
  const web = new Map(JSON.parse(readFileSync(file('media-web.json'), 'utf8')).map((row) => [row.id, row]));
  const byHash = new Map();
  const alias = new Map();
  const media = [];
  for (const row of all('select * from media_assets order by id')) {
    const item = web.get(row.id);
    if (!item) throw new Error(`Thiếu ảnh WebP của ${row.id}`);
    alias.set(row.id, byHash.get(item.sha256) ?? row.id);
    if (byHash.has(item.sha256)) continue;
    byHash.set(item.sha256, row.id);
    const owner = all(`select source_locator from questions where id = '${row.owner_id.replaceAll("'", '')}'`)[0];
    media.push({ code: row.id, sha256: item.sha256, file_name: path.posix.basename(item.path), storage_path: `${prefix}/${item.sha256.slice(0, 16)}/${path.posix.basename(item.path)}`, local: file(item.path),
      ...webpSize(readFileSync(file(item.path)), item.path), mime_type: 'image/webp', alt: row.alt, source: examOf.get(row.exam_id).source_id, page: pageOf(owner?.source_locator, row.exam_id),
      kind: row.kind, caption: row.caption, is_essential: row.is_required === 1 });
  }
  const mediaCode = (id) => {
    if (!alias.has(id)) throw new Error(`Nội dung nhắc tới ảnh không có trong gói: ${id}`);
    return alias.get(id);
  };
  const blocks = (json) => JSON.parse(json).map((block) => (block.kind === 'media' ? { ...block, media_id: mediaCode(block.media_id) } : block));

  const parts = Map.groupBy([...all('select * from options'), ...all('select * from question_parts')].sort((a, b) => a.position - b.position), (row) => row.question_id);
  const keys = new Map(all('select * from answer_keys').map((row) => [row.question_id, row]));
  const solutions = new Map(all('select * from solutions').map((row) => [row.question_id, row]));
  const replaced = new Map(all('select * from replacements').map((row) => [row.replacement_question_id, row]));
  const catalog = JSON.parse(readFileSync(file('topics.json'), 'utf8'));
  const sectionOf = new Map([...bySection.values()].flat().map((row) => [row.id, row]));

  const questions = [];
  const answers = [];
  const references = [];
  const rows = all('select * from questions order by exam_id, position');
  for (const row of rows) {
    if (row.release_status !== 'release_candidate' || row.review_status !== 'approved') throw new Error(`${row.id}: câu chưa đủ chuẩn, không được có trong gói`);
    const key = keys.get(row.id);
    const value = JSON.parse(key.value);
    const accepted = JSON.parse(key.accepted);
    const found = JSON.parse(key.found).filter((item) => !item.method.startsWith('hint_'));
    const page = pageOf(row.source_locator, row.exam_id);
    const swap = replaced.get(row.id);
    const notes = [
      swap && ['generated_replacement', `Câu do AI soạn, thay ${row.replaces_question_id}. Lý do: ${swap.reason}`],
      !swap && row.editorial_notes && ['editor_note', `Đã biên tập so với nguồn: ${row.editorial_notes}`],
      (key.unit || key.rounding) && ['answer_format', [key.unit && `Đơn vị: ${key.unit}`, key.rounding && `Làm tròn: ${key.rounding}`].filter(Boolean).join('. ')],
    ].filter(Boolean);
    const solution = JSON.parse(solutions.get(row.id).content);
    questions.push({
      code: row.id, release, source: row.source_id ?? examOf.get(row.exam_id).source_id, topic: catalog.questions[row.id], type: row.type, status: 'normalized', stem: blocks(row.stem),
      parts: (parts.get(row.id) ?? []).map((part) => ({ kind: PART_KIND[row.type], key: part.key, content: blocks(part.content) })),
      search_text: row.normalized_text, level: row.level, difficulty: null, seconds: null, cluster: row.duplicate_group,
      // Chỉ câu có đáp án giải lại trùng với đáp án in trong nguồn mới được duyệt cả đề bằng một nút.
      is_vetted: !swap && found.length > 0 && found.every((item) => plain(item.value) === plain(value)), conversion: 'converted',
      group: row.group_id, group_position: row.group_position, label: String(row.printed_no ?? row.position), unit: `Đề ${pad(examOf.get(row.exam_id).position)}. ${SECTION_TITLES[row.type]}`, ordinal: row.position, regions: null,
      page_start: page, page_end: locatorEnd(row.source_locator, page),
      issues: notes.map(([issue, detail], index) => ({ code: `${row.id}.N${index + 1}`, issue, detail, blocking: false })),
    });
    answers.push({ code: `${row.id}#${release}`, question: row.id, answer: accepted.length > 0 ? [value, ...accepted.filter((item) => item !== value)] : value,
      explanation: explanationText(solution, mediaCode), provenance: `${key.answer_status}. ${key.evidence ?? ''}`.trim() });
    for (const block of solution.filter((item) => item.kind === 'media').slice(0, 1)) {
      references.push({ code: `${row.id}#solution`, question: row.id, role: 'solution', media: mediaCode(block.media_id), text: 'Hình trong lời giải', position: { page } });
    }
  }

  // Học phần: Công nghệ chia theo định hướng của đề; Tin học chia theo phần tự chọn.
  const modules = [];
  const moduleOf = (key, title) => {
    const code = `${prefix}-${key}`;
    if (!modules.some((row) => row.code === code)) modules.push({ code, course, title, position: modules.length + 1, is_topic: false });
    return code;
  };
  const scoring = (section) => ({ points_per_question: section.points_per_question, ...(section.type === 'true_false_group' ? { true_false_scale: JSON.parse(section.scoring).slice(1) } : {}) });
  const itemsOf = Map.groupBy(rows, (row) => row.section_id);
  const title = (exam) => `Đề ${pad(exam.position)}${exam.organizer ? `: ${exam.is_modified ? 'biên tập từ đề ' : ''}${exam.organizer}` : ''}${exam.source_exam_code ? `, mã đề ${exam.source_exam_code}` : ''}`;
  const examRow = (exam, module, track, suffix = '', label = '') => {
    let position = 0;
    const merged = Map.groupBy(bySection.get(exam.id).filter((section) => section.track === 'common' || section.track === track), (section) => section.type);
    return { code: `${exam.id}${suffix}`, module, title: `${title(exam)}${label}`, position: exam.position, kind: 'exam', duration_seconds: exam.minutes * 60,
      sections: [...merged].map(([type, list]) => ({ title: SECTION_TITLES[type], type, scoring: scoring(list[0]), items: list.flatMap((section) => itemsOf.get(section.id) ?? []).map((row) => [row.id, position += 1, true]) })) };
  };
  const examRows = exams.flatMap((exam) => {
    const tracks = new Set(bySection.get(exam.id).map((section) => section.track));
    if (tracks.size > 1) return TRACKS.map(([key, label]) => examRow(exam, moduleOf(`DE-${key.toUpperCase()}`, `Đề định hướng ${label}`), key, `-${key.toUpperCase()}`, `, định hướng ${label}`));
    const direction = /Định hướng (Công nghiệp|Nông nghiệp)/.exec(exam.blueprint_basis)?.[1];
    if (direction) return [examRow(exam, moduleOf(direction === 'Công nghiệp' ? 'DE-CONG-NGHIEP' : 'DE-NONG-NGHIEP', `Đề định hướng ${direction}`))];
    return [examRow(exam, moduleOf('DE', 'Đề luyện tập'))];
  });
  for (const exam of examRows) {
    const points = exam.sections.reduce((sum, section) => sum + section.items.length * section.scoring.points_per_question, 0);
    if (Math.abs(points - 10) > 1e-9) throw new Error(`${exam.code}: tổng điểm ${points}, phải là 10`);
  }

  for (const row of questions) checkMath([row.stem, row.parts], row.code);
  for (const row of answers) checkMath(row.explanation, row.question);

  const used = new Set([...exams.map((row) => row.source_id), ...questions.map((row) => row.source)]);
  return {
    release, course, subject, source: release, sha256: manifest.data_sha256,
    steps: [
      ['source', all('select * from exam_sources order by id').filter((row) => used.has(row.id)).map((row) => ({ code: row.id, subject, title: row.original_name.replace(/\.[a-z]+$/i, ''), author: null, file_name: row.original_name, sha256: row.sha256,
        page_count: Number(row.pages), answers: 'in_document', needs_rights_check: true, rights_note: 'Đề tải từ trang chia sẻ, đã biên tập và giải lại bằng AI. Cần xác nhận quyền sử dụng.' }))],
      ['course', [{ code: course, subject, title: `Luyện đề ${name} ${YEAR}`, kind: 'exam', position: 1 }]],
      ['module', modules],
      ['release', [{ code: release, course, title: `${name} ${YEAR}, gói ${manifest.data_sha256.slice(0, 12)}` }]],
      ['topic', catalog.topics.map((row) => ({ code: row.code, subject, course, parent: null, title: row.title, position: row.position }))],
      ['media', media.map(({ kind, caption, is_essential, ...row }) => row)],
      ['release_media', media.map((row) => ({ code: row.code, usage: 'display', kind: row.kind, caption: row.caption, is_essential: row.is_essential, alt: row.alt }))],
      ['group', all('select * from question_groups order by id').map((row) => ({ code: row.id, source: examOf.get(row.exam_id).source_id, content: blocks(row.content), page: pageOf(row.source_locator, row.exam_id) }))],
      ['release_question', questions],
      ['reference', references],
      ['answer', answers],
      ['exam', examRows],
      // Khóa chỉ chứa đúng gói này: đề không còn trong gói được cất, chuyên đề được gắn lại sau khi quay lại.
      ['release_hide', [{ code: release, course, exams: examRows.map((row) => row.code), topics: catalog.topics.map((row) => row.code) }]],
    ],
  };
}

/** Số lượng tính từ gói, để so với release_report đếm lại trong database. */
export function expectedCanonical(content) {
  const step = Object.fromEntries(content.steps);
  const questions = step.release_question;
  return {
    status: 'active', questions: questions.length, converted: questions.length, groups: step.group.length, answers: step.answer.length, blocked: 0,
    vetted: questions.filter((row) => row.is_vetted).length, open_issues: 0, media_unverified: 0, exams: step.exam.length, topics: step.topic.length,
    types: Object.fromEntries([...Map.groupBy(questions, (row) => row.type)].map(([type, list]) => [type, list.length])),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { package: { type: 'string' }, apply: { type: 'boolean', default: false }, check: { type: 'boolean', default: false }, restore: { type: 'boolean', default: false } } });
  if (!values.package) throw new Error('Cần --package <thư mục gói đã giải nén>');
  const content = readCanonical(values.package);
  const { client, ref } = connectFromEnv();
  console.log(`${values.check ? 'ĐẾM LẠI' : values.apply ? 'GHI THẬT' : 'CHẠY THỬ, không ghi'} trên ${ref}, bản ${content.release}${values.restore ? ', QUAY LẠI' : ''}`);
  if (values.restore) console.log(await client.rpc('restore_release', { p_release: content.release, p_apply: values.apply }));
  else {
    if (!values.check) {
      const totals = await importPackage({ client, content, apply: values.apply });
      if (Object.values(totals).some((count) => count.error > 0)) process.exitCode = 1;
    }
    if (values.check || values.apply) {
      for (const row of compareRelease(expectedCanonical(content), await client.rpc('release_report', { p_release: content.release }))) {
        console.log(`${row.same ? 'KHỚP ' : 'LỆCH '} ${row.name}: gói ${JSON.stringify(row.expected)}, database ${JSON.stringify(row.actual)}`);
        if (!row.same) process.exitCode = 1;
      }
    }
  }
}
