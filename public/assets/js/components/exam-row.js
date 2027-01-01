import { accessStatus } from '../services/access-service.js';
import { formatMinutes, formatScore } from '../services/format.js';
import { attemptPath, examPath } from '../services/navigation.js';
import { el, siteUrl } from './dom.js';
import { examTag } from './exam-tag.js';
import { badge, lockedBadge } from './ui.js';

/** Một dòng trong danh sách đề hoặc bài luyện. withTag: gắn nhãn Miễn phí hoặc Trong khóa, chỉ dùng ở danh sách đề. */
export function examRow(exam, { withTag = false } = {}) {
  const status = accessStatus(exam.access);
  return el('li', { class: 'row' },
    el('div', { class: 'row__body' },
      el('h3', {}, el('a', { href: siteUrl(exam.open_attempt ? attemptPath(exam.open_attempt) : examPath(exam.code)) }, exam.title)),
      el('p', {}, `${exam.questions} câu, ${formatMinutes(exam.duration_seconds).toLowerCase()}${exam.attempts > 0 ? `, đã làm ${exam.attempts} lượt` : ''}`)),
    withTag && !exam.admin_only ? examTag(exam.code) : null,
    exam.attempts > 0 ? badge(`Cao nhất ${formatScore(exam.best_score, exam.max_score)}`, 'active') : null,
    exam.admin_only ? badge('Chỉ quản trị viên') : status.locked ? lockedBadge(status.text) : badge(status.text, status.kind));
}
