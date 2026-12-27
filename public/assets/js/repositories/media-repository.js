import { getClient, toApiError } from './supabase-client.js';

const LIFETIME_SECONDS = { 'question-media': 1800, 'thpt-media': 7200 };
const BATCH = 100;
const REFRESH_BEFORE_MS = 120_000;
const cache = new Map(); // đường dẫn trong kho -> { url, expiresAt }

/** Đường dẫn ảnh có chữ ký, hết hạn sau 30 phút hoặc 2 giờ tùy kho. Máy chủ chỉ ký ảnh mà người này được xem. */
export async function signMedia(paths, { bucket = 'question-media', force = false } = {}) {
  const missing = [...new Set(paths)].filter((path) => force || !((cache.get(path)?.expiresAt ?? 0) - REFRESH_BEFORE_MS > Date.now()));
  const lifetime = LIFETIME_SECONDS[bucket];
  for (let start = 0; start < missing.length; start += BATCH) {
    const { data, error } = await (await getClient()).storage.from(bucket).createSignedUrls(missing.slice(start, start + BATCH), lifetime);
    if (error) throw toApiError(error, Number(error.statusCode ?? error.status ?? 0));
    for (const item of data) if (item.signedUrl) cache.set(item.path, { url: item.signedUrl, expiresAt: Date.now() + lifetime * 1000 });
  }
  return new Map(paths.map((path) => [path, cache.get(path)?.url ?? null]));
}
