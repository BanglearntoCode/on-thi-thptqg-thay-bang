/**
 * Lớp đọc thông báo của SePay: kiểm tra chữ ký và đổi sang dạng chung { id, isIn, accounts, amount, codes, hasPrefix, paidAt, reference }.
 * Đổi sang dịch vụ khác thì viết một tệp giống tệp này rồi sửa dòng import ở handler.js; phần đơn hàng không phải sửa.
 * Tài liệu: https://developer.sepay.vn/en/sepay-webhooks/xac-thuc
 */
const encoder = new TextEncoder();
/** Lệch giờ tối đa, giây. */
export const MAX_DRIFT = 300;
export const PREFIX = 'TBKH';
const CODE = /TBKH([A-HJ-NP-Z2-9]{10})/g;

const hmac = async (secret, bytes) => {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes));
};

/** So sánh trong thời gian không đổi: luôn đi hết 32 byte. */
function same(a, b) {
  let diff = a.length ^ b.length;
  for (let index = 0; index < 32; index += 1) diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return diff === 0;
}

/** Ký trên đúng từng byte gốc: "{timestamp}.{thân}". Trả về mode của khóa khớp, hoặc null. secrets: { live, test }. */
export async function verify(headers, body, secrets, now) {
  const stamp = headers.get('x-sepay-timestamp') ?? '';
  const sent = /^sha256=([0-9a-f]{64})$/i.exec(headers.get('x-sepay-signature') ?? '')?.[1];
  if (!sent || !/^\d{1,12}$/.test(stamp) || Math.abs(now / 1000 - Number(stamp)) > MAX_DRIFT) return null;
  const signature = Uint8Array.from(sent.match(/../g), (pair) => Number.parseInt(pair, 16));
  const head = encoder.encode(`${stamp}.`);
  const message = new Uint8Array(head.length + body.length);
  message.set(head); message.set(body, head.length);
  let matched = null;
  for (const mode of ['live', 'test']) if (secrets[mode] && same(await hmac(secrets[mode], message), signature)) matched ??= mode;
  return matched;
}

/** Tìm mã đơn cả khi SePay không tách được (code là null) hoặc ngân hàng chèn dấu cách vào giữa mã. */
export function findCodes(...texts) {
  const found = new Set();
  const lines = texts.filter((text) => typeof text === 'string').map((text) => text.toUpperCase());
  for (const text of [...lines, ...lines.map((line) => line.replace(/[^A-Z0-9]/g, ''))]) for (const [code] of text.matchAll(CODE)) found.add(code);
  const hasPrefix = lines.some((line) => line.replace(/[^A-Z0-9]/g, '').includes(PREFIX));
  return { codes: [...found].slice(0, 5), hasPrefix };
}

/** Giờ của SePay là giờ Việt Nam, không ghi múi giờ. Không đọc được thì để trống, máy chủ lấy giờ nhận. */
function vietnamTime(text) {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(text ?? '');
  const time = match && new Date(`${match[1]}T${match[2]}+07:00`);
  return time && !Number.isNaN(time.getTime()) ? time.toISOString() : null;
}

/** Trả về null khi dữ liệu không đúng dạng. Không lấy số dư, tên hay nội dung chuyển khoản. */
export function read(data) {
  if (data === null || typeof data !== 'object' || !Number.isSafeInteger(data.id) || data.id < 0 || !['in', 'out'].includes(data.transferType) || !Number.isSafeInteger(data.transferAmount)) return null;
  const clean = (value) => String(value ?? '').replace(/[\s.-]/g, '').toUpperCase();
  return { id: data.id, isIn: data.transferType === 'in', amount: data.transferAmount, ...findCodes(data.code, data.content),
    accounts: [clean(data.accountNumber), clean(data.subAccount)].filter(Boolean), paidAt: vietnamTime(data.transactionDate), reference: String(data.referenceCode ?? '').slice(0, 60) };
}
