import { NAVIGATION, SITE } from '../config/site.js';
import { getSubjectPath, getVisibleSubjects } from '../services/subject-service.js';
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
        el('p', { class: 'site-footer__name' }, SITE.name),
        el('p', {}, 'Website đang được xây dựng. Học liệu của từng môn sẽ mở sau khi được thầy kiểm duyệt.'),
      ),
      linkList('Môn học', subjects.map(({ name, code }) => ({ label: name, href: getSubjectPath(code) }))),
      linkList('Trên website', [...NAVIGATION, { label: 'Quyền riêng tư', href: 'quyen-rieng-tu.html' }]),
    ),
  );
}
