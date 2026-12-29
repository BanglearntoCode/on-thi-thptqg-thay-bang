/** Đổi kết quả kiểm tra của máy chủ thành nhãn trên trang Quản lý học liệu. */

export const LIBRARY_STATES = [['todo', 'Cần xử lý'], ['ready', 'Đủ điều kiện'], ['admin_only', 'Chỉ quản trị viên'], ['released', 'Đã phát hành'], ['archived', 'Lưu trữ']];
export const RELEASE_ACTIONS = {
  publish: { label: 'Mở cho học sinh', states: ['ready', 'admin_only'], done: 'đã mở cho học sinh' },
  restrict: { label: 'Chỉ quản trị viên', states: ['ready', 'released'], done: 'chỉ còn quản trị viên thấy' },
  close: { label: 'Đóng lại', states: ['released', 'admin_only'], done: 'đã đóng' },
  archive: { label: 'Lưu trữ', states: ['todo', 'ready', 'admin_only', 'released'], done: 'đã lưu trữ' },
  restore: { label: 'Đưa về bản nháp', states: ['archived'], done: 'đã đưa về bản nháp' },
};

const FORMAT_CODES = ['not_text', 'bad_options', 'type_mismatch', 'type_unsupported', 'wrong_number', 'wrong_count', 'empty_section', 'no_section', 'no_scale', 'old_version', 'not_sealed', 'duplicate'];
const REVIEW_CODES = ['not_approved', 'answer_not_approved', 'rights_pending', 'note_pending', 'source_note_pending', 'no_credit'];

/**
 * Nhãn của một hàng: { key, label, text, state, first, detail }. state: ok (đạt), none (không áp dụng), unknown (chưa kiểm tra), wait (chờ duyệt), bad (lỗi).
 * first là câu đầu tiên có vấn đề, để bấm nhãn là tới đúng câu.
 */
export function libraryLabels(item) {
  const found = (codes) => item.problems.filter((problem) => codes.includes(problem.code));
  const total = item.questions;
  const imageOnly = found(['not_text'])[0]?.count ?? 0;
  const make = (key, label, codes, { good = 'đạt', bad = 'bad', count = true, none, unknown } = {}) => {
    if (none) return { key, label, state: 'none', text: none, first: null, detail: '' };
    const problems = found(codes);
    if (problems.length === 0) return { key, label, state: unknown ? 'unknown' : 'ok', text: unknown ? 'chưa kiểm tra' : good, first: null, detail: '' };
    const most = Math.max(...problems.map((problem) => problem.count));
    const first = problems.find((problem) => problem.first)?.first ?? null;
    return { key, label, state: bad, text: count && first ? `${most} câu` : 'cần xem', first, detail: problems.map((problem) => problem.message).join('. ') };
  };
  const ratio = (code) => `${total - (found([code])[0]?.count ?? 0)}/${total}`;
  if (item.is_generated) return [{ key: 'format', label: 'Đề tự tạo', state: item.release_ok ? 'ok' : 'wait', text: item.release_ok ? 'đủ câu' : 'chưa đủ câu', first: null, detail: item.problems.map((problem) => problem.message).join('. ') }];
  const empty = total === 0;
  const answers = make('answer', 'Đáp án', ['no_answer', 'bad_answer'], { good: ratio('no_answer'), unknown: empty });
  const solutions = make('solution', 'Lời giải', ['no_solution'], { good: ratio('no_solution'), unknown: empty });
  return [
    make('format', 'Định dạng', FORMAT_CODES, { unknown: empty }),
    answers.state === 'bad' ? { ...answers, text: ratio('no_answer') } : answers,
    solutions.state === 'bad' ? { ...solutions, text: ratio('no_solution') } : solutions,
    make('latex', 'LaTeX', ['broken_math'], { none: item.has_math ? undefined : 'không áp dụng', unknown: empty || imageOnly === total }),
    make('figure', 'Hình', ['missing_media'], { good: `${item.figures} câu có hình`, none: item.figures === 0 && found(['missing_media']).length === 0 ? 'không có hình' : undefined }),
    make('flag', 'Cờ chặn', ['open_issue'], { good: 'không có' }),
    make('review', 'Duyệt', REVIEW_CODES, { good: 'đã duyệt', bad: 'wait', unknown: empty }),
  ];
}

/** Đề đang mở mà có vấn đề: lỗi nội dung thì cần đóng lại để sửa, chưa duyệt xong thì nhắc duyệt. */
export function releasedWarning(item) {
  if (item.state !== 'released' || item.release_ok) return null;
  const broken = item.problems.find((problem) => problem.blocking && problem.stage !== 'release');
  const problem = broken ?? item.problems.find((entry) => entry.blocking);
  return { isBroken: Boolean(broken), text: broken ? `Đang mở cho học sinh nhưng có lỗi: ${problem.message}.` : `Đang mở cho học sinh khi chưa duyệt xong: ${problem?.message ?? 'cần xem lại'}.`, first: problem?.first ?? null };
}

/** Khối nội dung của bộ thpt_* dùng đường dẫn ảnh; ô sửa dùng tên ngắn "hinh1". Trả về hai hàm đổi qua lại. */
export function figureNames(groups) {
  const figures = [...new Map(groups.flat().filter((block) => block.kind === 'media').map((block) => [block.path, block])).values()];
  const names = new Map(figures.map((block, index) => [block.path, `hinh${index + 1}`]));
  const byName = new Map(figures.map((block, index) => [`hinh${index + 1}`, block]));
  return {
    names: [...byName.keys()],
    toEdit: (blocks) => blocks.map((block) => (block.kind === 'media' ? { kind: 'media', media_id: names.get(block.path) } : block)),
    fromEdit: (blocks) => blocks.map((block) => {
      if (block.kind === 'formula') return { kind: 'text', text: `$${block.latex}$` };
      if (block.kind !== 'media') return block;
      if (!byName.has(block.media_id)) throw new Error(`Không có hình tên ${block.media_id} trong câu này`);
      return byName.get(block.media_id);
    }),
  };
}
