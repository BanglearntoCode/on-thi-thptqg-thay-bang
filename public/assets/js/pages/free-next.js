/** Sau khi nộp đề miễn phí: mời xem khóa đầy đủ của môn hoặc kỳ thi đó. Bài khác, hoặc học sinh đã có mã, thì không hiện gì. */
import { contactBox, plansLink } from '../components/contact.js';
import { el } from '../components/dom.js';
import { linkButton } from '../components/ui.js';
import { programPart } from '../config/programs.js';
import { getProgram } from '../repositories/program-repository.js';
import { codePath } from '../services/access-service.js';
import { programPath } from '../services/navigation.js';
import { programFreeCodes } from '../services/program-service.js';
import { getStudyHome, getSubject, getSubjectPath } from '../services/subject-service.js';
import { loadFreeCodes } from '../services/trial-service.js';

/** Khóa để mời: { name, path, text }, null khi học sinh đã được học khóa đó. */
async function courseOf(subject) {
  const program = programPart(subject)?.program;
  if (program) return (await getProgram(program.code)).has_access ? null : { name: program.name, path: programPath(program.code), text: 'Mã học mở các đề còn lại của khóa.' };
  const [home, { name }] = await Promise.all([getStudyHome(subject), getSubject(subject)]);
  return home.some((entry) => entry.granted > 0) ? null : { name: `môn ${name}`, path: `${getSubjectPath(subject)}#khoa-day-du`, text: 'Mã học mở toàn bộ chuyên đề, lý thuyết và các đề khác của môn.' };
}

/** Trả về khung trống ngay, tự điền sau khi tải xong, nên không làm chậm trang kết quả. */
export function freeNext(subject, examCode) {
  const host = el('div', {});
  const load = async () => {
    if (!examCode || !(await (programPart(subject) ? programFreeCodes() : loadFreeCodes()))?.has(examCode)) return;
    const course = await courseOf(subject);
    if (!course) return;
    host.append(el('section', { class: 'panel free-next' }, el('h2', {}, `Học tiếp khóa đầy đủ ${course.name}`), el('p', {}, course.text),
      el('div', { class: 'intro__actions' }, linkButton(course.path, `Xem khóa ${course.name}`), linkButton(codePath, 'Nhập mã', 'button--plain')), contactBox(), plansLink(programPart(subject)?.program.code ?? subject)));
  };
  load().catch(() => {}); // chỉ là gợi ý thêm, lỗi thì kết quả vẫn xem được
  return host;
}
