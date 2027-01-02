/** Điều khoản mua khóa và chính sách hoàn tiền. Phần thầy quyết định lấy từ Quản trị, mục Giá bán; chưa điền thì ghi rõ là chưa có. */
import { contactBox } from '../components/contact.js';
import { el, siteUrl } from '../components/dom.js';
import { alertBox } from '../components/ui.js';
import { getShopInfo } from '../repositories/shop-repository.js';
import { formatDateTime } from '../services/format.js';
import { plansPath } from '../services/navigation.js';
import { runPage, section, setTitle } from './shell.js';

/** Mỗi dòng trống cách một đoạn. */
const paragraphs = (text) => text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean).map((part) => el('p', { class: 'keep-lines' }, part));
const own = (text) => (text?.trim() ? paragraphs(text) : [el('p', { class: 'hint' }, 'Phần này đang được cập nhật.')]);

await runPage(async () => {
  setTitle('Điều khoản mua khóa');
  const info = await getShopInfo();
  const facts = [['Người bán', info.seller], ['Địa chỉ', info.address], ['Mã số thuế hoặc đăng ký kinh doanh', info.tax], ['Liên hệ', info.contact]].filter(([, value]) => value?.trim());
  return [el('section', { class: 'band band--white' }, el('div', { class: 'wrap prose' }, el('h1', {}, 'Điều khoản mua khóa'),
    info.is_on ? null : alertBox('Chức năng mua trên web chưa mở.'),
    el('h2', {}, 'Người bán'), facts.length > 0 ? el('dl', { class: 'facts-list' }, facts.flatMap(([label, value]) => [el('dt', {}, label), el('dd', { class: 'keep-lines' }, value)])) : own(''), contactBox('Hỏi trước hoặc sau khi mua'),
    el('h2', {}, 'Mua và mở khóa như thế nào'),
    el('ul', {}, ['Bạn chọn gói, web tạo một đơn có mã riêng và giữ trong 24 giờ.', 'Bạn chuyển khoản đúng số tiền và đúng nội dung hiện trên trang. Tiền vào thẳng tài khoản của người bán, web không giữ tiền và không hỏi thông tin thẻ.', 'Ngân hàng báo có tiền thì web tự mở đúng gói bạn mua. Chuyển thiếu hoặc sai nội dung thì người bán xem và xử lý tay.'].map((text) => el('li', {}, text))),
    el('h2', {}, 'Thời hạn học'),
    el('ul', {}, ['Gói 1 tháng: 30 ngày từ lúc mở. Còn hạn mà mua thêm thì cộng nối vào ngày hết hạn cũ.', 'Gói trọn khóa: học đến hết ngày ghi trên gói và trên đơn.', 'Quyền học bạn đang có không bị ngắn đi khi mua thêm.', 'Nhóm kèm là dịch vụ người bán trực tiếp làm, không mở khóa nào trên web.'].map((text) => el('li', {}, text))),
    el('h2', {}, 'Điều khoản khác'), ...own(info.terms), el('h2', {}, 'Chính sách hoàn tiền'), ...own(info.refund),
    el('p', {}, el('a', { href: siteUrl(plansPath) }, 'Xem gói học'), ' · ', el('a', { href: siteUrl('quyen-rieng-tu.html') }, 'Quyền riêng tư')), info.changed_at ? el('p', { class: 'hint' }, `Cập nhật lúc ${formatDateTime(info.changed_at)}`) : null))];
}, { needsLogin: false });
