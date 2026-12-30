import { attemptUrl, entryView, freeView } from '../services/access-service.js';
import { getStudyStats } from '../repositories/learning-repository.js';
import { trialPath } from '../services/navigation.js';
import { countPracticeTopics, getSubjectPath } from '../services/subject-service.js';
import { el, icon, siteUrl } from './dom.js';
import { badge, progress } from './ui.js';

export function subjectIcon(subject) {
  return el('span', { class: 'subject-icon', vars: { '--subject': subject.color } }, icon(subject.icon));
}

const ENTRIES = [['topic', 'Chuyên đề', 'topic'], ['exam', 'Đề luyện', 'paper']];

function entryBox(subject, label, picture, entry, isLoading) {
  const view = isLoading ? { text: '', path: getSubjectPath(subject.code) } : entryView(entry, subject.code);
  const content = [icon(['guest', 'code'].includes(entry?.state) ? 'lock' : picture, 'icon icon--small'), el('span', {}, el('b', {}, label), el('small', {}, view.text))];
  return view.path ? el('a', { class: 'subject-entry', href: siteUrl(view.path) }, content) : el('span', { class: 'subject-entry is-empty' }, content);
}

/** Đếm chuyên đề luyện được khi ô hiện ra: ô trong "Xem tất cả môn" đang đóng thì chưa hỏi máy chủ. Lỗi tải thì ô vẫn mở được, chỉ không ghi số. */
function fillPractice(item, entry, draw) {
  const observer = new IntersectionObserver((seen) => {
    if (!seen.some((one) => one.isIntersecting)) return;
    observer.disconnect();
    countPracticeTopics(entry.course).then((units) => item.replaceChildren(draw({ ...entry, units })), () => {});
  });
  observer.observe(item);
}

/** Hai lối vào của một môn. entries là phần của môn trong study_home, null khi chưa tải xong. */
export function subjectEntries(subject, entries) {
  return el('ul', { class: 'subject-entries' }, ENTRIES.map(([kind, label, picture]) => {
    const entry = entries?.find((item) => item.kind === kind);
    const draw = (value) => entryBox(subject, label, picture, value, !entries);
    const item = el('li', {}, draw(entry));
    if (entry?.style === 'practice' && entry.state === 'open') fillPractice(item, entry, draw);
    return item;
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

const shortName = (subject) => subject.shortName ?? subject.name;

/** Ô môn: cả ô là liên kết tới trang môn. note là phần tiến độ, có thì ô thành dạng ngang. */
const subjectTile = (subject, note = null) => el('li', {}, el('a', { class: note ? 'subject-tile subject-tile--wide' : 'subject-tile', href: siteUrl(getSubjectPath(subject.code)), 'data-subject': subject.code, vars: { '--subject': subject.color } },
  subjectIcon(subject), note ? el('span', { class: 'subject-tile__body' }, el('b', {}, shortName(subject)), note) : el('b', {}, shortName(subject))));

/** Tiến độ trong ô môn: số chuyên đề, không có thì số đề đã nộp. Tải sau, lỗi thì chỉ ghi là đã học. */
function tileProgress(subject, isStudied) {
  const host = el('span', { class: 'subject-tile__note' }, isStudied ? '' : 'Chưa bắt đầu');
  if (isStudied) getStudyStats({ subject: subject.code }).then(({ topics, attempts }) => host.replaceChildren(topics.length > 0 ? progress(topics.filter((topic) => topic.state === 'done').length, topics.length, 'chuyên đề')
    : attempts.exam.submitted > 0 ? `${attempts.exam.submitted} đề đã làm` : 'Đang học')).catch(() => host.replaceChildren('Đang học'));
  return host;
}

/** Lưới môn học. studied: mã các môn đã có bài làm, chỉ truyền khi là môn của riêng học sinh. */
export const subjectTiles = (subjects, studied = null) => el('ul', { class: studied ? 'subject-tiles subject-tiles--mine' : 'subject-tiles' }, subjects.map((subject) => subjectTile(subject, studied && tileProgress(subject, studied.has(subject.code)))));

/** Nút nhỏ dẫn tới trang môn. */
export const subjectLink = (subject) => el('li', {}, el('a', { class: 'subject-link', href: siteUrl(getSubjectPath(subject.code)), vars: { '--subject': subject.color } }, subjectIcon(subject), shortName(subject)));
