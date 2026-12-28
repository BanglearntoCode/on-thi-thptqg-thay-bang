/** Vẽ thống kê của một môn từ kết quả study_stats. Dùng ở góc học tập và trang luyện tập. */
import { QUESTION_TYPE_LABELS } from '../config/site.js';
import { topicStateText } from '../services/access-service.js';
import { formatDateTime, formatNumber, tidyTitle } from '../services/format.js';
import { adviceReason, advicePath, attemptCounts, averageText, formatDay, isEnough, percent } from '../services/stats-service.js';
import { el } from './dom.js';
import { badge, linkButton, progress } from './ui.js';

const tile = (label, value, note) => el('div', { class: 'stat' }, el('dt', {}, label), el('dd', {}, value), note ? el('dd', { class: 'stat__note' }, note) : null);
const bar = (label, part, total, text) => el('li', {}, el('span', {}, label),
  el('span', { class: 'stat-bars__bar', 'aria-hidden': 'true', vars: { '--done': `${total > 0 ? (part / total) * 100 : 0}%` } }), el('b', {}, text));
const block = (title, hint, ...content) => el('section', { class: 'stat-block' }, el('h3', {}, title), hint ? el('p', { class: 'hint' }, hint) : null, ...content);

export function statTiles({ attempts, answers }) {
  const { first, again } = answers;
  return el('dl', { class: 'stats' },
    tile('Điểm trung bình đề luyện', averageText(attempts.exam), attemptCounts(attempts.exam)),
    tile('Điểm trung bình luyện chuyên đề', averageText(attempts.topic), attemptCounts(attempts.topic)),
    tile('Câu khác nhau đã trả lời', formatNumber(answers.unique), `${answers.answered} lần trả lời, bỏ trống ${answers.blank} lần`),
    tile('Đúng ngay lần đầu', percent(first.correct, first.answered), first.answered > 0 ? `${first.correct}/${first.answered} câu${again.answered > 0 ? `; làm lại đúng ${again.correct}/${again.answered} lần` : ''}` : null),
    tile('Đúng ở lần gần nhất', percent(answers.latest_correct, answers.unique), answers.unique > 0 ? `${answers.latest_correct}/${answers.unique} câu` : null),
    tile('Tỉ lệ điểm đạt', percent(answers.points, answers.max_points), answers.answered > 0 ? 'Câu đúng sai được tính điểm từng phần' : null));
}

const topicBlock = ({ topics, required }) => {
  const done = topics.filter((topic) => topic.state === 'done').length;
  return block('Tiến độ chuyên đề', required ? 'Chuyên đề bắt buộc trong lộ trình. Hoàn thành là đã nộp và có điểm.' : 'Các chuyên đề đang mở. Hoàn thành là đã nộp và có điểm.',
    topics.length === 0 ? el('p', {}, 'Môn này chưa có chuyên đề nào được mở.') : [progress(done, topics.length, 'chuyên đề'),
      el('details', {}, el('summary', {}, 'Xem từng chuyên đề'), el('ul', { class: 'row-list' }, topics.map((topic) => el('li', { class: 'row' },
        el('div', { class: 'row__body' }, el('h4', {}, tidyTitle(topic.title)), topic.last_at ? el('p', {}, `Lần nộp gần nhất ${formatDateTime(topic.last_at)}`) : null),
        topic.state === 'done' ? badge('Hoàn thành', 'active') : badge(topicStateText(topic))))))]);
};

const adviceBlock = ({ advice, skills }, subject) => block('Nên ôn thêm', null, advice.length > 0
  ? el('ul', { class: 'row-list' }, advice.map((item) => {
    const { path, text } = advicePath(item, subject);
    return el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('h4', {}, tidyTitle(item.title)), el('p', {}, adviceReason(item))), path ? linkButton(path, text, 'button--small button--plain') : badge(text));
  }))
  : el('p', {}, skills.some((skill) => isEnough(skill.answered)) ? 'Chưa có dạng nào dưới 70% số điểm.' : 'Chưa đủ dữ liệu. Mỗi dạng cần ít nhất 10 lần trả lời.'));

const rateText = (item) => (isEnough(item.answered) ? `${percent(item.points, item.max_points)} điểm, đúng ${item.correct}/${item.answered}` : `Chưa đủ dữ liệu (${item.answered} lần)`);

export function statsView(stats, subject) {
  return el('div', { class: 'study-stats' }, statTiles(stats), stats.advice ? adviceBlock(stats, subject) : null, topicBlock(stats),
    stats.formats.length > 0 ? block('Theo hình thức câu hỏi', null, el('ul', { class: 'stat-bars' }, stats.formats.map((item) => bar(QUESTION_TYPE_LABELS[item.format], item.points, isEnough(item.answered) ? item.max_points : 0, rateText(item))))) : null,
    stats.skills.length > 0 ? block('Theo dạng bài', 'Dạng đạt ít điểm nhất ở trên cùng.', el('ul', { class: 'stat-bars' }, stats.skills.map((item) => bar(tidyTitle(item.title), item.points, isEnough(item.answered) ? item.max_points : 0, rateText(item))))) : null,
    stats.trend.length > 0 ? block('Theo thời gian', 'Điểm trung bình mỗi ngày, quy về thang 10. Tối đa 20 mục gần nhất.', el('ul', { class: 'stat-bars' }, stats.trend.map((item) =>
      bar(`${formatDay(item.day)}, ${item.kind === 'exam' ? 'đề luyện' : 'chuyên đề'}`, item.average, 10, `${formatNumber(item.average)}/10 (${item.graded} lượt)`)))) : null);
}
