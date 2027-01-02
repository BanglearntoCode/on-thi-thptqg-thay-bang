/** Lời báo khi một đề hoặc chuyên đề chưa làm được, kèm việc cần làm tiếp. Lý do do máy chủ trả về. */
import { SITE } from '../config/site.js';
import { codePath, historyPath, missingTopicPath, topicStateText } from '../services/access-service.js';
import { communityBox } from './community.js';
import { contactBox, plansLink } from './contact.js';
import { el, siteUrl } from './dom.js';
import { linkButton } from './ui.js';

const box = (title, ...children) => el('div', { class: 'alert alert--warning access-note' }, el('p', {}, el('b', {}, title)), ...children);

export const missingTopics = (topics) => box(`Bạn cần hoàn thành ${topics.length} chuyên đề nữa để mở đề luyện`,
  el('p', {}, 'Hoàn thành một chuyên đề là nộp ít nhất một bài có câu trả lời và đã chấm. Không cần đạt mức điểm nào.'),
  el('ul', { class: 'missing-topics' }, topics.map((topic) => {
    const path = missingTopicPath(topic);
    return el('li', {}, path ? el('a', { href: siteUrl(path) }, topic.title) : topic.title, `: ${topicStateText(topic)}`);
  })));

/** Trả về null khi học sinh làm được ngay. history: trang lịch sử riêng của mục này, nếu có. subject: môn hoặc kỳ thi, để dẫn tới đúng gói. */
export function accessNote(access, { history = historyPath, subject } = {}) {
  switch (access.access_reason) {
    case 'ok': return null;
    case 'locked': return missingTopics(access.missing_topics);
    case 'no_attempts_left': return box(`Bạn đã dùng hết ${access.limit} lượt`, el('p', {}, 'Bạn vẫn xem lại được các bài đã làm.'), linkButton(history, 'Xem lịch sử', 'button--small button--plain'));
    case 'no_access': return box('Tài khoản của bạn chưa được mở mục này', el('p', {}, 'Bạn nhập mã học thầy đưa.'), linkButton(codePath, 'Nhập mã học', 'button--small'), contactBox(`Chưa có mã, bạn hỏi ${SITE.teacher} để nhận mã học`), plansLink(subject), communityBox());
    case 'paused': return box('Thầy đang sửa nội dung bài này', el('p', {}, 'Bạn quay lại sau, hoặc chọn bài khác.'));
    default: return box('Mục này đang được chuẩn bị', el('p', {}, 'Bạn chọn bài khác nhé.'));
  }
}
