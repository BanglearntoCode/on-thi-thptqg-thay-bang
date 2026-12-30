/** Mục Sao lưu của quản trị: tình trạng các bản trên Google Drive, tạo khóa, đổi mã và các bước thiết lập một lần. */
import { el, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, download, emptyState, field } from '../components/ui.js';
import { SUPABASE } from '../config/runtime.js';
import { getBackupState } from '../repositories/admin-repository.js';
import { activateCode, checkKeyFile, createKeyFile, describeBackup } from '../services/backup-service.js';
import { formatDateTime, formatNumber } from '../services/format.js';
import { formatSize } from '../services/usage-service.js';

const STATES = { none: ['Chưa thiết lập', ''], waiting: ['Đang chờ bản đầu tiên', ''], ok: ['Đang chạy tốt', 'active'], late: ['Quá 36 giờ chưa có bản mới', 'danger'] };
const RUN_STATES = { done: ['Đạt', 'active'], failed: ['Lỗi', 'danger'], running: ['Đang chạy', ''] };

/** Chép chữ, đổi nhãn nút trong hai giây. */
function copyButton(label, load, variant = 'button--plain') {
  const wrap = actionButton(label, async () => {
    try { await navigator.clipboard.writeText(await load()); } catch { throw new Error('Trình duyệt không cho chép, bạn thử lại hoặc dùng Chrome'); }
    const button = wrap.querySelector('button');
    button.textContent = 'Đã chép';
    setTimeout(() => { button.textContent = label; }, 2000);
  }, { variant });
  return wrap;
}
const loadFile = async (name) => {
  const response = await fetch(siteUrl(`assets/sao-luu/${name}`));
  if (!response.ok) throw new Error('Không tải được mã');
  return (await response.text()).replace('__DIA_CHI__', `${SUPABASE.url}/functions/v1/sao-luu`);
};

const codeBox = (code, reload) => el('section', { class: 'panel', id: 'ma-truy-cap' }, el('h2', {}, 'Mã truy cập'), el('p', {}, 'Mã chỉ hiện một lần. Bạn chép và dán vào Google ở bước 4, không gửi cho ai.'),
  el('p', {}, el('code', { class: 'backup-code' }, code)), el('div', { class: 'intro__actions' }, copyButton('Chép mã truy cập', async () => code, ''), actionButton('Đã nhập xong, ẩn mã', reload, { variant: 'button--plain' })));

/** Tạo khóa: tải tệp về, chọn lại đúng tệp đó, rồi máy chủ mới nhận khóa mới. */
function keyPanel(state, area) {
  const hasKey = state.key !== null;
  const steps = el('div', {});
  const start = actionButton(hasKey ? 'Tạo khóa mới' : 'Tạo khóa và tải tệp về', async () => {
    const pair = await createKeyFile();
    download(pair.name, pair.text);
    const message = el('div', {});
    const input = el('input', { type: 'file', accept: '.json', onchange: async () => {
      const text = await input.files[0]?.text();
      if (text === undefined) return;
      if (!(await checkKeyFile(text, pair))) { message.replaceChildren(alertBox('Đây không phải tệp vừa tải. Bạn chọn lại nhé.', 'error')); return; }
      message.replaceChildren(actionButton('Dùng khóa này', async () => area.showCode(await activateCode(pair.publicKey))));
    } });
    steps.replaceChildren(el('p', {}, 'Đã tải về ', el('b', {}, pair.name), '. Bạn chép tệp này vào USB hoặc nơi khác Google Drive. Mất tệp là không mở được bản sao.'),
      field('Chọn lại tệp vừa tải để kiểm tra', input), message, actionButton('Tải lại tệp', async () => download(pair.name, pair.text), { variant: 'button--small button--plain' }));
  }, { variant: hasKey ? 'button--plain' : '', confirm: hasKey ? { title: 'Tạo khóa mới?', body: 'Các bản cũ vẫn mở được bằng khóa cũ. Bản mới dùng khóa mới và ảnh được chép lại từ đầu, mất khoảng ba tuần.' } : undefined });
  return el('section', { class: 'panel' }, el('h2', {}, 'Khóa'),
    hasKey ? el('p', {}, `Khóa tạo lúc ${formatDateTime(state.key.created_at)}. Tệp khóa mở có đuôi tên ${state.key.mark.slice(0, 6)}.`) : el('p', {}, 'Dữ liệu được khóa lại trước khi gửi sang Google Drive. Chỉ tệp khóa mở trong tay bạn mới đọc được.'),
    el('div', { class: 'intro__actions' }, start, hasKey ? actionButton('Đổi mã truy cập', async () => area.showCode(await activateCode()), { variant: 'button--plain', confirm: { title: 'Đổi mã truy cập?', body: 'Mã cũ hết hiệu lực ngay. Bạn cần dán mã mới vào Google.' } }) : null), steps);
}

const picture = (name, alt) => el('img', { class: 'backup-picture', src: siteUrl(`assets/sao-luu/${name}.svg`), alt, width: 640, height: 300, loading: 'lazy' });
const guide = (isOpen) => el('details', { class: 'panel', open: isOpen }, el('summary', {}, el('b', {}, 'Các bước thiết lập một lần, khoảng 10 phút')), el('ol', { class: 'backup-steps' },
  el('li', {}, el('h3', {}, 'Bước 1. Tạo khóa'), el('p', {}, 'Bấm "Tạo khóa và tải tệp về" ở trên, cất tệp vào USB, rồi chọn lại tệp đó. Trang sẽ hiện mã truy cập.')),
  el('li', {}, el('h3', {}, 'Bước 2. Dán mã vào Google'), el('p', {}, 'Mở ', el('a', { href: 'https://script.google.com/home/projects/create', target: '_blank', rel: 'noopener' }, 'script.google.com'), ', chọn Dự án mới. Xóa hết chữ có sẵn trong tệp Mã.gs, dán mã, bấm nút Lưu.'), copyButton('Chép mã', () => loadFile('ma-gs.txt')), picture('buoc-2', 'Trình soạn thảo Apps Script với mã đã dán vào tệp Mã.gs')),
  el('li', {}, el('h3', {}, 'Bước 3. Dán tệp kê khai'), el('p', {}, 'Bấm bánh răng Cài đặt dự án, đánh dấu "Hiển thị tệp kê khai appsscript.json trong trình chỉnh sửa". Quay lại Trình chỉnh sửa, mở appsscript.json, xóa hết, dán và lưu. Tệp này giới hạn Google chỉ cho mã đụng tới tệp do chính nó tạo.'),
    copyButton('Chép tệp kê khai', () => loadFile('appsscript.txt')), picture('buoc-3', 'Trang Cài đặt dự án với ô hiển thị tệp kê khai đã đánh dấu')),
  el('li', {}, el('h3', {}, 'Bước 4. Nhập mã truy cập'), el('p', {}, 'Vẫn ở Cài đặt dự án, kéo xuống Thuộc tính tập lệnh, bấm Thêm thuộc tính. Ô Thuộc tính ghi ', el('code', {}, 'MA_TRUY_CAP'), ', ô Giá trị dán mã truy cập, rồi bấm Lưu.'), picture('buoc-4', 'Mục Thuộc tính tập lệnh với thuộc tính MA_TRUY_CAP')),
  el('li', {}, el('h3', {}, 'Bước 5. Chạy thử'), el('p', {}, 'Về Trình chỉnh sửa, chọn hàm ', el('code', {}, 'caiDat'), ' rồi bấm Chạy. Google hỏi quyền thì chọn tài khoản của bạn và bấm Cho phép. Nếu hiện "Google chưa xác minh ứng dụng này", bấm Nâng cao rồi bấm dòng "Đi tới…" ở dưới: đây là mã của chính bạn.'),
    el('p', {}, 'Lần đầu mất vài phút. Xong thì tải lại trang này, dòng đầu phải ghi "Đang chạy tốt". Từ đó Google tự chạy mỗi đêm khoảng 2 giờ.'), picture('buoc-5', 'Thanh công cụ Apps Script với hàm caiDat và nút Chạy'))));

function statusPanel(state) {
  const { kind } = describeBackup(state);
  const { total, saved } = state.media;
  return el('section', { class: 'panel' }, el('div', { class: 'overview__head' }, el('h2', {}, 'Tình trạng'), badge(...STATES[kind])),
    el('p', {}, state.last_done ? `Bản đạt gần nhất: ${formatDateTime(state.last_done)}.` : 'Chưa có bản sao lưu nào trên Google Drive.'),
    state.key ? el('p', {}, `Ảnh đã chép: ${formatNumber(saved)}/${formatNumber(total)}.${saved < total ? ' Mỗi đêm chép thêm khoảng 20 MB cho tới khi đủ.' : ''}`) : null,
    kind === 'late' ? el('p', {}, 'Bạn mở script.google.com, vào dự án sao lưu, chọn hàm saoLuu và bấm Chạy để xem lỗi. Nếu báo sai mã truy cập thì đổi mã ở dưới.') : null);
}
const runsTable = (runs) => (runs.length === 0 ? emptyState('Chưa có lần chạy nào') : el('div', { class: 'table-scroll' }, el('table', { class: 'table' },
  el('thead', {}, el('tr', {}, ['Lúc', 'Loại', 'Kết quả', 'Số dòng', 'Dung lượng', 'Ghi chú'].map((label) => el('th', { scope: 'col' }, label)))),
  el('tbody', {}, runs.map((run) => el('tr', {}, el('td', {}, formatDateTime(run.taken_at)), el('td', {}, run.kind === 'full' ? 'Trọn bộ' : 'Phần học sinh'), el('td', {}, badge(...RUN_STATES[run.status])),
    el('td', {}, formatNumber(run.rows)), el('td', {}, run.bytes < 1048576 ? 'Dưới 1 MB' : formatSize(run.bytes)), el('td', {}, run.message)))))));

export const backupTab = async (reload) => {
  const state = await getBackupState();
  const code = el('div', {});
  const area = { showCode: (text) => { code.replaceChildren(codeBox(text, reload)); code.scrollIntoView({ block: 'center' }); } };
  return [statusPanel(state), code, keyPanel(state, area), guide(!state.last_done), el('section', {}, el('h2', {}, 'Các lần chạy gần đây'), runsTable(state.runs)),
    el('p', {}, 'Google giữ 7 bản ngày, 4 bản tuần, 6 bản tháng; bản cũ hơn vào thùng rác. Cách khôi phục nằm trong tài liệu docs/BACKUP.md, bạn nhờ Claude làm cùng.')];
};
