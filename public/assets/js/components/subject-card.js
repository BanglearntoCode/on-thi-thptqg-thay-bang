import { attemptUrl, entryView, freeView } from '../services/access-service.js';
import { trialPath } from '../services/navigation.js';
import { getSubjectPath } from '../services/subject-service.js';
import { el, icon, siteUrl } from './dom.js';
import { badge } from './ui.js';

export function subjectIcon(subject) {
  return el('span', { class: 'subject-icon', vars: { '--subject': subject.color } }, icon(subject.icon));
}

const ENTRIES = [['topic', 'Chuyên đề', 'topic'], ['exam', 'Đề luyện', 'paper']];

/** Hai lối vào của một môn. entries là phần của môn trong study_home, null khi chưa tải xong. */
export function subjectEntries(subject, entries) {
  return el('ul', { class: 'subject-entries' }, ENTRIES.map(([kind, label, picture]) => {
    const view = entries ? entryView(entries.find((entry) => entry.kind === kind), subject.code) : { text: '', path: getSubjectPath(subject.code) };
    const isLocked = ['guest', 'code'].includes(entries?.find((entry) => entry.kind === kind)?.state);
    const content = [icon(isLocked ? 'lock' : picture, 'icon icon--small'), el('span', {}, el('b', {}, label), el('small', {}, view.text))];
    return el('li', {}, view.path ? el('a', { class: 'subject-entry', href: siteUrl(view.path) }, content) : el('span', { class: 'subject-entry is-empty' }, content));
  }));
}

/** Liên kết mở bài đang làm dở của môn, nếu có. */
export function resumeLinks(entries) {
  const open = entries.filter((entry) => entry.state === 'resume');
  return open.length === 0 ? null : el('ul', { class: 'resume-list' }, open.map(({ resume }) => el('li', {}, el('a', { class: 'button button--small', href: siteUrl(attemptUrl(resume)) }, 'Tiếp tục bài'), el('span', {}, resume.title))));
}

/** Phần không cần mã học: bài thử và đề miễn phí. offer là phần của môn trong trial_home. */
export function subjectOffers(subject, offer) {
  if (!offer?.trial && !offer?.free) return null;
  const free = offer.free ? freeView(offer.free, subject.code) : null;
  const row = (path, label, text) => el('li', {}, el('a', { class: 'subject-offer', href: siteUrl(path) }, badge(label), el('span', {}, text)));
  return el('ul', { class: 'subject-offers' },
    offer.trial ? row(subject.tracks && offer.tracks?.some((item) => item.trial) ? trialPath() : trialPath(subject.code), 'Làm thử', `${offer.trial.questions} câu, ${offer.trial.minutes} phút`) : null,
    free ? row(free.path, 'Miễn phí', `1 đề đầy đủ. ${free.text}`) : null);
}

export function subjectCard(subject, entries = null, offer = null) {
  return el('li', { class: 'subject-card', 'data-subject': subject.code, vars: { '--subject': subject.color } },
    el('div', { class: 'subject-card__head' }, subjectIcon(subject), el('h3', {}, el('a', { href: siteUrl(getSubjectPath(subject.code)) }, subject.name))),
    subjectOffers(subject, offer), subjectEntries(subject, entries));
}

/** Môn chưa có học liệu: chỉ một dòng, dẫn tới cấu trúc đề của môn. */
export const subjectLink = (subject) => el('li', {}, el('a', { class: 'subject-link', href: siteUrl(getSubjectPath(subject.code)), vars: { '--subject': subject.color } }, subjectIcon(subject), subject.name));
