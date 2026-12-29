/** Mục Thách đấu của quản trị: xem link học sinh đã tạo, link bị báo xấu đứng trước, khóa và mở khóa. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, badge, emptyState, field } from '../components/ui.js';
import { getChallenges, lockChallenge } from '../repositories/admin-repository.js';
import { CHALLENGE_STATES } from '../services/challenge-service.js';
import { formatDateTime } from '../services/format.js';
import { challengePath } from '../services/navigation.js';
import { getVisibleSubjects } from '../services/subject-service.js';

export const challengesTab = async (reload) => {
  const [items, subjects] = await Promise.all([getChallenges(), getVisibleSubjects()]);
  const names = new Map(subjects.map((subject) => [subject.code, subject.name]));
  const change = (item, isLocked) => async () => { await lockChallenge(item.code, isLocked); await reload(); };
  const row = (item) => el('li', { class: 'unit', 'data-code': item.code }, el('div', { class: 'unit__body' },
    el('p', {}, el('a', { href: siteUrl(challengePath({ code: item.code })) }, [names.get(item.subject), item.topic].filter(Boolean).join(': ')), ' ', badge(CHALLENGE_STATES[item.state], item.state === 'open' ? 'active' : item.state === 'locked' ? 'danger' : ''), ' ',
      item.reports > 0 ? badge(`${item.reports} lần báo xấu`, 'danger') : null),
    el('p', {}, `Người thách: ${item.nickname}. ${item.names.length > 0 ? `Trong bảng: ${item.names.join(', ')}.` : 'Bảng chưa có ai đặt biệt danh.'}`),
    el('p', { class: 'hint' }, `Tạo lúc ${formatDateTime(item.created_at)}, ${item.people} người đã làm`),
    el('div', { class: 'intro__actions' }, item.state === 'locked' ? actionButton('Mở khóa', change(item, false), { variant: 'button--small button--plain' })
      : actionButton('Khóa link', change(item, true), { variant: 'button--small button--plain', confirm: { title: 'Khóa link này?', body: 'Không ai làm bài từ link này được nữa. Bạn mở khóa lại được bất cứ lúc nào.', accept: 'Khóa link' } }))));
  const list = el('ul', { class: 'units' });
  const draw = (text) => {
    const wanted = text.trim().toLowerCase();
    const code = wanted.match(/[0-9a-f]{32}/)?.[0];
    const found = items.filter((item) => (code ? item.code === code : [item.nickname, ...item.names].some((name) => name.toLowerCase().includes(wanted))));
    list.replaceChildren(...(found.length === 0 ? [el('li', {}, 'Không có link nào khớp.')] : found.map(row)));
  };
  draw('');
  return [el('p', { class: 'hint' }, 'Link học sinh tạo trong 30 ngày qua, nhiều nhất 200 link. Sau 30 ngày link và bảng điểm tự xóa.'),
    ...(items.length === 0 ? [emptyState('Chưa có link thách đấu nào')] : [field('Tìm link', el('input', { type: 'search', placeholder: 'Dán địa chỉ link hoặc gõ biệt danh', oninput: (event) => draw(event.target.value) })), list])];
};
