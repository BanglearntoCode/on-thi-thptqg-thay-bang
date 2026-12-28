/** Luyện tập và tiến bộ của một môn: luyen-tap.html?mon=<mã môn>, các tab #dang, #da-lam, #cau-sai, #diem-manh-yeu. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, breadcrumb, emptyState, field, hashTabs, linkButton, lockedBadge, selectBox } from '../components/ui.js';
import { getReadingHistory, getReadingMistakes, getSkillStats, listSkills } from '../repositories/reading-repository.js';
import { accessStatus, codePath } from '../services/access-service.js';
import { formatDateTime, formatNumber } from '../services/format.js';
import { readingAttemptPath, readingListPath, readingResultPath, topicListPath } from '../services/navigation.js';
import { describeChoice, MIN_ANSWERS_FOR_STATS, PART_NAMES, startPractice, weakestSkill } from '../services/reading-service.js';
import { getExamSubject, getSubjectPath } from '../services/subject-service.js';
import { params, runPage, section, setTitle } from './shell.js';

const GROUPS = { cloze_word: 'Điền ô trống', cloze_sentence: 'Điền ô trống', arrangement: 'Sắp xếp câu', reading: 'Đọc hiểu' };
const open = async (skill, count, filter) => {
  try {
    location.assign(siteUrl(readingAttemptPath(await startPractice(skill, count, filter))));
  } catch (error) {
    if (error.code === 'KHONG_CO_CAU_HOI' && filter?.hasKey) throw new Error('Chuyên đề này chưa có câu nào có đáp án. Bạn bỏ dấu "Chỉ lấy câu chấm được ngay" rồi thử lại nhé.');
    throw error;
  }
};
/** Môn luyện theo chuyên đề: mỗi dạng của database là một chuyên đề. */
const isByTopic = (skills) => skills.every((skill) => !GROUPS[skill.type]);

/** Mỗi dạng có số lượt riêng. Hết lượt hoặc bị khóa thì nói rõ, không để nút bấm báo lỗi. */
function skillAction(skill, start) {
  const status = accessStatus(skill.access);
  if (skill.question_count === 0) return [badge('Chưa có câu')];
  if (skill.access.allowed_actions.includes('resume')) return [linkButton(readingAttemptPath(skill.access.resume_attempt_id), 'Tiếp tục bài', 'button--small')];
  if (skill.access.access_reason === 'no_attempts_left') return [el('a', { class: 'button button--small button--plain', href: '#da-lam' }, 'Hết lượt · Xem lại')];
  if (status.locked && !skill.access.allowed_actions.includes('preview')) return [lockedBadge(status.text)];
  return [status.locked ? null : badge(status.text), actionButton('Luyện', start, { variant: 'button--small' })];
}

async function skillsTab(subject) {
  const skills = await listSkills(subject.examBank);
  const byTopic = isByTopic(skills);
  if (skills.every((skill) => skill.question_count === 0)) return emptyState('Tài khoản của bạn chưa được mở khóa này', 'Bạn nhập mã học thầy đưa. Chưa có mã thì hỏi thầy.', linkButton(codePath, 'Nhập mã học'));
  const count = selectBox({}, [['5', '5 câu'], ['10', '10 câu'], ['20', '20 câu'], ['40', '40 câu']], '10');
  const type = selectBox({}, [['', 'Mọi hình thức'], ...Object.entries(PART_NAMES)]);
  const hasKey = el('input', { type: 'checkbox', checked: true });
  const filter = () => (byTopic ? { type: type.value || null, hasKey: hasKey.checked } : {});
  return [el('p', { class: 'lead' }, byTopic ? ['Câu lấy ngẫu nhiên trong chuyên đề, không giới hạn giờ. Muốn làm lần lượt theo tài liệu thì vào ', el('a', { href: siteUrl(topicListPath(subject.code)) }, 'trang chuyên đề'), '.']
    : 'Không giới hạn giờ, xem lời giải sau khi nộp. Dạng điền ô trống lấy trọn bài nên số câu có thể nhiều hơn bạn chọn.'),
    el('div', { class: 'filters' }, field('Số câu mỗi lần', count), byTopic ? field('Hình thức', type) : null, byTopic ? el('label', { class: 'check' }, hasKey, 'Chỉ lấy câu chấm được ngay') : null),
    ...[...Map.groupBy(skills, (skill) => GROUPS[skill.type] ?? 'Chuyên đề')].map(([group, list]) => el('section', { class: 'practice-group' }, el('h2', {}, group), el('ul', { class: 'row-list' }, list.map((skill) => el('li', { class: 'row' },
      el('div', { class: 'row__body' }, el('h3', {}, skill.name), el('p', {}, `${formatNumber(skill.question_count)} câu trong kho`)),
      skillAction(skill, () => open(skill.id, Number(count.value), filter())))))))];
}

async function historyTab(subject) {
  const list = await getReadingHistory(subject.examBank);
  if (list.length === 0) return emptyState('Bạn chưa làm bài nào', 'Chọn một đề để bắt đầu.', linkButton(readingListPath(subject.code), 'Xem danh sách đề'));
  return el('ul', { class: 'row-list' }, list.map((item) => el('li', { class: 'row' },
    el('div', { class: 'row__body' }, el('h3', {}, el('a', { href: siteUrl(item.submitted_at ? readingResultPath(item.id) : readingAttemptPath(item.id)) }, item.title)), el('p', {}, formatDateTime(item.submitted_at ?? item.started_at))),
    item.pending_count > 0 ? badge(`Chờ đáp án ${item.pending_count} câu`) : item.submitted_at ? badge(`${formatNumber(item.score)} điểm, đúng ${item.correct_count}/${item.question_count}`, 'active') : badge('Đang làm dở', 'doing'))));
}

async function mistakesTab(subject) {
  const list = await getReadingMistakes(subject.examBank);
  if (list.length === 0) return emptyState('Không có câu sai nào', 'Câu làm sai sẽ nằm ở đây cho tới khi bạn làm đúng lại.');
  return [el('p', { class: 'lead' }, 'Câu mà lần trả lời gần nhất vẫn sai. Làm đúng lại thì câu tự rời khỏi sổ. Câu bỏ trống không tính.'),
    ...[...Map.groupBy(list, (item) => item.skill)].map(([skill, items]) => el('section', { class: 'practice-group' },
      el('div', { class: 'page-head' }, el('h2', {}, `${items[0].skill_name} (${items.length})`), actionButton('Luyện dạng này', () => open(skill, 10), { variant: 'button--small button--plain' })),
      el('ul', { class: 'row-list' }, items.map((item) => el('li', { class: 'row' }, el('div', { class: 'row__body' },
        el('h3', {}, el('a', { href: siteUrl(readingResultPath(item.attempt_id, item.question_id)) }, `Câu ${item.number}, ${item.exam_title}`)), el('p', {}, `Bạn trả lời ${describeChoice(item.choice)}, làm ngày ${formatDateTime(item.submitted_at)}`)))))))];
}

async function statsTab(subject) {
  const [stats, skills] = await Promise.all([getSkillStats(subject.examBank), listSkills(subject.examBank)]);
  if (stats.length === 0) return emptyState('Chưa đủ dữ liệu', 'Bạn làm một đề hoặc một bài luyện, rồi xem lại ở đây.', linkButton(readingListPath(subject.code), 'Xem danh sách đề'));
  const weakest = weakestSkill(stats);
  const done = new Map(stats.map((item) => [item.skill, item]));
  return [isByTopic(skills) ? el('p', { class: 'hint' }, 'Chỉ tính câu đã có đáp án. Câu trong đề thi được xếp chuyên đề tự động nên số liệu có thể lệch đôi chút.') : null, weakest ? el('div', { class: 'panel suggestion' }, el('div', {}, el('h2', {}, `Nên luyện: ${weakest.name}`), el('p', {}, `Bạn đúng ${weakest.correct}/${weakest.answered} câu, thấp nhất trong các dạng đã làm đủ ${MIN_ANSWERS_FOR_STATS} câu.`)), actionButton('Luyện 10 câu', () => open(weakest.skill, 10))) : null,
    el('ul', { class: 'skill-bars panel' }, skills.map((skill) => {
      const item = done.get(skill.id) ?? { answered: 0, correct: 0 };
      const enough = item.answered >= MIN_ANSWERS_FOR_STATS;
      return el('li', {}, el('span', {}, skill.name), el('span', { class: 'skill-bars__bar', 'aria-hidden': 'true', vars: { '--done': `${enough ? (item.correct / item.answered) * 100 : 0}%` } }),
        el('b', {}, enough ? `${Math.round((item.correct / item.answered) * 100)}% (${item.correct}/${item.answered})` : 'Chưa đủ dữ liệu'));
    }))].filter(Boolean);
}

const TABS = [['dang', 'Luyện tập', skillsTab], ['da-lam', 'Bài đã làm', historyTab], ['cau-sai', 'Câu sai', mistakesTab], ['diem-manh-yeu', 'Điểm mạnh, điểm yếu', statsTab]];

await runPage(async () => {
  const subject = await getExamSubject(params.get('mon'));
  setTitle(`Luyện tập và tiến bộ, môn ${subject.name}`);
  let request = 0;
  return [section(breadcrumb([[subject.name, getSubjectPath(subject.code)], ['Danh sách đề', readingListPath(subject.code)], ['Luyện tập và tiến bộ']]), el('h1', {}, 'Luyện tập và tiến bộ'),
    ...hashTabs(TABS.map(([key, label]) => [key, label]), async (key, panel) => {
      const mine = ++request;
      panel.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Đang tải…'));
      try {
        const content = [await TABS.find(([name]) => name === key)[2](subject)].flat();
        if (mine === request) panel.replaceChildren(...content);
      } catch (error) {
        if (error.status === undefined) console.error(error);
        if (mine === request) panel.replaceChildren(alertBox(error.message, 'error'), el('button', { type: 'button', class: 'button', onclick: () => location.reload() }, 'Thử lại'));
      }
    }))];
});
