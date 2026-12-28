/** Đề và chuyên đề dạng ảnh giả, tự viết cho kiểm thử. Không dùng nội dung đề thật ở đây. */
const CREDIT = 'Tác Giả Giả';
const WIDTH = 542;
const word = (x, y, width = 40) => [x, y, width, 9, 0.3];
const paragraph = (y, count = 8) => ({ t: 'p', w: Array.from({ length: count }, (_, index) => word(4 + index * 60, y)) });

export const KEYS = ['A', 'B', 'C', 'TFFT', '-4.41', '12'];
const TYPES = ['single_choice', 'single_choice', 'single_choice', 'true_false', 'short_answer', 'short_answer'];

function question(examId, number, type, skill, auto, width = 2) {
  const id = `${examId}-Q${String(number).padStart(width, '0')}`;
  const letters = { single_choice: 'ABCD', true_false: 'abcd', short_answer: '' }[type];
  const section = { single_choice: 1, true_false: 2, short_answer: 3 }[type];
  const figure = number % 3 === 0 ? [{ t: 'f', b: [150, 40, 200, 90] }] : [];
  return {
    id, section_id: `${examId}-S${section}`, number, skill, stem_html: '', arrange: null, copied_from: null, skill_auto: auto,
    content: { img: `toan/${examId}/${id}.webp`, w: WIDTH, h: 260, stem: [paragraph(10), paragraph(24, 5), ...figure], text: `Đề giả câu ${number}` },
    options: [...letters].map((key, index) => ({ id: key, blocks: [paragraph(150 + index * 20, type === 'single_choice' ? 1 : 7)], text: `Phương án ${key}` })),
  };
}

const section = (examId, position, type, first, last) => ({ id: `${examId}-S${position}`, position, type, passage_id: null, first_no: first, last_no: last, instruction: `Phần giả ${position}.` });
const answers = (questions, keyOf) => questions.map((item) => {
  const correct = keyOf(item);
  return {
    question_id: item.id, correct, explanation: correct ? [`Lời giải giả câu ${item.number}`] : [], stem_vi: '', key_source: correct ? 'de_xuat' : 'chua_co',
    explanation_source: correct ? 'bien_soan' : 'khong_co', review_status: 'can_duyet', review_note: '',
  };
});
const meta = (id, kind, count, extra) => ({
  id, title: `Đề giả ${id}`, school: '', province: '', round: '', school_year: '2025-2026', question_count: count, points_per_question: 0.25, status: 'published', source_files: ['gia.pdf'],
  subject: 'toan', kind, credit: CREDIT, collection: '', duration_minutes: null, course: kind === 'exam' ? 'toan-de-thi-2026' : 'toan-theo-chuyen-de-2026', ...extra,
});

/** Đổi một đề giả sang dạng chữ và công thức: câu 1 có bảng, câu 3 có hình riêng, câu 4 có hình trong ý d. */
export function textExam(id = 'GIAT-03', options = {}) {
  const item = imageExam(id, { sort: 5003, collection: 'chuan', proposed: [1, 2, 3, 4, 5, 6], ...options });
  const figure = (question, index) => ({ kind: 'media', path: `toan/${id}/${question.id}.h${index}.webp`, width: 600, height: 300, alt: 'Hình giả' });
  for (const question of item.exam.questions) {
    question.content.format = 'text';
    question.content.blocks = [{ kind: 'text', text: `Câu giả số $${question.number}$, tính $\\dfrac{1}{x}$ khi $x<2$.` }];
    if (question.number === 1) question.content.blocks.push({ kind: 'table', header: ['Nhóm', '$[1;2)$'], rows: [['Tần số', '$5$']] }, { kind: 'text', text: 'Đoạn sau bảng.' });
    if (question.number === 3) question.content.blocks.push(figure(question, 1));
    question.options.forEach((option, index) => { option.content = [{ kind: 'text', text: `$${index + 1}\\%$` }]; });
    if (question.number === 4) question.options[3].content.push(figure(question, 1));
  }
  item.key.answers.forEach((answer) => { answer.explanation = ['Hướng giải: dùng $x &lt; 2$.', 'Kiến thức: Phân số.']; });
  return item;
}

/** Đề 6 câu đủ ba dạng. proposed: số các câu có đáp án đề xuất. */
export function imageExam(id = 'GIAT-01', { sort = 5001, collection = 'truong', proposed = [] } = {}) {
  const questions = TYPES.map((type, index) => question(id, index + 1, type, 'toan_cd08', true));
  return {
    exam: { exam: meta(id, 'exam', 6, { sort, collection, duration_minutes: 90 }), lessons: [], questions, sections: [section(id, 1, 'single_choice', 1, 3), section(id, 2, 'true_false', 4, 4), section(id, 3, 'short_answer', 5, 6)] },
    key: { exam_id: id, translations: {}, answers: answers(questions, (item) => (proposed.includes(item.number) ? KEYS[item.number - 1] : null)) },
  };
}

/** Chuyên đề 22 câu trắc nghiệm (hai bộ luyện) và một bài lý thuyết. Mọi đáp án đề xuất là A. */
export function imageTopic(id = 'GIAT-CD01') {
  const questions = Array.from({ length: 22 }, (_, index) => question(id, index + 1, 'single_choice', 'toan_cd01', false, 3));
  return {
    exam: {
      exam: meta(id, 'topic', 22, { sort: 4001, title: 'Chuyên đề giả' }), questions, sections: [section(id, 1, 'single_choice', 1, 22)],
      lessons: [{ id: `${id}-LT01`, position: 1, title: 'Bài lý thuyết giả', pages: [1, 2].map((page) => ({ img: `toan/${id}/${id}-LT01-0${page}.webp`, w: WIDTH, h: 300 })) }],
    },
    key: { exam_id: id, translations: {}, answers: answers(questions, () => 'A') },
  };
}
