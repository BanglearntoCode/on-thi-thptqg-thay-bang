/** Kỳ thi riêng: ?ky=<mã> là trang của một kỳ thi (giới thiệu khi chưa mở hoặc chưa đăng nhập); luyen-thi.html không có mã là địa chỉ cũ, hiện mọi kỳ thi. */
import { accessNote } from '../components/access-note.js';
import { el, siteUrl } from '../components/dom.js';
import { accessTag } from '../components/exam-tag.js';
import { freeCard } from '../components/free-zone.js';
import { subjectIcon } from '../components/subject-card.js';
import { badge, emptyState, hashTabs, linkButton } from '../components/ui.js';
import { programByCode, programPart } from '../config/programs.js';
import { getSession } from '../repositories/auth-repository.js';
import { getProgram } from '../repositories/program-repository.js';
import { formatDateTime, formatMinutes, formatNumber } from '../services/format.js';
import { attemptPath, examPath, examSetPath, loginPath, programPath, setAttemptPath, setResultPath } from '../services/navigation.js';
import { loadPrograms, nextRound, programFree, programTotals, REFUSALS, visiblePrograms } from '../services/program-service.js';
import { params, runPage, section, setTitle } from './shell.js';

const STATES = { coming_soon: ['Đang chuẩn bị', ''], hidden: ['Đang ẩn, chỉ quản trị thấy', 'locked'] };

function roundLine(program) {
  const round = nextRound(program);
  if (!round) return null;
  return el('p', { class: 'program-card__round' }, el('b', {}, round.when), ` (${round.date}). `, round.isOfficial ? null : 'Lịch dự kiến. ', el('a', { href: round.source, rel: 'noopener', target: '_blank' }, 'Nguồn'));
}

const structure = (program) => (program.parts.length === 0 ? el('p', { class: 'hint' }, 'Cấu trúc bài thi sẽ có khi khóa mở.')
  : el('table', { class: 'table program-parts' }, el('thead', {}, el('tr', {}, ['Phần thi', 'Số câu', 'Thời gian'].map((label) => el('th', { scope: 'col' }, label)))),
    el('tbody', {}, program.parts.map((part) => el('tr', {}, el('th', { scope: 'row' }, part.name), el('td', {}, part.questions), el('td', {}, `${part.minutes} phút`))))));

function card(program) {
  const isOpen = program.status !== 'coming_soon';
  return el('article', { class: 'panel program-card', 'data-program': program.code, vars: { '--subject': program.color } },
    el('div', { class: 'program-card__head' }, subjectIcon(program), el('div', {}, el('h2', {}, program.name), el('p', {}, `${program.fullName}, ${program.organizer}`)), STATES[program.status] ? badge(...STATES[program.status]) : null),
    roundLine(program), structure(program), isOpen ? linkButton(programPath(program.code), `Vào khóa ${program.name}`) : null);
}

async function listPage() {
  setTitle('TSA, HSA');
  const programs = await visiblePrograms();
  return [section(el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'TSA, HSA'), el('p', { class: 'lead' }, 'Luyện thi đánh giá tư duy và đánh giá năng lực.'))),
    programs.length > 0 ? el('div', { class: 'program-cards' }, programs.map(card)) : emptyState('Khóa luyện đang được chuẩn bị', 'Bạn quay lại sau nhé.', linkButton('index.html', 'Về trang chủ')))];
}

/** Các phần thi miễn phí, đứng đầu trang của kỳ thi. Chưa có đề nào thì không hiện gì. */
function freePanel(program, list) {
  if (list.length === 0) return null;
  const names = list.map(({ subject }) => programPart(subject).part.shortName).join(', ');
  return el('section', { class: 'free-zone', id: 'mien-phi', 'aria-labelledby': 'khu-mien-phi', vars: { '--subject': program.color } }, el('h2', { id: 'khu-mien-phi' }, 'Miễn phí'),
    el('p', {}, `Làm thử ${list.length} đề phần ${names}, có lời giải sau khi nộp. ${list[0].free.access ? '' : 'Chỉ cần đăng nhập Google, '}${list[0].free.access ? 'Không' : 'không'} cần mã học.`),
    el('div', { class: 'free-zone__cards' }, list.map(({ subject, free }) => freeCard(free, subject))));
}

/** Trang giới thiệu của riêng một kỳ thi: khách xem trước khi đăng nhập, hoặc kỳ thi còn đang chuẩn bị. */
async function introPage(program) {
  setTitle(`${program.name}, ${program.fullName}`);
  const isOpen = program.status === 'active';
  const free = isOpen ? freePanel(program, await programFree(program.code)) : null;
  const facts = [['Tên đầy đủ', program.fullName], ['Đơn vị tổ chức', program.organizer], ['Đợt thi tới', roundLine(program) ?? 'Chưa có lịch'], ['Trạng thái', isOpen ? 'Đang mở' : STATES[program.status][0]]];
  return [section(el('article', { class: 'panel program-card', 'data-program': program.code, vars: { '--subject': program.color } },
    el('div', { class: 'program-card__head' }, subjectIcon(program), el('div', {}, el('h1', {}, `${program.name}: ${program.fullName}`))),
    free, el('dl', { class: 'facts' }, facts.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value)))), structure(program),
    isOpen ? linkButton(loginPath(programPath(program.code)), `Đăng nhập để vào khóa ${program.name}`, free ? 'button--plain' : '') : el('p', { class: 'hint' }, `Khóa ${program.name} đang được chuẩn bị, chưa có đề để làm.`)))];
}

async function programPage() {
  const program = (await loadPrograms()).find((item) => item.code === params.get('ky'));
  const isSignedIn = Boolean(await getSession());
  if (program && (program.status === 'coming_soon' || !isSignedIn)) return introPage(program);
  if (isSignedIn) return homePage();
  setTitle('Khóa luyện đang được chuẩn bị');
  return [section(el('h1', {}, 'Khóa luyện đang được chuẩn bị'), emptyState('Kỳ thi này chưa mở', 'Bạn quay lại sau nhé.', linkButton('index.html', 'Về trang chủ')))];
}

// Trang của một kỳ thi ---------------------------------------------------------------------

const lastLine = (item, total) => el('a', { href: siteUrl(setResultPath(item.id)) }, `${item.is_preview ? 'Làm thử' : 'Đã làm'} ${formatDateTime(item.submitted_at)}: đúng ${item.correct}/${total} câu`);

function setRow(set, minutes, canPreview) {
  const canEnter = set.refusal === null || canPreview;
  const reason = set.refusal === null ? null : REFUSALS[set.refusal];
  return el('li', { class: 'row', 'data-set': set.code }, el('div', { class: 'row__body' }, el('h3', {}, set.title), el('p', {}, `${set.questions} câu, ${minutes} phút. Còn ${set.remaining}/${set.limit} lượt.`), set.history.slice(0, 2).map((item) => el('p', {}, lastLine(item, set.questions)))),
    accessTag(set.free), reason && !set.open_attempt ? badge(reason, 'locked') : null,
    set.open_attempt ? linkButton(setAttemptPath(set.open_attempt), 'Làm tiếp', 'button--small') : canEnter ? linkButton(examSetPath(set.code), 'Vào thi', 'button--small') : null);
}

function partRow(exam, canPreview) {
  const canEnter = exam.access.allowed_actions.includes('start') || canPreview;
  const reason = exam.access.access_reason === 'ok' ? null : REFUSALS[exam.access.access_reason] ?? 'Chưa mở';
  return el('li', { class: 'row', 'data-exam': exam.code }, el('div', { class: 'row__body' }, el('h3', {}, exam.title), el('p', {}, `${exam.questions} câu, ${formatMinutes(exam.duration_seconds)}.${exam.attempts > 0 ? ` Đã làm ${exam.attempts} lượt, cao nhất ${formatNumber(exam.best_score)}/${formatNumber(exam.max_score)} câu.` : ''}`)),
    accessTag(exam.free), reason && !exam.open_attempt ? badge(reason, 'locked') : null,
    exam.open_attempt ? linkButton(attemptPath(exam.open_attempt), 'Làm tiếp', 'button--small') : canEnter || exam.attempts > 0 ? linkButton(examPath(exam.code), 'Mở', 'button--small button--plain') : null);
}

async function homePage() {
  const [home, free] = await Promise.all([getProgram(params.get('ky')), programFree(params.get('ky'))]);
  const program = programByCode(home.code);
  setTitle(`${program.name}, ${program.fullName}`);
  const { minutes } = programTotals(program);
  const draw = (tab, panel) => {
    if (tab === 'tron-bo') {
      panel.replaceChildren(el('p', {}, `${program.parts.length} phần nối tiếp như thi thật, giờ do máy chủ giữ. Nộp phần nào thì không quay lại phần đó. Kết quả mở khi xong cả bộ.`),
        home.sets.length > 0 ? el('ul', { class: 'row-list' }, home.sets.map((set) => setRow(set, minutes, home.can_preview))) : emptyState('Chưa có đề trọn bộ nào mở', 'Bạn luyện từng phần trước nhé.'));
      return;
    }
    panel.replaceChildren(el('p', {}, 'Làm riêng một phần: tính giờ, hoặc luyện tập và xem lời giải sau từng câu.'),
      ...home.parts.flatMap(({ subject, exams }) => [el('h2', { class: 'program-part' }, programPart(subject).part.name), exams.length > 0 ? el('ul', { class: 'row-list' }, exams.map((exam) => partRow(exam, home.can_preview))) : el('p', { class: 'hint' }, 'Phần này chưa có đề nào mở.')]));
  };
  return [section(el('div', { class: 'program-card__head', vars: { '--subject': program.color } }, subjectIcon(program), el('div', {}, el('h1', {}, `${program.name}: ${program.fullName}`), roundLine(program))),
    freePanel(program, free), home.has_access ? null : accessNote({ access_reason: 'no_access' }, { subject: program.code }), ...hashTabs([['tron-bo', 'Thi trọn bộ'], ['tung-phan', 'Luyện từng phần']], draw))];
}

await runPage(params.get('ky') ? programPage : listPage, { needsLogin: false });
