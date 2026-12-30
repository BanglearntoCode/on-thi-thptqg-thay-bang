/** Một dòng tin ở trang chủ và Góc học tập: tin ghim, không có thì tin mới nhất. Không có tin hay lỗi tải thì tự ẩn, phần còn lại của trang không bị ảnh hưởng. */
import { el, siteUrl } from '../components/dom.js';
import { listNews } from '../repositories/learning-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { newsPath } from '../services/navigation.js';

export function newsLine() {
  const host = el('section', { class: 'news-line is-loading', 'aria-label': 'Tin tuyển sinh' });
  const hide = () => { host.hidden = true; };
  if (!isConfigured) hide();
  // Máy chủ đã xếp tin ghim lên đầu, rồi tới tin mới nhất.
  else listNews().then(({ items: [item] }) => {
    if (!item) { hide(); return; }
    host.classList.remove('is-loading');
    host.replaceChildren(el('b', {}, 'Tin mới'), el('a', { class: 'news-line__title', href: siteUrl(newsPath(item.id)) }, item.title), el('a', { class: 'news-line__all', href: siteUrl(newsPath()) }, 'Xem tất cả tin'));
  }).catch(hide);
  return host;
}
