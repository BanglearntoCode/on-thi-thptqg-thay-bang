/** Kết nối Supabase. Chỉ các tệp trong repositories/ được dùng tệp này. */
import { SUPABASE } from '../config/runtime.js';

/** Khóa lưu phiên đăng nhập, cố định để header biết đã đăng nhập mà không phải tải thư viện. */
export const SESSION_KEY = 'on-thi-phien';
export const isConfigured = SUPABASE.url !== '';
export const isLocalBackend = isConfigured && ['127.0.0.1', 'localhost'].includes(new URL(SUPABASE.url).hostname);

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status; // 0: không kết nối được
  }
}

let client;
export function getClient() {
  client ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../../vendor/supabase.js', import.meta.url).href;
    script.onload = () => resolve(globalThis.supabase.createClient(SUPABASE.url, SUPABASE.publishableKey, {
      auth: { flowType: 'pkce', storageKey: SESSION_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    }));
    script.onerror = () => {
      client = undefined;
      reject(new ApiError('Không tải được trang, bạn kiểm tra lại mạng', 0));
    };
    document.head.append(script);
  });
  return client;
}

export function toApiError(error, status) {
  const code = /^PT(\d{3})$/.exec(error.code ?? '')?.[1];
  if (code) return new ApiError(error.message, Number(code));
  // Lỗi của quy tắc trong database (trigger, ràng buộc) có thông báo tiếng Việt, đọc được.
  if (['23514', '23001', 'P0001'].includes(error.code) && !/constraint/.test(error.message)) return new ApiError(error.message, 409);
  if (!status) return new ApiError('Không kết nối được máy chủ, bạn kiểm tra lại mạng', 0);
  if (status === 401) return new ApiError('Phiên đăng nhập đã hết hạn', 401);
  return new ApiError('Máy chủ gặp lỗi, bạn thử lại sau', status);
}

/** Gọi hàm trên máy chủ. Lỗi luôn là ApiError có thông báo hiển thị được. */
export async function rpc(name, args = {}) {
  const { data, error, status } = await (await getClient()).rpc(name, args);
  if (error) throw toApiError(error, status);
  return data;
}
