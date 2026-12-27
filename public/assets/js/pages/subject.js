/** Template dùng chung cho mọi môn: mon-hoc.html?mon=<mã môn>. */
import { SITE } from '../config/site.js';
import { el, siteUrl } from '../components/dom.js';
import { courseCards } from '../components/course-card.js';
import { examFormat } from '../components/exam-format.js';
import { statusBadge, subjectCard, subjectIcon } from '../components/subject-card.js';
import { getCourses, getSubject, getVisibleSubjects } from '../services/subject-service.js';
import { mountLayout } from './layout.js';

const SECTIONS = [
  { title: 'Chuyên đề', text: 'Danh sách chương và chuyên đề, kèm bài luyện theo từng dạng câu.' },
  { title: 'Đề thi thử', text: 'Đề có giới hạn thời gian, chấm điểm ngay sau khi nộp.' },
  { title: 'Sổ tay câu sai', text: 'Những câu đã làm sai trong môn này, để luyện lại.' },
  { title: 'Tiến độ', text: 'Phần đã học và phần cần ôn thêm.' },
];

function renderSubject(subject, courses) {
  document.title = `${subject.name} | ${SITE.name}`;
  return [
    el(
      'section',
      { class: 'subject-hero', vars: { '--subject': subject.color } },
      el(
        'div',
        { class: 'wrap subject-hero__inner' },
        subjectIcon(subject),
        el('div', {}, el('h1', {}, subject.name), el('p', {}, subject.description), statusBadge(subject.status)),
      ),
    ),
    el(
      'section',
      { class: 'band' },
      el(
        'div',
        { class: 'wrap subject-layout' },
        el(
          'div',
          {},
          courses.length > 0 ? el('h2', {}, 'Khóa học') : el('h2', {}, 'Sẽ có trong môn này'),
          courses.length > 0 ? courseCards(courses, subject.code) : el('ul', { class: 'plan-list' }, SECTIONS.map(({ title, text }) => el('li', {}, el('h3', {}, title), el('p', {}, text)))),
        ),
        el('div', { class: 'panel' }, el('h2', {}, 'Cấu trúc đề thi'), examFormat(subject)),
      ),
    ),
  ];
}

function renderNotFound() {
  document.title = `Không tìm thấy môn học | ${SITE.name}`;
  return [
    el(
      'section',
      { class: 'band' },
      el(
        'div',
        { class: 'wrap' },
        el('h1', {}, 'Không tìm thấy môn học này'),
        el('p', {}, 'Đường dẫn có thể đã sai. Bạn hãy chọn một môn trong danh sách bên dưới.'),
        el('a', { class: 'button', href: siteUrl('index.html') }, 'Về trang chủ'),
      ),
    ),
  ];
}

const subject = await getSubject(new URLSearchParams(location.search).get('mon'));
const courses = subject ? await getCourses(subject.code) : [];
const others = (await getVisibleSubjects()).filter((item) => item !== subject);

document.getElementById('main').replaceChildren(
  ...(subject ? renderSubject(subject, courses) : renderNotFound()),
  el(
    'section',
    { class: 'band band--white' },
    el(
      'div',
      { class: 'wrap' },
      el('h2', {}, subject ? 'Các môn khác' : 'Chọn môn học'),
      el('ul', { class: subject ? 'subject-grid subject-grid--even' : 'subject-grid' }, others.map(subjectCard)),
    ),
  ),
);
await mountLayout();
