/** Các môn luôn trong tầm mắt: cột dính bên trái trên máy tính, hàng ngang dính dưới đầu trang trên điện thoại. */
import { getStudyStats } from '../repositories/learning-repository.js';
import { getSubjectPath } from '../services/subject-service.js';
import { el, siteUrl } from './dom.js';
import { subjectIcon } from './subject-card.js';
import { progress } from './ui.js';

/** studied: mã các môn đã có bài làm, để hiện số chuyên đề đã xong. Số liệu tải sau, lỗi thì thẻ môn vẫn dùng được. */
export function railItems(subjects, studied = new Set()) {
  return el('ul', {}, subjects.map((subject) => {
    const place = el('span', { class: 'subject-rail__progress' });
    if (studied.has(subject.code)) getStudyStats({ subject: subject.code }).then(({ topics }) => { if (topics.length > 0) place.append(progress(topics.filter((topic) => topic.state === 'done').length, topics.length, 'chuyên đề')); }, () => {});
    return el('li', {}, el('a', { href: siteUrl(getSubjectPath(subject.code)), 'data-subject': subject.code, vars: { '--subject': subject.color } }, subjectIcon(subject), el('span', { class: 'subject-rail__name' }, subject.name, place)));
  }));
}

export const subjectRail = (subjects, { studied } = {}) => el('nav', { class: 'subject-rail', 'aria-label': 'Môn học của bạn' }, railItems(subjects, studied));
