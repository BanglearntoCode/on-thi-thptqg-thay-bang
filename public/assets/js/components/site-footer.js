import { NAVIGATION, SITE } from '../config/site.js';
import { getSubjectPath, getVisibleSubjects } from '../services/subject-service.js';
import { logo } from './brand.js';
import { el, siteUrl } from './dom.js';

const linkList = (title, links) =>
  el(
    'div',
    {},
    el('h2', { class: 'site-footer__title' }, title),
    el('ul', { class: 'site-footer__links' }, links.map(({ label, href }) => el('li', {}, el('a', { href: siteUrl(href) }, label)))),
  );

export async function mountSiteFooter(host) {
  const subjects = await getVisibleSubjects();
  host.replaceChildren(
    el(
      'div',
      { class: 'wrap site-footer__inner' },
      el(
        'div',
        { class: 'site-footer__about' },
        logo({ onDark: true }),
        el('p', { class: 'site-footer__name' }, SITE.name),
        el('p', {}, 'Học theo chuyên đề, luyện đề và xem lại câu sai.'),
      ),
      linkList('Môn học', subjects.map(({ name, code }) => ({ label: name, href: getSubjectPath(code) }))),
      linkList('Trên website', [...NAVIGATION, { label: 'Quyền riêng tư', href: 'quyen-rieng-tu.html' }]),
    ),
  );
}
