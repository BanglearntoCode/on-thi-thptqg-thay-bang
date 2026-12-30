import assert from 'node:assert/strict';
import { test } from 'node:test';
import { doneText, fixedText, levelReason, missionStep, topicAction } from '../../public/assets/js/services/mission-service.js';
import { dueText, planText, reasonSummary } from '../../public/assets/js/services/notebook-service.js';

const NAMES = new Map([['toan', 'Toán'], ['vat-ly', 'Vật lý']]);
const ready = { state: 'ready', subject: 'toan', count: 10, mix: { new: 2, due: 5, weak: 3 }, choices: ['vat-ly'], tomorrow: null };

test('dải nhiệm vụ nói rõ số câu và thành phần; không giao được thì trả về null', () => {
  const step = missionStep(ready, NAMES);
  assert.equal(step.title, '10 câu Toán');
  assert.equal(step.reason, '5 câu đến hạn ôn, 3 câu thuộc chuyên đề nên học, 2 câu mới. Không trừ lượt.');
  assert.equal(missionStep({ ...ready, state: 'doing', attempt: { engine: 'standard', id: 'x' } }, NAMES).path, 'lam-bai.html?luot=x');
  for (const state of ['done', 'locked', 'empty']) assert.equal(missionStep({ ...ready, state }, NAMES), null);
  assert.equal(doneText({ state: 'done', tomorrow: 'vat-ly' }, NAMES), 'Bạn đã xong nhiệm vụ hôm nay. Ngày mai là môn Vật lý.');
  assert.equal(doneText(ready, NAMES), null);
  assert.equal(fixedText({ due: 5, fixed: 3 }), 'Bạn sửa được 3/5 câu đến hạn.');
  assert.equal(fixedText({ due: 0, fixed: 0 }), null);
});

test('bản đồ chuyên đề nói vì sao bằng số, và dẫn đúng trang luyện của từng kho', () => {
  assert.equal(levelReason({ state: 'unknown', answered: 4 }), 'Mới có 4/10 câu trả lời.');
  assert.match(levelReason({ state: 'review', answered: 12, last10: 0.55, last20: 0.6 }), /55%.*dưới mức 70%/);
  assert.match(levelReason({ state: 'solid', answered: 15, last10: 0.9, last20: 0.88 }), /88%.*15 câu/);
  const access = { allowed_actions: ['start'], access_reason: 'ok' };
  assert.match(topicAction({ resource_id: 'standard:topic:nhiet', access, course: 'vat-ly-2026' }, 'vat-ly').path, /khoa=vat-ly-2026&chuyen_de=nhiet/);
  assert.match(topicAction({ resource_id: 'reading:topic:TOAN-CD01', access, is_skill: false }, 'toan').path, /ma=TOAN-CD01/);
  assert.doesNotMatch(topicAction({ resource_id: 'reading:topic:grammar', access, is_skill: true }, 'tieng-anh').path, /ma=/);
});

test('lịch ôn: ngày quay lại và lý do hay gặp', () => {
  assert.equal(dueText({ step: 5 }, '2027-01-02'), 'đã vững');
  assert.equal(dueText({ step: 1, due: '2027-01-02' }, '2027-01-02'), 'đến hạn ôn');
  assert.equal(dueText({ step: 2, due: '2027-01-05' }, '2027-01-02'), 'ôn lại ngày 05/01/2027');
  assert.equal(dueText({ step: null, due: null }, '2027-01-02'), null);
  assert.match(planText({ due: 0, soon: 3, solid: 0, next_day: '2027-01-05' }), /05\/01\/2027/);
  assert.equal(reasonSummary({ slip: 2, method: 5 }), 'Lý do hay gặp: không biết cách làm 5 câu, tính sai 2 câu.');
  assert.equal(reasonSummary({}), null);
});
