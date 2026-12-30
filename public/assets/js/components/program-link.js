import { programPath } from '../services/navigation.js';
import { MENU_LABELS } from '../services/program-service.js';
import { el, icon, siteUrl } from './dom.js';
import { badge } from './ui.js';

/** Nhãn nhỏ cạnh tên kỳ thi chưa mở cho học sinh; null khi đang mở. */
export const programBadge = ({ status }) => (MENU_LABELS[status] ? badge(MENU_LABELS[status], 'menu') : null);

/** Mục của một kỳ thi trong menu, mở thẳng trang của kỳ thi đó. withIcon: menu bên của Góc học tập. */
export const programLink = (program, { withIcon = false } = {}) => el('a', { href: siteUrl(programPath(program.code)), 'data-program': program.code }, withIcon ? icon(program.icon) : null, el('span', {}, program.name), programBadge(program));
