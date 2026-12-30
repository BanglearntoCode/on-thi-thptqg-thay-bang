import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import Ajv from 'ajv/dist/2020.js';
import { QUESTION_TYPE_LABELS } from '../../public/assets/js/config/site.js';

const directory = new URL('../../schemas/', import.meta.url);
const ajv = new Ajv({ allErrors: true, strict: true, strictRequired: false, strictTypes: false });
const schemas = Object.fromEntries(
  readdirSync(directory).filter((file) => file.endsWith('.schema.json')).map((file) => [file, JSON.parse(readFileSync(new URL(file, directory), 'utf8'))]),
);
for (const schema of Object.values(schemas)) ajv.addSchema(schema);

const isValid = (name, data) => ajv.getSchema(`${name}.schema.json`)(data);
const accept = (name, data) => assert.ok(isValid(name, data), JSON.stringify(ajv.getSchema(`${name}.schema.json`).errors));
const reject = (name, data) => assert.ok(!isValid(name, data));

// Dữ liệu giả, chỉ để kiểm tra định dạng. Không phải câu hỏi thật.
const text = (value) => [{ kind: 'text', text: value }];
const keyed = (...keys) => keys.map((key) => ({ key, content: text(`Nội dung ${key}`) }));
const source = { document_id: 'toan-mau', page_start: 3, page_end: 3, label: 'Câu 1' };
const question = (fields) => ({ schema_version: 1, id: 'toan-mau.c001', subject: 'toan', stem: text('Đề mẫu $x^2$'), source, review_status: 'extracted', ...fields });

test('mọi schema biên dịch được', () => {
  for (const file of Object.keys(schemas)) assert.ok(ajv.getSchema(file) ?? file === 'common.schema.json', file);
});

test('dạng câu trong schema khớp với tên hiển thị ở giao diện', () => {
  assert.deepEqual(schemas['question.schema.json'].properties.type.enum, Object.keys(QUESTION_TYPE_LABELS));
});

test('nhận đủ các dạng câu hỏi, số phương án không cố định', () => {
  accept('question', question({ type: 'single_choice', options: keyed('A', 'B', 'C', 'D') }));
  accept('question', question({ type: 'single_choice', options: keyed('A', 'B', 'C') }));
  accept('question', question({ type: 'true_false_group', statements: keyed('a', 'b', 'c', 'd') }));
  accept('question', question({ type: 'short_answer' }));
  accept('question', question({ type: 'numeric', answer_input: { unit: 'cm', instruction: 'Làm tròn đến hàng phần mười' } }));
  accept('question', question({ type: 'fill_blank', blanks: [{ key: '1' }, { key: '2', options: keyed('A', 'B') }] }));
  accept('question', question({ type: 'multiple_choice', options: keyed('A', 'B', 'C') }));
  accept('question', question({ type: 'drag_drop', options: keyed('a', 'b'), blanks: [{ key: '1' }, { key: '2' }, { key: '3' }], answer_input: { reuse_options: true } }));
  reject('question', question({ type: 'drag_drop', blanks: [{ key: '1' }] }));
  const key = (answer) => ({ schema_version: 1, question_id: 'toan-mau.c001', status: 'teacher_confirmed', confirmed_by: 'thay-bang', answer });
  accept('answer-key', key({ type: 'multiple_choice', options: ['A', 'C'] }));
  reject('answer-key', key({ type: 'multiple_choice', options: ['A', 'A'] }));
  accept('answer-key', key({ type: 'drag_drop', blanks: { 1: ['c'], 2: ['a'] } }));
  accept('question', question({ type: 'single_choice', options: keyed('A', 'B'), group_id: 'toan-mau.n01', group_position: 1 }));
});

test('nhận công thức, hình, bảng và nhóm câu dùng chung dữ kiện', () => {
  const stem = [
    ...text('Phản ứng $\\ce{2H2 + O2 -> 2H2O}$'),
    { kind: 'formula', latex: '\\int_0^1 x\\,dx' },
    { kind: 'media', media_id: 'toan-mau.h01' },
    { kind: 'table', header: ['x', 'y'], rows: [['1', '2']] },
  ];
  accept('question', question({ type: 'short_answer', stem }));
  accept('question-group', { schema_version: 1, id: 'toan-mau.n01', subject: 'toan', kind: 'reading', stimulus: text('Đoạn mẫu'), source });
});

test('câu hỏi không thể mang theo đáp án hay lời giải', () => {
  const base = question({ type: 'single_choice', options: keyed('A', 'B') });
  for (const field of ['answer', 'correct_option', 'solution', 'explanation']) reject('question', { ...base, [field]: 'A' });
  reject('question', { ...base, options: [{ ...base.options[0], is_correct: true }, base.options[1]] });
});

test('câu hỏi bắt buộc có tài liệu nguồn và số trang', () => {
  const { source: _, ...withoutSource } = question({ type: 'short_answer' });
  reject('question', withoutSource);
  reject('question', question({ type: 'short_answer', source: { document_id: 'toan-mau' } }));
});

test('trường riêng của từng dạng câu không lẫn sang dạng khác', () => {
  reject('question', question({ type: 'single_choice' }));
  reject('question', question({ type: 'short_answer', options: keyed('A', 'B') }));
});

test('thiếu đáp án thì ghi missing, không được điền đáp án đoán', () => {
  const key = { schema_version: 1, question_id: 'toan-mau.c001' };
  const answer = { type: 'single_choice', option: 'A' };
  accept('answer-key', { ...key, status: 'missing' });
  reject('answer-key', { ...key, status: 'missing', answer });
  reject('answer-key', { ...key, status: 'from_source', answer });
  accept('answer-key', { ...key, status: 'from_source', answer, source });
  accept('answer-key', { ...key, status: 'teacher_confirmed', answer: { type: 'true_false_group', statements: { a: true, b: false } }, confirmed_by: 'gv-01' });
});

test('lời giải lấy từ tài liệu phải ghi rõ trang nguồn', () => {
  const solution = { schema_version: 1, question_id: 'toan-mau.c001', content: text('Lời giải mẫu') };
  reject('solution', { ...solution, origin: 'source' });
  accept('solution', { ...solution, origin: 'source', source });
  accept('solution', { ...solution, origin: 'teacher' });
});
