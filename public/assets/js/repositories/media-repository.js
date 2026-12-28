import { getClient, toApiError } from './supabase-client.js';

const LIFETIME_SECONDS = { 'question-media': 1800, 'thpt-media': 7200 };
const BATCH = 100;
const REFRESH_BEFORE_MS = 120_000;
const STORE_KEY = 'on-thi-anh-da-ky';

/**
 * Đường dẫn đã ký giữ trong tab tới khi hết hạn, để trang kết quả hay lần tải lại dùng đúng đường dẫn cũ.
 * Ký lại thì đường dẫn khác, trình duyệt phải tải cả ảnh lần nữa. Đóng tab hay đăng xuất là mất.
 */
function readStore() {
  try {
    return Object.entries(JSON.parse(sessionStorage.getItem(STORE_KEY)) ?? {}).filter(([, { expiresAt }]) => expiresAt > Date.now());
  } catch {
    return [];
  }
}
const cache = new Map(readStore()); // đường dẫn trong kho -> { url, expiresAt }

function writeStore() {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries([...cache].filter(([, { expiresAt }]) => expiresAt > Date.now()))));
  } catch { /* bộ nhớ đầy hoặc bị tắt: chỉ mất phần tiết kiệm */ }
}

/** Gọi khi đăng xuất, để người đăng nhập sau trên cùng tab không dùng lại đường dẫn. */
export function forgetMedia() {
  cache.clear();
  try { sessionStorage.removeItem(STORE_KEY); } catch { /* bộ nhớ bị tắt */ }
}

/** Đường dẫn ảnh có chữ ký, hết hạn sau 30 phút hoặc 2 giờ tùy kho. Máy chủ chỉ ký ảnh mà người này được xem. */
export async function signMedia(paths, { bucket = 'question-media', force = false } = {}) {
  const missing = [...new Set(paths)].filter((path) => force || !((cache.get(path)?.expiresAt ?? 0) - REFRESH_BEFORE_MS > Date.now()));
  const lifetime = LIFETIME_SECONDS[bucket];
  for (let start = 0; start < missing.length; start += BATCH) {
    const { data, error } = await (await getClient()).storage.from(bucket).createSignedUrls(missing.slice(start, start + BATCH), lifetime);
    if (error) throw toApiError(error, Number(error.statusCode ?? error.status ?? 0));
    for (const item of data) if (item.signedUrl) cache.set(item.path, { url: item.signedUrl, expiresAt: Date.now() + lifetime * 1000 });
  }
  if (missing.length > 0) writeStore();
  return new Map(paths.map((path) => [path, cache.get(path)?.url ?? null]));
}
