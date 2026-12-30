/** Luyện từng phần có lời giải ngay, thời gian từng câu và phần chấm chi tiết của kỳ thi riêng. Dữ liệu giả, số liệu so với phép đếm riêng. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { createSet, grantSet, SAMPLES } from '../../tests/fixtures/program-set.mjs';
import { createDatabase } from './database.mjs';

const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const [STUDENT, OTHER, ADMIN] = ['a1', 'a2', 'd1'].map(user);
const FIVE = ['single_choice', 'multiple_choice', 'true_false_group', 'fill_blank', 'drag_drop'];
let db; let rows; let paper;

const call = (userId, name, args = {}) => db.transaction(async (tx) => {
  const keys = Object.keys(args);
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, aal: userId === ADMIN ? 'aal2' : 'aal1' })]);
  await tx.exec('set local role authenticated');
  return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].v;
});
const content = (attempt, who = STUDENT) => call(who, 'attempt_content', { p_attempt: attempt });
const save = (attempt, item, answer, revision = 0, who = STUDENT) => call(who, 'save_response', { p_attempt: attempt, p_item: item.id, p_answer: answer, p_revision: revision });
const submit = (attempt) => call(STUDENT, 'submit_attempt', { p_attempt: attempt });
const practice = (exam = paper.exams[0], who = STUDENT) => call(who, 'start_part_practice', { p_exam: exam, p_client_id: randomUUID() });

before(async () => {
  const database = await createDatabase();
  ({ db, rows } = database);
  await db.exec(readFileSync(new URL('fixtures.sql', import.meta.url), 'utf8'));
  paper = await createSet(rows, { plan: [FIVE, FIVE, [...FIVE, ...FIVE]] });
  await grantSet(rows, STUDENT);
});

describe('luyện từng phần', () => {
  test('không có đồng hồ; xem lời giải một câu thì câu đó khóa, câu khác vẫn kín; tải lại trang vẫn thấy lời giải', async () => {
    const attempt = await practice();
    const { items, expires_at: expires, mode } = await content(attempt);
    assert.deepEqual([expires, mode], [null, 'practice']);
    await save(attempt, items[2], SAMPLES.true_false_group.wrong);
    const review = await call(STUDENT, 'check_item', { p_attempt: attempt, p_item: items[2].id });
    assert.deepEqual([review.is_correct, review.detail, review.answer.statements.b], [false, { statements: { a: true, b: false, c: true } }, false]);
    assert.match(JSON.stringify(review.solution), /Lời giải giả/);
    assert.equal((await save(attempt, items[2], SAMPLES.true_false_group.right, 1)).status, 'conflict');
    const again = await content(attempt);
    assert.deepEqual(again.items.map((item) => Boolean(item.review)), [false, false, true, false, false]);
    assert.deepEqual(again.items[2].answer, SAMPLES.true_false_group.wrong);
    await call(STUDENT, 'check_item', { p_attempt: attempt, p_item: items[4].id });
    await submit(attempt);
    assert.equal(Number((await call(STUDENT, 'attempt_result', { p_attempt: attempt })).score), 0);
    await assert.rejects(call(STUDENT, 'check_item', { p_attempt: attempt, p_item: items[0].id }), /đã nộp/);
  });

  test('bài tính giờ, phần trong lượt trọn bộ, bài của người khác đều không xem được lời giải khi đang làm', async () => {
    const timed = await call(STUDENT, 'start_attempt', { p_exam: paper.exams[1], p_client_id: randomUUID() });
    const [item] = (await content(timed)).items;
    await assert.rejects(call(STUDENT, 'check_item', { p_attempt: timed, p_item: item.id }), /chế độ luyện tập/);
    assert.equal(await practice(paper.exams[1]), timed, 'đang dở bài tính giờ thì về đúng bài đó');
    assert.equal((await content(timed)).mode, 'timed');
    await assert.rejects(call(OTHER, 'check_item', { p_attempt: timed, p_item: item.id }), /Không tìm thấy/);
    await submit(timed);
    const set = await call(STUDENT, 'start_set', { p_set: paper.code, p_client_id: randomUUID() });
    const part = await call(STUDENT, 'enter_set_part', { p_attempt: set, p_slot: 1 });
    await assert.rejects(call(STUDENT, 'check_item', { p_attempt: part, p_item: (await content(part)).items[0].id }), /chế độ luyện tập/);
    await call(STUDENT, 'stop_set', { p_attempt: set });
    await assert.rejects(practice(paper.exams[0], OTHER), /chưa được cấp quyền/);
    await rows("update public.exams set code = 'GIA-TN' where id = (select e.id from public.exams e join public.subjects s on s.id = e.subject_id where s.program_id is null limit 1)");
    await assert.rejects(practice('GIA-TN'), /Không tìm thấy phần thi/, 'đề tốt nghiệp không có chế độ này');
  });
});

describe('chấm chi tiết', () => {
  let set; let parts; let review;
  before(async () => {
    set = await call(STUDENT, 'start_set', { p_set: paper.code, p_client_id: randomUUID() });
    parts = [];
    for (const slot of [1, 2, 3]) {
      const part = await call(STUDENT, 'enter_set_part', { p_attempt: set, p_slot: slot });
      parts.push(part);
      const { items } = await content(part);
      // Phần 1 đúng hết; phần 2 mỗi câu nhiều ý sai đúng một ý; phần 3 bỏ trống năm câu cuối.
      for (const [index, item] of items.entries()) if (slot < 3 || index < 5) await save(part, item, SAMPLES[item.type][slot === 2 ? 'wrong' : 'right']);
      await rows('alter table public.attempts disable trigger guard_attempt');
      await rows("update public.attempts set started_at = started_at - interval '10 minutes' where id = $1", [part]);
      await rows('alter table public.attempts enable trigger guard_attempt');
      const send = (seconds, flagged) => call(STUDENT, 'save_activity', { p_attempt: part, p_rows: items.map((item) => ({ item: item.id, seconds, visits: 2, changes: 1, flagged })) });
      await send(40, true);
      await send(25, false); // gói tới muộn: thời gian không lùi
      await call(STUDENT, 'save_activity', { p_attempt: part, p_rows: [{ item: items[0].id, seconds: 999999, visits: 1, changes: 1, flagged: true }] });
      if (slot === 1) assert.equal((await content(part)).items[1].activity.seconds, 40);
      await assert.rejects(call(STUDENT, 'save_activity', { p_attempt: part, p_rows: [{ item: items[0].id, seconds: -5, visits: 1, changes: 1, flagged: true }] }), /không hợp lệ/);
      await submit(part);
      if (slot < 3) {
        const early = await call(STUDENT, 'program_review', { p_set: set });
        assert.deepEqual([early.open, early.parts, early.history], [false, [], []], 'chưa xong cả bộ thì không có số liệu');
        assert.doesNotMatch(JSON.stringify(await call(STUDENT, 'attempt_result', { p_attempt: part })), /"missed|"evidence"|"is_correct"/);
        await assert.rejects(call(STUDENT, 'program_review', { p_attempt: part }), /Không tìm thấy/);
      }
    }
    review = await call(STUDENT, 'program_review', { p_set: set });
  });

  test('số câu đúng, sai, bỏ trống và sai đúng một ý khớp với phép đếm riêng', () => {
    const of = (slot) => review.parts[slot - 1].items;
    const count = (list, key) => list.filter((item) => item[key]).length;
    assert.deepEqual(review.parts.map((part) => [part.questions, count(part.items, 'correct'), count(part.items, 'blank'), count(part.items, 'missed_one')]), [[5, 5, 0, 0], [5, 0, 0, 4], [10, 5, 5, 0]]);
    // Trắc nghiệm một đáp án chỉ có một ý nên không gọi là mất vì thiếu một ý.
    assert.deepEqual(of(2).map((item) => [item.type, item.missed_one]), FIVE.map((type) => [type, type !== 'single_choice']));
    assert.deepEqual(review.plan.map((part) => part.questions), [5, 5, 10]);
  });

  test('tổng theo chủ đề và theo mức bằng đúng số câu của đề', () => {
    const items = review.parts.flatMap((part) => part.items);
    assert.equal(items.length, 20);
    assert.ok(items.every((item) => item.topic?.title && item.level));
    const sum = (key) => [...Map.groupBy(items, key).values()].reduce((total, list) => total + list.length, 0);
    assert.deepEqual([sum((item) => item.topic.code), sum((item) => item.level)], [20, 20]);
  });

  test('thời gian không vượt quá thời gian của bài, cờ đánh dấu lấy lần cuối', () => {
    const [first, second] = review.parts[0].items;
    assert.ok(first.seconds >= 600 && first.seconds < 700, String(first.seconds));
    assert.deepEqual([second.seconds, first.flagged, second.flagged], [40, true, false]);
    assert.ok(review.parts[0].seconds >= 600);
  });

  test('chọn thiếu và chọn thừa đều nói rõ; lời giải có mức, thời gian, tỷ lệ làm đúng khi đủ 30 em', async () => {
    const read = async () => (await call(STUDENT, 'attempt_result', { p_attempt: parts[1] })).items[1];
    const item = await read();
    assert.deepEqual([item.detail, item.share, item.seconds, item.level], [{ options: { A: true, C: false } }, null, 40, 'thong_hieu']);
    await rows('insert into private.question_stats (question_version_id, answered, correct) select i.question_version_id, 40, 10 from private.attempt_items i where i.attempt_id = $1', [parts[1]]);
    assert.deepEqual((await read()).share, { answered: 40, correct: 10 });
    const [{ detail, is_correct: correct }] = await rows(`select * from private.grade_answer('multiple_choice', '{"options": ["A", "C"]}', '{"options": ["A", "B", "C"]}', '{"points_per_question": 1, "all_or_nothing": true}')`);
    assert.deepEqual([correct, detail], [false, { options: { A: true, B: false, C: true } }]);
  });

  test('thống kê đêm chỉ tính lượt đầu của mỗi em và bỏ câu để trống', async () => {
    await rows('delete from private.question_stats');
    await rows('select private.refresh_question_stats()');
    const stats = await rows('select z.answered, z.correct from private.question_stats z join private.attempt_items i on i.question_version_id = z.question_version_id where i.attempt_id = $1 order by i.position', [parts[2]]);
    assert.deepEqual(stats, Array.from({ length: 5 }, () => ({ answered: 1, correct: 1 })), 'năm câu bỏ trống không có thống kê');
  });

  test('đề thứ hai có lịch sử để so sánh; người khác không xem được', async () => {
    assert.equal(review.history.length, 1);
    const again = await call(STUDENT, 'start_set', { p_set: paper.code, p_client_id: randomUUID() });
    for (const slot of [1, 2, 3]) {
      const part = await call(STUDENT, 'enter_set_part', { p_attempt: again, p_slot: slot });
      const { items } = await content(part);
      await save(part, items[0], SAMPLES.single_choice.right);
      await submit(part);
    }
    const { history } = await call(STUDENT, 'program_review', { p_set: again });
    assert.deepEqual(history.map((entry) => entry.parts.map((part) => `${part.correct}/${part.questions}`)), [['5/5', '0/5', '5/10'], ['1/5', '1/5', '1/10']]);
    await assert.rejects(call(OTHER, 'program_review', { p_set: set }), /Không tìm thấy/);
    await assert.rejects(call(OTHER, 'program_review', { p_attempt: parts[0] }), /Không tìm thấy/);
  });

  test('luyện chủ đề yếu: tối đa 10 câu của đúng chủ đề, bấm lại không tạo thêm; không có quyền thì báo', async () => {
    const [{ id: course }] = await rows("select id from public.courses where code = 'tsa-khoa-hoc-gia'");
    const topic = review.parts[2].items[0].topic.code;
    await rows("insert into public.course_topics (course_id, topic_id, subject_id) select $1, id, subject_id from public.topics where code = $2 on conflict do nothing", [course, topic]);
    await rows("update public.courses set position = -1 where id = $1", [course]);
    const args = { p_attempt: parts[2], p_topic: topic, p_client_id: randomUUID() };
    const created = await call(STUDENT, 'start_program_practice', args);
    assert.equal(await call(STUDENT, 'start_program_practice', args), created);
    const { items, expires_at: expires } = await content(created);
    assert.equal(expires, null);
    assert.ok(items.length >= 3 && items.length <= 10);
    await submit(created);
    assert.equal((await call(STUDENT, 'program_review', { p_attempt: created })).kind, 'part');
    await rows('delete from public.access_rules where student_id = $1', [STUDENT]);
    await assert.rejects(call(STUDENT, 'start_program_practice', { ...args, p_client_id: randomUUID() }), /chưa được cấp quyền/);
  });
});
