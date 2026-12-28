/** Dữ liệu thử cho kiểm thử giao diện với Supabase chạy trên máy. Không bao giờ chạy với Supabase trên mạng. */
import { createHash, createHmac, randomUUID } from 'node:crypto';

export const LOCAL = ['127.0.0.1', 'localhost'].includes(new URL(process.env.SUPABASE_URL || 'https://khong-co').hostname) && Boolean(process.env.SUPABASE_SECRET_KEY);
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret } = process.env;

export async function service(path, { method = 'POST', body, headers = {} } = {}) {
  if (!LOCAL) throw new Error('Chỉ chạy với Supabase trên máy');
  const isJson = body !== undefined && !(body instanceof Uint8Array);
  const response = await fetch(`${url}${path}`, { method, body: isJson ? JSON.stringify(body) : body, headers: { apikey: secret, Authorization: `Bearer ${secret}`, ...(isJson ? { 'Content-Type': 'application/json' } : {}), ...headers } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
const rpc = (name, body) => service(`/rest/v1/rpc/${name}`, { body });

/** Tài khoản mới cho mỗi lần chạy, nên không phụ thuộc dữ liệu lần trước. */
export async function createUser(name, role) {
  const email = `${randomUUID()}@thu.local`;
  const password = randomUUID();
  const { id } = await service('/auth/v1/admin/users', { body: { email, password, email_confirm: true, user_metadata: { full_name: name } } });
  if (role) await service('/rest/v1/user_roles', { body: { user_id: id, role } });
  return { id, name, email, password };
}

/** Mã 6 số của ứng dụng xác thực (RFC 6238). */
export function totp(base32, time = Date.now()) {
  const bits = [...base32.replace(/=+$/, '')].map((letter) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  return String((hash.readUInt32BE(hash.at(-1) & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export const TYPES = ['single_choice', 'single_choice', 'true_false_group', 'short_answer'];
export const KEYS = ['B', 'C', { a: true, b: false, c: true, d: false }, '-4,41'];
const PARTS = { single_choice: [['option', 'A', 'B', 'C', 'D']], true_false_group: [['statement', 'a', 'b', 'c', 'd']], short_answer: [] };

/** Một khóa nhỏ với mã riêng theo lần chạy. image: ảnh WebP giả thay cho ảnh cắt từ PDF. */
export async function importFixture(image) {
  const run = `THU${Date.now().toString(36).toUpperCase()}`;
  const course = run.toLowerCase();
  const code = (index) => `${run}-${index + 1}`;
  const file = `${run}/anh.webp`;
  await service(`/storage/v1/object/question-media/${file}`, { body: image, headers: { 'Content-Type': 'image/webp' } });
  const sections = ['single_choice', 'true_false_group', 'short_answer'].map((type, order) => ({
    title: `Phần ${order + 1}`, type, items: TYPES.flatMap((item, index) => (item === type ? [[code(index), index + 1, true]] : [])),
    scoring: type === 'true_false_group' ? { points_per_question: 1, true_false_scale: [0.1, 0.25, 0.5, 1] } : { points_per_question: 0.5 },
  }));
  const exam = (name, title, position, seconds) => ({ code: `${run}-${name}`, module: `${run}-CD`, title, position, kind: seconds ? 'exam' : 'practice', duration_seconds: seconds, sections });
  const digest = (text) => createHash('sha256').update(text).digest('hex');
  for (const [kind, rows] of [
    ['source', [{ code: run, subject: 'toan', title: 'Nguồn thử', author: 'Kiểm thử', file_name: `${run}.pdf`, sha256: digest(run), page_count: 3 }]],
    ['course', [{ code: course, subject: 'toan', title: `Khóa thử ${run}`, kind: 'topic', position: 9 }]],
    ['module', [{ code: `${run}-CD`, course, title: 'Chuyên đề thử', position: 1, is_topic: true }]],
    ['media', [{ code: `${run}.01`, sha256: digest(image), file_name: 'anh.webp', storage_path: file, mime_type: 'image/webp', width: 1110, height: 300, alt: 'Ảnh thử', source: run, page: 1, verified: true }]],
    ['lesson', [{ code: `${run}-LT`, module: `${run}-CD`, title: 'Lý thuyết thử', position: 1, source: run, content: [{ kind: 'media', media_id: `${run}.01` }, { kind: 'text', text: 'Công thức $x^2+1$ trong dòng.' }], page_start: 1, page_end: 1 }]],
    ['question', TYPES.map((type, index) => ({ code: code(index), source: run, module: `${run}-CD`, type, status: 'normalized', stem: [{ kind: 'text', text: `Câu thử ${index + 1} ${run}: chọn đáp án đúng.` }, { kind: 'media', media_id: `${run}.01` }],
      parts: (PARTS[type][0]?.slice(1) ?? []).map((key) => ({ kind: PARTS[type][0][0], key, content: null })), search_text: `Câu thử ${index + 1}`, label: String(index + 1), unit: 'x', ordinal: index + 1, regions: [[1, 0, 0, 9, 9]], page_start: 1, page_end: 1 }))],
    ['issue', [{ code: `${code(0)}-x`, question: code(0), issue: 'page_break', detail: 'Câu nằm trên hai trang, cần xem ảnh ghép' }]],
    ['exam', [exam('BAI', 'Bài luyện thử', 1, null), exam('DE', 'Đề thử có giờ', 2, 1800)]],
  ]) await rpc('import_content', { p_kind: kind, p_rows: rows, p_apply: true });
  return { run, course, code, file, lesson: `${run}-LT`, module: `${run}-CD`, practice: `${run}-BAI`, exam: `${run}-DE` };
}
