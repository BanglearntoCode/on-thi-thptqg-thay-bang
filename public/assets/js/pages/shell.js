/** Khung chung của các trang cần dữ liệu từ máy chủ: đăng nhập, đang tải, lỗi. */
import { SITE } from '../config/site.js';
import { el, siteUrl } from '../components/dom.js';
import { alertBox, emptyState, linkButton } from '../components/ui.js';
import { getSession } from '../repositories/auth-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { codePath } from '../services/access-service.js';
import { loginPath } from '../services/navigation.js';
import { mountLayout } from './layout.js';

export const params = new URLSearchParams(location.search);
export const main = document.getElementById('main');

export const setTitle = (title) => { document.title = `${title} | ${SITE.name}`; };
export const section = (...children) => el('section', { class: 'band band--compact' }, el('div', { class: 'wrap' }, ...children));
/** Ghi bộ lọc lên địa chỉ, để tải lại hoặc bấm Quay lại vẫn thấy đúng danh sách. */
export function setQuery(changes) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
  history.replaceState(history.state, '', url);
}

/** Nội dung tải từ máy chủ nên trình duyệt không tự cuộn về chỗ cũ được: nhớ vị trí khi rời trang, cuộn lại sau khi vẽ xong. */
const SCROLL_KEY = 'on-thi-cuon:';
function restoreScroll() {
  addEventListener('pagehide', () => sessionStorage.setItem(SCROLL_KEY + location.pathname + location.search, String(Math.round(scrollY))));
  if (performance.getEntriesByType('navigation')[0]?.type !== 'back_forward' || location.hash) return;
  const top = Number(sessionStorage.getItem(SCROLL_KEY + location.pathname + location.search));
  if (top > 0) setTimeout(() => scrollTo({ top, behavior: 'instant' }), 60);
}

/** Phiên hết hạn khi đang làm bài: câu chưa gửi vẫn nằm trên máy, đăng nhập lại là gửi tiếp. */
export const failureNotice = (error) => (error.status === 401
  ? el('div', { class: 'alert alert--error', role: 'alert' }, 'Phiên đăng nhập đã hết hạn. Câu trả lời của bạn vẫn được giữ trên máy này. ', el('a', { href: siteUrl(loginPath(currentPath())) }, 'Đăng nhập lại để làm tiếp'))
  : alertBox(error.message, 'error'));

export const currentPath = () => location.href.slice(siteUrl('').length);

const TITLES = { 0: 'Mất kết nối', 401: 'Bạn cần đăng nhập', 403: 'Nội dung này đang khóa', 404: 'Không tìm thấy trang này' };

export function showError(error) {
  const status = error.status ?? 500;
  if (error.status === undefined) console.error(error); // lỗi trong mã, không phải lỗi máy chủ trả về
  const title = TITLES[status] ?? 'Trang gặp lỗi';
  setTitle(title);
  main.replaceChildren(section(el('h1', {}, title), emptyState(error.status === undefined ? 'Bạn thử tải lại trang.' : error.message, null,
    status === 401 ? linkButton(loginPath(currentPath()), 'Đăng nhập')
      : [0, 500, 502, 503, 504].includes(status) ? el('button', { type: 'button', class: 'button', onclick: () => location.reload() }, 'Thử lại')
        : status === 403 ? el('div', { class: 'empty__actions' }, linkButton(codePath, 'Nhập mã học'), linkButton('index.html', 'Về trang chủ', 'button--plain')) : linkButton('index.html', 'Về trang chủ'))));
}

/** render trả về danh sách phần tử của trang. */
export async function runPage(render, { needsLogin = true } = {}) {
  mountLayout();
  main.replaceChildren(section(el('p', { class: 'loading', role: 'status' }, 'Đang tải…')));
  try {
    if (!isConfigured) {
      setTitle('Đang chuẩn bị');
      main.replaceChildren(section(el('h1', {}, 'Phần học đang được chuẩn bị'), emptyState('Website này chưa nối với máy chủ học liệu.', 'Bạn quay lại sau nhé.', linkButton('index.html', 'Về trang chủ'))));
      return;
    }
    if (needsLogin && !(await getSession())) {
      location.replace(siteUrl(loginPath(currentPath())));
      return;
    }
    main.replaceChildren(...(await render()));
    restoreScroll();
  } catch (error) {
    showError(error);
  }
}
