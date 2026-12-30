/** Dạng câu mới và cách chấm. Phần đầu chứng minh cách chấm đề tốt nghiệp không đổi khi thêm migration này. Dữ liệu giả. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { createSet, grantSet, SAMPLES } from '../../tests/fixtures/program-set.mjs';
import { createDatabase } from './database.mjs';

const STUDENT = '00000000-0000-0000-0000-0000000000a1';
const WHOLE = { points_per_question: 1, all_or_nothing: true };
const TYPES = Object.keys(SAMPLES);
let db; let rows; let paper;

const grade = async (type, key, response, scoring = WHOLE) => (await rows('select is_correct as ok, points::float, detail from private.grade_answer($1, $2, $3, $4)', [type, JSON.stringify(key), JSON.stringify(response), JSON.stringify(scoring)]))[0];
const call = (name, args) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: STUDENT, aal: 'aal1' })]);
  await tx.exec('set local role authenticated');
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].v;
});

before(async () => {
  ({ db, rows } = await createDatabase());
  await db.exec(readFileSync(new URL('fixtures.sql', import.meta.url), 'utf8'));
  paper = await createSet(rows, { plan: [TYPES, TYPES, TYPES] });
  await grantSet(rows, STUDENT);
});

describe('đề tốt nghiệp', () => {
  test('chấm và điểm tối đa giống hệt trước khi có dạng câu mới', async () => {
    const old = await createDatabase({ until: '20261230140000' });
    const statements = { a: true, b: false, c: true, d: false };
    const tf = [{}, null, false, true].flatMap((a) => [null, true, false].flatMap((b) => [true, false].flatMap((c) => [null, false, true].map((d) => ({ statements: Object.fromEntries(Object.entries({ a: a === null || typeof a === 'boolean' ? a : null, b, c, d }).filter(([, v]) => v !== null)) })))));
    const cases = [
      ...tf.map((response) => ['true_false_group', { statements }, response]),
      ...[{ option: 'A' }, { option: 'B' }, {}].map((response) => ['single_choice', { option: 'B' }, response]),
      ...['1,5', '1.5', ' 1,50 ', '−1,5', '15', '', 'x'].map((text) => ['short_answer', { accepted: ['1,5'] }, { text }]),
    ];
    const scorings = [{ points_per_question: 0.25, true_false_scale: [0.1, 0.25, 0.5, 1] }, { points_per_question: 1, true_false_scale: [0.25, 0.5, 0.75, 1] }];
    const sql = 'select g.is_correct, g.points::text, g.detail, private.max_points($1, $4)::text as top from private.grade_answer($1, $2, $3, $4) g';
    for (const scoring of scorings) {
      for (const [type, key, response] of cases) {
        const values = [type, key, response, scoring].map((value) => (typeof value === 'string' ? value : JSON.stringify(value)));
        assert.deepEqual(await rows(sql, values), await old.rows(sql, values), values.join(' '));
      }
    }
  });
});

describe('cách chấm', () => {
  test('mẫu của cả năm dạng: đúng được 1 điểm, sai một ý được 0', async () => {
    for (const [type, { answer, right, wrong }] of Object.entries(SAMPLES)) {
      assert.deepEqual([(await grade(type, answer, right)).ok, (await grade(type, answer, right)).points], [true, 1], type);
      assert.deepEqual([(await grade(type, answer, wrong)).ok, (await grade(type, answer, wrong)).points], [false, 0], type);
      assert.deepEqual([(await grade(type, answer, {})).ok, (await grade(type, answer, {})).points], [false, 0], `${type} bỏ trống`);
      assert.equal((await rows('select private.max_points($1, $2)::float as v', [type, JSON.stringify(WHOLE)]))[0].v, 1);
    }
  });

  test('nhiều đáp án: chọn thừa cũng sai, chi tiết ghi rõ phương án thừa và sót', async () => {
    const result = await grade('multiple_choice', { options: ['A', 'C'] }, { options: ['A', 'D'] });
    assert.deepEqual([result.ok, result.detail], [false, { options: { A: true, C: false, D: false } }]);
    assert.equal((await grade('multiple_choice', { options: ['A', 'C'] }, { options: ['A', 'B', 'C'] })).ok, false);
  });

  test('đúng sai từ một đến sáu ý', async () => {
    for (const size of [1, 2, 5, 6]) {
      const statements = Object.fromEntries('abcdef'.slice(0, size).split('').map((key, index) => [key, index % 2 === 0]));
      assert.equal((await grade('true_false_group', { statements }, { statements })).points, 1);
      const almost = await grade('true_false_group', { statements }, { statements: { ...statements, a: false } });
      assert.deepEqual([almost.points, almost.detail.statements.a], [0, false]);
    }
  });

  test('điền ô: bỏ qua hoa thường, khoảng trắng, dấu phẩy hay chấm; phân biệt dấu tiếng Việt', async () => {
    const same = async (accepted, given) => (await grade('fill_blank', { blanks: { 1: [accepted] } }, { blanks: { 1: given } })).ok;
    for (const [accepted, given] of [['6,6', '6.6'], ['6.6', '6,60'], ['-2', '−2'], ['biến đổi khí hậu', '  Biến  đổi KHÍ hậu '], ['Huế', 'Huế'.normalize('NFD')]]) assert.equal(await same(accepted, given), true, `${accepted} | ${given}`);
    for (const [accepted, given] of [['biến đổi', 'bien doi'], ['má', 'mà'], ['6,6', '66'], ['100', '100 người'], ['a', '']]) assert.equal(await same(accepted, given), false, `${accepted} | ${given}`);
    assert.deepEqual((await grade('fill_blank', { blanks: { 1: ['1'], 2: ['2'] } }, { blanks: { 2: '2' } })).detail, { blanks: { 1: false, 2: true } });
  });
});

describe('làm bài', () => {
  let part; let items;
  before(async () => {
    part = await call('start_attempt', { p_exam: paper.exams[0], p_client_id: randomUUID() });
    ({ items } = await call('attempt_content', { p_attempt: part }));
  });
  const save = (type, answer) => call('save_response', { p_attempt: part, p_item: items.find((item) => item.type === type).id, p_answer: answer, p_revision: 0 });

  test('nội dung gửi xuống không có đáp án', () => {
    assert.deepEqual(items.map((item) => item.type), TYPES);
    for (const item of items) assert.ok(!('answer_key' in item) && !JSON.stringify(item).includes('accepted') && !('reuse_options' in item));
  });

  test('máy chủ từ chối câu trả lời sai dạng', async () => {
    for (const [type, answer] of [
      ['multiple_choice', { options: 'A' }], ['multiple_choice', { options: ['Z'] }], ['multiple_choice', { option: 'A' }],
      ['fill_blank', { blanks: { 9: 'x' } }], ['fill_blank', { blanks: { 1: 'x'.repeat(101) } }], ['fill_blank', { blanks: { 1: 5 } }], ['fill_blank', { blanks: [] }],
      ['drag_drop', { blanks: { 1: 'zz' } }], ['drag_drop', { blanks: { 1: 'c1', 2: 'c1' } }],
    ]) await assert.rejects(save(type, answer), /không hợp lệ|một lần/, `${type} ${JSON.stringify(answer)}`);
  });

  test('gỡ hết thẻ hoặc phương án thì câu thành bỏ trống', async () => {
    for (const [type, answer] of [['multiple_choice', { options: [] }], ['drag_drop', { blanks: { 1: null, 2: '' } }], ['fill_blank', { blanks: { 1: '  ' } }]]) {
      await save(type, answer);
      const [row] = await rows('select r.answer from public.responses r where r.attempt_item_id = $1', [items.find((item) => item.type === type).id]);
      assert.deepEqual(row.answer, {}, type);
    }
  });
});

describe('kiểm tra câu và đáp án trước khi phát hành', () => {
  const version = async (type) => (await rows('select v.id from private.question_versions v join private.questions q on q.id = v.question_id where q.type = $1 and q.external_id like $2 limit 1', [type, 'gia-%']))[0].id;

  test('câu mẫu đạt; đáp án thiếu ô, thẻ lạ hay phương án lặp thì bị báo', async () => {
    for (const type of TYPES) assert.deepEqual((await rows('select private.structure_problems($1) || private.answer_problems($1) as v', [await version(type)]))[0].v, [], type);
    const problems = async (type, answer) => (await rows('select private.answer_shape_problems($1, $2) as v', [await version(type), JSON.stringify({ type, ...answer })]))[0].v.length;
    for (const [type, answer] of [
      ['multiple_choice', { options: [] }], ['multiple_choice', { options: ['A', 'A'] }], ['multiple_choice', { options: ['A', 'Q'] }], ['multiple_choice', {}],
      ['drag_drop', { blanks: { 1: ['c1'] } }], ['drag_drop', { blanks: { 1: ['c1'], 2: ['zz'] } }], ['drag_drop', { blanks: { 1: ['c1'], 2: [] } }], ['drag_drop', {}],
    ]) assert.equal(await problems(type, answer), 1, `${type} ${JSON.stringify(answer)}`);
  });

  test('kéo thả ít thẻ hơn ô chỉ được phép khi thẻ dùng lại được', async () => {
    const id = await version('drag_drop');
    await db.transaction(async (tx) => {
      await tx.exec("set local session_replication_role = replica");
      await tx.query("delete from private.question_parts where question_version_id = $1 and key in ('c1', 'c2')", [id]);
      const check = async () => (await tx.query('select private.structure_problems($1) as v', [id])).rows[0].v;
      assert.match((await check())[0], /số thẻ không ít hơn số ô/);
      await tx.query(`update private.question_versions set answer_input = '{"reuse_options": true}' where id = $1`, [id]);
      assert.deepEqual(await check(), []);
      assert.equal((await tx.query('select private.question_payload($1) as v', [id])).rows[0].v.reuse_options, true);
      assert.deepEqual((await tx.query(`select private.clean_response('drag_drop', $1, '{"blanks":{"1":"c3","2":"c3"}}') as v`, [id])).rows[0].v, { blanks: { 1: 'c3', 2: 'c3' } });
      await tx.rollback();
    });
  });
});

test('luyện tập của môn tốt nghiệp giữ thang cũ, môn của kỳ thi riêng tính theo cả câu', async () => {
  const scoring = async (code) => (await rows('select private.default_scoring(id) as v from public.subjects where code = $1', [code]))[0].v;
  assert.deepEqual(await scoring('toan'), { points_per_question: 1, true_false_scale: [0.25, 0.5, 0.75, 1] });
  assert.deepEqual(await scoring('tsa-toan'), WHOLE);
});
