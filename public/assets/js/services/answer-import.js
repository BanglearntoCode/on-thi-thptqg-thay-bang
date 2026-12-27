/** Đọc bảng đáp án dán từ Excel hoặc tệp JSON thành các dòng gửi lên máy chủ. */

/** Đ/S viết liền hoặc cách nhau: "ĐSĐS", "Đ S Đ S", "đúng sai đúng sai". Trả về null nếu không phải. */
export function parseTrueFalse(text) {
  const words = text.normalize('NFC').toLowerCase().replace(/đúng/g, 'đ').replace(/sai/g, 's').replace(/[\s,;/-]+/g, '');
  if (!/^[đds]{4}$/.test(words)) return null;
  return Object.fromEntries([...words].map((letter, index) => ['abcd'[index], letter !== 's']));
}

function parseAnswer(text) {
  const value = text.trim();
  if (/^[a-d]$/i.test(value)) return value.toUpperCase();
  return parseTrueFalse(value) ?? value;
}

/** Cột: mã câu, đáp án, lời giải (tùy chọn). Ngăn bằng tab (dán từ Excel) hoặc dấu | . */
export function parseAnswerRows(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) {
    return JSON.parse(trimmed).map((row) => ({ question_id: row.question_id ?? row.id, question_version: row.question_version ?? 1, answer: row.answer, explanation: row.explanation ?? '' }));
  }
  return trimmed.split(/\r?\n/).filter((line) => line.trim()).map((line) => line.split(/\t|\|/).map((cell) => cell.trim()))
    .filter(([id]) => /\d/.test(id)) // bỏ dòng tiêu đề
    .map(([id, answer = '', explanation = '', version = '']) => ({ question_id: id, question_version: Number(version) || 1, answer: parseAnswer(answer), explanation }));
}

/** Đọc đáp án từ ô nhập theo dạng câu, trả về dạng lưu trong database. Ném lỗi khi thiếu. */
export function buildAnswer(type, form) {
  if (type === 'single_choice') {
    if (!form.option) throw new Error('Chọn một phương án đúng');
    return { type, option: form.option };
  }
  if (type === 'true_false_group') {
    if (Object.values(form.statements).some((value) => typeof value !== 'boolean')) throw new Error('Chọn Đúng hoặc Sai cho mọi ý');
    return { type, statements: form.statements };
  }
  const accepted = form.text.split('\n').map((line) => line.trim()).filter(Boolean);
  if (accepted.length === 0) throw new Error('Nhập ít nhất một đáp án');
  return { type, accepted };
}
