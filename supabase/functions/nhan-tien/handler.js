/**
 * Nhận thông báo tiền vào từ SePay. Chỉ gọi một hàm database: private.payment_receive.
 * Nhật ký chỉ ghi mã giao dịch và kết quả; không ghi nội dung chuyển khoản, chữ ký, khóa hay số tài khoản.
 *
 * Tách khỏi index.ts để kiểm thử được bằng Node. query(sql, tham số) trả về mảng dòng.
 */
import { read, verify } from './sepay.js';

const MAX_BYTES = 16_384;
const reply = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const no = (status) => reply(status, { success: false });

async function readBody(request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES || !request.body) return null;
  const pieces = []; let size = 0;
  for await (const piece of request.body) {
    size += piece.length;
    if (size > MAX_BYTES) return null;
    pieces.push(piece);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const piece of pieces) { body.set(piece, at); at += piece.length; }
  return body;
}

/** secrets: { live, test }. Thiếu cả hai thì từ chối tất cả. */
export function createHandler({ query, secrets, now = Date.now, log = console.log }) {
  // Khóa quá ngắn, hoặc khóa thử trùng khóa thật, thì coi như chưa cấu hình.
  const good = (value) => (typeof value === 'string' && value.length >= 16 ? value : null);
  const live = good(secrets.live);
  const keys = { live, test: good(secrets.test) === live ? null : good(secrets.test) };
  return async function handle(request) {
    if (request.method !== 'POST') return no(405);
    if (!keys.live && !keys.test) return no(503);
    const body = await readBody(request);
    if (!body) return no(413);
    const mode = await verify(request.headers, body, keys, now());
    if (!mode) return no(401);
    let data;
    try {
      data = read(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)));
    } catch {
      data = null;
    }
    if (!data) { log('nhan-tien', mode, 'sai dạng dữ liệu'); return no(400); }
    try {
      const [row] = await query('select private.payment_receive($1, $2, $3, $4::text::jsonb, $5, $6::text::jsonb, $7, $8, $9) as value', [mode, data.id, data.isIn, JSON.stringify(data.accounts), data.amount, JSON.stringify(data.codes), data.hasPrefix, data.paidAt, data.reference]);
      log('nhan-tien', mode, data.id, row.value);
      return reply(200, { success: true });
    } catch (error) {
      // Trả lỗi để SePay gửi lại. Chỉ ghi mã lỗi: thông báo của database có thể kèm dữ liệu.
      log('nhan-tien', mode, data.id, 'lỗi', error?.code ?? 'không rõ');
      return no(500);
    }
  };
}
