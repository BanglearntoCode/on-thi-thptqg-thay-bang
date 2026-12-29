/** Đề miễn phí và bài thử của từng môn, trong tab Quản lý học liệu. */
import { el } from '../components/dom.js';
import { actionButton, alertBox, badge, field, selectBox } from '../components/ui.js';
import { getFreeExams, setFreeExam } from '../repositories/admin-repository.js';
import { getVisibleSubjects } from '../services/subject-service.js';

function subjectRow(subject, item, reload) {
  const options = item.options ?? [];
  const current = options.find((option) => option.id === item.current);
  const choice = selectBox({}, [['', 'Chọn một đề đang mở'], ...options.map((option) => [option.id, `${option.title} (${option.code})`])], item.current ?? '');
  const save = async () => {
    if (!choice.value) throw new Error('Bạn chọn một đề trước');
    await setFreeExam(subject.code, choice.value);
    await reload();
  };
  return el('li', { class: 'free-row' },
    el('div', { class: 'free-row__head' }, el('h4', {}, subject.name), item.current ? badge(item.problem ? 'Đang tạm đóng' : 'Đang mở', item.problem ? 'danger' : 'active') : badge('Đang tắt')),
    el('p', {}, item.current ? `Đề miễn phí: ${current ? `${current.title} (${current.code})` : item.current.split(':')[2]}` : 'Môn này chưa có đề miễn phí.'),
    item.problem ? alertBox(`Đề này có vấn đề: ${item.problem}.`, 'error') : null,
    options.length === 0 ? el('p', { class: 'hint' }, 'Môn này chưa có đề nào đang mở.') : el('div', { class: 'inline-form' }, field('Đổi sang đề', choice), actionButton('Lưu', save, { variant: 'button--small',
      confirm: { title: `Đổi đề miễn phí môn ${subject.name}?`, body: 'Ai đăng nhập cũng làm được đề này, không cần mã học. Đề miễn phí cũ trở lại cần mã.' } }),
    item.current ? actionButton('Tắt đề miễn phí', async () => { await setFreeExam(subject.code, null); await reload(); }, { variant: 'button--small button--plain', confirm: { title: `Tắt đề miễn phí môn ${subject.name}?`, body: 'Người không có mã sẽ không bắt đầu lượt mới được. Bài đang làm vẫn nộp được.' } }) : null),
    item.trial ? el('details', {}, el('summary', {}, `Bài thử cho khách: ${item.trial.questions.length} câu, ${item.trial.problems.length === 0 ? 'đang mở' : 'đang tạm đóng'}`),
      item.trial.problems.length > 0 ? el('ul', { class: 'dialog__list' }, item.trial.problems.map(({ question, problem }) => el('li', {}, el('b', {}, question), `: ${problem}`))) : null,
      el('p', { class: 'hint' }, item.trial.questions.join(', '))) : el('p', { class: 'hint' }, 'Môn này chưa có bài thử cho khách.'));
}

export function freeExamsPanel() {
  const list = el('div', {});
  const load = async () => {
    try {
      const [items, subjects] = await Promise.all([getFreeExams(), getVisibleSubjects()]);
      list.replaceChildren(el('p', { class: 'hint' }, 'Đề miễn phí: ai đăng nhập Google cũng làm được, tối đa 15 lượt, chỉ đúng đề đó. Bài thử: khách làm không cần đăng nhập.'),
        el('ul', { class: 'free-rows' }, items.map((item) => [subjects.find((subject) => subject.code === item.subject), item]).filter(([subject]) => subject).map(([subject, item]) => subjectRow(subject, item, load))));
    } catch (error) {
      list.replaceChildren(alertBox(error.message, 'error'));
    }
  };
  return el('details', { class: 'panel', ontoggle: (event) => { if (event.target.open && list.children.length === 0) { list.append(el('p', { class: 'loading', role: 'status' }, 'Đang tải…')); load(); } } }, el('summary', {}, 'Đề miễn phí và bài thử'), list);
}
