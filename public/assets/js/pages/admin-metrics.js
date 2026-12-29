/** Mục Số liệu và Kho công khai của quản trị, cùng danh sách câu cần soát trước. */
import { el, siteUrl } from '../components/dom.js';
import { alertBox, badge, emptyState } from '../components/ui.js';
import { getAttention, getMetrics, getSuspects } from '../repositories/admin-repository.js';
import { formatNumber } from '../services/format.js';
import { ENOUGH_PEOPLE, metricRows, suspectReasons } from '../services/metrics-service.js';
import { adminReadingPath, reviewPath } from '../services/navigation.js';
import { getVisibleSubjects } from '../services/subject-service.js';
import { publicPoolPanel } from './admin-free.js';

const questionPath = ({ engine, exam, code }) => siteUrl(engine === 'reading' ? adminReadingPath(exam, code) : reviewPath(code));

export const metricsTab = async () => {
  const rows = metricRows(await getMetrics());
  return [el('p', { class: 'hint' }, `Không tính quản trị viên, giáo viên và bài làm thử của họ. Dưới ${ENOUGH_PEOPLE} người thì chỉ hiện số đếm. Mốc là mục tiêu do thầy đặt, không phải số liệu ngành.`),
    el('ul', { class: 'units' }, rows.map((row) => el('li', { class: 'unit metric' }, el('div', { class: 'unit__body' }, el('h2', {}, row.label), el('p', {}, row.detail)),
      el('div', { class: 'metric__value' }, row.value === null ? badge('Chưa đủ dữ liệu') : el('b', {}, row.value), row.goal ? el('small', {}, `Mốc ${row.goal}`) : null))))];
};

export const publicPoolTab = async () => {
  const [{ withdrawn }, subjects] = await Promise.all([getAttention(), getVisibleSubjects()]);
  const names = new Map(subjects.map((subject) => [subject.code, subject.name]));
  return [el('p', { class: 'hint' }, 'Người chưa có mã học làm được các câu này: bài đầu vào, nhiệm vụ miễn phí và thách đấu.'),
    withdrawn.length > 0 ? el('section', { class: 'panel' }, el('h2', {}, `Câu công khai bị thu hồi (${withdrawn.length})`), el('p', {}, 'Câu ở bài đầu vào thì cả bài của môn đang tạm đóng cho tới khi đổi câu khác.'),
      el('ul', { class: 'free-set' }, withdrawn.map((item) => el('li', {}, el('a', { href: questionPath(item) }, item.code), ` ${names.get(item.subject) ?? ''}: ${item.problems.join('; ')}.`)))) : null,
    el('div', { class: 'stack' }, subjects.map((subject) => publicPoolPanel(subject)))].filter(Boolean);
};

/** Mở ra mới tính, vì phải đọc mọi bài đã nộp. */
export function suspectsPanel() {
  const body = el('div', {});
  const load = async () => {
    body.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
    try {
      const items = await getSuspects();
      body.replaceChildren(...(items.length === 0 ? [emptyState('Chưa có câu nào cần soát', 'Chỉ xét câu có từ 20 học sinh trả lời.')] : [
        el('p', { class: 'hint' }, 'Gợi ý để bạn xem lại câu và đáp án. Hệ thống không tự đổi đáp án, không tự đóng đề.'),
        el('ul', { class: 'units' }, items.map((item) => el('li', { class: 'unit' }, el('div', { class: 'unit__body' }, el('p', {}, el('a', { href: questionPath(item) }, item.code), ` ${suspectReasons(item).join('; ')}.`), el('p', { class: 'hint' }, `${formatNumber(item.answers)} học sinh trả lời lần đầu`)))))]));
    } catch (error) {
      body.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  return el('details', { class: 'panel fold-box', ontoggle: (event) => { if (event.target.open && body.children.length === 0) load(); } }, el('summary', {}, 'Câu cần soát trước'), body);
}
