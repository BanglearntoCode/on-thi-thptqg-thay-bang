/** Kết nối Supabase. Chỉ các tệp trong repositories/ được dùng tệp này. */
import { SUPABASE } from '../config/runtime.js';

/** Khóa lưu phiên đăng nhập, cố định để header biết đã đăng nhập mà không phải tải thư viện. */
export const SESSION_KEY = 'on-thi-phien';
export const isConfigured = SUPABASE.url !== '';
export const isLocalBackend = isConfigured && ['127.0.0.1', 'localhost'].includes(new URL(SUPABASE.url).hostname);

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status; // 0: không kết nối được
    this.code = code; // mã lỗi của máy chủ, nếu có
  }
}

let client;
export function getClient() {
  client ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../../vendor/supabase-2.121.0.js', import.meta.url).href;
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

/** Lỗi của các hàm thpt_* là mã cố định, không phải câu thông báo. */
const CODED_ERRORS = {
  CHUA_DANG_NHAP: ['Bạn cần đăng nhập', 401],
  TAI_KHOAN_BI_KHOA: ['Tài khoản đang bị khóa', 403],
  KHONG_CO_QUYEN: ['Tài khoản chưa được mở nội dung này', 403],
  KHONG_TIM_THAY_BAI_LAM: ['Không tìm thấy bài làm này', 404],
  KHONG_TIM_THAY_DE: ['Không tìm thấy đề này', 404],
  KHONG_TIM_THAY_CAU_HOI: ['Không tìm thấy câu hỏi này', 404],
  KHONG_CO_CAU_HOI: ['Dạng này chưa có câu hỏi', 404],
  SAI_CAU_HOI: ['Câu này không thuộc bài đang làm', 400],
  SAI_DINH_DANG: ['Chỉ nhập số, ví dụ -4,41', 400],
  DA_NOP_BAI: ['Bài đã nộp', 409],
  HET_GIO: ['Đã hết giờ làm bài', 409],
};

export function toApiError(error, status) {
  const code = /^PT(\d{3})$/.exec(error.code ?? '')?.[1];
  if (code) return new ApiError(error.message, Number(code));
  if (Object.hasOwn(CODED_ERRORS, error.message)) return new ApiError(...CODED_ERRORS[error.message], error.message);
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
