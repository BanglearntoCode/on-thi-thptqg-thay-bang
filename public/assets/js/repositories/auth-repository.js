import { ApiError, getClient, isConfigured, SESSION_KEY } from './supabase-client.js';
import { forgetMedia } from './media-repository.js';

const unwrap = ({ data, error }) => {
  if (error) throw new ApiError(error.message, error.status ?? 0);
  return data;
};

/** Đoán nhanh từ dữ liệu trên máy, chỉ để vẽ menu. Quyền thật do máy chủ quyết định. */
export const looksSignedIn = () => isConfigured && localStorage.getItem(SESSION_KEY) !== null;

export async function getSession() {
  return unwrap(await (await getClient()).auth.getSession()).session;
}

export async function signInWithGoogle(redirectTo) {
  forgetMedia();
  unwrap(await (await getClient()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo } }));
}

/** Chỉ dùng với Supabase chạy trên máy để kiểm thử. */
export async function signInWithPassword(email, password) {
  unwrap(await (await getClient()).auth.signInWithPassword({ email, password }));
}

export async function signOut() {
  forgetMedia();
  await (await getClient()).auth.signOut({ scope: 'local' });
  localStorage.removeItem(SESSION_KEY);
}

/** Xác thực hai lớp cho quản trị. Trả về 'ok', 'verify' (đã cài ứng dụng) hoặc 'enroll' (chưa cài). */
export async function getTwoFactorState() {
  const { auth } = await getClient();
  const level = unwrap(await auth.mfa.getAuthenticatorAssuranceLevel());
  if (level.currentLevel === 'aal2') return 'ok';
  return level.nextLevel === 'aal2' ? 'verify' : 'enroll';
}

export async function enrollTwoFactor() {
  const { auth } = await getClient();
  // Lần cài dở trước đó không còn mã QR để quét, nên bỏ đi rồi tạo lại.
  for (const factor of unwrap(await auth.mfa.listFactors()).all) if (factor.status !== 'verified') await auth.mfa.unenroll({ factorId: factor.id });
  const { id, totp } = unwrap(await auth.mfa.enroll({ factorType: 'totp', friendlyName: `Quản trị ${Date.now()}` }));
  return { factorId: id, qrCode: totp.qr_code, secret: totp.secret };
}

export async function verifyTwoFactor(code, factorId) {
  const { auth } = await getClient();
  const id = factorId ?? unwrap(await auth.mfa.listFactors()).totp[0].id;
  unwrap(await auth.mfa.challengeAndVerify({ factorId: id, code }));
}
