/** Khung chung của các trang cần dữ liệu từ máy chủ: đăng nhập, đang tải, lỗi. */
import { SITE } from '../config/site.js';
import { el, siteUrl } from '../components/dom.js';
import { mountAppShell } from '../components/app-shell.js';
import { alertBox, emptyState, linkButton } from '../components/ui.js';
import { getSession, signOut } from '../repositories/auth-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { codePath } from '../services/access-service.js';
import { startApp, stopReceiving } from '../services/app-service.js';
import { clearDrafts } from '../services/attempt-session.js';
import { loginPath } from '../services/navigation.js';
import { forgetPrograms, watchPrograms } from '../services/program-service.js';
import { sendSignupSource } from '../services/signup-source.js';
import { startStudyClock } from '../services/study-clock.js';
import { waitingTasks } from '../services/next-step.js';
import { mountLayout } from './layout.js';
import { showStreakNews } from './streak-news.js';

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

let appShell = null;
/** Hiện menu của khu khi đã biết vai trò. Trang không dùng khung ba khu thì không có tác dụng. */
export const openArea = (roles, options) => appShell?.open(roles ?? [], options);
/** Số bài được giao chưa làm, hiện trên mục Trang chủ của học sinh. */
export const countTasks = (tasks) => appShell?.setCount('hom-nay', waitingTasks(tasks).length, 'bài được giao chưa làm');
export const leave = async () => { clearDrafts(); forgetPrograms(); await stopReceiving().catch(() => {}); await signOut(); location.replace(siteUrl('index.html')); };

/** render trả về danh sách phần tử của trang. area: { area, current, isHome } khi trang thuộc khu Quản trị, Giáo viên hoặc Góc học tập. isStudy: trang học thật, có tính thời gian học. */
export async function runPage(render, { needsLogin = true, area = null, isStudy = false } = {}) {
  if (area) { appShell = mountAppShell({ ...area, onSignOut: leave }); startApp(); if (area.area === 'student') watchPrograms(appShell.showPrograms); }
  else mountLayout();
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
    if (needsLogin) sendSignupSource();
    if (isStudy && (needsLogin || await getSession())) startStudyClock({ onNews: showStreakNews });
    // Nội dung tải sau nên trình duyệt chưa cuộn tới mục trên địa chỉ được.
    if (area && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (error) {
    showError(error);
  }
}
