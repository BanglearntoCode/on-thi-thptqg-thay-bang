import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkKey, cleanNumber, describeChoice, isAnswered, isPartial, parseKeys, resultOf, topicOfSet } from '../../public/assets/js/services/reading-service.js';

test('số trả lời ngắn: nhận dấu chấm, dấu phẩy, dấu trừ dài; từ chối chữ', () => {
  assert.equal(cleanNumber(' −4.41 '), '-4,41');
  assert.equal(cleanNumber('12'), '12');
  for (const text of ['', '-', '4,', 'bốn', '1,2,3', '1/2']) assert.equal(cleanNumber(text), null, text);
});

test('câu đúng sai: chọn dở không tính là đã làm', () => {
  assert.ok(isPartial('T--F'));
  assert.ok(isAnswered('TFFT') && isAnswered('-4,41') && !isAnswered('T--F') && !isAnswered(null));
  assert.equal(describeChoice('TF-T'), 'ĐS–Đ');
  assert.equal(describeChoice('-4.41'), '-4,41');
});

test('đáp án giáo viên gõ được chuẩn hóa theo dạng câu', () => {
  assert.equal(checkKey('single_choice', ' b '), 'B');
  assert.equal(checkKey('true_false', 'dssd'), 'ĐSSĐ');
  assert.equal(checkKey('true_false', 'ĐSS'), null);
  assert.equal(checkKey('short_answer', '-4.41'), '-4,41');
  assert.equal(checkKey('single_choice', 'E'), null);
});

test('bảng đáp án dán vào: nhiều kiểu viết, báo phần không đọc được', () => {
  assert.deepEqual(parseKeys('1A 2C 13ĐSSĐ 17:4,41'), { keys: { 1: 'A', 2: 'C', 13: 'ĐSSĐ', 17: '4,41' }, rest: '' });
  assert.deepEqual(parseKeys('1. a\n2-b\n13) đ s s đ\n17\t-4.41\n18\t12'), { keys: { 1: 'A', 2: 'B', 13: 'ĐSSĐ', 17: '-4.41', 18: '12' }, rest: '' });
  assert.deepEqual(parseKeys('Câu 1: A, Câu 2: D').keys, { 1: 'A', 2: 'D' });
  assert.deepEqual(parseKeys('1A 2X 3B'), { keys: { 1: 'A' }, rest: '2X 3B' });
});

test('trạng thái câu sau khi nộp, mã chuyên đề của bộ luyện', () => {
  assert.equal(resultOf({ pending: true, choice: 'A' }), 'wait');
  assert.equal(resultOf({ is_correct: false, choice: 'TFFF', points: 0.5 }), 'part');
  assert.equal(resultOf({ is_correct: false, choice: null, points: 0 }), 'blank');
  assert.equal(topicOfSet('XX-CD01-S1#2'), 'XX-CD01');
});
