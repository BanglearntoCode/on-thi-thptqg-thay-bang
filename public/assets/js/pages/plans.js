/** Trang gói học, xem được khi chưa đăng nhập. Không thu tiền trên website: đăng ký là nhắn cho thầy. */
import { communityBox } from '../components/community.js';
import { contactBox } from '../components/contact.js';
import { el } from '../components/dom.js';
import { linkButton } from '../components/ui.js';
import { visiblePlans } from '../config/plans.js';
import { codePath } from '../services/access-service.js';
import { entryPath } from '../services/navigation.js';
import { runPage, section, setTitle } from './shell.js';

const card = (plan) => el('article', { class: 'panel plan' }, el('h2', {}, plan.name), el('p', { class: 'plan__price' }, plan.price), el('p', { class: 'hint' }, plan.duration), el('ul', { class: 'rules' }, plan.items.map((item) => el('li', {}, item))),
  plan.code === 'free' ? linkButton(entryPath(), 'Kiểm tra đầu vào') : null);

await runPage(async () => {
  setTitle('Gói học');
  return [section(el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Gói học'), el('p', { class: 'lead' }, 'Học thử miễn phí trước, thấy hợp rồi đăng ký.'))),
    el('div', { class: 'plans' }, visiblePlans().map(card),
      el('section', { class: 'panel plan', id: 'dang-ky' }, el('h2', {}, 'Học đầy đủ'), el('p', {}, 'Mọi chuyên đề, lý thuyết và đề luyện của môn bạn chọn. Thầy gửi mã học, bạn nhập mã là vào học được.'),
        contactBox('Liên hệ để đăng ký'), linkButton(codePath, 'Đã có mã, nhập mã học', 'button--plain'))),
    communityBox())];
}, { needsLogin: false });
