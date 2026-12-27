/** Luyện theo dạng và tiến bộ: luyen-tap-anh.html, các tab #dang, #da-lam, #cau-sai, #diem-manh-yeu. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, breadcrumb, emptyState, field, hashTabs, linkButton, selectBox } from '../components/ui.js';
import { getReadingHistory, getReadingMistakes, getSkillStats, listSkills } from '../repositories/reading-repository.js';
import { formatDateTime, formatNumber } from '../services/format.js';
import { readingAttemptPath, readingListPath, readingResultPath } from '../services/navigation.js';
import { MIN_ANSWERS_FOR_STATS, startPractice, weakestSkill } from '../services/reading-service.js';
import { runPage, section, setTitle } from './shell.js';

const GROUPS = { cloze_word: 'Điền ô trống', cloze_sentence: 'Điền ô trống', arrangement: 'Sắp xếp câu', reading: 'Đọc hiểu' };
const open = async (skill, count) => location.assign(siteUrl(readingAttemptPath(await startPractice(skill, count))));

async function skillsTab() {
  const skills = await listSkills();
  if (skills.every((skill) => skill.question_count === 0)) return emptyState('Tài khoản của em chưa được mở khóa này', 'Có mã kích hoạt thì em nhập ở Góc học tập.', linkButton('hoc-tap.html', 'Góc học tập'));
  const count = selectBox({}, [['5', '5 câu'], ['10', '10 câu'], ['20', '20 câu'], ['40', '40 câu']], '10');
  return [el('p', { class: 'lead' }, 'Không giới hạn giờ, xem lời giải sau khi nộp. Dạng điền ô trống lấy trọn bài nên số câu có thể nhiều hơn em chọn.'),
    el('div', { class: 'filters' }, field('Số câu mỗi lần', count)),
    ...[...Map.groupBy(skills, (skill) => GROUPS[skill.type])].map(([group, list]) => el('section', { class: 'practice-group' }, el('h2', {}, group), el('ul', { class: 'row-list' }, list.map((skill) => el('li', { class: 'row' },
      el('div', { class: 'row__body' }, el('h3', {}, skill.name), el('p', {}, `${formatNumber(skill.question_count)} câu trong kho`)),
      skill.question_count > 0 ? actionButton('Luyện', () => open(skill.id, Number(count.value)), { variant: 'button--small' }) : badge('Chưa có câu'))))))];
}

async function historyTab() {
  const list = await getReadingHistory();
  if (list.length === 0) return emptyState('Em chưa làm bài nào', 'Chọn một đề để bắt đầu.', linkButton(readingListPath, 'Xem danh sách đề'));
  return el('ul', { class: 'row-list' }, list.map((item) => el('li', { class: 'row' },
    el('div', { class: 'row__body' }, el('h3', {}, el('a', { href: siteUrl(item.submitted_at ? readingResultPath(item.id) : readingAttemptPath(item.id)) }, item.title)), el('p', {}, formatDateTime(item.submitted_at ?? item.started_at))),
    item.submitted_at ? badge(`${formatNumber(item.score)} điểm, đúng ${item.correct_count}/${item.question_count}`, 'active') : badge('Đang làm dở', 'doing'))));
}

async function mistakesTab() {
  const list = await getReadingMistakes();
  if (list.length === 0) return emptyState('Không có câu sai nào', 'Câu làm sai sẽ nằm ở đây cho tới khi em làm đúng lại.');
  return [el('p', { class: 'lead' }, 'Câu mà lần trả lời gần nhất vẫn sai. Làm đúng lại thì câu tự rời khỏi sổ. Câu bỏ trống không tính.'),
    ...[...Map.groupBy(list, (item) => item.skill)].map(([skill, items]) => el('section', { class: 'practice-group' },
      el('div', { class: 'page-head' }, el('h2', {}, `${items[0].skill_name} (${items.length})`), actionButton('Luyện dạng này', () => open(skill, 10), { variant: 'button--small button--plain' })),
      el('ul', { class: 'row-list' }, items.map((item) => el('li', { class: 'row' }, el('div', { class: 'row__body' },
        el('h3', {}, el('a', { href: siteUrl(readingResultPath(item.attempt_id, item.question_id)) }, `Câu ${item.number}, ${item.exam_title}`)), el('p', {}, `Em chọn ${item.choice}, làm ngày ${formatDateTime(item.submitted_at)}`)))))))];
}

async function statsTab() {
  const [stats, skills] = await Promise.all([getSkillStats(), listSkills()]);
  if (stats.length === 0) return emptyState('Chưa đủ dữ liệu', 'Em làm một đề hoặc một bài luyện, rồi xem lại ở đây.', linkButton(readingListPath, 'Xem danh sách đề'));
  const weakest = weakestSkill(stats);
  const done = new Map(stats.map((item) => [item.skill, item]));
  return [weakest ? el('div', { class: 'panel suggestion' }, el('div', {}, el('h2', {}, `Nên luyện: ${weakest.name}`), el('p', {}, `Em đúng ${weakest.correct}/${weakest.answered} câu, thấp nhất trong các dạng đã làm đủ ${MIN_ANSWERS_FOR_STATS} câu.`)), actionButton('Luyện 10 câu', () => open(weakest.skill, 10))) : null,
    el('ul', { class: 'skill-bars panel' }, skills.map((skill) => {
      const item = done.get(skill.id) ?? { answered: 0, correct: 0 };
      const enough = item.answered >= MIN_ANSWERS_FOR_STATS;
      return el('li', {}, el('span', {}, skill.name), el('span', { class: 'skill-bars__bar', 'aria-hidden': 'true', vars: { '--done': `${enough ? (item.correct / item.answered) * 100 : 0}%` } }),
        el('b', {}, enough ? `${Math.round((item.correct / item.answered) * 100)}% (${item.correct}/${item.answered})` : 'Chưa đủ dữ liệu'));
    }))].filter(Boolean);
}

const TABS = [['dang', 'Luyện theo dạng', skillsTab], ['da-lam', 'Bài đã làm', historyTab], ['cau-sai', 'Câu sai', mistakesTab], ['diem-manh-yeu', 'Điểm mạnh, điểm yếu', statsTab]];

await runPage(async () => {
  setTitle('Luyện tập và tiến bộ');
  let request = 0;
  return [section(breadcrumb([['Danh sách đề', readingListPath], ['Luyện tập và tiến bộ']]), el('h1', {}, 'Luyện tập và tiến bộ'),
    ...hashTabs(TABS.map(([key, label]) => [key, label]), async (key, panel) => {
      const mine = ++request;
      panel.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
      try {
        const content = [await TABS.find(([name]) => name === key)[2]()].flat();
        if (mine === request) panel.replaceChildren(...content);
      } catch (error) {
        if (error.status === undefined) console.error(error);
        if (mine === request) panel.replaceChildren(alertBox(error.message, 'error'), el('button', { type: 'button', class: 'button', onclick: () => location.reload() }, 'Tải lại'));
      }
    }))];
});
