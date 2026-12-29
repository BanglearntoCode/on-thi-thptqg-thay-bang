/**
 * Xếp chuyên đề, dạng và độ khó cho câu của ngân hàng chung, mỗi môn một tệp và một đợt:
 *   npm run import:topics -- --file <mon.json>            chạy thử, chỉ đếm câu thêm, đổi, giữ nguyên
 *   npm run import:topics -- --file <mon.json> --apply    ghi thật, chạy lại không ghi thêm gì
 * Tệp chỉ có mã câu và nhãn, không có đề hay đáp án. Hoàn tác một môn: select private.undo_batch('<mã đợt>') trong SQL Editor.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { connectFromEnv } from './import-content.mjs';

export const TOPICS_FORMAT = 'chuyen-de-1';
export const TOPICS_NOTE = 'Máy xếp theo từ khóa và đọc lại câu chưa chắc, có kiểm tra mẫu, chưa có người đọc từng câu';

/** Đọc và soát tệp: { dinh_dang, mon, dot, chuyen_de: [{ ma, ten, cha, dinh_huong }], cau: [[mã câu, mã dạng, độ khó]] }. */
export function readTopicFile(source) {
  if (source.dinh_dang !== TOPICS_FORMAT) throw new Error(`Tệp không đúng định dạng ${TOPICS_FORMAT}`);
  const places = new Map();
  const topics = source.chuyen_de.map((item) => {
    const group = item.cha ?? '';
    places.set(group, (places.get(group) ?? 0) + 1);
    return { code: item.ma, title: item.ten, parent: item.cha ?? null, position: places.get(group) + (item.cha ? 0 : 1), track: item.dinh_huong ?? null };
  });
  if (new Set(topics.map((topic) => topic.code)).size !== topics.length) throw new Error('Có mã chuyên đề bị trùng');
  const questions = source.cau.map(([q, topic, difficulty]) => ({ q, topic, difficulty }));
  if (new Set(questions.map((item) => item.q)).size !== questions.length) throw new Error('Có câu được xếp hai lần');
  return { subject: source.mon, batch: source.dot, topics, questions };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { file: { type: 'string' }, apply: { type: 'boolean', default: false } } });
  if (!values.file) throw new Error('Thiếu --file <tệp nhãn của một môn>');
  const { subject, batch, topics, questions } = readTopicFile(JSON.parse(readFileSync(values.file, 'utf8')));
  const { client, ref } = connectFromEnv();
  console.log(`Project: ${ref}. Môn ${subject}, đợt ${batch}: ${topics.length} chuyên đề và dạng, ${questions.length} câu.`);
  console.log(await client.rpc('import_topics', { p_batch: batch, p_note: TOPICS_NOTE, p_subject: subject, p_topics: topics, p_questions: questions, p_apply: values.apply }));
  if (!values.apply) console.log('Chạy thử, chưa ghi gì. Thêm --apply để nhập thật.');
}
