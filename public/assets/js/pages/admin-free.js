/** Đề miễn phí và bài thử của từng môn, trong tab Quản lý học liệu. */
import { QUESTION_TYPE_LABELS } from '../config/site.js';
import { adminReadingPath, reviewPath } from '../services/navigation.js';
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, field, selectBox } from '../components/ui.js';
import { getEntryCounts, getFreeExams, getPublicPool, getTrialSet, setFreeExam, setPublicQuestion, setTrialSet } from '../repositories/admin-repository.js';
import { getVisibleSubjects } from '../services/subject-service.js';

const titleOf = (subject, item) => [subject.name, subject.tracks?.find((track) => track.code === item.track)?.name].filter(Boolean).join(': ');

/** Bộ câu của bài thử, cũng là bài kiểm tra đầu vào. Mở ra mới tải. */
function trialSetPanel(subject, item) {
  const body = el('div', {});
  const load = async () => {
    try {
      const set = await getTrialSet(subject.code, item.track);
      const codes = set.questions.map((question) => question.code);
      const row = (question, index) => {
        const input = el('input', { type: 'text', autocomplete: 'off', placeholder: 'Mã câu thay thế', 'aria-label': `Mã câu thay cho câu ${index + 1}` });
        const change = async () => {
          if (!input.value.trim()) throw new Error('Bạn nhập mã câu trước');
          await setTrialSet(subject.code, codes.with(index, input.value.trim()), item.track);
          await load();
        };
        const path = set.engine === 'reading' ? adminReadingPath(question.exam, question.code) : reviewPath(question.code);
        return el('li', {}, el('b', {}, `Câu ${index + 1}. `), el('a', { href: siteUrl(path) }, question.code), el('span', { class: 'hint' }, ` ${[QUESTION_TYPE_LABELS[question.type], question.topic, question.difficulty ? `mức ${question.difficulty}` : null].filter(Boolean).join(', ')}`),
          el('p', {}, question.text), question.problems.map((problem) => alertBox(problem, 'error')), el('div', { class: 'inline-form' }, input, actionButton('Đổi câu', change, { variant: 'button--small button--plain' })));
      };
      body.replaceChildren(el('p', { class: 'hint' }, 'Bấm mã câu để xem hoặc sửa nội dung. Đổi câu xong, khách tải lại trang là thấy bộ mới.'), el('ol', { class: 'free-set' }, set.questions.map(row)));
    } catch (error) {
      body.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  return el('details', { ontoggle: (event) => { if (event.target.open && body.children.length === 0) load(); } }, el('summary', {}, `Bài kiểm tra đầu vào: ${item.trial.questions.length} câu, ${item.trial.problems.length === 0 ? 'đang mở' : 'đang tạm đóng'}`), body);
}

const SOURCES = { entry: 'Bài đầu vào', free: 'Đề miễn phí', added: 'Thêm tay' };

/** Kho câu công khai của một môn. Mở ra mới tải. */
function publicPoolPanel(subject) {
  const body = el('div', {});
  const change = (code, isPublic) => async () => { await setPublicQuestion(subject.code, code, isPublic); await load(); };
  const load = async () => {
    try {
      const items = await getPublicPool(subject.code);
      const open = items.filter((item) => item.problems.length === 0);
      const input = el('input', { type: 'text', autocomplete: 'off', placeholder: 'Mã câu', 'aria-label': 'Mã câu thêm vào kho công khai' });
      const row = (item) => el('li', {}, el('a', { href: siteUrl(item.engine === 'reading' ? adminReadingPath(item.exam, item.code) : reviewPath(item.code)) }, item.code), el('span', { class: 'hint' }, ` ${SOURCES[item.source]}`), el('p', {}, item.text),
        item.problems.length > 0 ? el('p', { class: 'hint' }, `Chưa công khai: ${item.problems.join('; ')}.`) : null,
        item.removed ? actionButton('Đưa lại vào kho', change(item.code, true), { variant: 'button--small button--plain' }) : actionButton('Gỡ khỏi kho', change(item.code, false), { variant: 'button--small button--plain', confirm: item.source === 'entry' ? { title: `Gỡ câu ${item.code}?`, body: 'Câu này đang ở bài kiểm tra đầu vào. Gỡ ra thì bài của môn tạm đóng tới khi bạn đổi câu khác.' } : null }));
      body.replaceChildren(alertBox('Câu công khai có thể bị sao chép ra ngoài. Người chưa có mã học làm được các câu này.', 'warning'), el('p', {}, `${open.length} câu đang công khai, ${items.length - open.length} câu chưa đủ điều kiện.`),
        el('div', { class: 'inline-form' }, input, actionButton('Thêm câu', async () => { if (!input.value.trim()) throw new Error('Bạn nhập mã câu trước'); await setPublicQuestion(subject.code, input.value.trim(), true); await load(); }, { variant: 'button--small button--plain' })),
        el('ul', { class: 'free-set' }, items.map(row)));
    } catch (error) {
      body.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  return el('details', { ontoggle: (event) => { if (event.target.open && body.children.length === 0) load(); } }, el('summary', {}, 'Kho câu công khai'), body);
}

/** Số lượt bắt đầu và nộp bài đầu vào trong 30 ngày, cộng theo môn. */
function countsPanel(counts, subjects) {
  const rows = subjects.map((subject) => ({ subject, list: counts.filter((item) => item.subject === subject.code) })).filter(({ list }) => list.length > 0);
  const total = (list, key) => list.reduce((sum, item) => sum + item[key], 0);
  return el('details', { class: 'entry-counts' }, el('summary', {}, `Lượt làm bài đầu vào 30 ngày qua: ${total(counts, 'start')} lượt bắt đầu, ${total(counts, 'submit')} lượt nộp`),
    rows.length === 0 ? el('p', { class: 'hint' }, 'Chưa có lượt nào.') : el('div', { class: 'table-wrap' }, el('table', {}, el('thead', {}, el('tr', {}, ['Môn', 'Ngày', 'Bắt đầu', 'Nộp'].map((name) => el('th', { scope: 'col' }, name)))),
      el('tbody', {}, rows.flatMap(({ subject, list }) => list.map((item) => el('tr', {}, el('td', {}, subject.name), el('td', {}, item.day.split('-').reverse().join('/')), el('td', {}, String(item.start)), el('td', {}, String(item.submit)))))))));
}

function subjectRow(subject, item, reload, isFirst) {
  const options = item.options ?? [];
  const current = options.find((option) => option.id === item.current);
  const choice = selectBox({}, [['', 'Chọn một đề đang mở'], ...options.map((option) => [option.id, `${option.title} (${option.code})`])], item.current ?? '');
  const save = async () => {
    if (!choice.value) throw new Error('Bạn chọn một đề trước');
    await setFreeExam(subject.code, choice.value, item.track);
    await reload();
  };
  return el('li', { class: 'free-row' },
    el('div', { class: 'free-row__head' }, el('h4', {}, titleOf(subject, item)), item.current ? badge(item.problem ? 'Đang tạm đóng' : 'Đang mở', item.problem ? 'danger' : 'active') : badge('Đang tắt')),
    el('p', {}, item.current ? `Đề miễn phí: ${current ? `${current.title} (${current.code})` : item.current.split(':')[2]}` : 'Môn này chưa có đề miễn phí.'),
    item.problem ? alertBox(`Đề này có vấn đề: ${item.problem}.`, 'error') : null,
    options.length === 0 ? el('p', { class: 'hint' }, 'Môn này chưa có đề nào đang mở.') : el('div', { class: 'inline-form' }, field('Đổi sang đề', choice), actionButton('Lưu', save, { variant: 'button--small',
      confirm: { title: `Đổi đề miễn phí môn ${subject.name}?`, body: 'Ai đăng nhập cũng làm được đề này, không cần mã học. Đề miễn phí cũ trở lại cần mã.' } }),
    item.current ? actionButton('Tắt đề miễn phí', async () => { await setFreeExam(subject.code, null, item.track); await reload(); }, { variant: 'button--small button--plain', confirm: { title: `Tắt đề miễn phí môn ${subject.name}?`, body: 'Người không có mã sẽ không bắt đầu lượt mới được. Bài đang làm vẫn nộp được.' } }) : null),
    item.trial ? trialSetPanel(subject, item) : el('p', { class: 'hint' }, 'Môn này chưa có bài thử cho khách.'), isFirst ? publicPoolPanel(subject) : null);
}

export function freeExamsPanel() {
  const list = el('div', {});
  const load = async () => {
    try {
      const [items, subjects, counts] = await Promise.all([getFreeExams(), getVisibleSubjects(), getEntryCounts()]);
      list.replaceChildren(el('p', { class: 'hint' }, 'Đề miễn phí: ai đăng nhập Google cũng làm được, tối đa 15 lượt, chỉ đúng đề đó. Bài thử: khách làm không cần đăng nhập.'),
        countsPanel(counts, subjects),
        el('ul', { class: 'free-rows' }, items.map((item) => [subjects.find((subject) => subject.code === item.subject), item]).filter(([subject]) => subject).map(([subject, item]) => subjectRow(subject, item, load, items.find((other) => other.subject === item.subject) === item))));
    } catch (error) {
      list.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  return el('details', { class: 'panel', ontoggle: (event) => { if (event.target.open && list.children.length === 0) { list.append(el('p', { class: 'loading', role: 'status' }, 'Đang tải…')); load(); } } }, el('summary', {}, 'Đề miễn phí và bài thử'), list);
}
