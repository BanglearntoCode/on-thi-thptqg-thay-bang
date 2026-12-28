/**
 * Nhập gói đề Toán vào Supabase: npm run import:math -- --package <thư mục goi-toan> [--images <thư mục anh>] [--only TOAN-MH01] [--replace-set] [--unhide] [--apply]
 * Hoàn tác việc ẩn đề: npm run import:math -- --restore-set <tệp trạng thái> [--apply]
 *
 * Gói lưu đề bằng SQL. Công cụ chạy SQL đó trong một PostgreSQL tạm trên máy, kiểm tra, rồi gửi từng đề qua hàm nhập đề,
 * nên không cần mật khẩu database. --replace-set: tạm ẩn mọi đề, câu Toán không có trong gói (không xóa).
 * --unhide: dùng khi sau này nhập thêm đề đã chuyển đổi, đưa các đề có trong gói từ ẩn về bản nháp. Mặc định chỉ chạy thử (dry-run). Chạy lại không tạo trùng, không đổi trạng thái đề,
 * không ghi đè đáp án quản trị đã duyệt. Cần SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PROJECT_REF trong .env.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createDatabase } from '../supabase/tests/database.mjs';
import { createClient } from './import-content.mjs';

const BUCKET = 'thpt-media';
const COURSES = { exam: 'toan-de-thi-2026', topic: 'toan-theo-chuyen-de-2026' };
const PARALLEL = 8;

const EXPORT = `select jsonb_build_object(
    'exam', jsonb_build_object(
      'exam', to_jsonb(e) - array['course_id', 'version', 'created_at', 'updated_at'],
      'sections', (select jsonb_agg(to_jsonb(s) order by s.position) from private.thpt_sections s where s.exam_id = e.id),
      'questions', (select jsonb_agg(to_jsonb(q) order by q.number) from private.thpt_questions q where q.exam_id = e.id),
      'lessons', (select jsonb_agg(to_jsonb(l) order by l.position) from private.thpt_lessons l where l.exam_id = e.id)),
    'key', jsonb_build_object('exam_id', e.id, 'translations', '{}'::jsonb,
      'answers', (select jsonb_agg(to_jsonb(k) - array['reviewed_by', 'reviewed_at'] order by q.number)
                  from private.thpt_answers k join private.thpt_questions q on q.id = k.question_id where q.exam_id = e.id))) as data
  from private.thpt_exams e where e.subject = 'toan' order by e.sort`;

/** Hình riêng của câu dạng chữ, gồm hình trong phương án. */
const figuresOf = ({ content, options }) => [...(content.blocks ?? []), ...options.flatMap((option) => option.content ?? [])].filter((block) => block.kind === 'media').map((block) => block.path);
export const imagesOf = ({ exam }) => [...exam.questions.flatMap((question) => [question.content.img, ...figuresOf(question)]), ...exam.lessons.flatMap((lesson) => lesson.pages.map((page) => page.img))];

const BLOCKS = {
  text: (block) => typeof block.text === 'string' && block.text.trim() !== '' && block.text.split('$').length % 2 === 1,
  media: (block) => block.width > 0 && block.height > 0 && block.alt,
  table: (block) => block.header.length > 0 && block.rows.length > 0 && block.rows.every((row) => row.length === block.header.length),
};

/** Câu dạng chữ: khối đúng dạng, và hình phải mang mã câu để quyền xem ảnh (thpt_media_ok) nhận ra. */
function checkText(examId, question, fail) {
  for (const blocks of [question.content.blocks, ...question.options.map((option) => option.content)]) {
    if (!Array.isArray(blocks) || blocks.length === 0 || !blocks.every((block) => BLOCKS[block.kind]?.(block))) fail(`${question.id} có khối nội dung sai dạng`);
  }
  if (figuresOf(question).some((name) => !new RegExp(`^toan/${examId}/${question.id}\\.h\\d\\.webp$`).test(name))) fail(`${question.id} sai đường dẫn hình`);
}

function check({ exam, key }) {
  const { id, kind, credit } = exam.exam;
  const fail = (message) => { throw new Error(`${id}: ${message}`); };
  if (!credit) fail('thiếu tên tác giả');
  const sections = new Map(exam.sections.map((section) => [section.id, section]));
  if (kind === 'exam' && exam.sections.map((section) => section.last_no - section.first_no + 1).join() !== '12,4,6') fail('đề không đúng cấu trúc 12, 4, 6 câu');
  exam.questions.forEach((question, index) => {
    if (question.number !== index + 1) fail(`số câu không liên tục ở ${question.id}`);
    const { type } = sections.get(question.section_id);
    if (question.options.map((option) => option.id).join('') !== { single_choice: 'ABCD', true_false: 'abcd', short_answer: '' }[type]) fail(`${question.id} sai số phương án`);
    if (question.content.img !== `toan/${id}/${question.id}.webp`) fail(`${question.id} sai đường dẫn ảnh`);
    if (question.content.format === 'text') checkText(id, question, fail);
    if (question.content.stem.length === 0 || question.options.some((option) => option.blocks.length === 0)) fail(`${question.id} thiếu nội dung`);
  });
  if (key.answers.some((answer) => answer.review_status === 'ok')) fail('có đáp án tự duyệt, đáp án phải do thầy duyệt');
}

/** Đọc gói và kiểm tra. Không gọi mạng. */
export async function readMathPackage(packageDir, only) {
  const folder = path.join(packageDir, 'database', 'seed');
  const files = readdirSync(folder).filter((file) => file.endsWith('.sql')).sort();
  const { db, rows } = await createDatabase();
  try {
    // Câu thay có thể trỏ tới câu ở tệp nạp sau, nên bỏ ràng buộc trong database tạm rồi tự kiểm tra khi đã nạp đủ.
    await db.exec('alter table private.thpt_questions drop constraint thpt_questions_copied_from_fkey');
    for (const file of files) await db.exec(readFileSync(path.join(folder, file), 'utf8'));
    const [{ lost }] = await rows('select count(*)::int as lost from private.thpt_questions q where q.copied_from is not null and not exists (select 1 from private.thpt_questions o where o.id = q.copied_from)');
    if (lost > 0) throw new Error(`${lost} câu thay trỏ tới câu không có trong gói`);
    const exams = (await rows(EXPORT)).map(({ data }) => data).filter(({ exam }) => !only || exam.exam.id === only);
    if (exams.length === 0) throw new Error('Không có đề nào để nhập');
    for (const item of exams) {
      item.exam.sections ??= [];
      item.exam.questions ??= [];
      item.exam.lessons ??= [];
      item.key.answers ??= [];
      item.exam.exam.course = COURSES[item.exam.exam.kind];
      check(item);
    }
    return exams;
  } finally {
    await db.close();
  }
}

const sizesOf = (exams) => Object.fromEntries(exams.map(({ exam }) => [exam.exam.id, exam.questions.length]));

export async function importMath({ rpc, exams, apply, log = console.log }) {
  const totals = { insert: 0, update: 0, keep_reviewed: 0, skip: 0 };
  // Chuyên đề dài thêm thì đưa câu đang ẩn về trước, để câu được cập nhật chứ không bị tạo trùng.
  const returned = await rpc('thpt_import_return_held', { p_upto: sizesOf(exams), p_apply: apply });
  if (returned > 0) log(`Câu đang ẩn được đưa về chuyên đề: ${returned}`);
  for (const { exam, key } of exams) {
    const report = await rpc('thpt_import_exam', { p_exam: exam, p_key: key, p_apply: apply });
    for (const name of Object.keys(totals)) totals[name] += report[name];
  }
  log(`Câu hỏi: thêm ${totals.insert}, đổi ${totals.update}, giữ nguyên ${totals.skip}, giữ đáp án đã duyệt ${totals.keep_reviewed}`);
  if (!apply) return { totals };
  const copies = Object.fromEntries(exams.flatMap(({ exam }) => exam.questions).filter((question) => question.copied_from).map((question) => [question.id, question.copied_from]));
  const counts = await rpc('thpt_import_finish', { p_copies: copies });
  log(`Trong database, mọi môn: ${counts.exams} đề và chuyên đề, ${counts.questions} câu, ${counts.answers} dòng đáp án`);
  return { totals, counts };
}

/** Tải lên kho riêng tư ảnh còn thiếu và ảnh đã đổi (khác dung lượng). Chạy lại không tải lại ảnh giống hệt. */
export async function syncImages({ client, exams, imageDir, apply, log = console.log }) {
  const names = exams.flatMap(imagesOf);
  const lost = names.filter((name) => !existsSync(path.join(imageDir, name)));
  if (lost.length > 0) throw new Error(`Gói thiếu ${lost.length} ảnh, ví dụ ${lost[0]}`);
  const have = new Map();
  for (const { exam } of exams) for (const item of await client.list(BUCKET, `toan/${exam.exam.id}`)) have.set(`toan/${exam.exam.id}/${item.name}`, item.metadata?.size);
  const isChanged = (name) => have.get(name) !== undefined && have.get(name) !== statSync(path.join(imageDir, name)).size;
  const waiting = names.filter((name) => !have.has(name) || isChanged(name));
  log(`Ảnh: ${names.length}, đã có ${names.length - waiting.length}, cần tải ${waiting.length}, trong đó ${waiting.filter((name) => have.has(name)).length} ảnh thay ảnh cũ`);
  if (!apply) return waiting.length;
  let done = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let name = waiting.shift(); name; name = waiting.shift()) {
      await client.upload(BUCKET, name, readFileSync(path.join(imageDir, name)), 'image/webp');
      done += 1;
      if (done % 500 === 0) log(`Đã tải ${done} ảnh`);
    }
  }));
  return done;
}

/** Tạm ẩn đề Toán không có trong gói và câu chưa chuyển đổi của chuyên đề mới có một phần. Không xóa gì. Trả về trạng thái cũ để hoàn tác. */
export async function replaceSet({ rpc, exams, apply, log = console.log }) {
  const report = await rpc('thpt_import_replace_set', { p_subject: 'toan', p_keep: sizesOf(exams), p_apply: apply });
  log(`Tạm ẩn ${report.archived.length} đề và chuyên đề, cùng ${report.held.length} câu chưa chuyển đổi của chuyên đề đang dùng. Xóa 0 câu`);
  return report;
}

/** Đưa các đề có trong gói từ ẩn về bản nháp. */
export async function unhideSet({ rpc, exams, apply, log = console.log }) {
  log(`Đề từ ẩn về bản nháp: ${await rpc('thpt_import_restore_set', { p_status: Object.fromEntries(exams.map(({ exam }) => [exam.exam.id, 'draft'])), p_apply: apply })}`);
}

/** Hoàn tác --replace-set từ báo cáo đã lưu. */
export async function restoreSet({ rpc, report, apply, log = console.log }) {
  const held = Object.fromEntries(report.held.map((id) => [id.replace(/-Q\d+$/, ''), 100000]));
  const questions = await rpc('thpt_import_return_held', { p_upto: held, p_apply: apply });
  const exams = await rpc('thpt_import_restore_set', { p_status: Object.fromEntries(report.archived.map((item) => [item.id, item.status])), p_apply: apply });
  log(`Bỏ ẩn ${exams} đề, đưa ${questions} câu về chuyên đề cũ`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { package: { type: 'string' }, images: { type: 'string' }, only: { type: 'string' }, 'replace-set': { type: 'boolean', default: false }, 'restore-set': { type: 'string' }, unhide: { type: 'boolean', default: false }, apply: { type: 'boolean', default: false } } });
  if (!values.package && !values['restore-set']) throw new Error('Cần --package <thư mục goi-toan>');
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, SUPABASE_PROJECT_REF: ref } = process.env;
  if (!url || !key || !ref) throw new Error('Thiếu SUPABASE_URL, SUPABASE_SECRET_KEY hoặc SUPABASE_PROJECT_REF trong .env');
  if (ref !== 'local' && new URL(url).hostname !== `${ref}.supabase.co`) throw new Error('SUPABASE_URL không khớp SUPABASE_PROJECT_REF, dừng lại để tránh ghi nhầm project');
  if (!values.apply) console.log('CHẠY THỬ, không ghi gì. Thêm --apply để ghi.');
  const client = createClient({ url, key });
  if (values['restore-set']) {
    await restoreSet({ rpc: client.rpc, report: JSON.parse(readFileSync(values['restore-set'], 'utf8')), apply: values.apply });
    process.exit();
  }
  if (values['replace-set'] && values.only) throw new Error('Không dùng --replace-set cùng --only: mọi đề khác sẽ bị ẩn');
  const exams = await readMathPackage(values.package, values.only);
  if (values.images) await syncImages({ client, exams, imageDir: values.images, apply: values.apply });
  await importMath({ rpc: client.rpc, exams, apply: values.apply });
  if (values.unhide) await unhideSet({ rpc: client.rpc, exams, apply: values.apply });
  if (values['replace-set']) {
    const report = await replaceSet({ rpc: client.rpc, exams, apply: values.apply });
    const file = path.join(values.package, `trang-thai-truoc-khi-thay-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}.json`);
    if (values.apply) writeFileSync(file, JSON.stringify(report, null, 1));
    if (values.apply) console.log(`Trạng thái cũ để hoàn tác: ${file}`);
  }
}
