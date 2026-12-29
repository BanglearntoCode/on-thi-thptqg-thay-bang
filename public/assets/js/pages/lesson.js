/** Trang lý thuyết: ly-thuyet.html?ma=<mã> */
import { contentView } from '../components/content-view.js';
import { el } from '../components/dom.js';
import { actionButton, alertBox, breadcrumb, linkButton } from '../components/ui.js';
import { getLesson, markLesson } from '../repositories/learning-repository.js';
import { tidyTitle } from '../services/format.js';
import { coursePath, lessonPath, modulePath } from '../services/navigation.js';
import { params, runPage, section, setTitle } from './shell.js';

await runPage(async () => {
  const lesson = await getLesson(params.get('ma'));
  setTitle(lesson.title);
  const done = el('div', { class: 'lesson__done' });
  const drawDone = () => done.replaceChildren(actionButton(lesson.is_done ? 'Đã học, bấm để bỏ đánh dấu' : 'Đánh dấu đã học', async () => {
    await markLesson(lesson.code, !lesson.is_done);
    lesson.is_done = !lesson.is_done;
    drawDone();
  }, { variant: lesson.is_done ? 'button--plain' : '' }));
  drawDone();
  return [section(
    breadcrumb([[lesson.course.title, coursePath(lesson.course.code)], [tidyTitle(lesson.module.title), modulePath(lesson.module.code)], [lesson.title]]),
    el('h1', { class: 'page-title' }, lesson.title),
    lesson.is_draft ? alertBox('Bản xem trước của quản trị: bài này chưa mở cho học sinh.') : null,
    el('article', { class: 'sheet' }, contentView(lesson.content, lesson.media)),
    lesson.is_draft ? null : done,
    el('nav', { class: 'pager', 'aria-label': 'Bài lý thuyết khác' },
      lesson.previous ? linkButton(lessonPath(lesson.previous), 'Bài trước', 'button--plain') : el('span'),
      lesson.next ? linkButton(lessonPath(lesson.next), 'Bài tiếp theo') : linkButton(modulePath(lesson.module.code, 'luyen-tap'), 'Về chuyên đề')))];
}, { isStudy: true });
