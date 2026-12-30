/** Kết quả một lượt làm: ket-qua.html?luot=<id>. Học sinh xem bài của mình, giáo viên xem bài của lớp. */
import { communityBox } from '../components/community.js';
import { el, icon, siteUrl } from '../components/dom.js';
import { questionReview, RESULT_LABELS, resultState } from '../components/question-view.js';
import { actionButton, alertBox, breadcrumb, linkButton } from '../components/ui.js';
import { programPart } from '../config/programs.js';
import { getPinnedPositions, getResult, startPractice } from '../repositories/learning-repository.js';
import { correctText, formatClock, formatDateTime, formatNumber, tidyTitle } from '../services/format.js';
import { attemptPath, coursePath, examPath, learningPath, modulePath, notebookPath, topicPracticePath } from '../services/navigation.js';
import { getSubject } from '../services/subject-service.js';
import { freeNext } from './free-next.js';
import { pinButton } from './notebook-panel.js';
import { resultReview } from './result-review.js';
import { loadReports, reportButton } from './report-panel.js';
import { params, runPage, section, setTitle } from './shell.js';

function sectionTable(result) {
  const rows = [...Map.groupBy(result.items, (item) => item.section)].map(([title, items]) => {
    const states = items.map((item) => resultState(item, true));
    const total = (list) => list.reduce((sum, state) => sum + (states.filter((item) => item === state).length), 0);
    const statements = items.filter((item) => item.type === 'true_false_group' && item.detail);
    const marks = statements.flatMap((item) => Object.values(item.detail.statements));
    const right = marks.filter((value) => value === true).length;
    return el('tr', {}, el('th', { scope: 'row' }, title, statements.length > 0 ? el('small', {}, ` (đúng ${right}/${marks.length} ý)`) : null),
      el('td', {}, total(['right'])), el('td', {}, total(['partial'])), el('td', {}, total(['wrong'])), el('td', {}, total(['blank'])),
      el('td', {}, `${formatNumber(items.reduce((sum, item) => sum + Number(item.points ?? 0), 0))}/${formatNumber(items.reduce((sum, item) => sum + (item.answer ? Number(item.max_points) : 0), 0))}`));
  });
  return el('div', { class: 'table-scroll' }, el('table', { class: 'table' },
    el('thead', {}, el('tr', {}, ['Phần', 'Đúng', 'Đúng một phần', 'Sai', 'Bỏ trống', 'Điểm'].map((label) => el('th', { scope: 'col' }, label)))), el('tbody', {}, rows)));
}

await runPage(async () => {
  const result = await getResult(params.get('luot'));
  if (programPart(result.subject)) return (await import('./program-result.js')).partResult(result);
  setTitle(`Kết quả ${result.title}`);
  if (result.status === 'in_progress') {
    return [section(el('h1', {}, 'Bài chưa nộp'), alertBox('Lượt làm này vẫn đang mở, chưa có kết quả.'), linkButton(attemptPath(result.id), 'Làm tiếp'))];
  }
  const open = result.answers_open;
  const count = (state) => result.items.filter((item) => resultState(item, open) === state).length;
  const answered = result.items.some((item) => Object.keys(item.response).length > 0);
  const canPin = open && !result.student && !result.is_preview;
  const pinned = new Set(canPin ? await getPinnedPositions(result.id) : []);
  const reports = result.student ? [] : await loadReports(result.id);
  const view = el('div', { class: 'result__question' });
  const buttons = result.items.map((item, position) => {
    const state = resultState(item, open);
    return el('button', { type: 'button', class: 'palette__item', 'data-result': state, 'aria-label': `Câu ${item.position}, ${RESULT_LABELS[state].label}`, onclick: () => show(position, true) },
      String(item.position), icon(RESULT_LABELS[state].icon, 'icon icon--tiny'));
  });
  const show = (position, scroll) => {
    const item = result.items[position];
    buttons.forEach((button, index) => (index === position ? button.setAttribute('aria-current', 'true') : button.removeAttribute('aria-current')));
    view.replaceChildren(el('h2', { tabindex: '-1' }, `Câu ${item.position}`), questionReview(item, open, result.items),
      ...(canPin ? [pinButton({ attempt: result.id, position: item.position, pinned: pinned.has(item.position), onChange: (on) => (on ? pinned.add(item.position) : pinned.delete(item.position)) })] : []),
      ...(result.student ? [] : [reportButton({ attempt: result.id, position: item.position, label: item.position, parts: item.parts.map(({ key }) => key), doing: false }, reports)]),
      el('div', { class: 'player__nav' },
        el('button', { type: 'button', class: 'button button--plain', disabled: position === 0, onclick: () => show(position - 1, true) }, 'Câu trước'),
        el('button', { type: 'button', class: 'button button--plain', disabled: position === result.items.length - 1, onclick: () => show(position + 1, true) }, 'Câu tiếp')));
    if (scroll) { view.scrollIntoView({ block: 'start' }); view.firstChild.focus({ preventScroll: true }); }
  };
  const wanted = result.items.findIndex((item) => location.hash === `#cau-${item.position}`);
  show(Math.max(wanted, 0), false);
  const taken = (Date.parse(result.submitted_at) - Date.parse(result.started_at)) / 1000;
  const redo = result.exam_code ? linkButton(examPath(result.exam_code), 'Làm lại bài này', 'button--plain') : null;
  const list = result.course ? { text: result.course.kind === 'exam' ? 'Về danh sách đề' : 'Về chuyên đề', path: result.course.kind === 'exam' ? coursePath(result.course.code, result.module?.code) : modulePath(result.module.code, 'luyen-tap') }
    : result.practice_course ? { text: 'Luyện chuyên đề khác', path: topicPracticePath(result.practice_course) } : { text: 'Về sổ câu sai', path: notebookPath(result.subject) };
  const detail = el('div', { class: 'result__layout' }, el('div', { class: 'palette palette--result' }, el('div', { class: 'palette__grid' }, buttons)), view);
  const review = result.is_preview ? null : await resultReview({ attempt: result.id, subject: { code: result.subject, name: (await getSubject(result.subject))?.name }, student: Boolean(result.student), fallback: !answered && result.exam_code ? { text: 'Làm lại bài này', path: examPath(result.exam_code) } : list,
    others: [open ? el('button', { type: 'button', class: 'button button--plain', onclick: () => detail.scrollIntoView({ block: 'start' }) }, 'Xem lời giải') : null, linkButton(list.path, list.text, 'button--plain'), redo] });
  return [section(
    breadcrumb([...(result.course ? [[result.course.title, coursePath(result.course.code)], [tidyTitle(result.module.title), result.course.kind === 'exam' ? coursePath(result.course.code, result.module.code) : modulePath(result.module.code, 'luyen-tap')]] : [result.practice_course ? ['Luyện chuyên đề', topicPracticePath(result.practice_course)] : ['Góc học tập', learningPath]]), ['Kết quả']]),
    el('div', { class: 'result__head' },
      el('div', { class: 'score' }, el('b', {}, formatNumber(result.score)), el('span', {}, `trên ${formatNumber(result.max_score)} điểm`)),
      el('div', {}, el('h1', { class: 'page-title' }, result.title),
        el('p', {}, result.student ? `${result.student}. ` : '', open ? `${correctText(count('right'), result.items.length, count('partial'))}. ` : '', `Nộp lúc ${formatDateTime(result.submitted_at)}, làm trong ${formatClock(taken)}${result.exam_version > 1 ? `, phiên bản đề ${result.exam_version}` : ''}.`),
        result.status === 'expired' ? alertBox('Bài được chốt khi hết giờ, tính các câu đã lưu.') : null,
        result.is_preview ? alertBox('Lượt làm thử của quản trị, có thể chấm bằng đáp án nháp. Không tính vào thống kê. Câu chưa có đáp án không tính vào thang điểm.') : null,
        !open ? alertBox(answered ? 'Đáp án và kết quả từng câu sẽ hiện khi thầy mở.' : 'Bài nộp trống nên đáp án không mở.') : null,
        result.student || !result.practice_course && !result.is_preview ? null : el('div', { class: 'intro__actions' }, result.is_preview ? redo : null,
          result.practice_course ? actionButton('Luyện lại đúng bộ câu này', async () => location.assign(siteUrl(attemptPath(await startPractice(result.practice_course, crypto.randomUUID(), result.filter, { seed: result.seed, preview: result.is_preview })))), { variant: 'button--plain' }) : null))),
    review, open ? sectionTable(result) : null,
    detail, result.student ? null : freeNext(result.subject, result.exam_code), result.student || result.is_preview ? null : communityBox())];
}, { isStudy: true });
