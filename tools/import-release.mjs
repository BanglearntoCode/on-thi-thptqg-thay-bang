/**
 * Thay một phần học liệu bằng gói đã chuẩn hóa (chữ, LaTeX, bảng, hình tách riêng), và quay lại được:
 *   npm run import:release -- --package <thư mục gói>              chạy thử, không ghi
 *   npm run import:release -- --package <thư mục gói> --apply      ghi thật, chạy lại nhiều lần cho cùng kết quả
 *   npm run import:release -- --package <thư mục gói> --check      chỉ đếm lại và so với gói
 *   npm run import:release -- --package <thư mục gói> --restore [--apply]   quay lại trạng thái trước khi thay
 *
 * --only VL26-03,VL26-07-12  chỉ làm các đề hoặc câu này (không cất đề nào)
 * --keep-others              không cất các đề khác của khóa
 * Gói chuyên đề (có tệp chuyen-de.json, dựng bằng physics-topics.mjs) nhập vào khóa riêng: không cất, không đổi trạng thái đề nào của khóa đề thi.
 * Lỗi giữa chừng thì chạy lại lệnh cũ: phần đã ghi được bỏ qua. Định dạng gói: docs/CONTENT_FORMAT.md.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { connectFromEnv, importPackage, webpSize } from './import-content.mjs';
import { COURSE_ROW, examTitle, headerNote, MODULE_ROWS, SECTIONS, scoringOf, TYPES } from './import-physics.mjs';
import { readTopicPackage, TOPIC_FILE } from './physics-topics.mjs';

const FORMAT = 'vat-ly-v3';

/** Đọc gói và chuyển sang các bước của import_content. Không gọi mạng, không sửa gói. */
export function readRelease(packageDir, { only = [], keepOthers = false } = {}) {
  const name = readdirSync(packageDir).find((file) => file.endsWith('.sqlite'));
  if (!name) throw new Error(`Không thấy tệp SQLite trong ${packageDir}`);
  const file = path.join(packageDir, name);
  const db = new DatabaseSync(file, { readOnly: true });
  const all = (sql) => db.prepare(sql).all();
  if (all('pragma integrity_check')[0].integrity_check !== 'ok' || all('pragma foreign_key_check').length > 0) throw new Error('Tệp SQLite bị hỏng');
  const meta = Object.fromEntries(all('select * from meta').map((row) => [row.key, row.value]));
  if (meta.format !== FORMAT) throw new Error(`Gói có định dạng ${meta.format}, công cụ này cần ${FORMAT}`);
  const { release } = meta;

  const wanted = (row) => only.length === 0 || only.includes(row.exam) || only.includes(row.id);
  const questions = all('select * from questions order by id').filter(wanted);
  if (questions.length === 0) throw new Error('Không có câu nào khớp --only');
  const ids = new Set(questions.map((row) => row.id));
  const groups = new Set(questions.map((row) => row.group_code).filter(Boolean));
  const examCodes = new Set(questions.map((row) => row.exam));
  const allExams = all('select * from exams order by position');
  const exams = allExams.filter((row) => examCodes.has(row.code));
  const ofQuestion = (list) => list.filter((row) => ids.has(row.question));

  // Tệp giống hệt nhau chỉ lưu một lần, lấy mã của tệp đầu tiên.
  const byHash = new Map();
  const codeOf = new Map();
  const media = [];
  for (const row of all('select * from media order by exam, code').filter((item) => ids.has(item.owner) || groups.has(item.owner))) {
    if (path.isAbsolute(row.path) || row.path.split('/').includes('..')) throw new Error(`Đường dẫn ảnh không hợp lệ: ${row.path}`);
    const local = path.join(packageDir, 'media', row.path);
    if (!existsSync(local)) throw new Error(`Thiếu ảnh ${row.path}`);
    const data = readFileSync(local);
    if (createHash('sha256').update(data).digest('hex') !== row.sha256) throw new Error(`Ảnh ${row.path} khác mã băm ghi trong gói`);
    codeOf.set(row.code, byHash.get(row.sha256) ?? row.code);
    if (byHash.has(row.sha256)) continue;
    byHash.set(row.sha256, row.code);
    media.push({ ...row, local, ...webpSize(data, row.path) });
  }
  const blocks = (json) => JSON.parse(json).map((block) => {
    if (block.kind !== 'media') return block;
    if (!codeOf.has(block.media_id)) throw new Error(`Nội dung nhắc tới ảnh không có trong gói: ${block.media_id}`);
    return { ...block, media_id: codeOf.get(block.media_id) };
  });

  const issues = Map.groupBy(all('select * from review_issues order by id'), (row) => row.question);
  const blueprint = new Map(all('select * from blueprint').map((row) => [row.kind, row]));
  const section = (kind) => ({ type: TYPES[kind], scoring: scoringOf(kind, JSON.parse(blueprint.get(kind).points_json)) });
  const topics = all('select * from topics order by parent is not null, parent, position');
  const itemsOf = Map.groupBy(all('select id, exam, section, position from questions order by position'), (row) => row.exam);
  const { course } = meta;

  return {
    release, course, subject: 'vat-ly', source: release, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), partial: only.length > 0,
    steps: [
      ['source', exams.map((row) => ({ code: row.code, subject: 'vat-ly', title: examTitle(row.position, row.source), author: null,
        file_name: path.posix.basename(row.source).normalize('NFC'), sha256: null, page_count: row.pages, answers: 'in_document', needs_rights_check: true,
        rights_note: 'Đề của trường, sở; lời giải tải từ trang chia sẻ. Cần xác nhận quyền sử dụng.' }))],
      ['course', [COURSE_ROW]],
      ['module', MODULE_ROWS],
      ['release', [{ code: release, course, title: 'Vật lý 2026, nội dung đã chuẩn hóa' }]],
      ['topic', topics.map((row) => ({ code: row.code, subject: 'vat-ly', course, parent: row.parent, title: row.title, position: row.position }))],
      ['media', media.map((row) => ({ code: row.code, sha256: row.sha256, file_name: path.basename(row.path), storage_path: `VL26/${row.sha256.slice(0, 16)}/${row.path}`, local: row.local,
        width: row.width, height: row.height, mime_type: 'image/webp', alt: row.alt, source: row.exam, page: row.page }))],
      ['release_media', media.map((row) => ({ code: row.code, usage: row.usage, kind: row.kind, caption: row.caption, is_essential: row.is_essential === 1, alt: row.alt }))],
      ['group', all('select * from groups order by code').filter((row) => groups.has(row.code)).map((row) => ({ code: row.code, source: row.exam, content: blocks(row.content), page: row.page }))],
      ['release_question', questions.map((row) => ({
        code: row.id, release, source: row.exam, topic: row.topic, type: row.type, status: row.review_status, stem: blocks(row.stem),
        parts: JSON.parse(row.parts), search_text: row.search_text, level: row.level, difficulty: row.difficulty, seconds: row.seconds, cluster: row.duplicate_cluster,
        is_vetted: row.is_vetted === 1, conversion: row.conversion_status, group: row.group_code, group_position: row.group_position,
        label: String(row.printed_no), unit: SECTIONS[row.section - 1][1], ordinal: row.position, regions: null, page_start: row.page_start, page_end: row.page_end,
        issues: (issues.get(row.id) ?? []).map((item) => ({ code: item.id, issue: item.code, detail: [item.detail, item.proposal].filter(Boolean).join(' Đề xuất: '), blocking: item.blocking === 1 })),
      }))],
      ['reference', ofQuestion(all('select * from source_refs order by question, role')).map((row) => ({ code: `${row.question}#${row.role}`, question: row.question, role: row.role,
        media: codeOf.get(row.media), text: row.text, position: JSON.parse(row.position) }))],
      ['answer', ofQuestion(all('select * from answers order by question')).map((row) => ({ code: `${row.question}#${release}`, question: row.question, answer: JSON.parse(row.answer),
        explanation: row.explanation, provenance: row.provenance }))],
      ['duplicate', all('select * from duplicates order by a, b').filter((row) => ids.has(row.a) && ids.has(row.b)).map((row) => ({ code: `${row.a}~${row.b}`, a: row.a, b: row.b, score: row.similarity }))],
      // Làm từng câu thì đề chưa chắc đã đủ câu trong database, nên không đụng tới đề.
      ...(only.length > 0 ? [] : [
        ['exam', exams.map((row) => ({ code: row.code, module: MODULE_ROWS[0].code, title: examTitle(row.position, row.source), position: row.position, kind: 'exam', duration_seconds: row.minutes * 60,
          sections: SECTIONS.map(([kind, title], index) => ({ title, ...section(kind), items: itemsOf.get(row.code).filter((item) => item.section === index + 1).map((item) => [item.id, item.position, true]) })) }))],
        ['generated_exam', [{ code: `${MODULE_ROWS[1].code}-01`, module: MODULE_ROWS[1].code, title: 'Đề ngẫu nhiên theo cấu trúc 2026', position: 1, duration_seconds: exams[0].minutes * 60,
          sections: SECTIONS.map(([kind, title]) => ({ title, ...section(kind), count: blueprint.get(kind).quota })) }]],
        ['note', exams.map((row) => ({ code: row.code, text: headerNote(row.header) })).filter((row) => row.text)],
        ['release_note', exams.filter((row) => row.note).map((row) => ({ code: row.code, text: row.note }))],
      ]),
      ...(only.length > 0 || keepOthers ? [] : [['release_hide', [{ code: release, course, exams: allExams.map((row) => row.code), topics: topics.filter((row) => !row.parent).map((row) => row.code) }]]]),
    ],
  };
}

/** Số lượng tính từ gói, để so với release_report đếm lại trong database. */
export function expectedRelease(content) {
  const step = Object.fromEntries(content.steps);
  const questions = step.release_question;
  const count = (test) => questions.filter(test).length;
  return {
    status: 'active', questions: questions.length, converted: count((row) => row.conversion === 'converted'), groups: (step.group ?? []).length, answers: step.answer.length,
    blocked: count((row) => row.status === 'needs_review'), vetted: count((row) => row.is_vetted), open_issues: questions.flatMap((row) => row.issues).filter((row) => row.blocking).length,
    media: (step.release_media ?? []).filter((row) => row.usage === 'display').length, media_unverified: 0,
    ...(step.release_hide ? { exams: step.exam.length, topics: step.release_hide[0].topics.length } : {}),
    ...(step.topic_module ? { exams: step.exam.length, topics: step.topic_module.length, lessons: step.topic_lesson.length } : {}),
    types: Object.fromEntries([...Map.groupBy(questions, (row) => row.type)].map(([type, list]) => [type, list.length])),
  };
}

const same = (a, b) => (typeof a === 'object' && a ? Object.keys(a).length === Object.keys(b ?? {}).length && Object.keys(a).every((key) => a[key] === b[key]) : a === b);
export const compareRelease = (expected, actual) => Object.entries(expected).map(([name, value]) => ({ name, expected: value, actual: actual[name], same: same(value, actual[name]) }));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { package: { type: 'string' }, only: { type: 'string' }, 'keep-others': { type: 'boolean', default: false },
    apply: { type: 'boolean', default: false }, check: { type: 'boolean', default: false }, restore: { type: 'boolean', default: false } } });
  if (!values.package) throw new Error('Cần --package <thư mục gói>');
  const isTopic = existsSync(path.join(values.package, TOPIC_FILE));
  if (isTopic && values.only) throw new Error('Gói chuyên đề nhập cả gói, không dùng --only');
  const content = isTopic ? readTopicPackage(values.package) : readRelease(values.package, { only: values.only?.split(',').map((item) => item.trim()).filter(Boolean), keepOthers: values['keep-others'] });
  const { client, ref } = connectFromEnv();
  const report = async () => {
    // Duyệt câu hay xử lý cờ làm số "blocked" và "open_issues" giảm dần, đó là bình thường.
    for (const row of compareRelease(expectedRelease(content), await client.rpc('release_report', { p_release: content.release }))) {
      console.log(`${row.same ? 'KHỚP ' : 'LỆCH '} ${row.name}: gói ${JSON.stringify(row.expected)}, database ${JSON.stringify(row.actual)}`);
      if (!row.same) process.exitCode = 1;
    }
  };
  console.log(`${values.check ? 'ĐẾM LẠI' : values.apply ? 'GHI THẬT' : 'CHẠY THỬ, không ghi'} trên ${ref}, bản ${content.release}${values.restore ? ', QUAY LẠI bản cũ' : ''}`);
  if (values.restore) console.log(await client.rpc('restore_release', { p_release: content.release, p_apply: values.apply }));
  else {
    if (!values.check) {
      const totals = await importPackage({ client, content, apply: values.apply });
      if (Object.values(totals).some((count) => count.error > 0)) process.exitCode = 1;
    }
    if (values.check || values.apply) await report();
  }
}
