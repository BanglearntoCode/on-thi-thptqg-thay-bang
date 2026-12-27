/** Đề đọc hiểu giả, tự viết cho kiểm thử. Có đủ bốn loại phần. Không dùng nội dung đề thật ở đây. */
const options = (...texts) => texts.map((html, index) => ({ id: 'ABCD'[index], html }));

/** Đáp án của câu số n là chữ thứ n, vòng lại sau D: 1 A, 2 B, 3 C, 4 D, 5 A. */
export const keyOf = (number) => 'ABCD'[(number - 1) % 4];
export const QUESTION_COUNT = 8;

/** copies: { mã câu: mã câu gốc }. review: số các câu cần duyệt đáp án. */
export function readingExam(id = 'GIA26-01', { sort = 1, copies = {}, review = [] } = {}) {
  const section = (position, type, passage, first, last) => ({
    id: `${id}-S${position}`, position, type, passage_id: passage && `${id}-${passage}`, first_no: first, last_no: last,
    instruction: `Read the sample text and choose the best answer from ${first} to ${last}.`,
  });
  const question = (number, part, skill, stem, list, arrange = null) => {
    const code = `${id}-Q0${number}`;
    return { id: code, section_id: `${id}-S${part}`, number, skill, stem_html: stem, arrange, options: list, copied_from: copies[code] ?? null };
  };
  const questions = [
    question(1, 1, 'cloze_word', '', options('about', 'of', 'to', 'in')),
    question(2, 1, 'cloze_word', '', options('make', 'do', 'have', 'go')),
    question(3, 2, 'arrange_letter', '', options('a - b - c', 'b - a - c', 'b - c - a', 'c - b - a'), {
      intro: 'Dear Sam,', items: ['See you soon.', 'Thank you for the book.', 'I read it in one day.'].map((html, index) => ({ id: 'abc'[index], html })), outro: 'Kim',
    }),
    question(4, 3, 'cloze_sentence', '', options('which opening last spring', 'opening it to the river every year', 'that they had opened it', 'which opened last spring')),
    question(5, 4, 'detail', 'According to paragraph 1, the garden is <u>near</u> ______.', options('a school', 'a lake', 'a farm', 'a hill')),
    question(6, 4, 'opposite', 'The word <b><u>calm</u></b> in paragraph 1 is OPPOSITE in meaning to ______.', options('quiet', 'noisy', 'warm', 'green')),
    question(7, 4, 'reference', 'The word <b>it</b> in paragraph 2 refers to ______.', options('the gate', 'the path', 'the garden', 'the bench')),
    question(8, 4, 'true_false', 'Which of the following is TRUE according to the passage?', options('The garden closes in summer.', 'Nobody visits the garden.', 'The garden has no trees.', 'Visitors can sit under the trees.')),
  ];
  const paragraph = (html, p) => ({ type: 'paragraph', html, ...(p ? { p } : {}) });
  const exam = {
    exam: { id, sort, title: `Đề giả ${id}`, school: `Trường ${id}`, province: sort % 2 ? 'Hà Tĩnh' : 'Đà Nẵng', round: '', school_year: '2025-2026', duration_minutes: 50, question_count: QUESTION_COUNT, points_per_question: 1.25, status: 'published', source_files: ['gia.pdf'] },
    passages: [
      { id: `${id}-P1`, position: 1, genre: 'leaflet', title: 'Book Club', blocks: [{ type: 'title', html: 'Book Club' }, paragraph('Are you curious {{1}} old stories?'), { type: 'bullet', html: 'Come and {{2}} a talk with <u>friends</u>.' }, { type: 'bullet', html: 'Bring one book &amp; a pen.' }], word_count: 20 },
      { id: `${id}-P2`, position: 2, genre: 'passage', title: '', blocks: [paragraph('The small library, {{4}}, is open every day.')], word_count: 10 },
      { id: `${id}-P3`, position: 3, genre: 'passage', title: 'The Garden', blocks: [{ type: 'title', html: 'The Garden' }, paragraph('The garden is a <b><u>calm</u></b> place near a school.', 1), paragraph('Many people love <b>it</b>. They sit under the trees.', 2)], word_count: 22 },
    ],
    sections: [section(1, 'cloze_word', 'P1', 1, 2), section(2, 'arrangement', null, 3, 3), section(3, 'cloze_sentence', 'P2', 4, 4), section(4, 'reading', 'P3', 5, 8)],
    questions,
  };
  const key = {
    exam_id: id,
    answers: questions.map((item) => ({
      question_id: item.id, correct: keyOf(item.number), explanation: [`<b>${keyOf(item.number)}</b> – ĐÚNG – lời giải giả câu ${item.number}.`, 'Đoạn hai của lời giải.'],
      stem_vi: item.stem_html ? `Bản dịch câu ${item.number}` : '', key_source: 'file', explanation_source: 'file',
      review_status: review.includes(item.number) ? 'can_duyet' : 'ok', review_note: review.includes(item.number) ? 'Đáp án cần xem lại' : '',
    })),
    translations: { [`${id}-P1`]: ['Bản dịch giả bài một.'], [`${id}-P3`]: ['Bản dịch giả đoạn một.', 'Bản dịch giả đoạn hai.'] },
  };
  return { exam, key };
}
