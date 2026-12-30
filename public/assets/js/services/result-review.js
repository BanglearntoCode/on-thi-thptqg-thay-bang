/** Phần "Cần xem lại" và một việc nên làm tiếp sau khi nộp bài. Số liệu lấy từ result_review, không vẽ DOM ở đây. */
import { codePath } from './access-service.js';
import { correctText, formatNumber, tidyTitle } from './format.js';
import { examPath, modulePath, readingListPath, readingPracticePath, topicPath, topicPracticePath } from './navigation.js';
import { PART_NAMES } from './reading-service.js';

const lostOf = (list) => list.reduce((sum, item) => sum + Number(item.max_points) - Number(item.points), 0);

/** Mọi chuyên đề hoặc dạng của bài, mất nhiều điểm trước. Cả bài chưa phân loại thì gom theo phần của đề. */
export function partsOf(items) {
  const known = items.filter((item) => item.skill ?? item.topic);
  const groups = known.length > 0 ? Map.groupBy(known, (item) => item.skill ?? item.topic) : Map.groupBy(items, (item) => PART_NAMES[item.part] ?? item.part);
  return [...groups].map(([title, list]) => ({ title: tidyTitle(title), correct: list.filter((item) => item.correct).length, partial: list.filter((item) => !item.correct && Number(item.points) > 0).length, total: list.length, lost: lostOf(list) }))
    .toSorted((a, b) => b.lost - a.lost);
}

/** Tối đa ba phần mất nhiều điểm nhất. */
export const weakParts = (items) => partsOf(items).filter((part) => part.lost > 0.001).slice(0, 3);

export const partNote = (part) => `${correctText(part.correct, part.total, part.partial).toLowerCase()}${part.lost > 0.001 ? `, mất ${formatNumber(part.lost)} điểm` : ''}`;

function nextPath(next, subject) {
  const [engine, kind, code] = next.resource_id.split(':');
  if (kind === 'exam') return engine === 'reading' ? readingListPath(subject) : examPath(code);
  if (engine === 'reading') return next.is_skill ? readingPracticePath(subject) : topicPath(code);
  return next.module ? modulePath(next.module) : next.course ? topicPracticePath(next.course, code) : null;
}

/** Nút chính duy nhất: sửa câu sai, rồi đề hoặc chuyên đề kế tiếp, rồi nhập mã học, cuối cùng là lối về của trang. */
export function mainAction(review, subject, fallback) {
  if (review.fix > 0) return { kind: 'fix', text: `Sửa ${review.fix} câu sai` };
  if (review.next?.locked) return { kind: 'link', text: 'Nhập mã học', path: codePath };
  const path = review.next ? nextPath(review.next, subject) : null;
  return path ? { kind: 'link', text: review.next.kind === 'exam' ? 'Làm đề tiếp theo' : 'Học chuyên đề tiếp theo', note: tidyTitle(review.next.title), path } : { kind: 'link', ...fallback };
}
