/** Trang môn. mon/<mã môn>.html có sẵn nội dung chung trong HTML, ở đây chỉ điền phần của học sinh; mon-hoc.html?mon=<mã môn> là địa chỉ cũ và là mẫu để dựng các trang đó. */
import { SITE } from '../config/site.js';
import { el, siteUrl } from '../components/dom.js';
import { challengeLink } from '../components/challenge-link.js';
import { examFormat } from '../components/exam-format.js';
import { courseZone, freeZone } from '../components/free-zone.js';
import { resumeLinks, subjectEntries, subjectIcon, subjectLink } from '../components/subject-card.js';
import { catalogError } from '../components/ui.js';
import { getStudyHome, getSubject, getVisibleSubjects, isReady } from '../services/subject-service.js';
import { getOffers } from '../services/trial-service.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { mountLayout } from './layout.js';
import { topicMap } from './topic-map.js';

/** Lối vào học, bài thử và bản đồ chuyên đề của một môn. */
function fillStudy(subject, host, map) {
  const load = async () => {
    try {
      const [entries, offers] = await Promise.all([getStudyHome(subject.code), getOffers()]);
      host.replaceChildren(...(isReady(entries) ? [resumeLinks(entries), freeZone(subject, offers.get(subject.code)), courseZone(subject, entries, { signedIn: looksSignedIn() }), looksSignedIn() ? el('div', { class: 'intro__actions' }, challengeLink(subject.code)) : null].filter(Boolean)
        : [el('p', {}, 'Học liệu môn này đang được chuẩn bị. Bạn xem trước cấu trúc đề thi bên dưới, hoặc chọn môn khác.')]));
      if (location.hash) host.querySelector(location.hash)?.scrollIntoView({ behavior: 'instant' }); // khu vừa vẽ xong, trình duyệt chưa cuộn tới được
    } catch {
      host.replaceChildren(catalogError(load));
    }
  };
  load();
  if (looksSignedIn()) topicMap(subject.code).then((panel) => { if (panel) map.replaceChildren(panel); }, () => {}); // lỗi tải thì phần còn lại của trang vẫn dùng được
}

function renderSubject(subject) {
  document.title = `${subject.name} | ${SITE.name}`;
  const host = el('div', { class: 'subject-home' }, subjectEntries(subject, null));
  const map = el('div', { class: 'subject-home__map' });
  fillStudy(subject, host, map);
  return [
    el('section', { class: 'subject-hero', vars: { '--subject': subject.color } }, el('div', { class: 'wrap subject-hero__inner' }, subjectIcon(subject), el('h1', {}, subject.name))),
    el('section', { class: 'band band--compact' }, el('div', { class: 'wrap' }, host, map, el('div', { class: 'panel' }, el('h2', {}, 'Cấu trúc đề thi'), examFormat(subject), el('a', { class: 'more-link', href: siteUrl('cau-truc-de.html') }, 'Cấu trúc đề các môn khác')))),
  ];
}

function renderNotFound() {
  document.title = `Không tìm thấy môn học | ${SITE.name}`;
  return [el('section', { class: 'band' }, el('div', { class: 'wrap' }, el('h1', {}, 'Không tìm thấy môn học này'), el('p', {}, 'Đường dẫn có thể đã sai. Bạn chọn một môn bên dưới nhé.'),
    el('a', { class: 'button', href: siteUrl('index.html') }, 'Về trang chủ')))];
}

const main = document.getElementById('main');
const subject = await getSubject(main.dataset.mon ?? new URLSearchParams(location.search).get('mon'));
if (main.dataset.mon && subject) fillStudy(subject, document.getElementById('hoc'), document.getElementById('ban-do'));
else {
  const others = (await getVisibleSubjects()).filter((item) => item !== subject);
  main.replaceChildren(...(subject ? renderSubject(subject) : renderNotFound()),
    el('section', { class: 'band band--compact band--white' }, el('div', { class: 'wrap' }, el('h2', {}, subject ? 'Môn khác' : 'Chọn môn học'), el('ul', { class: 'subject-links' }, others.map(subjectLink)))));
}
await mountLayout();
