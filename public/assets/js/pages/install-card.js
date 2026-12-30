/** Mời thêm web vào màn hình chính. Chỉ dùng ở trang kết quả sau khi xong một nhiệm vụ. */
import { SITE } from '../config/site.js';
import { el, icon } from '../components/dom.js';
import { actionButton } from '../components/ui.js';
import { install, installWay, onInstallChange, snoozeInstall } from '../services/app-service.js';

/** iPhone, iPad không có nút cài: hai bước có hình. */
export const appleSteps = () => el('ol', { class: 'install-steps' },
  el('li', {}, el('span', { class: 'install-steps__icon' }, icon('share')), el('span', {}, 'Bấm nút ', el('b', {}, 'Chia sẻ'), ' của trình duyệt')),
  el('li', {}, el('span', { class: 'install-steps__icon' }, icon('add-box')), el('span', {}, 'Chọn ', el('b', {}, 'Thêm vào màn hình chính'), ', rồi mở web từ biểu tượng mới')));

export function installCard() {
  const host = el('section', { class: 'panel install-card', 'aria-label': 'Thêm web vào màn hình chính', hidden: true });
  const draw = () => {
    const way = installWay();
    host.hidden = way === null;
    if (way === null) return;
    host.replaceChildren(el('h2', {}, 'Mở web nhanh hơn'), el('p', {}, `Thêm ${SITE.shortName} vào màn hình chính để mở như một ứng dụng.`), way === 'steps' ? appleSteps() : '',
      el('div', { class: 'intro__actions' }, way === 'button' ? actionButton('Thêm vào màn hình chính', async () => { await install(); draw(); }) : '', el('button', { type: 'button', class: 'button button--plain', onclick: () => { snoozeInstall(); draw(); } }, 'Để sau')));
  };
  onInstallChange(draw); // nút của Android có thể tới sau khi trang đã vẽ xong
  draw();
  return host;
}
