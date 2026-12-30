/** Nhập gói đề của kỳ thi riêng: từ chối gói lỗi, ghi, nhập lại, sửa, hoàn tác, chặn đề trùng. Gói giả tự đặt; đặt PROGRAM_PACKAGE để chạy thêm với gói thật. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import { programPackage, WEBP } from '../../tests/fixtures/program-package.mjs';
import { importPackage } from '../../tools/import-content.mjs';
import { findDuplicates, overlapLines, readProgram, toSteps } from '../../tools/import-program.mjs';
import { createDatabase } from './database.mjs';

let db; let rows;
const uploads = new Map();
const client = {
  rpc: (name, args) => db.transaction(async (tx) => {
    const keys = Object.keys(args);
    await tx.exec('set local role service_role');
    return (await tx.query(`select public.${name}(${keys.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`, keys.map((key) => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key])))).rows[0].v;
  }),
  hash: async (bucket, name) => uploads.get(name) ?? null,
  upload: async (bucket, name, data) => { uploads.set(name, createHash('sha256').update(data).digest('hex')); },
};
const save = (exams, media) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'goi-gia-'));
  exams.forEach((exam, index) => writeFileSync(path.join(folder, `de-${String(index + 1).padStart(2, '0')}.json`), JSON.stringify(exam)));
  writeFileSync(path.join(folder, 'hinh.webp'), WEBP);
  writeFileSync(path.join(folder, 'media.json'), JSON.stringify(media ?? [{ id: 'h01', file: 'hinh.webp', width: 40, height: 30, sha256: createHash('sha256').update(WEBP).digest('hex'), alt: 'Hình giả' }]));
  return folder;
};
async function load(exams, batch, apply = true) {
  const content = readProgram(save(exams));
  assert.deepEqual(content.problems, []);
  const totals = await importPackage({ client, content: toSteps(content, batch, findDuplicates(content.exams)), apply, log: () => {} });
  return Object.fromEntries(Object.entries(totals).map(([kind, { insert, update, skip, error }]) => [kind, [insert, update, skip, error]]));
}
const undo = (batch, apply = true) => client.rpc('undo_program_import', { p_batch: batch, p_apply: apply });
const picture = async () => JSON.stringify(await rows(`select q.external_id, q.review_status, q.level, q.group_position, v.stem, v.answer_input, k.answer, s.content, x.payload_hash, x.review,
    (select jsonb_agg(t.code order by t.code) from private.question_topics o join public.topics t on t.id = o.topic_id where o.question_id = q.id) as topics, g.stimulus,
    (select jsonb_agg(jsonb_build_array(e.code, i.position, i.question_version_id = q.current_version_id) order by e.code) from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id) as exams
  from private.questions q join private.question_extras x on x.question_id = q.id join private.question_versions v on v.id = q.current_version_id join private.answer_keys k on k.question_version_id = v.id join private.solutions s on s.question_version_id = v.id
  left join private.question_group_versions g on g.id = v.group_version_id order by 1`));

before(async () => { ({ db, rows } = await createDatabase()); });

describe('kiểm tra gói', () => {
  const problems = (change, media) => { const exams = programPackage(1); change(exams[0]); return readProgram(save(exams, media)).problems.join('\n'); };
  const math = (exam, type) => exam.parts[0].questions.find((question) => question.type === type);
  test('gói giả đúng chuẩn thì không có lỗi', () => assert.equal(problems(() => {}), ''));
  for (const [name, pattern, change, media] of [
    ['thiếu nguồn', /thiếu nguồn/, (exam) => { delete exam.parts[0].questions[0].source; }],
    ['nguồn không khai báo', /thiếu nguồn/, (exam) => { exam.sources = []; }],
    ['thiếu đáp án', /thiếu đáp án/, (exam) => { exam.parts[0].questions[0].answer = {}; }],
    ['thiếu lời giải', /thiếu lời giải/, (exam) => { exam.parts[0].questions[0].solution = []; }],
    ['thiếu câu', /có 39 câu, phải là 40/, (exam) => { exam.parts[0].questions.pop(); }],
    ['công thức hỏng', /công thức lỗi/, (exam) => { exam.parts[0].questions[0].stem = [{ kind: 'text', text: '$\\frac{1$' }]; }],
    ['thiếu dấu đóng', /thiếu dấu \$ đóng/, (exam) => { exam.parts[0].questions[0].stem = [{ kind: 'text', text: 'Tính $x' }]; }],
    ['số phức', /số phức/, (exam) => { exam.parts[0].questions[0].stem = [{ kind: 'text', text: 'Cho số phức z' }]; }],
    ['thiếu hình', /thiếu hình h99/, (exam) => { exam.parts[0].questions[0].stem.push({ kind: 'media', media_id: 'h99' }); }],
    ['sai mã băm', /sai mã băm/, () => {}, [{ id: 'h01', file: 'hinh.webp', width: 40, height: 30, sha256: '0'.repeat(64), alt: 'x' }]],
    ['ô trống lệch', /ô trống trong đề khác/, (exam) => { math(exam, 'fill_blank').blanks = ['1', '2', '3']; }],
    ['thiếu thẻ', /số thẻ ít hơn số ô/, (exam) => { const question = math(exam, 'drag_drop'); question.options = question.options.slice(0, 1); question.answer.blanks = { 1: ['c1'], 2: ['c1'] }; }],
    ['bảy ý', /1 đến 6 ý/, (exam) => { const question = math(exam, 'true_false_group'); question.statements = 'abcdefg'.split('').map((key) => ({ key, content: [{ kind: 'text', text: key }] })); }],
    ['chủ đề lạ', /không có chủ đề/, (exam) => { exam.parts[0].questions[0].topics = ['so-phuc']; }],
    ['bài đọc chưa phân loại', /chưa phân loại/, (exam) => { delete exam.parts[1].groups[0].field; }],
    ['trùng mã', /trùng mã/, (exam) => { exam.parts[0].questions[1].id = exam.parts[0].questions[0].id; }],
  ]) test(`từ chối: ${name}`, () => assert.match(problems(change, media), pattern));
});

describe('ghi vào ngân hàng', () => {
  test('chạy thử không ghi gì; ghi thật rồi nhập lại thì không có dòng thứ hai', async () => {
    const exams = programPackage(2);
    await load(exams, 'dot-1', false);
    assert.equal((await rows('select count(*)::integer as n from private.question_extras'))[0].n, 0);
    assert.deepEqual(await load(exams, 'dot-1'), { source: [3, 0, 0, 0], media: [1, 0, 0, 0], program_group: [20, 0, 0, 0], program_question: [200, 0, 0, 0], program_exam: [6, 0, 0, 0], program_set: [2, 0, 0, 0], program_duplicate: [0, 0, 0, 0] });
    assert.deepEqual(await load(exams, 'dot-1'), { source: [0, 0, 3, 0], media: [0, 0, 1, 0], program_group: [0, 0, 20, 0], program_question: [0, 0, 200, 0], program_exam: [0, 0, 6, 0], program_set: [0, 0, 2, 0], program_duplicate: [0, 0, 0, 0] });
    const report = await client.rpc('program_report', { p_program: 'tsa' });
    assert.deepEqual(Object.values(report).map((row) => [row.questions, row.answers, row.solutions, row.media_missing]), [[40, 40, 40, 0], [20, 20, 20, 0], [40, 40, 40, 0], [40, 40, 40, 0], [20, 20, 20, 0], [40, 40, 40, 0]]);
    assert.equal((await rows("select count(*)::integer as n from public.exams where status <> 'draft' and code like 'GIA27%'"))[0].n, 0);
  });

  test('câu chưa soát ở trạng thái cần duyệt, soát rồi thì chờ duyệt theo đợt; đủ cả hai loại thì đề phát hành được', async () => {
    const waiting = async () => (await rows("select count(*) filter (where review_status = 'needs_review')::integer as waiting, count(*) filter (where review_status = 'normalized')::integer as ready from private.questions q join private.question_extras x on x.question_id = q.id"))[0];
    const exams = programPackage(2);
    assert.deepEqual(await waiting(), { waiting: 20, ready: 180 });
    const before = await picture();
    const approve = (batch) => rows('select private.batch_approve_standard($1, $2, $3) as v', [batch, 'Kiểm thử', ['GIA27-01-P1']]);
    for (const question of exams.flatMap((exam) => exam.parts.flatMap((part) => part.questions))) if (question.check === 'tu_giai') question.review = { result: 'khop', at: '2026-12-30' };
    assert.deepEqual((await load(exams, 'dot-2')).program_question, [0, 20, 180, 0]);
    assert.deepEqual(await waiting(), { waiting: 0, ready: 200 });
    await approve('duyet-gia');
    await rows("update public.exams set status = 'published' where code = 'GIA27-01-P1'");
    await assert.rejects(undo('dot-2'), /đang mở/);
    await rows("update public.exams set status = 'draft' where code = 'GIA27-01-P1'");
    await rows("select private.undo_batch('duyet-gia')");
    await assert.rejects(undo('dot-1'), /đợt nhập sau/);
    assert.deepEqual(await undo('dot-2'), { question: { added: 0, changed: 20 } });
    assert.equal(await picture(), before);
  });

  test('sửa nội dung, đáp án, ngữ liệu và thứ tự câu rồi hoàn tác thì trở về đúng bản cũ', async () => {
    const before = await picture();
    const exams = programPackage(2);
    const [math, reading] = exams[0].parts;
    math.questions[0].answer = { option: 'C' };
    math.questions[1].stem[0].text += ' (bản sửa)';
    reading.groups[0].stimulus.push({ kind: 'text', text: '[9] Đoạn thêm.' });
    [math.questions[2], math.questions[3]] = [{ ...math.questions[3], number: 3 }, { ...math.questions[2], number: 4 }];
    const totals = await load(exams, 'dot-3');
    assert.deepEqual([totals.program_group, totals.program_question, totals.program_exam], [[0, 1, 19, 0], [0, 12, 188, 0], [0, 1, 5, 0]]);
    assert.notEqual(await picture(), before);
    assert.deepEqual(await undo('dot-3', false), { group: { added: 0, changed: 1 }, question: { added: 0, changed: 12 }, exam: { added: 0, changed: 1 } });
    await undo('dot-3');
    assert.equal(await picture(), before);
    await assert.rejects(load(exams, 'dot-3'), /đã hoàn tác/);
  });

  test('không đổi dạng của câu đã nhập', async () => {
    const exams = programPackage(2);
    const question = exams[0].parts[0].questions.find((item) => item.type === 'single_choice');
    Object.assign(question, { type: 'multiple_choice', answer: { options: ['A', 'B'] } });
    assert.equal((await load(exams, 'dot-4', false)).program_question[3], 1);
  });
});

describe('câu trùng', () => {
  test('trùng hẳn thì dùng chung một câu; quá 20% thì không phát hành được', async () => {
    const exams = programPackage(4);
    const copy = (count) => { for (let index = 0; index < count; index += 1) exams[3].parts[0].questions[index] = { ...structuredClone(exams[2].parts[0].questions[index]), id: exams[3].parts[0].questions[index].id }; };
    copy(9);
    const near = exams[3].parts[0].questions[20];
    near.stem = structuredClone(exams[2].parts[0].questions[20].stem);
    near.stem[0].text = `${near.stem[0].text} Thêm.`;
    if (near.options) near.options = structuredClone(exams[2].parts[0].questions[20].options);
    const duplicates = findDuplicates(readProgram(save(exams)).exams);
    assert.equal(duplicates.exact.size, 9);
    assert.ok(overlapLines(duplicates).some((line) => /^Đề 4, Toán: trùng nhiều nhất 2[25].*QUÁ MỨC/.test(line)), overlapLines(duplicates).join('\n'));
    const totals = await load(exams, 'dot-5');
    assert.deepEqual([totals.program_question[0], totals.program_exam[0], totals.program_duplicate[0]], [191, 6, duplicates.near.length]);
    const findings = async () => (await rows("select f.message from public.exams e cross join lateral private.exam_findings(e.id) f where e.code = 'GIA27-04-P1' and f.code = 'overlap'")).map((row) => row.message);
    assert.match((await findings())[0], /mức cho phép là 20%/);
    assert.equal((await rows("select count(*)::integer as n from private.exam_items i join public.exams e on e.id = i.exam_id where e.code = 'GIA27-04-P1'"))[0].n, 40);
    await undo('dot-5');
    assert.equal((await rows("select count(*)::integer as n from public.exams where code like 'GIA27-04%'"))[0].n, 0);
    copy(4);
  });

  test('so được với câu của môn tốt nghiệp', async () => assert.deepEqual(await client.rpc('program_bank_duplicates', { p_exam: 'GIA27-01-P1', p_apply: true }), []));
});

test('gói thật', { skip: !process.env.PROGRAM_PACKAGE }, async () => {
  const content = readProgram(process.env.PROGRAM_PACKAGE);
  assert.deepEqual(content.problems, []);
  const totals = await importPackage({ client, content: toSteps(content, 'that', findDuplicates(content.exams)), apply: true, log: () => {} });
  assert.ok(Object.values(totals).every((count) => count.error === 0));
  const report = await client.rpc('program_report', { p_program: 'tsa' });
  for (const [code, row] of Object.entries(report).filter(([key]) => key.startsWith('TSA27'))) assert.deepEqual([row.questions, row.answers, row.solutions, row.media_missing], [code.endsWith('P2') ? 20 : 40, row.questions, row.questions, 0], code);
  const findings = await rows("select f.code, count(*)::integer as n, min(f.question_code) as example from public.exams e cross join lateral private.exam_findings(e.id) f where e.code like 'TSA27%' and f.stage = 'technical' group by 1");
  console.log(findings);
  assert.deepEqual(findings.filter((row) => row.code !== 'near_duplicate'), []);
});
