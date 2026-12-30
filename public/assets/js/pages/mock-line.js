/** Một dòng "Buổi thi tới" ở trang chủ. Không có buổi nào, hoặc lỗi tải, thì ẩn. */
import { el, siteUrl } from '../components/dom.js';
import { getNextMock } from '../repositories/mock-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { mockPath } from '../services/navigation.js';
import { showTime, showWhenShort } from '../services/mock-service.js';

/** Lần trước có buổi thi thì giữ chỗ sẵn, để lưới môn không bị đẩy xuống lúc đang bấm. */
const KEY = 'on-thi-buoi-thi';
const remembered = () => { try { return Number(localStorage.getItem(KEY)) > Date.now(); } catch { return false; } };
const remember = (until) => { try { if (until) localStorage.setItem(KEY, until); else localStorage.removeItem(KEY); } catch { /* bộ nhớ bị tắt */ } };

const LINES = {
  waiting: (mock) => ['Buổi thi tới', showWhenShort(mock.opens_at), 'Xem'],
  open: (mock) => ['Đang thi', mock.mine?.submitted_at ? `kết quả sau ${showTime(mock.closes_at)}` : mock.mine ? `tới ${showTime(mock.closes_at)}` : `vào phòng trước ${showTime(mock.entry_until)}`, mock.mine && !mock.mine.submitted_at ? 'Vào lại' : mock.mine ? 'Xem' : 'Vào thi'],
  grading: () => ['Buổi thi', 'đang chấm bài', 'Xem'],
  closed: (mock) => ['Kết quả thi thử', showWhenShort(mock.opens_at), 'Xem hạng'],
};

/** names: Map mã môn, tên môn. */
export function mockLine(names) {
  const host = el('section', { class: 'news-line mock-line is-loading', 'aria-label': 'Buổi thi thử chung', hidden: !remembered() });
  if (!isConfigured) { host.hidden = true; return host; }
  getNextMock().then((mock) => {
    const line = mock && LINES[mock.state]?.(mock);
    host.hidden = !line;
    remember(line ? Date.parse(mock.closes_at) : null);
    if (!line) return;
    host.classList.remove('is-loading');
    host.replaceChildren(el('b', {}, line[0]), el('span', { class: 'mock-line__text' }, `${names.get(mock.subject) ?? ''}, ${line[1]}`), el('a', { href: siteUrl(mockPath(mock.id)) }, line[2]));
  }).catch(() => { host.hidden = true; });
  return host;
}
