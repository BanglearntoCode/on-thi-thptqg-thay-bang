/** Khối ngay dưới điểm, dùng chung cho hai trang kết quả: nhận xét và một việc nên làm tiếp. Tải lỗi thì trang kết quả vẫn dùng được. */
import { el, siteUrl } from '../components/dom.js';
import { challengeLink } from '../components/challenge-link.js';
import { allParts, partList, remarkBlock } from '../components/remark.js';
import { actionButton, linkButton } from '../components/ui.js';
import { getMission, getResultReview, startResultPractice } from '../repositories/learning-repository.js';
import { attemptUrl } from '../services/access-service.js';
import { fixedText } from '../services/mission-service.js';
import { fromReview, getRemark } from '../services/remark-service.js';
import { getVisibleSubjects } from '../services/subject-service.js';
import { mainAction, partNote, partsOf, weakParts } from '../services/result-review.js';
import { installCard } from './install-card.js';

const listed = (parts) => parts.map((part) => ({ title: part.title, note: partNote(part) }));

/** Sau nhiệm vụ: số câu sửa được và môn của ngày mai. */
async function missionLines({ mission }) {
  if (!mission) return [];
  const [today, subjects] = await Promise.all([getMission(), getVisibleSubjects()]).catch(() => [{}, []]);
  const tomorrow = subjects.find((item) => item.code === today.tomorrow);
  return [fixedText(mission), tomorrow ? `Nhiệm vụ ngày mai là môn ${tomorrow.name}.` : null].filter(Boolean).map((text) => el('p', {}, text));
}

/** subject: { code, name }. fallback: { text, path } khi không còn gì để gợi ý. others: các nút phụ. student: đang xem bài của học sinh khác, nên không có nút luyện. */
export async function resultReview({ attempt, subject, fallback, others = [], student = false }) {
  let review = { open: false, items: [], fix: 0, next: null };
  try { review = await getResultReview(attempt); } catch (error) { if (error.status === undefined) console.error(error); }
  const remark = await getRemark(fromReview({ attempt, subjectName: subject.name, review }), { subject: subject.code, remember: !student });
  const weak = weakParts(review.items);
  // Không tải được nhận xét thì vẫn hiện ba phần cần xem lại.
  const summary = remark ? remarkBlock(remark) : weak.length > 0 ? [el('h2', {}, 'Cần xem lại'), partList(listed(weak))] : null;
  const parts = remark ? allParts(listed(partsOf(review.items))) : null;
  if (student) return summary ? el('section', { class: 'panel next-up' }, summary, parts) : null;
  const action = mainAction(review, subject.code, fallback);
  const mission = await missionLines(review);
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một bộ
  return el('section', { class: 'panel next-up', 'aria-label': 'Việc nên làm tiếp' }, summary, mission,
    action.note ? el('p', {}, `${review.mission ? 'Muốn học thêm' : 'Tiếp theo'}: ${action.note}`) : null,
    el('div', { class: 'intro__actions' },
      action.kind === 'fix' ? actionButton(action.text, async () => location.assign(siteUrl(attemptUrl(await startResultPractice(attempt, clientId))))) : linkButton(action.path, action.text),
      [...others, challengeLink(subject.code)].filter((node) => node && node.getAttribute('href') !== siteUrl(action.path ?? ''))),
    action.kind === 'fix' ? el('p', { class: 'hint' }, 'Luyện câu sai không trừ lượt.') : null, parts, review.mission ? installCard() : null);
}
