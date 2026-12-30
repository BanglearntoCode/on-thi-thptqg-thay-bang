/** Gói giả định dạng thay-bang-ky-thi-1: đủ số câu, đủ năm dạng, câu tự đặt. */

const text = (value) => [{ kind: 'text', text: value }];
export const WEBP = Buffer.concat([Buffer.from('RIFF0000WEBPVP8 '), Buffer.alloc(40, 7)]);
// Từ ngẫu nhiên cố định theo hạt giống, để các câu không giống nhau.
const words = (seed, count) => { let state = seed * 7919 + 13; return Array.from({ length: count }, () => { state = (state * 48271) % 2147483647; return `${'bcdghklmnt'[state % 10]}${'aeiou'[(state >> 4) % 5]}${'mnptc'[(state >> 7) % 5]}${(state >> 10) % 97}`; }).join(' '); };
const KINDS = ['single_choice', 'fill_blank', 'true_false_group', 'drag_drop', 'multiple_choice'];

function body(type, seed) {
  const say = (count, extra = 0) => words(seed * 31 + extra, count);
  const list = (keys) => keys.map((key, index) => ({ key, content: text(say(4, index + 1)) }));
  if (type === 'single_choice') return { stem: text(`${say(9)} $x^{${seed}}$?`), options: list(['A', 'B', 'C', 'D']), answer: { option: 'ABD'[seed % 3] } };
  if (type === 'multiple_choice') return { stem: text(say(9)), options: list(['A', 'B', 'C', 'D']), answer: { options: ['A', 'C'] } };
  if (type === 'true_false_group') return { stem: text(say(9)), statements: list(['a', 'b', 'c']), answer: { statements: { a: true, b: false, c: seed % 2 === 0 } } };
  if (type === 'fill_blank') return { stem: text(`${say(9)} [[1]] và [[2]].`), blanks: ['1', '2'], answer: { blanks: { 1: [`${seed},5`], 2: ['Hà Nội'] } } };
  return { stem: text(`${say(9)} [[1]] rồi [[2]].`), blanks: ['1', '2'], options: list(['c1', 'c2', 'c3']), answer: { blanks: { 1: ['c2'], 2: ['c1'] } } };
}

export const programPackage = (count, code = 'GIA27') => Array.from({ length: count }, (_, at) => {
  const exam = at + 1;
  const two = String(exam).padStart(2, '0');
  const part = (slot, subject, minutes, size, perGroup, letter, topic, field) => {
    const groups = perGroup ? Array.from({ length: size / perGroup }, (_, index) => ({ id: `gia${two}-${letter}-g${index + 1}`, kind: slot === 2 ? 'reading' : 'shared_context', title: `Bài giả ${words(exam * 100 + slot * 10 + index, 2)}`, field: field(index), stimulus: [...text(`[1] ${words(exam * 1000 + slot * 100 + index, 40)}`), { kind: 'table', header: ['x', 'y'], rows: [['1', '$2$']] }] })) : [];
    return { slot, subject, minutes, groups, questions: Array.from({ length: size }, (_, index) => {
      const type = KINDS[index % 5];
      return { id: `gia${two}-${letter}-${String(index + 1).padStart(2, '0')}`, number: index + 1, type, ...(perGroup ? { group: groups[Math.floor(index / perGroup)].id } : {}), ...body(type, exam * 10000 + slot * 1000 + index),
        solution: text(`Lời giải giả ${exam} ${index}.`), topics: [topic], level: ['nhan_biet', 'thong_hieu', 'van_dung'][index % 3], level_status: 'tam', check: index % 10 === 5 ? 'tu_giai' : 'khop_hai_noi', source: { id: 'nguon-gia', exam, question: index + 1 } };
    }) };
  };
  const parts = [part(1, 'tsa-toan', 60, 40, 0, 't', 'ham-so', () => null), part(2, 'tsa-doc-hieu', 30, 20, 10, 'd', 'doc-hieu', (index) => ['khoa-hoc', 'van-hoc'][index]), part(3, 'tsa-khoa-hoc', 60, 40, 5, 'k', 'vat-ly', () => 'vat-ly')];
  if (exam === 1) parts[0].questions[0].stem.push({ kind: 'media', media_id: 'h01' });
  return { format: 'thay-bang-ky-thi-1', program: 'tsa', set: { code: `${code}-${two}`, title: `Đề giả số ${exam}` }, sources: [{ id: 'nguon-gia', title: 'Nguồn giả', rights_note: 'Dữ liệu kiểm thử' }], parts };
});
