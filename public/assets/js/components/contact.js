/** Cách hỏi mã học. Liên kết lấy từ config/site.js; chưa điền thì chỉ có lời nhắn, không tự tạo liên kết. */
import { SITE } from '../config/site.js';
import { plansFor } from '../services/navigation.js';
import { el, siteUrl } from './dom.js';

/** subject: mã môn hoặc kỳ thi, để gói của môn đó nằm đầu trang. */
export const plansLink = (subject) => el('p', {}, el('a', { href: siteUrl(plansFor(subject)) }, 'Xem gói học'));

export function contactBox(lead = `Hỏi ${SITE.teacher} để nhận mã học`) {
  const contacts = SITE.contacts.filter((item) => item.href);
  return el('div', { class: 'contact' }, el('p', {}, contacts.length > 0 ? `${lead}:` : `${lead}.`),
    contacts.length === 0 ? null : el('ul', { class: 'contact__links' }, contacts.map(({ label, detail, href }) =>
      el('li', {}, el('a', { class: 'button button--small button--plain', href, target: '_blank', rel: 'noopener noreferrer' }, detail ? `${label} ${detail}` : label)))));
}
