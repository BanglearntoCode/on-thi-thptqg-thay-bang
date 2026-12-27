/** Gắn địa chỉ Supabase vào website: runtime.js và Content-Security-Policy của mọi trang HTML. */

/** Kiểm tra trước khi đưa vào mã công khai. Trả về null khi chưa cấu hình. */
export function readBackend(env) {
  const { SUPABASE_URL: url = '', SUPABASE_PUBLISHABLE_KEY: publishableKey = '', SUPABASE_PROJECT_REF: ref = '' } = env;
  if (!url && !publishableKey) return null;
  if (!url || !publishableKey) throw new Error('Cần cả SUPABASE_URL và SUPABASE_PUBLISHABLE_KEY');
  const { origin, hostname } = new URL(url);
  const isLocal = ['127.0.0.1', 'localhost'].includes(hostname);
  if (!isLocal && hostname !== `${ref}.supabase.co`) throw new Error('SUPABASE_URL không khớp SUPABASE_PROJECT_REF');
  if (!isLocal && !publishableKey.startsWith('sb_publishable_')) throw new Error('SUPABASE_PUBLISHABLE_KEY phải là khóa publishable, không dùng khóa khác trên website');
  if (!/^[\w.-]+$/.test(publishableKey)) throw new Error('SUPABASE_PUBLISHABLE_KEY có ký tự lạ');
  return { url: origin, publishableKey };
}

const allow = (html, directive, origin) => html.replace(new RegExp(`${directive} ([^;"]*)`), (match, sources) =>
  [directive, ...sources.split(' ').filter((source) => !/^https?:/.test(source)), origin].filter(Boolean).join(' '));

/** file là đường dẫn tương đối trong public/. Tệp không liên quan được trả về nguyên vẹn. */
export function applyBackend(file, text, backend) {
  if (file.endsWith('.html')) return allow(allow(text, 'connect-src', backend?.url), 'img-src', backend?.url);
  if (file === 'assets/js/config/runtime.js') {
    return text.replace(/url: '[^']*'/, `url: '${backend?.url ?? ''}'`).replace(/publishableKey: '[^']*'/, `publishableKey: '${backend?.publishableKey ?? ''}'`);
  }
  return text;
}
