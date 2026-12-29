/** Cuối kết quả của đề miễn phí: cách nhận mã học. Bài khác, hoặc học sinh đã có mã, thì không hiện gì. */
import { contactBox, plansLink } from '../components/contact.js';
import { el } from '../components/dom.js';
import { linkButton } from '../components/ui.js';
import { codePath } from '../services/access-service.js';
import { getStudyHome } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';

/** Trả về khung trống ngay, tự điền sau khi tải xong, nên không làm chậm trang kết quả. */
export function freeNext(subject, examCode) {
  const host = el('div', {});
  const load = async () => {
    if (!examCode || (await getOffers()).get(subject)?.free?.code !== examCode) return;
    if ((await getStudyHome(subject)).some((entry) => entry.granted > 0)) return;
    host.append(el('section', { class: 'panel free-next' }, el('h2', {}, 'Học tiếp môn này'),
      el('p', {}, 'Mã học mở toàn bộ chuyên đề, lý thuyết và các đề khác của môn.'), contactBox(), plansLink(), linkButton(codePath, 'Đã có mã, nhập mã học', 'button--small button--plain')));
  };
  load().catch(() => {}); // chỉ là gợi ý thêm, lỗi thì kết quả vẫn xem được
  return host;
}
