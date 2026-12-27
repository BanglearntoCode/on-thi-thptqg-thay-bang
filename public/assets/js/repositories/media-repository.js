import { getClient, toApiError } from './supabase-client.js';

const LIFETIME_SECONDS = 1800;
const REFRESH_BEFORE_MS = 120_000;
const cache = new Map(); // path -> { url, expiresAt }

/** Đường dẫn ảnh có chữ ký, hết hạn sau 30 phút. Máy chủ chỉ ký ảnh mà người này được xem. */
export async function signMedia(paths, { force = false } = {}) {
  const missing = [...new Set(paths)].filter((path) => force || !((cache.get(path)?.expiresAt ?? 0) - REFRESH_BEFORE_MS > Date.now()));
  if (missing.length > 0) {
    const { data, error } = await (await getClient()).storage.from('question-media').createSignedUrls(missing, LIFETIME_SECONDS);
    if (error) throw toApiError(error, Number(error.statusCode ?? error.status ?? 0));
    for (const item of data) if (item.signedUrl) cache.set(item.path, { url: item.signedUrl, expiresAt: Date.now() + LIFETIME_SECONDS * 1000 });
  }
  return new Map(paths.map((path) => [path, cache.get(path)?.url ?? null]));
}
