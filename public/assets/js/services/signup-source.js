/** Nguồn của tài khoản mới: chỉ nhớ loại "từ thách đấu" trên máy, gửi một lần khi đăng nhập. Không nhớ link nào, ai mời. */
import { saveSignupSource } from '../repositories/learning-repository.js';

const KEY = 'on-thi-nguon';
const LIFE = 7 * 86_400_000;

export function rememberChallenge(storage = localStorage) {
  try { storage.setItem(KEY, String(Date.now())); } catch { /* bộ nhớ bị tắt */ }
}

export async function sendSignupSource(storage = localStorage) {
  let at = null;
  try { at = Number(storage.getItem(KEY)); if (at) storage.removeItem(KEY); } catch { /* bộ nhớ bị tắt */ }
  if (at && Date.now() - at < LIFE) await saveSignupSource('challenge').catch(() => {}); // chỉ là số đếm, lỗi thì bỏ qua
}
