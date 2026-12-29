/** Luyện theo chuyên đề: on-chuyen-de.html?mon=<mã môn> (danh sách) và ?ma=<mã chuyên đề> (lý thuyết, các bộ luyện). */
import { accessNote } from '../components/access-note.js';
import { contentView, questionBlocks } from '../components/content-view.js';
import { el, siteUrl } from '../components/dom.js';
import { actionButton, badge, breadcrumb, linkButton, lockedBadge } from '../components/ui.js';
import { getTopic, listTopics, markTopicLesson } from '../repositories/reading-repository.js';
import { accessStatus, attemptsText } from '../services/access-service.js';
import { formatNumber } from '../services/format.js';
import { readingAttemptPath, readingPracticePath, readingResultPath, topicListPath, topicPath } from '../services/navigation.js';
import { PART_NAMES, startSet } from '../services/reading-service.js';
import { getCourses, getExamSubject, getSubjectByBank, getSubjectPath } from '../services/subject-service.js';
import { adminNote, lockedState } from './course-gate.js';
import { params, runPage, section, setTitle } from './shell.js';

const SET_SIZE = 20;
const credit = (name) => (name ? el('p', { class: 'hint' }, `Tác giả tài liệu: ${name}`) : null);

function topicStatus({ access, question_count: questions }) {
  if (questions === 0 && access.access_reason === 'ok') return null; // chỉ có lý thuyết thì không có lượt làm
  const status = accessStatus(access);
  return status.locked ? lockedBadge(status.text) : badge(status.text, status.kind);
}

async function listView() {
  const subject = await getExamSubject(params.get('mon'));
  const [topics, courses] = await Promise.all([listTopics(subject.examBank), getCourses(subject.code)]);
  const course = courses.find((item) => item.engine === 'reading' && item.kind === 'topic');
  const title = course?.title ?? 'Luyện theo chuyên đề';
  setTitle(title);
  const note = await adminNote(course, subject);
  const credits = [...new Set(topics.map((topic) => topic.credit).filter(Boolean))].join(', ');
  return [section(breadcrumb([['Trang chủ', 'index.html'], [subject.name, getSubjectPath(subject.code)], [title]]),
    el('div', { class: 'page-head' }, el('h1', {}, title), topics.length > 0 ? linkButton(readingPracticePath(subject.code), 'Luyện ngẫu nhiên và tiến bộ', 'button--plain') : null), note,
    topics.length === 0 ? (note ?? lockedState(course)) : el('ul', { class: 'row-list' }, topics.map((topic) => el('li', { class: 'row' },
      el('div', { class: 'row__body' }, el('h2', { class: 'row__title' }, el('a', { href: siteUrl(topicPath(topic.id)) }, topic.title)),
        el('p', {}, [topic.lessons > 0 ? `${topic.lessons} bài lý thuyết${topic.lessons_read > 0 ? `, đã đọc ${topic.lessons_read}` : ''}` : null,
          topic.question_count > 0 ? `${formatNumber(topic.question_count)} câu luyện tập${topic.answered > 0 ? `, đã làm ${topic.answered}` : ''}` : 'chỉ có lý thuyết'].filter(Boolean).join('; '))), topicStatus(topic)))), credit(credits))];
}

/** Nguồn của bài dạng chữ, để học sinh biết phần nào không có trong tài liệu gốc. */
const ORIGIN = {
  chep_lai: 'Chép lại thành chữ từ tài liệu gốc. Phần ghi "biên soạn thêm" không có trong tài liệu gốc.',
  bien_soan: 'Bài biên soạn thêm, không có trong tài liệu gốc.',
};

function lessonItem(lesson) {
  const state = el('span', {}, lesson.read ? badge('Đã đọc', 'active') : null);
  const panel = el('details', { class: 'panel topic-lesson', ontoggle: () => {
    if (!panel.open || panel.childElementCount > 1) return;
    const scans = lesson.pages.filter((page) => page.img);
    const media = Object.fromEntries(scans.map((page, index) => [page.img, { path: page.img, bucket: 'thpt-media', width: page.w, height: page.h, alt: `${lesson.title}, trang ${index + 1}` }]));
    panel.append(...(scans.length > 0 ? [contentView(scans.map((page) => ({ kind: 'media', media_id: page.img })), media)] : []),
      ...lesson.pages.filter((page) => page.blocks).flatMap((page) => [...(ORIGIN[page.source] ? [el('p', { class: 'topic-lesson__origin' }, ORIGIN[page.source])] : []), questionBlocks(page.blocks)]),
      actionButton('Đã đọc xong', async () => { await markTopicLesson(lesson.id); state.replaceChildren(badge('Đã đọc', 'active')); }, { variant: 'button--small' }));
  } }, el('summary', {}, `${lesson.title} `, state));
  return panel;
}

function setRow(set, number, access) {
  const first = (set.part - 1) * SET_SIZE + 1;
  const last = set.last_attempt;
  const begin = async () => location.assign(siteUrl(readingAttemptPath(await startSet(set.set_key))));
  return el('li', { class: 'row' }, el('div', { class: 'row__body' }, el('h3', { class: 'row__title' }, `Bộ ${number}: ${PART_NAMES[set.type]}`), el('p', {}, `${set.question_count} câu, từ câu ${first} đến câu ${first + set.question_count - 1} của phần này`)),
    !last ? null : !last.submitted_at ? badge('Đang làm dở', 'doing') : el('a', { href: siteUrl(readingResultPath(last.id)) },
      last.pending_count > 0 ? `Đã nộp, ${last.pending_count} câu chờ đáp án` : `Lần gần nhất đúng ${last.correct_count}/${set.question_count} câu`),
    last && !last.submitted_at ? actionButton('Làm tiếp', begin, { variant: 'button--small' })
      : access.allowed_actions.some((action) => ['start', 'preview'].includes(action)) ? actionButton(last ? 'Làm lại' : 'Làm bài', begin, { variant: 'button--small' }) : null);
}

async function topicView(id) {
  const topic = await getTopic(id);
  const subject = await getSubjectByBank(topic.subject);
  setTitle(topic.title);
  return [section(breadcrumb([[subject.name, getSubjectPath(subject.code)], ['Chuyên đề', topicListPath(subject.code)], [topic.title]]), el('h1', {}, topic.title), credit(topic.credit),
    accessNote(topic.access, { history: readingPracticePath(subject.code, 'da-lam') }),
    topic.lessons.length === 0 ? null : el('section', { class: 'practice-group' }, el('h2', {}, 'Lý thuyết'), topic.lessons.map(lessonItem)),
    topic.sets.length === 0 ? null : el('section', { class: 'practice-group' }, el('h2', {}, 'Bộ luyện tập'), el('p', { class: 'hint' }, 'Không giới hạn giờ. Câu theo đúng thứ tự trong tài liệu, kết quả mở sau khi nộp.'),
      topic.access.access_reason === 'ok' ? el('p', { class: 'hint' }, attemptsText(topic.access, 'chuyên đề này, tính chung mọi bộ luyện')) : null,
      el('ul', { class: 'row-list' }, topic.sets.map((set, index) => setRow(set, index + 1, topic.access)))))];
}

await runPage(() => (params.get('ma') ? topicView(params.get('ma')) : listView()), { isStudy: params.has('ma') });
