import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encounterPath, practicePlan } from '../../public/assets/js/services/notebook-service.js';

test('số câu của bộ luyện: thiếu thì báo số thật, không có thì không cho tạo', () => {
  const topic = { resource_id: 'reading:topic:TOAN-CD01', ready: 4, ready_all: 12 };
  assert.deepEqual([practicePlan(topic, 10, false).size, practicePlan(topic, 10, true).size, practicePlan({ ...topic, ready: 0, ready_all: 3 }, 5, false).size], [4, 10, 0]);
  assert.match(practicePlan(topic, 10, false).text, /chỉ có 4 câu/);
  assert.match(practicePlan({ ...topic, resource_id: 'reading:topic:cloze_word' }, 5, true).text, /lấy trọn đoạn/);
});

test('liên kết lần gặp mở đúng câu ở cả hai kho', () => {
  assert.equal(encounterPath({ engine: 'reading', attempt_id: 'x', question_id: 'A-Q01', position: 3 }), 'ket-qua-de.html?luot=x#A-Q01');
  assert.equal(encounterPath({ engine: 'standard', attempt_id: 'x', question_id: null, position: 3 }), 'ket-qua.html?luot=x#cau-3');
});
