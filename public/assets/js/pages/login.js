import { SITE } from '../config/site.js';
import { el, siteUrl } from '../components/dom.js';
import { contactBox } from '../components/contact.js';
import { embeddedNotice } from '../components/embedded-notice.js';
import { alertBox, field, linkButton } from '../components/ui.js';
import { getSession, signInWithGoogle, signInWithPassword } from '../repositories/auth-repository.js';
import { isLocalBackend } from '../repositories/supabase-client.js';
import { embeddedBrowser } from '../services/browser.js';
import { safeReturnPath } from '../services/navigation.js';
import { params, runPage, setTitle } from './shell.js';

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
  const embedded = embeddedBrowser();
  const failure = params.get('error_description') ? alertBox('Đăng nhập chưa thành công, bạn thử lại nhé.', 'error') : null;
  return [el('section', { class: 'login' }, el('div', { class: 'login__card' },
    el('h1', {}, 'Đăng nhập'), el('p', {}, `Vào ${SITE.name} để học, làm bài và lưu kết quả của bạn.`), failure,
    embedded ? embeddedNotice(embedded, location.href) : null,
    isLocalBackend ? localForm(done) : el('button', { type: 'button', class: `button button--wide ${embedded ? 'button--plain' : ''}`.trim(), onclick: async (event) => {
      event.target.disabled = true;
      try {
        await signInWithGoogle(siteUrl(`dang-nhap.html?ve=${encodeURIComponent(returnPath)}`));
      } catch {
        event.target.disabled = false;
        event.target.after(alertBox('Chưa mở được trang đăng nhập Google, bạn thử lại nhé.', 'error'));
      }
    } }, 'Đăng nhập bằng Google'),
    el('p', { class: 'hint' }, 'Lần đầu đăng nhập, tài khoản được tạo tự động. Chưa có mã học bạn vẫn làm được đề miễn phí của từng môn. Mã học mở cả khóa.'),
    contactBox(), linkButton('lam-thu.html', 'Làm thử, không cần đăng nhập', 'button--plain button--wide'),
    el('p', { class: 'hint' }, el('a', { href: siteUrl('quyen-rieng-tu.html') }, 'Website lưu thông tin gì của bạn?'))))];
}, { needsLogin: false });
