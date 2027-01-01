/** Khu Miễn phí và khu Khóa đầy đủ của một môn hoặc kỳ thi, và hộp chọn môn để làm đề miễn phí. Mọi con số lấy từ máy chủ. */
import { codePath, freeView } from '../services/access-service.js';
import { loginPath, plansPath, trialPath } from '../services/navigation.js';
import { countTopics } from '../services/subject-service.js';
import { freeExamsOf } from '../services/trial-service.js';
import { el, icon, siteUrl } from './dom.js';
import { subjectEntries, subjectIcon } from './subject-card.js';
import { linkButton } from './ui.js';

const trackName = (subject, code) => subject.tracks?.find((track) => track.code === code)?.name ?? null;
const sizeText = (free) => `${free.questions} câu, ${free.minutes} phút`;

/** Thẻ lớn của một đề miễn phí. free: một đề trong trial_home hoặc program_free. */
export function freeCard(free, subject, { note = null } = {}) {
  const view = freeView(free, subject);
  const label = free.access?.resume_attempt_id ? 'Làm tiếp đề miễn phí' : free.access?.remaining === 0 ? 'Xem bài đã làm' : 'Làm đề miễn phí';
  return el('article', { class: 'free-card' }, el('h3', {}, free.title), note ? el('p', {}, note) : null,
    el('ul', { class: 'free-card__facts' }, [`${free.questions} câu`, `${free.minutes} phút`, free.access ? `Còn ${free.access.remaining}/${free.access.limit} lượt` : 'Chỉ cần đăng nhập'].map((text) => el('li', {}, text))),
    el('a', { class: 'button button--light', href: siteUrl(view.path), 'aria-label': `${label}: ${free.title}` }, label));
}

/** Khu Miễn phí của một môn: đề đầy đủ là thẻ lớn, bài 12 câu là thẻ nhỏ. Môn chưa có gì miễn phí thì không có khu này. */
export function freeZone(subject, offer) {
  const exams = freeExamsOf(offer);
  if (exams.length === 0 && !offer?.trial) return null;
  const trial = offer.trial ? el('article', { class: 'free-side' }, el('h3', {}, `Làm thử ${offer.trial.questions} câu`), el('p', {}, `${offer.trial.minutes} phút, không cần đăng nhập.`),
    linkButton(subject.tracks && offer.tracks?.some((item) => item.trial) ? trialPath() : trialPath(subject.code), 'Làm thử', 'button--small button--plain')) : null;
  return el('section', { class: 'free-zone', id: 'mien-phi', 'aria-labelledby': 'khu-mien-phi', vars: { '--subject': subject.color } }, el('h2', { id: 'khu-mien-phi' }, 'Miễn phí'),
    el('div', { class: 'free-zone__cards' }, exams.map(({ track, free }) => freeCard(free, subject.code, { note: trackName(subject, track) })), trial));
}

/** Khu Khóa đầy đủ: số chuyên đề, số đề đang mở và hai lối vào. Chưa có mã thì có ổ khóa và hai nút xem gói, nhập mã. */
export function courseZone(subject, entries, { signedIn }) {
  const isJoined = entries.some((entry) => entry.granted > 0);
  const isWhole = isJoined && entries.every((entry) => entry.state === 'preparing' || entry.granted === entry.units);
  const exam = entries.find((entry) => entry.kind === 'exam' && entry.state !== 'preparing');
  const facts = el('p', { class: 'course-zone__facts' });
  const draw = (topics) => facts.replaceChildren([topics ? `${topics} chuyên đề` : null, exam ? `${exam.units} đề luyện` : null].filter(Boolean).join(', '));
  draw(null);
  countTopics(entries).then(draw, () => {}); // không đếm được thì chỉ ghi số đề
  return el('section', { class: 'course-zone', id: 'khoa-day-du', 'aria-labelledby': 'khu-khoa' }, el('div', { class: 'course-zone__head' }, isJoined ? null : icon('lock'), el('h2', { id: 'khu-khoa' }, 'Khóa đầy đủ'), facts),
    subjectEntries(subject, entries),
    isWhole ? null : el('div', { class: 'intro__actions' }, isJoined ? null : linkButton(plansPath, 'Xem gói học'), linkButton(signedIn ? codePath : loginPath(codePath), 'Nhập mã', 'button--plain')));
}

/** Hộp chọn môn ở trang chủ: bấm môn là vào đề miễn phí của môn đó. Trả về false khi chưa có đề nào. */
export function openFreePicker(subjects, offers) {
  const picks = subjects.flatMap((subject) => freeExamsOf(offers.get(subject.code)).map(({ track, free }) => ({ subject, track: trackName(subject, track), free })));
  if (picks.length === 0) return false;
  const dialog = el('dialog', { class: 'dialog free-dialog', 'aria-labelledby': 'chon-mon', onclose: () => dialog.remove() }, el('h2', { id: 'chon-mon' }, 'Chọn môn để làm đề miễn phí'),
    picks.some(({ free }) => free.access) ? null : el('p', {}, 'Đăng nhập Google một lần là làm được, không cần mã học.'),
    el('ul', { class: 'free-dialog__list' }, picks.map(({ subject, track, free }) => el('li', {}, el('a', { class: 'free-dialog__item', href: siteUrl(freeView(free, subject.code).path), 'data-free': free.code, vars: { '--subject': subject.color } }, subjectIcon(subject),
      el('span', {}, el('b', {}, subject.shortName ?? subject.name), track ? el('small', {}, track) : null, el('small', {}, free.access ? `${sizeText(free)}. ${freeView(free, subject.code).text}` : sizeText(free))))))),
    el('div', { class: 'dialog__actions' }, el('button', { type: 'button', class: 'button button--plain', onclick: () => dialog.close() }, 'Đóng')));
  document.body.append(dialog);
  dialog.showModal();
  return true;
}
