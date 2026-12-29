/** Khung trang quản trị: bắt buộc xác thực hai lớp trước khi hiện nội dung. */
import { el, siteUrl } from '../components/dom.js';
import { alertBox, field } from '../components/ui.js';
import { enrollTwoFactor, getTwoFactorState, verifyTwoFactor } from '../repositories/auth-repository.js';
import { getMyLearning } from '../repositories/learning-repository.js';
import { ApiError } from '../repositories/supabase-client.js';
import { openArea, runPage, section, setTitle } from './shell.js';

async function twoFactorForm(state) {
  const factor = state === 'enroll' ? await enrollTwoFactor() : null;
  const code = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]{6}', maxlength: 6, required: true });
  const message = el('div', {});
  return section(el('h1', {}, 'Xác thực hai lớp'), el('form', { class: 'form panel', onsubmit: async (event) => {
    event.preventDefault();
    try {
      await verifyTwoFactor(code.value, factor?.factorId);
      location.reload();
    } catch {
      message.replaceChildren(alertBox('Mã không đúng hoặc đã hết hạn, bạn nhập mã mới nhé.', 'error'));
    }
  } },
  factor ? [el('p', {}, 'Mở ứng dụng Google Authenticator trên điện thoại, chọn thêm tài khoản rồi quét mã này.'), el('img', { class: 'qr', src: factor.qrCode, alt: 'Mã QR để thêm vào ứng dụng xác thực', width: 200, height: 200 }),
    el('p', { class: 'hint' }, 'Không quét được thì nhập khóa: ', el('code', {}, factor.secret))]
    : el('p', {}, 'Nhập mã 6 số đang hiện trong ứng dụng xác thực của bạn.'),
  field('Mã 6 số', code), message, el('button', { class: 'button', type: 'submit' }, 'Xác nhận')));
}

/** Trang con của khu quản trị thuộc mục nào trên menu. Có nơi đăng website bỏ đuôi .html nên chỉ so tên. */
const PARENTS = { 'cau-hoi': 'cau-hoi', bai: 'hoc-lieu', 'de-thi': 'quan-ly', 'dap-an': 'quan-ly' };
const parent = PARENTS[location.pathname.split('/').at(-1).replace('.html', '')] ?? null;

export const runAdminPage = (render) => runPage(async () => {
  const { roles } = await getMyLearning();
  if (!roles?.includes('admin')) throw new ApiError('Trang này dành cho quản trị.', 403);
  const state = await getTwoFactorState();
  openArea(roles, { withMenu: state === 'ok' });
  if (state !== 'ok') {
    setTitle('Xác thực hai lớp');
    return [await twoFactorForm(state)];
  }
  return render();
}, { area: { area: 'admin', current: parent, isHome: parent === null } });

export const adminHead = (title, ...actions) => el('div', { class: 'page-head' }, el('h1', {}, title), el('div', { class: 'page-head__actions' }, ...actions));
export const adminUrl = (hash = '') => siteUrl(`admin/${hash}`);
