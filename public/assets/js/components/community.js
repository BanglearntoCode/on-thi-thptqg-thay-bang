/** Lời mời vào nhóm Zalo cộng đồng. Chưa có liên kết trong config/site.js thì trả về null. Không gửi thông tin học sinh sang Zalo. */
import { SITE } from '../config/site.js';
import { el, siteUrl } from './dom.js';

export const isGroupLink = (href) => /^https:\/\/zalo\.me\/\S+$/.test(href ?? '');

export function communityBox(group = SITE.group) {
  if (!isGroupLink(group.href)) return null;
  const code = () => el('img', { class: 'community__qr', src: siteUrl('assets/img/nhom-zalo.svg'), width: 160, height: 160, alt: 'Mã QR vào nhóm Zalo' });
  return el('section', { class: 'panel community' }, el('div', { class: 'community__wide' }, code()),
    el('div', {}, el('h2', {}, group.name ? `Nhóm Zalo ${group.name}` : 'Nhóm Zalo học cùng nhau'), el('p', {}, 'Nhận thông báo đề mới và hỏi bài cùng các bạn.'),
      el('a', { class: 'button button--plain', href: group.href, target: '_blank', rel: 'noopener noreferrer' }, 'Vào nhóm Zalo'),
      el('details', { class: 'community__narrow' }, el('summary', {}, 'Mã QR'), code()),
      el('p', { class: 'hint' }, 'Không gửi mật khẩu, mã học hay thông tin riêng tư trong nhóm.')));
}
