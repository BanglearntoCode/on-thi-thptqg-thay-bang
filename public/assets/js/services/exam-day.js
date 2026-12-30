/** Ngày thi tốt nghiệp: lưu một nơi trong database, quản trị sửa ở mục Tin tuyển sinh. Bản đọc lần trước giữ trên máy để hiện ngay, rồi hỏi lại máy chủ. */
import { getExamDay } from '../repositories/learning-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';

const KEY = 'on-thi-ngay-thi';
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };

/** Gọi draw ngay với bản đã lưu (nếu có), gọi lại khi máy chủ trả về ngày khác. Không đọc được thì draw(null). */
export async function examDay(draw = () => {}) {
  const old = saved();
  if (old) draw(old);
  const day = isConfigured ? await getExamDay().catch(() => null) : null;
  if (day) { try { localStorage.setItem(KEY, JSON.stringify(day)); } catch { /* máy chặn bộ nhớ: lần sau hỏi lại */ } }
  if (!old || (day && JSON.stringify(day) !== JSON.stringify(old))) draw(day);
  return day ?? old;
}
