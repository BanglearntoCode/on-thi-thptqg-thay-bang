/** Mục Giá bán của quản trị: điều kiện và công tắc bật tắt, giá từng gói, tài khoản nhận tiền, điều khoản. */
import { el, icon, siteUrl } from '../components/dom.js';
import { actionButton, alertBox, badge, field, linkButton, selectBox } from '../components/ui.js';
import { BANKS, bankName } from '../config/banks.js';
import { getShop, saveItem, saveReceiver, saveShopInfo, setShop } from '../repositories/shop-repository.js';
import { formatDateTime } from '../services/format.js';
import { plansPath, termsPath } from '../services/navigation.js';
import { priceWarnings, subjectName } from '../services/shop-service.js';

const CHECKS = {
  items: 'Có ít nhất một gói đủ giá, thời hạn và quyền', receiver: 'Đã điền tài khoản nhận tiền', webhook: 'Đã có khóa webhook thật và nhận được một thông báo đúng chữ ký từ SePay',
  info: 'Đã điền người bán, liên hệ, điều khoản mua khóa và chính sách hoàn tiền', business: 'Đã xác nhận thủ tục kinh doanh, thuế, thông báo website', privacy: 'Đã đọc và đồng ý nội dung trang Quyền riêng tư',
};
const EVENTS = { item: 'Sửa giá', receiver: 'Đổi tài khoản nhận tiền', info: 'Sửa điều khoản', switch: 'Công tắc', close: 'Xem giao dịch' };

function switchPanel(shop, reload) {
  const missing = Object.keys(CHECKS).filter((key) => !shop.checks[key]);
  return el('section', { class: 'panel', id: 'cong-tac' }, el('div', { class: 'overview__head' }, el('h2', {}, 'Bán khóa trên web'), badge(shop.is_on ? 'Đang bật' : 'Đang tắt', shop.is_on ? 'active' : '')),
    el('ul', { class: 'check-list' }, Object.entries(CHECKS).map(([key, label]) => el('li', {}, icon(shop.checks[key] ? 'check' : 'cross', 'icon icon--tiny'), el('span', {}, el('b', {}, shop.checks[key] ? 'Xong: ' : 'Còn thiếu: '), label)))),
    el('p', { class: 'hint' }, `Tín hiệu thật gần nhất từ SePay: ${formatDateTime(shop.pings.live) || 'chưa có'}. Tín hiệu thử: ${formatDateTime(shop.pings.test) || 'chưa có'}.`),
    el('div', { class: 'intro__actions' }, shop.is_on
      ? actionButton('Tắt bán khóa', async () => { await setShop(false); await reload(); }, { variant: 'button--plain', confirm: { title: 'Tắt bán khóa?', body: 'Trang Gói học về nút liên hệ. Đơn đã tạo mà có tiền vào thì vẫn tự mở.', accept: 'Tắt' } })
      : missing.length > 0 ? el('button', { type: 'button', class: 'button', disabled: true }, `Còn ${missing.length} mục chưa xong`)
        : actionButton('Bật bán khóa', async () => { await setShop(true); await reload(); }, { confirm: { title: 'Bật bán khóa cho học sinh?', body: 'Học sinh thấy giá và mua được ngay. Nên tự mua thử một gói nhỏ bằng tiền thật trước khi báo cho các em.', accept: 'Bật' } }),
      linkButton(`${plansPath}?xem_truoc=1`, shop.is_on ? 'Xem trang Gói học' : 'Xem trước trang Gói học', 'button--plain')));
}

function priceRow(item, reload, warnings) {
  const isFree = item.kind === 'free';
  const name = el('input', { type: 'text', maxlength: 80, value: item.name });
  const price = (value) => el('input', { type: 'number', min: 1000, step: 1000, inputmode: 'numeric', value, disabled: isFree, placeholder: isFree ? 'Miễn phí' : 'Không bán' });
  const month = price(item.price_month); const full = price(item.price_full);
  const until = el('input', { type: 'date', value: item.full_until, disabled: isFree });
  const status = selectBox({ 'aria-label': `Trạng thái ${item.name}` }, [['selling', 'Đang bán'], ['hidden', 'Ẩn']], item.status);
  const amount = (input) => (input.value === '' ? null : Number(input.value));
  const note = item.kind === 'service' ? 'Dịch vụ, trả tiền xong không mở khóa nào.' : isFree ? 'Chỉ giới thiệu, không có đơn.' : `Mở: ${item.all_subjects.map(subjectName).join(', ')}${item.picks > 0 ? ` và ${item.picks} môn tự chọn` : ''}.`;
  return el('div', { class: 'price-row', 'data-goi': item.code }, field(`Tên gói (${item.code})`, name), field('1 tháng, đồng', month), field('Trọn khóa, đồng', full), field('Trọn khóa học đến hết', until), field('Trạng thái', status),
    actionButton('Lưu', async () => { await saveItem(item.code, { name: name.value, price_month: amount(month), price_full: amount(full), full_until: until.value || null, status: status.value }); await reload(); }, { variant: 'button--small' }),
    el('p', { class: 'hint price-row__note' }, note, item.status === 'selling' && !item.on_sale ? ' Đang không hiện: thiếu giá, đã quá hạn hoặc kỳ thi chưa mở.' : ''),
    warnings.length > 0 ? el('p', { class: 'alert alert--warning price-row__note' }, warnings.map((warning) => warning.text).join(' ')) : null);
}

function receiverPanel(shop, reload) {
  const now = shop.receiver;
  const bank = selectBox({}, [['', 'Chọn ngân hàng'], ...BANKS], now?.bin ?? '');
  const account = el('input', { type: 'text', autocomplete: 'off', maxlength: 24, value: now?.account });
  const name = el('input', { type: 'text', autocomplete: 'off', maxlength: 80, value: now?.name });
  return el('section', { class: 'panel', id: 'nhan-tien' }, el('h2', {}, 'Tài khoản nhận tiền'), el('p', {}, 'Phải đúng tài khoản đã nối với SePay. Mã QR của mọi đơn đang chờ dùng thông tin này.'),
    shop.receiver_changed_at ? el('p', { class: 'hint' }, `Đổi lần cuối ${formatDateTime(shop.receiver_changed_at)}. Mỗi lần đổi, trang Tổng quan nhắc trong 7 ngày.`) : null,
    el('div', { class: 'form' }, field('Ngân hàng', bank), field('Số tài khoản', account, 'Ngân hàng chỉ báo tiền qua tài khoản ảo (VA) thì điền số tài khoản ảo.'), field('Tên chủ tài khoản', name, 'Viết không dấu như trên app ngân hàng.'),
      actionButton('Lưu tài khoản nhận tiền', async () => { await saveReceiver({ bin: bank.value, bank: bankName(bank.value) ?? '', account: account.value, name: name.value }); await reload(); }, { confirm: { title: 'Đổi tài khoản nhận tiền?', body: 'Tiền của mọi đơn từ giờ vào tài khoản này. Bạn kiểm tra lại từng chữ số nhé.', accept: 'Lưu' } })));
}

function infoPanel(shop, reload) {
  const box = (rows, max = 8000) => (value) => el('textarea', { rows, maxlength: max }, value);
  const line = (value) => el('input', { type: 'text', maxlength: 300, value });
  const fields = { seller: ['Người bán', line, 'Tên cá nhân, hộ kinh doanh hoặc công ty. Bắt buộc.'], address: ['Địa chỉ', line], tax: ['Mã số thuế hoặc đăng ký kinh doanh', line], contact: ['Liên hệ', box(3, 1000), 'Số điện thoại, email nhận hỗ trợ. Bắt buộc.'],
    terms: ['Điều khoản khác', box(8), 'Ví dụ: dùng chung tài khoản, đổi môn, khi web có sự cố. Bắt buộc.'], refund: ['Chính sách hoàn tiền', box(8), 'Khi nào hoàn, hoàn bao nhiêu, trong mấy ngày. Bắt buộc, do bạn quyết định.'] };
  const inputs = Object.fromEntries(Object.entries(fields).map(([key, [, make]]) => [key, make(shop.info[key] ?? '')]));
  const business = el('input', { type: 'checkbox', checked: shop.is_business_confirmed });
  const privacy = el('input', { type: 'checkbox', checked: shop.is_privacy_confirmed });
  return el('section', { class: 'panel', id: 'dieu-khoan' }, el('h2', {}, 'Người bán, điều khoản, hoàn tiền'), el('p', {}, 'Học sinh đọc ở ', el('a', { href: siteUrl(termsPath) }, 'trang Điều khoản mua khóa'), '. Cách mua và thời hạn học web đã viết sẵn, phần dưới đây do bạn quyết định.'),
    el('div', { class: 'form form--wide' }, Object.entries(fields).map(([key, [label, , hint]]) => field(label, inputs[key], hint)),
      el('label', { class: 'field--inline' }, business, 'Tôi đã làm đủ thủ tục đăng ký kinh doanh, thuế và thông báo website bán hàng theo quy định.'),
      el('label', { class: 'field--inline' }, privacy, el('span', {}, 'Tôi đã đọc và đồng ý ', el('a', { href: siteUrl('quyen-rieng-tu.html#mua-khoa') }, 'phần mua khóa ở trang Quyền riêng tư'), '.')),
      actionButton('Lưu điều khoản', async () => { await saveShopInfo(Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value.trim()])), business.checked, privacy.checked); await reload(); })));
}

export const pricesTab = async (reload) => {
  const shop = await getShop();
  const warnings = priceWarnings(shop.items.map((item) => ({ ...item, subjects: item.all_subjects })));
  return [switchPanel(shop, reload),
    el('section', { class: 'panel', id: 'bang-gia' }, el('h2', {}, 'Giá từng gói'), el('p', {}, 'Bỏ trống giá thì mức đó không bán. Đơn đã tạo giữ giá cũ.'),
      warnings.length > 0 ? alertBox(`Có ${warnings.length} chỗ gói to không đắt hơn gói nhỏ nằm trong nó. Web không tự sửa và không chặn, bạn xem ghi chú dưới từng gói.`) : null,
      shop.items.map((item) => priceRow(item, reload, warnings.filter((warning) => warning.big === item.code)))),
    receiverPanel(shop, reload), infoPanel(shop, reload),
    shop.events.length > 0 ? el('details', { class: 'panel' }, el('summary', {}, 'Nhật ký thay đổi'), el('ul', {}, shop.events.map((event) => el('li', {}, `${formatDateTime(event.created_at)}, ${event.actor ?? 'quản trị'}: ${EVENTS[event.action] ?? event.action}. ${event.detail}${event.reason ? `. Lý do: ${event.reason}` : ''}`)))) : null].filter(Boolean);
};
