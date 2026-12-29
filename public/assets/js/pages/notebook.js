/** Sổ câu sai: so-cau-sai.html?mon=<mã môn>, thuộc góc học tập. */
import { el } from '../components/dom.js';
import { emptyState, linkButton } from '../components/ui.js';
import { getMyLearning, getMyTasks } from '../repositories/learning-repository.js';
import { getStudyHome, getVisibleSubjects } from '../services/subject-service.js';
import { notebookPanel } from './notebook-panel.js';
import { countTasks, openArea, runPage, section, setTitle } from './shell.js';

await runPage(async () => {
  const [data, home, subjects] = await Promise.all([getMyLearning(), getStudyHome(), getVisibleSubjects()]);
  openArea(data.roles, { name: data.name });
  getMyTasks().then(countTasks, () => {});
  const active = new Set([...home.filter((entry) => entry.state !== 'preparing').map((entry) => entry.subject), ...data.attempts.map((attempt) => attempt.subject)]);
  const studied = subjects.filter((subject) => active.has(subject.code));
  setTitle('Sổ câu sai');
  return [section(el('h1', {}, 'Sổ câu sai'),
    el('p', {}, 'Làm đúng trọn vẹn ở lần gần nhất thì câu được tính là đã khắc phục, sai lại thì mở lại. Xem sổ không tốn lượt.'),
    studied.length > 0 ? notebookPanel(studied) : emptyState('Chưa có môn nào để xem', 'Bạn chọn một môn và làm bài trước.', linkButton('index.html#mon-hoc', 'Chọn môn học')))];
}, { area: { area: 'student', current: 'cau-sai' } });
