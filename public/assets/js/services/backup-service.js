/** Khóa và tình trạng sao lưu lên Google Drive. Khóa mở sinh và nằm lại trên máy của thầy, máy chủ chỉ nhận khóa công khai và dấu băm của mã truy cập. */
import { changeBackupKey } from '../repositories/admin-repository.js';

export const KEY_FORMAT = 'on-thi-khoa-mo-1';
export const LATE_HOURS = 36;
const HOUR = 3_600_000;

const toBase64 = (buffer) => { let text = ''; for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte); return btoa(text); };
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
const toHex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
const digest = async (bytes) => toHex(await crypto.subtle.digest('SHA-256', bytes));
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };

/** Sinh cặp khóa mới. text là nội dung tệp khóa mở để tải về, chưa gửi gì lên máy chủ. */
export async function createKeyFile(now = new Date()) {
  const pair = await crypto.subtle.generateKey({ ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
  const mark = (await digest(spki)).slice(0, 16);
  const text = JSON.stringify({ format: KEY_FORMAT, note: 'Khóa mở bản sao lưu. Cất ở USB hoặc nơi khác Google Drive. Mất tệp này là không mở được bản sao. Không gửi cho ai.', mark, created_at: now.toISOString(),
    public_key: toBase64(spki), private_key: toBase64(await crypto.subtle.exportKey('pkcs8', pair.privateKey)) }, null, 2);
  return { mark, publicKey: toBase64(spki), text, name: `khoa-mo-sao-luu-${now.toISOString().slice(0, 10)}-${mark.slice(0, 6)}.json` };
}

/** Thầy chọn lại tệp vừa tải: phải đúng cặp khóa đó và mở được một đoạn thử thì mới kích hoạt. */
export async function checkKeyFile(text, { mark, publicKey }) {
  try {
    const saved = JSON.parse(text);
    if (saved.format !== KEY_FORMAT || saved.mark !== mark) return false;
    const probe = crypto.getRandomValues(new Uint8Array(16));
    const sealed = await crypto.subtle.encrypt({ name: RSA.name }, await crypto.subtle.importKey('spki', fromBase64(publicKey), RSA, false, ['encrypt']), probe);
    const opened = new Uint8Array(await crypto.subtle.decrypt({ name: RSA.name }, await crypto.subtle.importKey('pkcs8', fromBase64(saved.private_key), RSA, false, ['decrypt']), sealed));
    return opened.every((byte, index) => byte === probe[index]);
  } catch {
    return false;
  }
}

/** Sinh mã truy cập, gửi dấu băm lên máy chủ và trả mã về để hiện một lần. publicKey null: chỉ đổi mã, giữ khóa. */
export async function activateCode(publicKey = null) {
  const code = toBase64(crypto.getRandomValues(new Uint8Array(33))).replaceAll('+', '-').replaceAll('/', '_');
  await changeBackupKey(await digest(new TextEncoder().encode(code)), publicKey);
  return code;
}

/** late: đã thiết lập mà quá 36 giờ chưa có bản mới, tính cả từ lúc tạo khóa. */
export function describeBackup(state, now = Date.now()) {
  if (!state.key) return { kind: 'none', late: false };
  const from = new Date(state.last_done ?? state.key.created_at).getTime();
  const late = now - from > LATE_HOURS * HOUR;
  if (!state.last_done) return { kind: late ? 'late' : 'waiting', late };
  return { kind: late ? 'late' : 'ok', late };
}
