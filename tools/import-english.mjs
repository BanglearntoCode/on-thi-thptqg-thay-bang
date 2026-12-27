/**
 * Nhập gói đề Tiếng Anh vào Supabase: npm run import:english -- --package <thư mục goi-du-lieu> [--only TA26-01] [--apply]
 *
 * Mặc định chỉ chạy thử (dry-run). Thêm --apply để ghi. Chạy lại không tạo trùng, không đổi trạng thái đề,
 * không ghi đè đáp án quản trị đã duyệt. Cần SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PROJECT_REF trong .env.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createClient } from './import-content.mjs';

/** HTML trong gói chỉ được có các thẻ này, không thuộc tính. Giao diện cũng chỉ vẽ đúng các thẻ này. */
const TAG = /<\/?(?:b|i|u|sup|br)>/g;
const strings = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []);

/** Đọc các đề và kiểm tra trước khi gửi. Không gọi mạng. */
export function readEnglishPackage(packageDir, only) {
  const read = (folder, file) => JSON.parse(readFileSync(path.join(packageDir, 'du-lieu', folder, file), 'utf8'));
  const files = readdirSync(path.join(packageDir, 'du-lieu', 'de')).filter((file) => file.endsWith('.json') && (!only || file === `${only}.json`)).sort();
  if (files.length === 0) throw new Error('Không có đề nào để nhập');
  return files.map((file) => {
    const exam = read('de', file);
    const key = read('dap-an', file);
    const { id } = exam.exam;
    const fail = (message) => { throw new Error(`${id}: ${message}`); };
    for (const text of [...strings(exam), ...strings(key)]) if (/<[a-z/!]/i.test(text.replace(TAG, ''))) fail(`có thẻ HTML không cho phép: ${text.slice(0, 80)}`);
    const passages = new Map(exam.passages.map((passage) => [passage.id, passage]));
    exam.questions.forEach((question, index) => {
      if (question.number !== index + 1) fail(`số câu không liên tục ở ${question.id}`);
      if (question.options.map((option) => option.id).join('') !== 'ABCD' || question.options.some((option) => !option.html)) fail(`${question.id} thiếu phương án`);
    });
    for (const section of exam.sections.filter(({ type }) => type.startsWith('cloze'))) {
      const text = JSON.stringify(passages.get(section.passage_id)?.blocks ?? '');
      for (let number = section.first_no; number <= section.last_no; number += 1) if (!text.includes(`{{${number}}}`)) fail(`bài đọc thiếu ô trống ${number}`);
    }
    return { exam, key };
  });
}

export async function importEnglish({ rpc, exams, apply, log = console.log }) {
  const totals = { insert: 0, update: 0, keep_reviewed: 0, skip: 0 };
  for (const { exam, key } of exams) {
    const report = await rpc('thpt_import_exam', { p_exam: exam, p_key: key, p_apply: apply });
    for (const name of Object.keys(totals)) totals[name] += report[name];
    if (report.update + report.keep_reviewed > 0) log(`${report.exam}: đổi ${report.update} câu, giữ ${report.keep_reviewed} đáp án thầy đã duyệt`);
  }
  log(`Câu hỏi: thêm ${totals.insert}, đổi ${totals.update}, giữ nguyên ${totals.skip}, giữ đáp án đã duyệt ${totals.keep_reviewed}`);
  if (!apply) return { totals };
  const copies = Object.fromEntries(exams.flatMap(({ exam }) => exam.questions).filter((question) => question.copied_from).map((question) => [question.id, question.copied_from]));
  const counts = await rpc('thpt_import_finish', { p_copies: copies });
  log(`Trong database: ${counts.exams} đề, ${counts.questions} câu, ${counts.answers} đáp án, ${counts.copies} câu thay, ${counts.to_review} câu cần duyệt`);
  return { totals, counts };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { package: { type: 'string' }, only: { type: 'string' }, apply: { type: 'boolean', default: false } } });
  if (!values.package) throw new Error('Cần --package <thư mục goi-du-lieu>');
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, SUPABASE_PROJECT_REF: ref } = process.env;
  if (!url || !key || !ref) throw new Error('Thiếu SUPABASE_URL, SUPABASE_SECRET_KEY hoặc SUPABASE_PROJECT_REF trong .env');
  if (ref !== 'local' && new URL(url).hostname !== `${ref}.supabase.co`) throw new Error('SUPABASE_URL không khớp SUPABASE_PROJECT_REF, dừng lại để tránh ghi nhầm project');
  if (!values.apply) console.log('CHẠY THỬ, không ghi gì. Thêm --apply để ghi.');
  await importEnglish({ rpc: createClient({ url, key }).rpc, exams: readEnglishPackage(values.package, values.only), apply: values.apply });
}
