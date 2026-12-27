import { QUESTION_TYPE_LABELS } from '../config/site.js';
import { getExamTotals } from '../services/subject-service.js';
import { el } from './dom.js';

const PART_NAMES = ['Phần I', 'Phần II', 'Phần III', 'Phần IV'];
const number = new Intl.NumberFormat('vi-VN');

/** Cấu trúc đề của một môn: mỗi thanh rộng theo số điểm của phần đó. */
export function examFormat(subject) {
  const { minutes, parts } = subject.examFormat;
  const totals = getExamTotals(subject.examFormat);
  return el(
    'div',
    { class: 'exam-format', vars: { '--subject': subject.color } },
    el(
      'p',
      { class: 'exam-format__summary' },
      el('strong', {}, `${minutes} phút`),
      ` cho ${totals.questions} câu, thang điểm ${number.format(totals.points)}`,
    ),
    el(
      'ol',
      { class: 'exam-format__parts' },
      parts.map((item, index) =>
        el(
          'li',
          {},
          el(
            'div',
            { class: 'exam-format__label' },
            el('span', {}, el('b', {}, PART_NAMES[index]), ` ${QUESTION_TYPE_LABELS[item.type]}`),
            el('span', { class: 'exam-format__value' }, `${item.count} câu, ${number.format(item.points)} điểm`),
          ),
          el('div', { class: 'exam-format__bar', 'aria-hidden': 'true', vars: { '--share': `${(item.points / totals.points) * 100}%` } }),
        ),
      ),
    ),
  );
}
