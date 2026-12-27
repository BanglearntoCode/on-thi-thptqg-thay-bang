import { getStatusLabel, getSubjectPath } from '../services/subject-service.js';
import { el, icon, siteUrl } from './dom.js';

export function statusBadge(status) {
  return el('span', { class: `badge badge--${status}` }, getStatusLabel(status));
}

export function subjectIcon(subject) {
  return el('span', { class: 'subject-icon', vars: { '--subject': subject.color } }, icon(subject.icon));
}

export function subjectCard(subject) {
  return el(
    'li',
    { class: 'subject-card', 'data-subject': subject.code, vars: { '--subject': subject.color } },
    subjectIcon(subject),
    el(
      'div',
      { class: 'subject-card__body' },
      el('h3', {}, el('a', { href: siteUrl(getSubjectPath(subject.code)) }, subject.name)),
      el('p', {}, subject.description),
    ),
    statusBadge(subject.status),
  );
}
