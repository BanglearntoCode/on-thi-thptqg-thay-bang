/** Bộ câu đầu vào giả, đúng khuôn của tệp nguồn thật. Nội dung vô nghĩa, chỉ để kiểm thử. */
const choice = (code, n, topic) => ({ ma: `${code}-${String(n).padStart(2, '0')}`, dang: 'single_choice', do_kho: (n % 4) + 1, chuyen_de: topic, de: `Câu giả ${n} của ${code}, thẻ <a> là chữ`, phuong_an: { A: 'Một', B: 'Hai', C: 'Ba', D: 'Bốn' }, dap_an: 'B', loi_giai: `Lời giải giả ${n}.` });
const set = (code, subject, track, short) => ({ bo: code, mon: subject, dinh_huong: track, cau: [
  ...Array.from({ length: short ? 8 : 10 }, (_, i) => choice(code, i + 1, `${subject} phần ${(i % 3) + 1}`)),
  ...[short ? 9 : 11, short ? 10 : 12].map((n) => ({ ...choice(code, n, `${subject} phần 1`), dang: 'true_false_group', phuong_an: undefined, y: { a: 'Ý một', b: 'Ý hai', c: 'Ý ba', d: 'Ý bốn' }, dap_an: { a: true, b: false, c: true, d: false } })),
  ...(short ? [11, 12] : []).map((n) => ({ ...choice(code, n, `${subject} phần 2`), dang: 'short_answer', phuong_an: undefined, dap_an: '0,12' })),
] });
export const entrySource = () => [set('HH-GIA', 'hoa-hoc', null, true), set('TH-GIA', 'tin-hoc', null, false), set('CN-GIA-CN', 'cong-nghe', 'cong-nghiep', false), set('CN-GIA-NN', 'cong-nghe', 'nong-nghiep', false)];
/** Trả lời đúng mọi câu của một bộ. */
export const rightAnswers = (source) => Object.fromEntries(source.cau.map((item) => [item.ma, item.dang === 'single_choice' ? { option: item.dap_an } : item.dang === 'true_false_group' ? { statements: item.dap_an } : { text: item.dap_an }]));
