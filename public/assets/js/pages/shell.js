/** Khung chung của các trang cần dữ liệu từ máy chủ: đăng nhập, đang tải, lỗi. */
import { SITE } from '../config/site.js';
import { el, siteUrl } from '../components/dom.js';
import { emptyState, linkButton } from '../components/ui.js';
import { getSession } from '../repositories/auth-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { loginPath } from '../services/navigation.js';
import { mountLayout } from './layout.js';

export const params = new URLSearchParams(location.search);
export const main = document.getElementById('main');

export const setTitle = (title) => { document.title = `${title} | ${SITE.name}`; };
export const section = (...children) => el('section', { class: 'band band--compact' }, el('div', { class: 'wrap' }, ...children));
export const currentPath = () => location.href.slice(siteUrl('').length);

const TITLES = { 0: 'Mất kết nối', 401: 'Bạn cần đăng nhập', 403: 'Nội dung này đang khóa', 404: 'Không tìm thấy trang này' };

export function showError(error) {
  const status = error.status ?? 500;
  if (error.status === undefined) console.error(error); // lỗi trong mã, không phải lỗi máy chủ trả về
  const title = TITLES[status] ?? 'Trang gặp lỗi';
  setTitle(title);
  main.replaceChildren(section(el('h1', {}, title), emptyState(error.status === undefined ? 'Bạn thử tải lại trang.' : error.message, null,
    status === 401 ? linkButton(loginPath(currentPath()), 'Đăng nhập')
      : [0, 500, 502, 503, 504].includes(status) ? el('button', { type: 'button', class: 'button', onclick: () => location.reload() }, 'Tải lại') : linkButton('index.html', 'Về trang chủ'))));
}

/** render trả về danh sách phần tử của trang. */
export async function runPage(render, { needsLogin = true } = {}) {
  mountLayout();
  main.replaceChildren(section(el('p', { class: 'loading', role: 'status' }, 'Đang tải…')));
  try {
    if (!isConfigured) {
      setTitle('Đang chuẩn bị');
      main.replaceChildren(section(el('h1', {}, 'Phần học đang được chuẩn bị'), emptyState('Khóa học chưa mở trên website này.', 'Bạn quay lại sau nhé.', linkButton('index.html', 'Về trang chủ'))));
      return;
    }
    if (needsLogin && !(await getSession())) {
      location.replace(siteUrl(loginPath(currentPath())));
      return;
    }
    main.replaceChildren(...(await render()));
  } catch (error) {
    showError(error);
  }
}
