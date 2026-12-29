/** Cuối kết quả của đề miễn phí: phần nên học tiếp và cách nhận mã học. Bài khác, hoặc học sinh đã có mã, thì không hiện gì. */
import { contactBox } from '../components/contact.js';
import { el } from '../components/dom.js';
import { linkButton } from '../components/ui.js';
import { getStudyStats } from '../repositories/learning-repository.js';
import { codePath } from '../services/access-service.js';
import { formatNumber, tidyTitle } from '../services/format.js';
import { getStudyHome } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';

/** Trả về khung trống ngay, tự điền sau khi tải xong, nên không làm chậm trang kết quả. */
export function freeNext(subject, examCode) {
  const host = el('div', {});
  const load = async () => {
    if (!examCode || (await getOffers()).get(subject)?.free?.code !== examCode) return;
    const [home, stats] = await Promise.all([getStudyHome(subject), getStudyStats({ subject })]);
    if (home.some((entry) => entry.granted > 0)) return;
    const lost = (skill) => Number(skill.max_points) - Number(skill.points);
    const weak = stats.skills.filter((skill) => lost(skill) > 0).toSorted((a, b) => lost(b) - lost(a)).slice(0, 3);
    host.append(el('section', { class: 'panel free-next' }, el('h2', {}, 'Nên học tiếp phần nào'),
      weak.length === 0 ? el('p', {}, 'Bạn chưa mất điểm ở dạng nào.')
        : [el('p', { class: 'hint' }, 'Các dạng mất nhiều điểm nhất trong bài bạn đã làm. Một đề chưa đủ để kết luận năng lực.'),
          el('ul', { class: 'free-next__list' }, weak.map((skill) => el('li', {}, el('b', {}, tidyTitle(skill.title)), `: được ${formatNumber(skill.points)}/${formatNumber(skill.max_points)} điểm`)))],
      el('p', {}, 'Mã học mở toàn bộ chuyên đề, lý thuyết và các đề khác của môn.'), contactBox(), linkButton(codePath, 'Đã có mã, nhập mã học', 'button--small button--plain')));
  };
  load().catch(() => {}); // chỉ là gợi ý thêm, lỗi thì kết quả vẫn xem được
  return host;
}
