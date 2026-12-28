/**
 * Thay bài lý thuyết dạng ảnh của kho thpt_* bằng bài dạng chữ, hoặc thêm bài mới. Mặc định chạy thử.
 *
 *   node tools/import-lessons.mjs --text <thư mục> --boxes hinh.json                 ghi danh sách hình cần cắt cho crop_figures.py
 *   node --env-file=.env tools/import-lessons.mjs --text <thư mục> --images <ảnh đã cắt> --batch <tên đợt> [--apply]
 *
 * Mỗi tệp <mã>.txt là một chuyên đề (CD04.txt là TOAN-CD04). Trong tệp:
 *   === LT01                     mở bài có sẵn, giữ tên cũ;  === LT04 | Tên bài   mở bài biên soạn thêm
 *   ## Tên mục                   đề mục
 *   ![mô tả](CD04-LT01-01:x,y,rộng,cao)   hình cắt từ ảnh gốc, tọa độ theo khung rộng 542
 *   +++ / ---                    ví dụ và lỗi hay gặp do hệ thống biên soạn thêm
 *   <b>Nhãn</b> đầu dòng       in đậm
 *   Còn lại: mỗi dòng một đoạn, công thức giữa hai dấu $, bảng viết kiểu Markdown.
 * Hoàn tác trên database: select private.undo_lessons('<tên đợt>').
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { blocksOf, SELF_MADE } from './build-math-package.mjs';
import { connectFromEnv } from './import-content.mjs';

const BUCKET = 'thpt-media';
export const COPIED = 'chep_lai';
const PICTURE = /^!\[(.+)\]\((\S+?):([\d.]+),([\d.]+),([\d.]+),([\d.]+)\)$/;
const LABELS = { '+++': 'Ví dụ (biên soạn thêm):', '---': 'Lỗi hay gặp (biên soạn thêm):' };

/** Đọc một chuyên đề. Trả về [{ id, exam_id, position, title, source, lines, boxes }]. */
export function parseLessons(text, examId) {
  const lessons = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const head = /^=== LT(\d\d)(?: \| (.+))?$/.exec(line);
    if (head) {
      lessons.push({ id: `${examId}-LT${head[1]}`, exam_id: examId, position: Number(head[1]), title: head[2] ?? null, source: head[2] ? SELF_MADE : COPIED, lines: [], boxes: [] });
      continue;
    }
    if (!line) continue;
    const lesson = lessons.at(-1);
    if (!lesson) throw new Error(`${examId}: có nội dung trước bài đầu tiên`);
    if (line.split('$').length % 2 === 0) throw new Error(`${lesson.id}: thiếu dấu $ ở dòng "${line.slice(0, 60)}"`);
    if (line.startsWith('![')) {
      const [, alt, page, ...box] = PICTURE.exec(line) ?? [];
      if (!alt) throw new Error(`${lesson.id}: dòng hình sai dạng "${line.slice(0, 60)}"`);
      const name = `toan/${examId}/${lesson.id}.h${lesson.boxes.length + 1}.webp`;
      lesson.boxes.push({ source: `toan/${examId}/TOAN-${page}.webp`, path: name, box: box.map(Number) });
      lesson.lines.push({ kind: 'media', path: name, alt });
    } else if (line.startsWith('## ')) lesson.lines.push({ kind: 'text', text: line.slice(3), heading: true });
    else if (LABELS[line.slice(0, 3)] && line[3] === ' ') lesson.lines.push(`<b>${LABELS[line.slice(0, 3)]}</b> ${line.slice(4)}`);
    else lesson.lines.push(line);
  }
  return lessons;
}

/** Phần <b> mở đầu dòng thành nhãn in đậm; <b> giữa dòng thành chữ thường. Chữ của khối luôn đủ câu, nên bản web cũ vẫn đọc được. */
function withLead({ kind, text }) {
  const [, lead] = /^<b>(.+?)<\/b>/.exec(text) ?? [];
  const plain = text.replace(/<\/?b>/g, '');
  return lead ? { kind, text: plain, lead } : { kind, text: plain };
}

/** Khối nội dung của bài. sizes: { đường dẫn hình: { width, height } } do crop_figures.py ghi. */
export function lessonBlocks({ id, lines }, sizes) {
  const blocks = [];
  let waiting = [];
  const flush = () => { blocks.push(...blocksOf(waiting.join('\n')).map((block) => (block.kind === 'text' ? withLead(block) : block))); waiting = []; };
  for (const line of lines) {
    if (typeof line === 'string') { waiting.push(line); continue; }
    flush();
    if (line.kind === 'media') {
      if (!sizes[line.path]) throw new Error(`${id}: chưa cắt hình ${line.path}`);
      blocks.push({ kind: 'media', path: line.path, ...sizes[line.path], alt: line.alt });
    } else blocks.push(line);
  }
  flush();
  for (const block of blocks) if (block.kind === 'table' && block.rows.some((row) => row.length !== block.header.length)) throw new Error(`${id}: bảng có hàng lệch số cột`);
  if (blocks.length === 0) throw new Error(`${id}: bài trống`);
  return blocks;
}

export const readFolder = (folder) => readdirSync(folder).filter((name) => name.endsWith('.txt')).sort().flatMap((name) => parseLessons(readFileSync(path.join(folder, name), 'utf8'), `TOAN-${name.slice(0, -4)}`));

/** current: { mã bài: tên đang có trong database }. */
export async function importLessons({ client, lessons, sizes, current, imageDir, batch, apply, log = console.log }) {
  const rows = lessons.map((lesson) => {
    const title = lesson.title ?? current[lesson.id];
    if (!title) throw new Error(`${lesson.id}: không có bài này trong database, cần ghi tên bài`);
    return { id: lesson.id, exam_id: lesson.exam_id, position: lesson.position, title, pages: [{ source: lesson.source, blocks: lessonBlocks(lesson, sizes) }] };
  });
  const images = lessons.flatMap((lesson) => lesson.boxes.map((box) => box.path));
  const lost = images.filter((name) => !existsSync(path.join(imageDir, name)));
  if (lost.length > 0) throw new Error(`Thiếu ${lost.length} hình, ví dụ ${lost[0]}`);
  // Hình lên trước, để bài mở ra là có hình.
  if (apply) for (const name of images) await client.upload(BUCKET, name, readFileSync(path.join(imageDir, name)), 'image/webp');
  const report = await client.rpc('thpt_import_lessons', { p_batch: batch, p_lessons: rows, p_apply: apply });
  log(`Bài lý thuyết: thêm ${report.insert}, thay ${report.update}, giữ nguyên ${report.skip}; hình: ${images.length}`);
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { text: { type: 'string' }, boxes: { type: 'string' }, images: { type: 'string' }, batch: { type: 'string' }, apply: { type: 'boolean', default: false } } });
  if (!values.text) throw new Error('Cần --text <thư mục>');
  const lessons = readFolder(values.text);
  if (values.boxes) {
    writeFileSync(values.boxes, JSON.stringify(lessons.flatMap((lesson) => lesson.boxes)));
    console.log(`${lessons.length} bài, ${lessons.reduce((sum, lesson) => sum + lesson.boxes.length, 0)} hình cần cắt`);
    process.exit();
  }
  if (!values.images || !values.batch) throw new Error('Cần --images <thư mục hình đã cắt> và --batch <tên đợt>');
  if (!values.apply) console.log('CHẠY THỬ, không ghi gì. Thêm --apply để ghi.');
  const { client } = connectFromEnv();
  const { exams } = await client.rpc('thpt_import_snapshot', { p_subject: 'toan', p_ids: [...new Set(lessons.map((lesson) => lesson.exam_id))] });
  const current = Object.fromEntries(exams.flatMap(({ exam }) => exam.lessons.map((lesson) => [lesson.id, lesson.title])));
  await importLessons({ client, lessons, current, sizes: JSON.parse(readFileSync(path.join(values.images, 'hinh-bai-hoc.json'), 'utf8')), imageDir: values.images, batch: values.batch, apply: values.apply });
}
