/** Luyện chuyên đề: luyen-chuyen-de.html?khoa=<mã khóa>. Chọn bộ lọc, máy chủ chọn câu. Bên dưới là tỉ lệ đúng theo dạng bài. */
import { accessNote } from '../components/access-note.js';
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, breadcrumb, emptyState, field, linkButton, progress, selectBox } from '../components/ui.js';
import { QUESTION_TYPE_LABELS } from '../config/site.js';
import { getAccess, getMySkills, getPracticeOptions, startPractice } from '../repositories/learning-repository.js';
import { attemptsText, codePath } from '../services/access-service.js';
import { DIFFICULTY_LABELS, formatDateTime, topicOptions } from '../services/format.js';
import { attemptPath, coursePath, topicPracticePath } from '../services/navigation.js';
import { getSubject, getSubjectPath } from '../services/subject-service.js';
import { params, runPage, section, setTitle } from './shell.js';

const TYPES = ['single_choice', 'true_false_group', 'short_answer'];
/** Dưới số ý này thì tỉ lệ đúng chưa nói lên điều gì. */
const ENOUGH_UNITS = 10;
/** Chuyên đề có ít câu đã mở hơn mức này thì chưa cho luyện. */
const ENOUGH_QUESTIONS = 10;

function practiceForm(options) {
  const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một lượt
  const parents = new Map(options.topics.map((topic) => [topic.code, topic.parent]));
  const isInside = (code, root) => { for (let current = code; current; current = parents.get(current)) if (current === root) return true; return false; };
  const preview = el('input', { type: 'checkbox', checked: options.can_preview && options.pool.length === 0 });
  const roots = options.topics.filter((item) => !item.parent);
  const countOf = (root) => options.pool.filter((row) => isInside(row.topic, root)).reduce((sum, row) => sum + row.count, 0);
  const waiting = new Set(options.can_preview ? [] : roots.map((item) => item.code).filter((code) => countOf(code) < ENOUGH_QUESTIONS));
  const shown = options.topics.filter((item) => !item.parent || !waiting.has(item.parent)).map((item) => (waiting.has(item.code) ? { ...item, title: `${item.title} (đang bổ sung)` } : item));
  const wanted = params.get('chuyen_de') ?? (roots.length === 1 ? roots[0].code : '');
  const topic = selectBox({}, [['', 'Chọn chuyên đề'], ...topicOptions(shown)], [...waiting].some((root) => isInside(wanted, root)) ? '' : wanted);
  for (const option of topic.options) option.disabled = waiting.has(option.value);
  const type = selectBox({}, [['', 'Mọi dạng câu'], ...TYPES.concat(Object.keys(QUESTION_TYPE_LABELS).filter((key) => !TYPES.includes(key) && options.pool.concat(options.preview_pool ?? []).some((row) => row.type === key))).map((key) => [key, QUESTION_TYPE_LABELS[key]])]);
  const levels = Object.entries(DIFFICULTY_LABELS).map(([value, label]) => [Number(value), el('input', { type: 'checkbox', value }), label]);
  const count = el('input', { type: 'number', min: 1, max: 50, value: 10, inputmode: 'numeric' });
  const mistakes = el('input', { type: 'checkbox' });
  const seed = el('input', { type: 'text', maxlength: 64, autocomplete: 'off' });
  const available = el('p', { class: 'hint', role: 'status' });

  const turns = el('div', { 'aria-live': 'polite' });
  /** Lượt tính theo chuyên đề gốc, nên hỏi máy chủ mỗi khi đổi chuyên đề. */
  const drawTurns = async () => {
    const asked = topic.value;
    if (!asked || preview.checked) { turns.replaceChildren(); return; }
    let root = asked;
    while (parents.get(root)) root = parents.get(root);
    try {
      const [access] = await getAccess([`standard:topic:${root}`]);
      if (asked === topic.value) turns.replaceChildren(accessNote(access) ?? el('p', { class: 'hint' }, attemptsText(access, 'chuyên đề này, tính chung mọi bài luyện')));
    } catch { /* không tải được số lượt thì vẫn bắt đầu được, máy chủ kiểm tra lại */ }
  };

  const chosenLevels = () => levels.filter(([, input]) => input.checked).map(([value]) => value);
  const draw = () => {
    if (!topic.value && !preview.checked) { available.textContent = 'Bạn chọn một chuyên đề. Lượt luyện được tính cho chuyên đề đó.'; return; }
    const matched = (preview.checked ? options.preview_pool : options.pool).filter((row) => (!topic.value || isInside(row.topic, topic.value))
      && (!type.value || row.type === type.value) && (chosenLevels().length === 0 || chosenLevels().includes(row.difficulty)));
    const total = matched.reduce((sum, row) => sum + (mistakes.checked ? row.wrong : row.count), 0);
    available.textContent = total === 0 ? 'Chưa có câu nào khớp lựa chọn này.' : `Có ${total} câu khớp. Các câu gần giống nhau chỉ lấy một, nên số câu nhận được có thể ít hơn.`;
  };
  const check = (input, label) => el('label', { class: 'check' }, input, el('span', {}, label));
  const form = el('div', { class: 'form form--wide' },
    field('Chuyên đề', topic), field('Dạng câu', type),
    el('fieldset', { class: 'checks' }, el('legend', {}, 'Độ khó'), levels.map(([, input, label]) => check(input, label)), el('small', {}, 'Không chọn mức nào nghĩa là lấy mọi mức.')),
    field('Số câu', count, 'Từ 1 đến 50 câu.'), check(mistakes, 'Chỉ lấy câu bạn từng làm sai'),
    options.can_preview ? check(preview, 'Làm thử với nhóm câu gói đã kiểm tra, chưa duyệt (chỉ quản trị thấy)') : null,
    el('details', {}, el('summary', {}, 'Tạo lại một bộ câu cũ'), field('Mã bộ câu', seed, 'Mã hiện ở trang kết quả. Chọn đúng các mục như lần trước thì ra cùng danh sách câu.')),
    available, turns,
    actionButton('Bắt đầu luyện', async () => {
      if (!topic.value && !preview.checked) throw new Error('Bạn chọn một chuyên đề trước');
      const filter = { topic: topic.value || null, type: type.value || null, difficulty: chosenLevels(), count: Number(count.value), mistakes: mistakes.checked };
      location.assign(siteUrl(attemptPath(await startPractice(options.code, clientId, filter, { seed: seed.value.trim() || null, preview: preview.checked }))));
    }));
  form.addEventListener('change', draw);
  topic.addEventListener('change', drawTurns);
  preview.addEventListener('change', drawTurns);
  draw();
  drawTurns();
  return form;
}

const skillRow = (course, skill) => el('li', { class: 'row' },
  el('div', { class: 'row__body' }, el('h3', {}, skill.title), el('p', {}, `${[skill.chapter, skill.topic].filter(Boolean).join(', ')}. ${skill.questions} câu đã làm, lần gần nhất ${formatDateTime(skill.last_at)}.`),
    progress(skill.correct_units, skill.total_units, 'ý đúng')),
  linkButton(topicPracticePath(course, skill.code), 'Luyện dạng này', 'button--plain button--small'));

function skillReport(course, skills) {
  if (skills.length === 0) return emptyState('Chưa có số liệu', 'Sau khi nộp bài đầu tiên, tỉ lệ đúng theo từng dạng sẽ hiện ở đây.');
  const enough = skills.filter((skill) => skill.total_units >= ENOUGH_UNITS);
  const few = skills.filter((skill) => skill.total_units < ENOUGH_UNITS);
  return [
    enough.length > 0 ? [el('p', { class: 'hint' }, 'Dạng có tỉ lệ đúng thấp nhất ở trên cùng. Câu đúng sai tính theo từng ý.'), el('ul', { class: 'row-list' }, enough.map((skill) => skillRow(course, skill)))] : null,
    few.length > 0 ? el('details', { open: enough.length === 0 }, el('summary', {}, `${few.length} dạng mới làm dưới ${ENOUGH_UNITS} ý, chưa đủ để kết luận`), el('ul', { class: 'row-list' }, few.map((skill) => skillRow(course, skill)))) : null,
  ].flat().filter(Boolean);
}

await runPage(async () => {
  const options = await getPracticeOptions(params.get('khoa'));
  const [subject, skills] = await Promise.all([getSubject(options.subject), getMySkills(options.subject)]);
  setTitle('Luyện chuyên đề');
  const canStart = options.has_access || options.can_preview;
  return [section(
    breadcrumb([['Trang chủ', 'index.html'], [subject.name, getSubjectPath(subject.code)], [options.title, coursePath(options.code)], ['Luyện chuyên đề']]),
    el('div', { class: 'page-head' }, el('h1', {}, 'Luyện chuyên đề')),
    options.is_open || options.can_preview ? null : alertBox('Khóa học đang được chuẩn bị.'),
    options.is_open && !options.has_access && !options.can_preview ? el('div', { class: 'alert alert--warning' }, 'Tài khoản của bạn chưa được mở khóa này. ', el('a', { href: siteUrl(codePath) }, 'Nhập mã học')) : null,
    options.open_attempt ? el('div', { class: 'entry' }, el('div', {}, el('h2', {}, 'Bạn còn một lượt luyện chưa nộp'), el('p', {}, 'Nộp lượt này rồi mới tạo được lượt mới.')), linkButton(attemptPath(options.open_attempt), 'Làm tiếp')) : null,
    el('div', { class: 'practice' },
      canStart && !options.open_attempt ? el('section', { class: 'panel' }, el('h2', {}, 'Chọn bộ câu'), practiceForm(options)) : null,
      el('section', { class: 'panel' }, el('h2', {}, 'Tỉ lệ đúng theo dạng bài'), skillReport(options.code, skills))))];
}, { isStudy: true });
