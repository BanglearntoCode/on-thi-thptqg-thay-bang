/** Mục Thi thử chung của quản trị: tạo, sửa, hủy buổi thi; sau buổi thi xem bài từng em, gỡ em bị tính rời màn hình oan, câu nhiều em sai. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, emptyState, field, selectBox } from '../components/ui.js';
import { cancelMock, getMockReport, listMockExams, listMocks, restoreMockEntry, saveMock } from '../repositories/mock-repository.js';
import { formatScore } from '../services/format.js';
import { fromLocalInput, nextSaturday, showTime, showWhen, toLocalInput } from '../services/mock-service.js';
import { mockPath } from '../services/navigation.js';
import { getVisibleSubjects } from '../services/subject-service.js';

const STATES = { waiting: ['Sắp tới', 'active'], open: ['Đang thi', 'active'], grading: ['Đang chấm', ''], closed: ['Đã xong', ''], cancelled: ['Đã hủy', ''] };
const AUDIENCE = [['all', 'Mọi tài khoản'], ['plan', 'Chỉ học sinh có mã học của môn']];

const examNote = (exam) => [exam.is_kept ? 'giữ cho thi thử' : exam.is_archived ? 'đã cất' : 'nháp', exam.in_mock ? 'đã dùng cho một buổi thi' : exam.used > 0 ? `${exam.used} lượt đã làm` : 'chưa ai làm', exam.problems.length > 0 ? `còn lỗi: ${exam.problems.join(', ')}` : null].filter(Boolean).join(', ');

function editor(subjects, item, { onSaved, onCancel }) {
  const subject = selectBox({ onchange: () => loadExams() }, subjects.map(({ code, name }) => [code, name]), item?.subject ?? subjects[0].code);
  const exam = selectBox({ onchange: () => pickExam() }, []);
  const opens = el('input', { type: 'datetime-local', required: true, value: toLocalInput(item?.opens_at ?? nextSaturday()) });
  const minutes = el('input', { type: 'number', min: 10, max: 240, required: true, value: item?.minutes ?? 50 });
  const entry = el('input', { type: 'number', min: 0, max: 60, required: true, value: item?.entry_minutes ?? 15 });
  const audience = selectBox({}, AUDIENCE, item?.audience ?? 'all');
  const note = el('p', { class: 'hint', role: 'status' });
  let exams = [];
  const pickExam = () => {
    const chosen = exams.find(({ code }) => code === exam.value);
    if (!chosen) return;
    if (chosen.minutes && !(item && chosen.code === item.exam)) minutes.value = chosen.minutes;
    note.textContent = `Đề này: ${examNote(chosen)}. Chọn đề nghĩa là bạn đồng ý dùng đề cho buổi thi; đề vẫn không mở cho luyện.`;
  };
  async function loadExams() {
    note.textContent = 'Đang tìm đề chưa mở…';
    exam.replaceChildren();
    exams = await listMockExams(subject.value).catch((error) => { note.textContent = error.message; return null; });
    if (!exams) return;
    if (exams.length === 0) { note.textContent = 'Môn này không còn đề nào chưa mở. Đề đã mở cho luyện thì không dùng được, vì học sinh xem trước được.'; return; }
    exam.replaceChildren(...exams.map((other) => el('option', { value: other.code, selected: other.code === item?.exam, disabled: other.problems.length > 0 }, `${other.title} (${examNote(other)})`)));
    pickExam();
  }
  loadExams();
  return el('div', { class: 'panel mock-editor' }, el('h2', {}, item ? 'Sửa buổi thi' : 'Buổi thi mới'),
    el('div', { class: 'form form--wide' }, field('Môn', subject), field('Đề', exam), note, field('Giờ mở (giờ Việt Nam)', opens), field('Thời lượng (phút)', minutes), field('Được vào muộn tối đa (phút)', entry, 'Vào muộn không được bù giờ.'), field('Ai được thi', audience),
      el('div', { class: 'intro__actions' }, actionButton('Lưu buổi thi', async () => {
        await saveMock(item?.id ?? null, { subject: subject.value, exam: exam.value, opens_at: fromLocalInput(opens.value), minutes: Number(minutes.value), entry_minutes: Number(entry.value), audience: audience.value });
        await onSaved();
      }), el('button', { type: 'button', class: 'button button--plain', onclick: onCancel }, 'Bỏ'))));
}

const rowsOf = (head, rows) => el('div', { class: 'table-scroll' }, el('table', { class: 'table' }, el('thead', {}, el('tr', {}, head.map((label) => el('th', { scope: 'col' }, label)))), el('tbody', {}, rows)));

async function report(host, id) {
  const data = await getMockReport(id);
  const waiting = data.state !== 'closed';
  const restore = (entry, on) => async () => { await restoreMockEntry(id, entry.student, on); await report(host, id); };
  host.replaceChildren(...[waiting ? alertBox('Buổi thi chưa chấm xong nên chưa có điểm.') : null,
    data.entries.length === 0 ? el('p', {}, 'Chưa có em nào vào phòng.') : rowsOf(['Học sinh', 'Biệt danh', 'Điểm', 'Rời màn hình', 'Xếp hạng'], data.entries.map((entry) => el('tr', {}, el('td', {}, entry.name || 'Chưa có tên'), el('td', {}, entry.nickname), el('td', {}, entry.score === null ? '' : formatScore(entry.score, entry.max_score)), el('td', {}, entry.leaves),
      el('td', {}, waiting ? '' : entry.is_restored ? actionButton('Bỏ gỡ', restore(entry, false), { variant: 'button--small button--plain' }) : entry.is_ranked ? 'Có' : entry.answered === 0 ? 'Bỏ trống' : actionButton('Cho vào bảng', restore(entry, true), { variant: 'button--small button--plain' }))))),
    data.wrong.length > 0 ? el('h3', {}, 'Câu nhiều em sai nhất') : null,
    data.wrong.length > 0 ? rowsOf(['Câu', 'Mã câu', 'Chuyên đề', 'Làm đúng'], data.wrong.map((item) => el('tr', {}, el('td', {}, item.position), el('td', {}, item.code ?? ''), el('td', {}, item.topic ?? ''), el('td', {}, `${item.right}/${item.total}`)))) : null].filter(Boolean));
}

export const mocksTab = async (reload) => {
  const [mocks, subjects] = await Promise.all([listMocks(), getVisibleSubjects()]);
  const names = new Map(subjects.map((subject) => [subject.code, subject.name]));
  const place = el('div', {});
  const edit = (item) => { place.replaceChildren(editor(subjects, item, { onSaved: reload, onCancel: () => place.replaceChildren() })); place.scrollIntoView({ block: 'nearest' }); };
  const row = (item) => {
    const detail = el('div', {});
    return el('li', { class: 'unit', 'data-mock': item.id }, el('div', { class: 'unit__body' },
      el('p', {}, el('a', { href: siteUrl(mockPath(item.id)) }, `${names.get(item.subject)}, ${showWhen(item.opens_at)}`), ' ', badge(...STATES[item.state])),
      el('p', {}, `${item.exam_title}, ${item.minutes} phút, vào phòng tới ${showTime(item.entry_until)}. ${AUDIENCE.find(([key]) => key === item.audience)[1]}.`),
      el('p', { class: 'hint' }, item.state === 'waiting' ? `${item.reminders} em bấm nhắc` : `${item.joined} em đã vào phòng`),
      el('div', { class: 'intro__actions' }, ...(item.state === 'waiting' ? [el('button', { type: 'button', class: 'button button--small button--plain', onclick: () => edit(item) }, 'Sửa'),
        actionButton('Hủy buổi thi', async () => { await cancelMock(item.id); await reload(); }, { variant: 'button--small button--plain', confirm: { title: 'Hủy buổi thi này?', body: 'Dòng "Buổi thi tới" ở trang chủ sẽ mất. Đề không bị ảnh hưởng.' } })]
        : item.state === 'cancelled' ? [] : [actionButton('Xem bài và câu sai nhiều', () => report(detail, item.id), { variant: 'button--small button--plain' })])), detail));
  };
  return [el('p', { class: 'hint' }, 'Mọi học sinh làm cùng đề, cùng giờ. Đáp án và điểm chỉ mở khi buổi thi đóng với tất cả.'), el('button', { type: 'button', class: 'button', onclick: () => edit(null) }, 'Tạo buổi thi'), place,
    mocks.length === 0 ? emptyState('Chưa có buổi thi nào') : el('ul', { class: 'units' }, mocks.map(row))];
};
