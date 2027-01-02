/** Trang cá nhân: mã học, khối và môn thi, mục tiêu, kết quả đầu vào, báo lỗi đã gửi, đăng xuất. */
import { SITE } from '../config/site.js';
import { communityBox } from '../components/community.js';
import { contactBox } from '../components/contact.js';
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, field, linkButton } from '../components/ui.js';
import { EXAM_RULES } from '../config/exam-rules.js';
import { redeemCode, saveStudyGoals } from '../repositories/learning-repository.js';
import { entryPath } from '../services/navigation.js';
import { orderList } from './order-list.js';
import { pushPanel } from './push-panel.js';
import { reportsPanel } from './report-panel.js';
import { leave } from './shell.js';

export function codeForm() {
  const input = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'XXXX-XXXX-XXXX', required: true, 'aria-label': 'Mã học' });
  const message = el('div', {});
  return el('form', { class: 'inline-form', onsubmit: async (event) => {
    event.preventDefault();
    try {
      const name = await redeemCode(input.value);
      message.replaceChildren(alertBox(`Bạn đã vào lớp ${name}.`, 'success'));
      setTimeout(() => location.reload(), 1200);
    } catch (error) {
      message.replaceChildren(alertBox(error.message, 'error'));
    }
  } }, input, el('button', { class: 'button', type: 'submit' }, 'Dùng mã'), message);
}

export const codePanel = (id) => el('section', { class: 'panel', id }, el('h2', {}, 'Nhập mã học'), el('p', {}, 'Nhập mã thầy đưa để vào lớp và mở khóa học.'), codeForm(), contactBox(`Chưa có mã? Hỏi ${SITE.teacher} để nhận mã học`));

const choicePanel = ({ choice, bySubject, changeChoice, notice }) => {
  const label = (code) => { const subject = bySubject.get(code); const track = subject?.tracks?.find((item) => item.code === choice.tracks?.[code]); return [subject?.name ?? code, track?.name].filter(Boolean).join(', '); };
  return el('section', { class: 'panel', id: 'mon-thi' }, el('h2', {}, 'Khối và môn thi'), notice,
    choice ? el('dl', { class: 'facts-list' }, el('dt', {}, 'Khối'), el('dd', {}, choice.block ?? 'Chưa chọn'), el('dt', {}, 'Môn thi'), el('dd', {}, [EXAM_RULES.first, ...choice.subjects].map(label).join('; ')), Object.values(EXAM_RULES.offline).length > 0 ? el('dt', {}, 'Môn bắt buộc khác') : null, Object.values(EXAM_RULES.offline).length > 0 ? el('dd', {}, Object.values(EXAM_RULES.offline).join(', ')) : null)
      : el('p', {}, 'Chọn môn thi để website chỉ hiện những môn bạn cần.'),
    actionButton(choice ? 'Đổi khối và môn' : 'Chọn khối và môn', changeChoice, { variant: choice ? 'button--plain' : '' }),
    choice ? el('p', { class: 'hint' }, 'Đổi môn không làm mất bài đã làm và không đổi quyền học.') : null);
};

function goalPanel({ choice, bySubject, onGoals }) {
  if (!choice) return null;
  const goals = choice.goals ?? {};
  const inputs = [EXAM_RULES.first, ...choice.subjects].map((code) => [code, el('input', { type: 'number', min: 1, max: 10, step: 0.25, inputmode: 'decimal', value: goals[code] ?? '' })]);
  const minutes = el('input', { type: 'number', min: 10, max: 300, step: 5, inputmode: 'numeric', value: choice.minutes_per_day ?? '' });
  const message = el('div', { 'aria-live': 'polite' });
  return el('form', { class: 'panel', id: 'muc-tieu', novalidate: true, onsubmit: async (event) => {
    event.preventDefault();
    const next = Object.fromEntries(inputs.filter(([, input]) => input.value !== '').map(([code, input]) => [code, Number(input.value)]));
    const time = minutes.value === '' ? null : Number(minutes.value);
    try {
      await saveStudyGoals(next, time);
      onGoals({ goals: next, minutes_per_day: time });
      message.replaceChildren(alertBox('Đã lưu mục tiêu.', 'success'));
    } catch (error) {
      message.replaceChildren(alertBox(error.message, 'error'));
    }
  } }, el('h2', {}, 'Mục tiêu'), el('p', {}, 'Điểm mục tiêu hiện cạnh điểm thật ở mục Môn học.'),
  el('div', { class: 'goal-fields' }, inputs.map(([code, input]) => field(`Điểm ${bySubject.get(code)?.name ?? code}`, input)), field('Số phút học mỗi ngày', minutes)),
  message, el('button', { type: 'submit', class: 'button' }, 'Lưu mục tiêu'));
}

/** Kết quả đầu vào, hoặc lối vào bài kiểm tra khi chưa làm. */
const entryPanel = (entry, bySubject) => (entry ? el('section', { class: 'panel', id: 'dau-vao' }, el('h2', {}, 'Kiểm tra đầu vào'),
  el('p', {}, entry.results.size > 0 ? [...entry.results.values()].map((item) => `${bySubject.get(item.subject)?.name} ${item.correct}/${item.count}`).join(', ') : 'Ba bài 12 câu, cho biết nên bắt đầu từ môn nào.'),
  linkButton(entryPath(), entry.results.size > 0 ? 'Xem kết quả' : 'Làm bài', 'button--plain')) : null);

export function studentProfile({ data, entry, reports, bySubject, changeChoice, onGoals, notice }) {
  const choice = entry?.choice ?? null;
  return [el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Trang cá nhân'), el('p', { class: 'lead' }, [data.name, data.classes.length > 0 ? `Lớp: ${data.classes.join(', ')}` : 'Bạn chưa vào lớp nào'].filter(Boolean).join('. ')))),
    el('div', { class: 'study-stack' }, ...[
      choicePanel({ choice, bySubject, changeChoice, notice }), goalPanel({ choice, bySubject, onGoals }), pushPanel(), codePanel('ma-hoc'), orderList(), entryPanel(entry, bySubject), reportsPanel(reports), communityBox(),
      el('section', { class: 'panel account-panel', id: 'tai-khoan' }, el('h2', {}, 'Tài khoản'), el('a', { class: 'more-link', href: siteUrl('quyen-rieng-tu.html') }, 'Quyền riêng tư'), actionButton('Đăng xuất', leave, { variant: 'button--plain' }))].filter(Boolean))];
}
