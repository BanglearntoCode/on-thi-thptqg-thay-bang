/** Nhắc học: giờ nhắc và địa chỉ nhận thông báo của trình duyệt này. */
import { rpc } from './supabase-client.js';

/** { key, is_on, minute, days, devices }. key trống khi máy chủ chưa sẵn sàng gửi. */
export const getPush = () => rpc('push_state');
export const savePush = ({ is_on: isOn, minute, days }) => rpc('set_push', { p_on: isOn, p_minute: minute, p_days: days });
export const registerDevice = ({ endpoint, keys }) => rpc('push_register', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth });
export const forgetDevice = (endpoint) => rpc('push_forget', { p_endpoint: endpoint });
