/** Sửa một câu dạng chữ của bộ thpt_*: ảnh gốc, ô sửa, xem trước, các bản cũ. Máy chủ kiểm tra lại hình, phương án và công thức. */
import { el } from '../components/dom.js';
import { questionBlocks, sourceImage } from '../components/content-view.js';
import { actionButton, field } from '../components/ui.js';
import * as reading from '../repositories/reading-repository.js';
import { formatDateTime } from '../services/format.js';
import { figureNames } from '../services/library-service.js';
import { blocksToText, textToBlocks } from '../services/question-text.js';

const HINT = 'Mỗi dòng là một đoạn. Công thức viết giữa hai dấu $. Dòng [ảnh hinh1] là một hình. Bảng viết mỗi hàng một dòng dạng | ô | ô |, dòng |---|---| ngay dưới hàng tiêu đề.';

const shown = (blocks, options) => el('div', {}, questionBlocks(blocks), options.map((option) => el('div', { class: 'preview__part' }, el('b', {}, option.id), questionBlocks(option.content))));

export async function textEditor(id, done) {
  const question = await reading.getTextQuestion(id);
  const versions = question.history.filter((item) => item.content?.format === 'text');
  const all = [question, ...versions].flatMap((item) => [item.content.blocks, ...item.options.map((option) => option.content)]);
  const figures = figureNames(all);
  const area = (blocks, rows) => { const node = el('textarea', { rows }); node.value = blocksToText(figures.toEdit(blocks)); return node; };
  const stem = area(question.content.blocks, 6);
  const options = question.options.map((option) => ({ id: option.id, input: area(option.content, 2) }));
  const preview = el('div', { class: 'preview' });
  const read = () => ({ blocks: figures.fromEdit(textToBlocks(stem.value)), options: options.map((option) => ({ id: option.id, content: figures.fromEdit(textToBlocks(option.input.value)) })) });
  const draw = () => {
    try {
      const value = read();
      preview.replaceChildren(shown(value.blocks, value.options));
    } catch (error) {
      preview.replaceChildren(el('p', { class: 'crop__error' }, error.message));
    }
  };
  let timer;
  draw();
  const confirm = { title: 'Lưu nội dung mới?', body: 'Bản hiện tại được giữ để khôi phục. Đáp án của câu này phải duyệt lại trước khi dùng để chấm bài mới. Bài đã nộp không đổi.' };
  return el('div', { class: 'admin-grid text-editor' },
    el('div', { class: 'compare' }, el('figure', {}, el('figcaption', {}, 'Ảnh gốc'), question.content.img ? sourceImage(question) : el('p', {}, 'Câu này không có ảnh gốc.'))),
    el('div', { class: 'form form--wide', oninput: () => { clearTimeout(timer); timer = setTimeout(draw, 300); } }, el('p', { class: 'hint' }, HINT), field('Đề bài', stem),
      options.map((option) => field(`${question.type === 'true_false' ? 'Ý' : 'Phương án'} ${option.id}`, option.input)),
      figures.names.length > 0 ? el('p', { class: 'hint' }, `Hình dùng được: ${figures.names.map((name) => `[ảnh ${name}]`).join(', ')}.`) : null,
      el('p', { class: 'preview__label' }, 'Xem trước'), preview,
      actionButton('Lưu nội dung', async () => {
        const value = read();
        await reading.saveTextQuestion(id, value.blocks, Object.fromEntries(value.options.map((option) => [option.id, option.content])), question.mark);
        done();
      }, { variant: 'button--small', confirm }),
      el('details', {}, el('summary', {}, `Bản cũ (${versions.length})`), versions.length === 0 ? el('p', {}, 'Câu này chưa được sửa lần nào.')
        : el('ul', { class: 'issue-list' }, versions.map((item) => el('li', {}, el('details', {}, el('summary', {}, `Bản trước ${formatDateTime(item.replaced_at)}`), shown(item.content.blocks, item.options)),
          actionButton('Khôi phục bản này', async () => { await reading.restoreTextQuestion(id, item.id, question.mark); done(); }, { variant: 'button--small button--plain', confirm: { ...confirm, title: 'Khôi phục bản này?' } })))))));
}
