/** Bảng kết quả, nhận xét và đợt thi của kỳ thi riêng: so với số đếm tay. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { programByCode, programPart } from '../../public/assets/js/config/programs.js';
import { nextRound, programTotals } from '../../public/assets/js/services/program-service.js';
import { programStats, progressRows, weakest } from '../../public/assets/js/services/program-stats.js';
import { fromProgram, programRemarks } from '../../public/assets/js/services/remark-service.js';

const LEVELS = ['nhan_biet', 'thong_hieu', 'van_dung'];
/** marks: d đúng, s sai, o bỏ trống, m sai đúng một ý. */
const items = (marks, { topic, seconds = 40, skill } = {}) => [...marks].map((mark, index) => ({ position: index + 1, type: 'true_false_group', level: LEVELS[index % 3], correct: mark === 'd', blank: mark === 'o', missed_one: mark === 'm',
  seconds: mark === 'o' ? 0 : seconds + index, visits: 1, changes: 0, flagged: false, topic: { code: topic(index), title: topic(index) }, skills: skill ? [{ code: skill, title: 'Đọc dữ liệu' }] : [] }));
const part = (slot, subject, marks, options, extra = {}) => ({ slot, attempt: `luot-${slot}`, subject, status: 'submitted', questions: marks.length, seconds: 1200, seconds_limit: 3600, can_practice: true, items: items(marks, options), ...extra });
const PLAN = [{ slot: 1, subject: 'tsa-toan', questions: 6 }, { slot: 2, subject: 'tsa-doc-hieu', questions: 8 }, { slot: 3, subject: 'tsa-khoa-hoc', questions: 5 }];
const review = { id: 'x', kind: 'set', plan: PLAN, history: [], parts: [
  part(1, 'tsa-toan', 'ddsmmd', { topic: (index) => (index < 4 ? 'ham-so' : 'hinh'), skill: 'tsa-khoa-hoc-doc-du-lieu', seconds: 5 }),
  part(2, 'tsa-doc-hieu', 'dddsoooo', { topic: () => 'bai-doc' }, { status: 'expired' })] };

test('tổng, từng phần, chủ đề, mức tư duy cộng lại khớp nhau; phần chưa làm là bỏ trống', () => {
  const stats = programStats(review);
  assert.deepEqual(stats.total, { questions: 19, correct: 6, wrong: 4, blank: 9 });
  assert.deepEqual(stats.parts.map(({ correct, wrong, blank }) => [correct, wrong, blank]), [[3, 3, 0], [3, 1, 4], [0, 0, 5]]);
  assert.equal(stats.parts[2].isSkipped, true);
  const sum = (list, key) => list.reduce((total, item) => total + item[key], 0);
  for (const list of [stats.topics, stats.levels]) assert.deepEqual([sum(list, 'questions'), sum(list, 'correct')], [14, 6]);
  assert.equal(stats.missedOne.length, 2);
  assert.deepEqual(stats.topics.map(({ code, few }) => [code, few]), [['bai-doc', false], ['ham-so', false], ['hinh', true]], 'yếu trước, nhóm dưới 3 câu cuối cùng');
  assert.equal(stats.parts[1].unfinished, 4);
  assert.equal(stats.hasty.length, 3, 'sai mà xem dưới 15 giây');
  assert.equal(stats.slowest[0].seconds, 43);
  assert.equal(stats.slowest.length, 5);
});

test('phần để luyện tiếp: bỏ qua phần không còn quyền', () => {
  assert.equal(weakest(programStats(review)).topic.code, 'bai-doc');
  const locked = { ...review, parts: review.parts.map((item) => ({ ...item, can_practice: item.slot === 1 })) };
  assert.equal(weakest(programStats(locked)).topic.code, 'ham-so');
  assert.equal(weakest(programStats({ ...review, parts: [] })), null);
});

test('nhận xét riêng: thiếu một ý, chưa kịp cuối phần, đọc số liệu; tối đa hai câu', () => {
  const nameOf = (code) => programPart(code).part.shortName;
  const found = programRemarks(programStats(review), nameOf);
  assert.deepEqual(found.map(({ code }) => code), ['thieu_mot_y', 'chua_kip_cuoi']);
  assert.match(found[1].text, /4 câu cuối phần Đọc hiểu/);
  const weakData = { ...review, parts: [part(1, 'tsa-toan', 'dssss', { topic: () => 'a', skill: 'tsa-khoa-hoc-doc-du-lieu' })] };
  assert.deepEqual(programRemarks(programStats(weakData), nameOf).map(({ code }) => code), ['doc_so_lieu']);
  const input = fromProgram({ review, stats: programStats(review), name: 'TSA' });
  assert.deepEqual([input.cau.length, input.giay, input.giay_toi_da, input.tu_nop], [14, 2400, 7200, true]);
  assert.equal(input.cau.filter((item) => item.diem === 1).length, 6);
  assert.equal(fromProgram({ review, stats: programStats({ ...review, parts: [] }), name: 'TSA' }), null);
});

test('so các lần thi: từ lần thứ hai, thiếu phần nào thì phần đó 0 câu', () => {
  const entry = (id, parts) => ({ id, title: `Đề ${id}`, submitted_at: '2027-01-01', parts });
  assert.deepEqual(progressRows({ ...review, history: [entry('a', [])] }), []);
  const rows = progressRows({ ...review, history: [entry('a', [{ slot: 1, correct: 2, questions: 6 }]), entry('b', [{ slot: 1, correct: 4, questions: 6 }, { slot: 2, correct: 5, questions: 8 }])] });
  assert.deepEqual(rows.map((item) => item.rows.map(({ correct, questions }) => `${correct}/${questions}`)), [['2/6', '4/6'], ['0/8', '5/8'], ['0/5', '0/5']]);
});

test('đợt thi kế tiếp và tổng cấu trúc TSA', () => {
  const list = [{ group: 'tsa-thi', name: 'Thi TSA đợt 2', start: '2027-03-10', end: '2027-03-11' }, { group: 'tsa-thi', name: 'Thi TSA đợt 1', start: '2027-01-10', end: '2027-01-11' }];
  const tsa = programByCode('tsa');
  assert.equal(nextRound(tsa, Date.parse('2027-01-05T03:00:00Z'), list).when, 'Còn 5 ngày tới TSA đợt 1');
  assert.match(nextRound(tsa, Date.parse('2027-01-11T03:00:00Z'), list).when, /đang diễn ra/);
  assert.equal(nextRound(tsa, Date.parse('2027-05-01T03:00:00Z'), list), null);
  assert.deepEqual(programTotals(tsa), { questions: 100, minutes: 150 });
});
