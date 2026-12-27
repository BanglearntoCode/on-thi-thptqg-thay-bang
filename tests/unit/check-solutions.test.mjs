import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkSolutions, compareAnswers, normalizeAnswer, overlap, textErrors } from '../../tools/check-solutions.mjs';

const sample = (subject = 'toan') => JSON.parse(readFileSync(new URL(`../../docs/loi-giai/mau-${subject}.json`, import.meta.url), 'utf8'));
const listOf = (data) => new Map(data.questions.map((question) => [question.id, { type: question.type, text: question.stem, correct: null, batch: 'MAU' }]));
const known = listOf(sample());
const errorsAfter = (change) => {
  const data = sample();
  change(data.questions);
  return checkSolutions(data, known).errors.map(({ message }) => message).join('; ');
};

for (const subject of ['toan', 'vat-ly']) {
  test(`tệp mẫu ${subject} gửi cho người soạn không có lỗi`, () => {
    assert.deepEqual(checkSolutions(sample(subject), listOf(sample(subject))), { errors: [], warnings: [] });
  });
}

test('Vật lý: lệch với đáp án nguồn thì phải giải thích và được báo ra', () => {
  const data = sample('vat-ly');
  data.questions[0].source_match = 'lech';
  assert.match(checkSolutions(data, listOf(data)).errors[0].message, /phải giải thích/);
  data.questions[0].source_note = 'Nguồn tô màu B';
  const { errors, warnings } = checkSolutions(data, listOf(data));
  assert.deepEqual(errors, []);
  assert.match(warnings[0].message, /lệch với nguồn: Nguồn tô màu B/);
});

test('đáp án đưa về dạng lưu trong database', () => {
  assert.equal(normalizeAnswer('short_answer', '−4,410'), '-4.41');
  assert.equal(normalizeAnswer('short_answer', '120'), '120');
  assert.equal(normalizeAnswer('short_answer', '1/2'), null);
  assert.equal(normalizeAnswer('true_false', 'TFF'), null);
  assert.equal(normalizeAnswer('single_choice', 'E'), null);
});

test('công thức hỏng bị báo', () => {
  assert.deepEqual(textErrors('Ta có $\\dfrac{1}{2}$ và $50%$.'), []);
  assert.match(textErrors(JSON.parse('"$\\frac{1}{2}$"'))[0], /ký tự điều khiển/);
  assert.match(textErrors('$\\dfrac{1}{2$')[0], /công thức sai/);
  assert.match(textErrors('Ta có $x=1.')[0], /thiếu một dấu/);
  assert.match(textErrors('Ta có \\sqrt{2}.')[0], /ngoài dấu/);
});

test('đáp án mâu thuẫn với lời giải bị báo', () => {
  assert.match(errorsAfter((list) => { list[0].conclusion = 'Chọn B.'; }), /conclusion chọn B/);
  assert.match(errorsAfter((list) => { list[1].statements.a.answer = false; }), /không khớp với statements/);
  assert.match(errorsAfter((list) => { delete list[0].wrong_options.D; }), /ba phương án còn lại/);
});

test('thiếu câu, sai mã, sai dạng bài bị báo', () => {
  assert.match(errorsAfter((list) => { list.pop(); }), /thiếu câu này/);
  assert.match(errorsAfter((list) => { list[0].id = 'MAU-Q99'; }), /không có trong gói/);
  assert.match(errorsAfter((list) => { list[0].form = 'CD01-01'; }), /không có trong danh mục/);
});

test('không giải được thì phải để trống đáp án và ghi lý do', () => {
  assert.match(errorsAfter((list) => { Object.assign(list[0], { answer: null, confidence: 'khong_giai_duoc' }); }), /ghi lý do/);
  assert.equal(errorsAfter((list) => { Object.assign(list[0], { answer: null, confidence: 'khong_giai_duoc', issue: 'Ảnh mờ' }); }), '');
});

test('đối chiếu hai lần giải', () => {
  const second = { answers: { 'MAU-Q01': { answer: 'C' }, 'MAU-Q02': { answer: 'TFTT' }, 'MAU-Q03': { answer: '128,0' } } };
  const { same, different } = compareAnswers(sample(), second, known);
  assert.equal(same, 2);
  assert.deepEqual(different.map(({ id }) => id), ['MAU-Q02']);
});

test('chép nhầm đề được nhận ra', () => {
  assert.ok(overlap('Một hộp có sáu viên bi đỏ và bốn viên bi xanh', 'Tính thể tích khối chóp có đáy là hình vuông cạnh bằng một') < 0.6);
});
