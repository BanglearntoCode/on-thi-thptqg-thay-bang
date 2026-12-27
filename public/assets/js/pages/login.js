import { SITE } from '../config/site.js';
import { el, siteUrl } from '../components/dom.js';
import { alertBox, field } from '../components/ui.js';
import { getSession, signInWithGoogle, signInWithPassword } from '../repositories/auth-repository.js';
import { isLocalBackend } from '../repositories/supabase-client.js';
import { safeReturnPath } from '../services/navigation.js';
import { params, runPage, setTitle } from './shell.js';

// Google chặn đăng nhập trong trình duyệt nhúng của các ứng dụng này.
const isEmbedded = /Zalo|FBAN|FBAV|Messenger|Instagram|Line\//i.test(navigator.userAgent);

function localForm(done) {
  const email = el('input', { type: 'email', name: 'email', autocomplete: 'username', required: true });
  const password = el('input', { type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const message = el('div', {});
  return el('form', { class: 'form', onsubmit: async (event) => {
    event.preventDefault();
    try {
      await signInWithPassword(email.value, password.value);
      done();
    } catch {
      message.replaceChildren(alertBox('Sai email hoặc mật khẩu thử', 'error'));
    }
  } }, el('p', { class: 'hint' }, 'Máy chủ thử trên máy: đăng nhập bằng tài khoản thử.'), field('Email', email), field('Mật khẩu', password), message, el('button', { class: 'button', type: 'submit' }, 'Đăng nhập thử'));
}

await runPage(async () => {
  setTitle('Đăng nhập');
  const returnPath = safeReturnPath(params.get('ve'), siteUrl(''));
  const done = () => location.replace(siteUrl(returnPath));
  if (await getSession()) {
    done();
    return [];
  }
  const failure = params.get('error_description') ? alertBox('Đăng nhập chưa thành công, bạn thử lại nhé.', 'error') : null;
  return [el('section', { class: 'login' }, el('div', { class: 'login__card' },
    el('h1', {}, 'Đăng nhập'), el('p', {}, `Vào ${SITE.name} để học, làm bài và lưu kết quả của bạn.`), failure,
    isEmbedded ? alertBox('Google không cho đăng nhập trong Zalo hay Facebook. Bạn hãy bấm nút ba chấm, chọn mở bằng Chrome hoặc Safari rồi đăng nhập.') : null,
    isLocalBackend ? localForm(done) : el('button', { type: 'button', class: 'button button--wide', onclick: async (event) => {
      event.target.disabled = true;
      try {
        await signInWithGoogle(siteUrl(`dang-nhap.html?ve=${encodeURIComponent(returnPath)}`));
      } catch {
        event.target.disabled = false;
        event.target.after(alertBox('Chưa mở được trang đăng nhập Google, bạn thử lại nhé.', 'error'));
      }
    } }, 'Đăng nhập bằng Google'),
    el('p', { class: 'hint' }, 'Lần đầu đăng nhập, tài khoản được tạo tự động. Sau đó bạn nhập mã kích hoạt thầy đưa để mở khóa học.'),
    el('p', { class: 'hint' }, el('a', { href: siteUrl('quyen-rieng-tu.html') }, 'Website lưu thông tin gì của bạn?'))))];
}, { needsLogin: false });
