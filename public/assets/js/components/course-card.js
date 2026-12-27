import { looksSignedIn } from '../repositories/auth-repository.js';
import { formatNumber } from '../services/format.js';
import { coursePath, readingListPath } from '../services/navigation.js';
import { el, icon, siteUrl } from './dom.js';
import { badge, lockedBadge } from './ui.js';

const describe = (course) => (course.engine === 'reading'
  ? [`${formatNumber(course.exams)} đề`, `${formatNumber(course.questions)} câu`, 'có lời giải và luyện theo dạng']
  : course.kind === 'exam'
  ? [`${formatNumber(course.exams)} đề`, `${course.modules} nhóm đề`, 'làm bài có đồng hồ']
  : [`${course.modules} chuyên đề`, `${course.lessons} bài lý thuyết`, `${formatNumber(course.questions)} câu luyện tập`]);

export const courseCards = (courses) => el('ul', { class: 'course-list' }, courses.map((course) => el('li', { class: 'course-card' },
  icon(course.kind === 'exam' ? 'paper' : 'topic', 'icon course-card__icon'),
  el('div', {}, el('h3', {}, el('a', { href: siteUrl(course.engine === 'reading' ? readingListPath : coursePath(course.code)) }, course.title)), el('p', {}, describe(course).join(', '))),
  !course.is_open ? lockedBadge('Chưa mở') : !looksSignedIn() ? badge('Đăng nhập để học') : course.has_access ? badge('Đang mở', 'active') : lockedBadge('Chưa kích hoạt'))));
