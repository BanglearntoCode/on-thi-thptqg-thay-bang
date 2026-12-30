/** Buổi thi thử chung: thi-thu.html?buoi=<mã>. Quy tắc và vào phòng, chờ kết quả, bảng xếp hạng. Đề chỉ được tải ở phòng thi. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, emptyState, field, linkButton } from '../components/ui.js';
import { getSession } from '../repositories/auth-repository.js';
import { getMock, getMockResult, hideInMock, joinMock } from '../repositories/mock-repository.js';
import { attemptUrl } from '../services/access-service.js';
import { randomNickname } from '../services/challenge-service.js';
import { formatNumber, formatScore } from '../services/format.js';
import { GRADE_SECONDS, leaveText, secondsTo, showTime, showWhen } from '../services/mock-service.js';
import { loginPath, mockPath, plansPath, readingResultPath, resultPath } from '../services/navigation.js';
import { getVisibleSubjects } from '../services/subject-service.js';
import { mockReminder } from './push-panel.js';
import { resultReview } from './result-review.js';
import { params, runPage, section, setTitle } from './shell.js';

const id = params.get('buoi');
const NAME_KEY = 'on-thi-biet-danh';
const savedName = () => { try { return localStorage.getItem(NAME_KEY); } catch { return null; } };
const saveName = (name) => { try { localStorage.setItem(NAME_KEY, name); } catch { /* bộ nhớ bị tắt */ } };
const clientId = crypto.randomUUID(); // bấm lại khi mạng lỗi vẫn là cùng một lượt
const canFill = () => Boolean(document.fullscreenEnabled);

/** Tải lại trang khi tới mốc. Rải ngẫu nhiên vài giây để cả phòng không gọi máy chủ cùng lúc. */
function reloadAt(mock, value, loadedAt, spread = 3) {
  const wait = Math.max(1, secondsTo(mock, value, loadedAt)) + Math.random() * spread;
  if (wait < 86_400) setTimeout(() => location.reload(), wait * 1000);
}

/** Đếm ngược tới giờ mở, cập nhật mỗi giây khi còn dưới một giờ. */
function countdown(mock, loadedAt) {
  const host = el('b', { class: 'mock-count' });
  const draw = () => {
    const left = Math.max(0, Math.ceil(secondsTo(mock, mock.opens_at, loadedAt)));
    const [days, hours, minutes] = [Math.floor(left / 86_400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60];
    host.textContent = left < 3600 ? `${minutes} phút ${left % 60} giây` : days > 0 ? `${days} ngày ${hours} giờ` : `${hours} giờ ${minutes} phút`;
  };
  draw();
  setInterval(draw, 1000);
  return el('p', {}, 'Còn ', host, ' nữa là mở phòng thi. Trang tự chuyển khi tới giờ.');
}

const rules = (mock) => el('ul', { class: 'rules' },
  el('li', {}, `Mọi bạn làm cùng một đề, cùng giờ, trong ${mock.minutes} phút. Mỗi bạn một lượt, không trừ vào lượt luyện đề.`),
  el('li', {}, `Vào phòng muộn nhất lúc ${showTime(mock.entry_until)}. Vào muộn không được bù giờ, bài kết thúc lúc ${showTime(mock.closes_at)}.`),
  el('li', {}, canFill() ? 'Phòng thi bật toàn màn hình. Thoát toàn màn hình hoặc chuyển sang tab, ứng dụng khác thì đề bị che tới khi bạn bấm quay lại.' : 'Chuyển sang tab hoặc ứng dụng khác thì đề bị che tới khi bạn bấm quay lại.'),
  el('li', {}, `Rời quá ${mock.leave_limit} lần thì bài vẫn được chấm và có điểm, chỉ không vào bảng xếp hạng. Rời dưới 3 giây không tính.`),
  el('li', {}, 'Mất mạng, tải lại trang hay hết pin thì vào lại, làm tiếp đúng bài đang dở.'),
  el('li', {}, `Điểm, thứ hạng, đáp án và lời giải mở sau ${showTime(mock.closes_at)}, khi mọi bạn đã thi xong.`));

function joinForm(mock) {
  const name = el('input', { type: 'text', maxlength: 20, autocomplete: 'off', required: true, value: savedName() ?? randomNickname() });
  const hidden = el('input', { type: 'checkbox' });
  const agree = el('input', { type: 'checkbox' });
  return el('div', { class: 'form' }, field('Biệt danh trên bảng xếp hạng', name, 'Đừng dùng tên thật. Bạn khác chỉ thấy biệt danh và điểm.'),
    el('label', { class: 'check' }, hidden, 'Không hiện tôi trên bảng xếp hạng'), el('label', { class: 'check' }, agree, 'Tôi đã đọc và đồng ý với quy tắc'),
    actionButton('Vào phòng thi', async () => {
      if (!agree.checked) throw new Error('Bạn đánh dấu đồng ý với quy tắc trước nhé');
      const attempt = await joinMock(id, clientId, name.value, hidden.checked);
      saveName(name.value.trim());
      location.assign(siteUrl(attemptUrl(attempt)));
    }));
}

function openPart(mock, loadedAt, isSignedIn) {
  const { mine } = mock;
  if (mine?.submitted_at) {
    reloadAt(mock, mock.closes_at, loadedAt, GRADE_SECONDS);
    return el('div', { class: 'panel' }, el('h2', {}, 'Đã nộp bài'), el('p', {}, `Kết quả mở lúc ${showTime(mock.closes_at)}, khi mọi bạn đã thi xong. Trang tự chuyển khi tới giờ.`), el('p', { class: 'hint' }, leaveText(mine.leaves, mock.leave_limit)));
  }
  if (mine) return el('div', { class: 'panel' }, el('h2', {}, 'Bài của bạn đang dở'), el('p', {}, `Đồng hồ vẫn chạy, bài kết thúc lúc ${showTime(mock.closes_at)}.`), el('p', { class: 'hint' }, leaveText(mine.leaves, mock.leave_limit)), linkButton(attemptUrl({ engine: mine.engine, id: mine.attempt }), 'Vào lại phòng thi'));
  if (secondsTo(mock, mock.entry_until, loadedAt) <= 0) return el('div', { class: 'panel' }, el('h2', {}, 'Đã hết hạn vào phòng'), el('p', {}, `Hạn vào phòng là ${showTime(mock.entry_until)}. Hẹn bạn buổi sau nhé.`));
  if (!isSignedIn) return el('div', { class: 'panel' }, el('h2', {}, 'Phòng thi đang mở'), el('p', {}, 'Bạn đăng nhập để vào thi.'), linkButton(loginPath(mockPath(id)), 'Đăng nhập'));
  if (!mock.allowed) return planOnly();
  return el('div', { class: 'panel' }, el('h2', {}, 'Phòng thi đang mở'), joinForm(mock));
}
const planOnly = () => el('div', { class: 'panel' }, el('p', {}, 'Buổi thi này dành cho học sinh có mã học của môn.'), linkButton(plansPath, 'Xem gói học', 'button--plain'));

const bars = (mock) => {
  const most = Math.max(...mock.spread, 1);
  const step = Number(mock.max_score) / 10;
  const mine = Math.min(9, Math.floor(mock.score / step));
  return el('div', { class: 'panel' }, el('h2', {}, 'Phân bố điểm'), el('ol', { class: 'mock-bars' }, mock.spread.map((count, index) => el('li', { 'data-me': index === mine, 'aria-label': `Từ ${formatNumber(index * step)} đến ${formatNumber((index + 1) * step)} điểm: ${count} bạn${index === mine ? ', có bạn' : ''}` },
    el('span', { class: 'mock-bars__count', 'aria-hidden': 'true' }, count || ''), el('span', { class: 'mock-bars__bar', 'aria-hidden': 'true', vars: { '--size': `${(count / most) * 100}%` } }), el('small', { 'aria-hidden': 'true' }, formatNumber(index * step))))),
  el('p', { class: 'hint' }, `Mỗi cột là một khoảng ${formatNumber(step)} điểm, tính trên ${mock.ranked} bài. Cột đậm là khoảng điểm của em.`));
};

async function resultPart(first, subject) {
  const host = el('div', { class: 'study-stack' });
  const review = await resultReview({ attempt: first.mine.attempt, subject, fallback: { text: 'Xem lời giải', path: fullPath(first.mine) } });
  const draw = (mock) => {
    const place = mock.is_ranked ? `Hạng ${mock.place} trong ${mock.ranked} bạn` : mock.answered === 0 ? 'Bài bỏ trống nên không xếp hạng' : 'Không xếp hạng vì rời màn hình quá số lần';
    host.replaceChildren(...[
      el('div', { class: 'panel mock-score' }, el('div', {}, el('p', { class: 'mock-score__value' }, formatScore(mock.score, mock.max_score)), el('p', {}, place)), linkButton(fullPath(mock.mine), 'Xem đáp án và lời giải')),
      mock.board.length > 0 ? el('div', { class: 'panel' }, el('h2', {}, 'Mười hạng đầu'), el('ol', { class: 'mock-board' }, mock.board.map((row) => el('li', { 'data-me': row.is_me }, el('b', {}, row.place), el('span', {}, row.nickname), row.is_me ? badge('Bạn', 'active') : null, el('span', { class: 'mock-board__score' }, formatNumber(row.score))))),
        mock.is_ranked ? actionButton(mock.mine.is_hidden ? 'Hiện tôi trên bảng' : 'Ẩn tôi khỏi bảng', async () => draw(await hideInMock(id, !mock.mine.is_hidden)), { variant: 'button--small button--plain' }) : null) : null,
      mock.spread ? bars(mock) : null, review,
      el('details', { class: 'panel' }, el('summary', {}, el('h2', {}, 'Tỉ lệ làm đúng từng câu')), el('ol', { class: 'mock-rates' }, mock.questions.map((item) => el('li', {}, el('span', {}, `Câu ${item.position}`), el('b', {}, `${Math.round((item.right * 100) / item.total)}%`)))))].filter(Boolean));
  };
  draw(first);
  return host;
}
const fullPath = (mine) => (mine.engine === 'reading' ? readingResultPath(mine.attempt) : resultPath(mine.attempt));

await runPage(async () => {
  if (!id) return [section(emptyState('Thiếu mã buổi thi', 'Bạn mở buổi thi từ trang chủ nhé.', linkButton('index.html', 'Về trang chủ')))];
  const [mock, subjects, session] = await Promise.all([getMock(id), getVisibleSubjects(), getSession()]);
  const loadedAt = performance.now();
  const subject = subjects.find((item) => item.code === mock.subject);
  setTitle(`Thi thử chung môn ${subject.name}`);
  const head = [el('h1', {}, `Thi thử chung môn ${subject.name}`), el('p', { class: 'lead' }, `${showWhen(mock.opens_at)}, ${mock.minutes} phút`)];
  if (mock.state === 'cancelled') return [section(...head, alertBox('Buổi thi này đã hủy.'))];
  if (mock.state === 'closed') return [section(...head, mock.mine ? await resultPart(await getMockResult(id), subject) : emptyState('Buổi thi đã kết thúc', 'Bạn không dự buổi thi này.', linkButton('index.html', 'Về trang chủ')))];
  if (mock.state === 'grading') {
    setTimeout(() => location.reload(), (GRADE_SECONDS + Math.random() * 5) * 1000);
    return [section(...head, el('p', { role: 'status' }, 'Hết giờ, hệ thống đang chấm bài của cả phòng. Trang tự mở kết quả sau ít giây.'))];
  }
  if (mock.state === 'waiting') reloadAt(mock, mock.opens_at, loadedAt);
  return [section(...head, el('div', { class: 'study-stack' },
    mock.state === 'waiting' ? el('div', { class: 'panel' }, countdown(mock, loadedAt), session && !mock.allowed ? planOnly() : null, session && mock.allowed && secondsTo(mock, mock.opens_at, loadedAt) > 1800 ? mockReminder(mock) : null) : openPart(mock, loadedAt, Boolean(session)),
    mock.mine?.submitted_at ? null : el('div', { class: 'panel' }, el('h2', {}, 'Quy tắc'), rules(mock))))];
}, { needsLogin: false, isStudy: false });
