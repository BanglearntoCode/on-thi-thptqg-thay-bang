/**
 * Nhập câu hỏi của bài kiểm tra đầu vào vào ngân hàng chung và đặt bộ câu cho từng môn:
 *   npm run import:entry -- --file <96-cau.json>            chạy thử, không ghi
 *   npm run import:entry -- --file <96-cau.json> --apply    ghi thật, chạy lại không tạo câu trùng
 * Tệp nguồn có đáp án nên nằm ngoài kho mã. Hoàn tác: select private.undo_batch('<mã đợt>') trong SQL Editor, bài đầu vào tự đóng.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { connectFromEnv } from './import-content.mjs';

export const BATCH = 'dau-vao-2026-12-29';
export const NOTE = 'Duyệt theo quyết định của thầy ngày 29/12/2026, chưa có người đọc lại';
const TITLE = 'Câu AI soạn cho bài kiểm tra đầu vào';
const TYPES = ['single_choice', 'true_false_group', 'short_answer'];
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const text = (value) => [{ kind: 'text', text: value }];
const slug = (value) => value.toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function readQuestion(item, subject) {
  const fail = (reason) => { throw new Error(`${item.ma ?? 'Câu không có mã'}: ${reason}`); };
  if (!/^[A-Z0-9-]+$/.test(item.ma ?? '')) fail('mã không hợp lệ');
  if (!TYPES.includes(item.dang)) fail('dạng câu không dùng được');
  if (![1, 2, 3, 4].includes(item.do_kho)) fail('độ khó từ 1 đến 4');
  for (const key of ['de', 'loi_giai', 'chuyen_de']) if (!item[key]?.trim()) fail(`thiếu ${key}`);
  const parts = Object.entries(item.dang === 'single_choice' ? item.phuong_an : item.dang === 'true_false_group' ? item.y : {});
  if (item.dang !== 'short_answer' && parts.length !== 4) fail('cần đủ bốn phương án hoặc bốn ý');
  const answer = {
    single_choice: () => ({ type: item.dang, option: item.dap_an }),
    true_false_group: () => ({ type: item.dang, statements: item.dap_an }),
    short_answer: () => ({ type: item.dang, accepted: [item.dap_an] }),
  }[item.dang]();
  const isGood = item.dang === 'single_choice' ? parts.some(([key]) => key === item.dap_an)
    : item.dang === 'true_false_group' ? parts.every(([key]) => typeof item.dap_an?.[key] === 'boolean') : /^-?\d+(,\d+)?$/.test(item.dap_an);
  if (!isGood) fail('đáp án không khớp dạng câu');
  const kind = item.dang === 'single_choice' ? 'option' : 'statement';
  const body = { stem: text(item.de), parts: parts.map(([key, value]) => ({ kind, key, content: text(value) })) };
  return { code: item.ma, type: item.dang, difficulty: item.do_kho, topic: item.chuyen_de, topic_code: `${subject}-${slug(item.chuyen_de)}`, ...body, answer, solution: text(item.loi_giai),
    content_hash: sha256(JSON.stringify([item.dang, body, answer, item.loi_giai])), search_text: [item.de, ...parts.map(([, value]) => value)].join(' ').normalize('NFC') };
}

/** Đổi tệp nguồn sang dữ liệu gửi máy chủ. */
export function buildEntrySets(source) {
  const sets = source.map((set) => {
    if (set.cau.length !== 12) throw new Error(`${set.bo}: cần đúng 12 câu`);
    const questions = set.cau.map((item) => readQuestion(item, set.mon));
    return { code: `dau-vao-${set.mon}${set.dinh_huong ? `-${set.dinh_huong}` : ''}`, subject: set.mon, track: set.dinh_huong ?? '', title: TITLE, sha256: sha256(JSON.stringify([set.bo, questions])), questions };
  });
  const codes = sets.flatMap((set) => set.questions.map((question) => question.code));
  if (new Set(codes).size !== codes.length) throw new Error('Có mã câu bị trùng');
  return sets;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { file: { type: 'string' }, batch: { type: 'string', default: BATCH }, apply: { type: 'boolean', default: false } } });
  if (!values.file) throw new Error('Thiếu --file <tệp câu hỏi>');
  const sets = buildEntrySets(JSON.parse(readFileSync(values.file, 'utf8')));
  console.log(`${sets.length} bộ, ${sets.reduce((sum, set) => sum + set.questions.length, 0)} câu.`);
  const { client, ref } = connectFromEnv();
  console.log(`Project: ${ref}`);
  console.log(await client.rpc('import_entry_sets', { p_batch: values.batch, p_note: NOTE, p_sets: sets, p_apply: values.apply }));
  if (!values.apply) console.log('Chạy thử, chưa ghi gì. Thêm --apply để nhập thật.');
}
