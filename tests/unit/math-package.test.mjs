/** Dựng gói Toán từ lời giải và bảng độ phủ. Nội dung giả, tự viết. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { addLessons, blocksOf, buildExam, buildPackage, plainText } from '../../tools/build-math-package.mjs';
import { coverage, findIssues, fingerprint, rates, toCsv } from '../../tools/check-coverage.mjs';

const EXAM = 'TOAN-CD07';
const item = (number, extra = {}) => ({
  id: `${EXAM}-Q${String(number).padStart(3, '0')}`, type: 'short_answer', form: 'CD07-01', topic: 'toan_cd07', stem: `Câu giả số $${number}$, tính $\\displaystyle\\int\\limits_0^{${number}}x\\,\\mathrm dx$ với $x\\ne0$.`,
  options: {}, figure: '', answer: `${number},5`, idea: 'Tính khi $x<2$.', steps: ['Bước một.'], statements: null, wrong_options: null, conclusion: 'Xong.', knowledge: ['Kiến thức giả.'], common_mistake: '', quick_way: '', check: 'Thử lại.', confidence: 'chac', issue: '', ...extra,
});
const frame = { exam: { id: EXAM, kind: 'topic', question_count: 0 }, sections: [{ id: `${EXAM}-S1`, type: 'short_answer', position: 1, first_no: 1, last_no: 5, instruction: 'Trả lời ngắn.' }], lessons: [] };
const image = { width: 1084, height: 200, figures: [] };
const build = (items) => buildPackage({ frame: { base: [], frames: [structuredClone(frame)] }, solutions: [{ questions: items }], images: Object.fromEntries(items.map((entry) => [entry.id, image])) })[0];
const five = () => build([1, 2, 3, 4, 5].map((number) => item(number)));
const check = (exam, ledger) => findIssues({ exams: [exam], expected: { [EXAM]: 5 }, ledger, hasImage: () => true });
const ledgerOf = (exam) => Object.fromEntries(exam.exam.questions.map((question) => [question.id, { hash: fingerprint(question), method: 'thử' }]));

describe('dựng gói', () => {
  test('bảng, hình và chữ nhiều dòng đúng thứ tự; hệ phương trình không bị tách', () => {
    const figure = { kind: 'media', path: 'a' };
    const system = '$\\begin{cases}x+y=1\\\\x-y=3\\end{cases}$';
    assert.deepEqual(blocksOf(`Cho hệ ${system}.\n[hình]\n| $x$ | $1$ |\n|---|:---:|\n| $y$ | $-2$ |\nHỏi gì?`, [figure]),
      [{ kind: 'text', text: `Cho hệ ${system}.` }, figure, { kind: 'table', header: ['$x$', '$1$'], rows: [['$y$', '$-2$']] }, { kind: 'text', text: 'Hỏi gì?' }]);
    assert.deepEqual(blocksOf('Đề.', [figure]), [{ kind: 'text', text: 'Đề.' }, figure]);
    assert.throws(() => blocksOf('[hình]'), /không có hình/);
    assert.equal(plainText('Góc $60^\\circ$, $x=\\dfrac12$'), 'Góc 60°, x=1/2');
  });
  test('đáp án dấu phẩy, lời giải an toàn, hình trong phương án', () => {
    const { exam, key } = five();
    assert.equal(key.answers[0].correct, '1.5');
    assert.equal(key.answers[0].explanation[0], 'Hướng giải: Tính khi $x&lt;2$.');
    assert.deepEqual([exam.exam.question_count, exam.questions[4].content.img, exam.questions[4].content.h], [5, `toan/${EXAM}/${EXAM}-Q005.webp`, 100]);
    const choice = item(1, { type: 'single_choice', options: { A: '[hình]', B: '$1$.', C: '$2$.', D: '$3$.' }, answer: 'A', wrong_options: { B: 'x', C: 'y', D: 'z' } });
    const built = buildExam({ ...structuredClone(frame), sections: [{ ...frame.sections[0], type: 'single_choice' }] }, [choice], { [choice.id]: { ...image, figures: [{ part: 'A', path: 'h1', width: 10, height: 10 }] } }, {});
    assert.equal(built.exam.questions[0].options[0].content[0].kind, 'media');
  });
  test('thiếu một số ở giữa thì dừng; câu lỗi không có đáp án; câu thêm mở phần mới', () => {
    assert.throws(() => build([item(1), item(3)]), /thiếu câu trước TOAN-CD07-Q003/);
    const broken = build([item(1, { answer: null, confidence: 'khong_giai_duoc', issue: 'thiếu dữ kiện' })]).key.answers[0];
    assert.deepEqual([broken.correct, broken.key_source, broken.review_note], [null, 'chua_co', 'Đề lỗi, chưa có đáp án: thiếu dữ kiện']);
    const more = build([...[1, 2, 3, 4, 5].map((number) => item(number)), item(6, { type: 'true_false', options: { a: '1', b: '2', c: '3', d: '4' }, answer: 'TFTF', statements: { a: { answer: true, reason: 'x' } } })]);
    assert.deepEqual(more.exam.sections.map((section) => [section.type, section.first_no, section.last_no]), [['short_answer', 1, 5], ['true_false', 6, 6]]);
  });
  test('câu thay chỉ nhận chỗ của câu gốc bị lỗi, cùng kiểu cùng dạng; mã giữ nguyên, ghi rõ là câu biên soạn', () => {
    const items = [item(1), item(2, { answer: null, confidence: 'khong_giai_duoc', issue: 'thiếu dữ kiện' })];
    const swap = (list) => buildPackage({ frame: { base: [], frames: [structuredClone(frame)] }, solutions: [{ questions: items }], images: Object.fromEntries(items.map((entry) => [entry.id, image])), replacements: list })[0];
    const { exam, key } = swap([item(2, { stem: 'Câu giả thay thế.', answer: '7' })]);
    assert.deepEqual([exam.questions.length, exam.questions[1].id, exam.questions[1].content.source, exam.questions[1].content.img], [2, items[1].id, 'bien_soan', undefined]);
    assert.deepEqual([key.answers[1].correct, key.answers[1].key_source], ['7', 'de_xuat']);
    assert.match(key.answers[1].review_note, /thay câu gốc bị lỗi \(thiếu dữ kiện\)/);
    assert.throws(() => swap([item(1)]), /không bị lỗi/);
    assert.throws(() => swap([item(2, { form: 'CD07-02' })]), /khác dạng/);
    assert.throws(() => swap([item(9)]), /Không có câu gốc/);
  });
});

describe('độ phủ phát hiện ba lỗi cố ý', () => {
  const good = five();
  const ledger = ledgerOf(good);
  test('gói đúng thì không có vấn đề', () => assert.deepEqual(check(good, ledger), []));
  test('bỏ câu 3 rồi lặp câu 2 cho đủ tổng: chỉ ra đúng mã bị thiếu và mã lặp', () => {
    const exam = structuredClone(good);
    exam.exam.questions[2] = structuredClone(exam.exam.questions[1]);
    assert.equal(exam.exam.questions.length, 5);
    const issues = check(exam, ledger).map(({ id, kind }) => `${id.slice(-4)} ${kind}`);
    for (const wanted of ['Q003 thieu_cau', 'Q002 lap_ma', 'Q002 trung_noi_dung']) assert.ok(issues.includes(wanted), wanted);
  });
  for (const [name, from, to] of [['bỏ điều kiện x khác 0', ' với $x\\ne0$', ''], ['đổi cận trên tích phân', '_0^{4}', '_0^{5}']]) {
    test(`${name}: công thức vẫn đúng cú pháp nhưng câu rơi về chưa đối chiếu`, () => {
      const exam = structuredClone(good);
      const [block] = exam.exam.questions[3].content.blocks;
      assert.ok(block.text.includes(from));
      block.text = block.text.replace(from, to);
      assert.deepEqual(check(exam, ledger).map(({ id, kind, block: blocked }) => [id, kind, blocked]), [[`${EXAM}-Q004`, 'chua_doi_chieu', true]]);
    });
  }
});

test('một dạng chỉ đạt khi có bài học, bài luyện và bài đánh giá; bốn tỷ lệ tách riêng', () => {
  const topic = addLessons(five(), [{ exam: EXAM, title: 'Bài giả', text: 'Nội dung $x$.' }]);
  assert.equal(topic.exam.lessons[0].id, `${EXAM}-LT01`);
  const scope = { source: { name: 'Nguồn giả' }, curriculum: [{ id: 'A', title: 'A', forms: ['CD07-01', 'CD07-02'] }, { id: 'B', title: 'Thiếu hẳn', forms: [] }], lessons: { 'CD07-01': [`${EXAM}-LT01`] } };
  const forms = { toan_cd07: { forms: { 'CD07-01': 'Một', 'CD07-02': 'Hai' } } };
  const rows = coverage({ exams: [topic], scope, forms, formOf: new Map(topic.exam.questions.map(({ id }) => [id, 'CD07-01'])), issues: [], lessons: new Set([`${EXAM}-LT01`]) });
  assert.deepEqual(rows.map((row) => row.blockers), [['thiếu bài đánh giá'], ['thiếu bài lý thuyết', 'thiếu bài luyện', 'thiếu bài đánh giá'], ['nguồn không có nội dung này']]);
  assert.deepEqual(rates({ exams: [topic], rows, issues: [] }), { phu_chuong_trinh: [0, 3], chuan_hoa_bai_hoc: [1, 1], chuan_hoa: [5, 5], da_kiem_duyet: [0, 5], duoc_phat_hanh: [0, 5] });
  assert.match(toCsv([{ a: ['x', 'y'], b: 'có "dấu"' }], ['a', 'b']), /"x y","có ""dấu"""/);
});
