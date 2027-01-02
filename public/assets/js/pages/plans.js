/** Trang gói học, xem được khi chưa đăng nhập. Chức năng mua đang tắt hoặc chưa tải được giá thì trang chỉ có phần miễn phí và nút liên hệ. */
import { communityBox } from '../components/community.js';
import { contactBox } from '../components/contact.js';
import { el, siteUrl } from '../components/dom.js';
import { zaloLink } from '../components/pay-box.js';
import { actionButton, alertBox, linkButton } from '../components/ui.js';
import { visiblePlans } from '../config/plans.js';
import { getSession } from '../repositories/auth-repository.js';
import { createOrder, getCatalog } from '../repositories/shop-repository.js';
import { codePath } from '../services/access-service.js';
import { checkoutPath, entryPath, loginPath, termsPath } from '../services/navigation.js';
import { coverage, coverageText, formatSelection, itemFor, money, parseSelection, priceOf, savingOf, selectionProblem, showDate, subjectName, TERMS } from '../services/shop-service.js';
import { currentPath, params, runPage, section, setQuery, setTitle } from './shell.js';

const card = (plan) => el('article', { class: 'panel plan' }, el('h2', {}, plan.name), el('p', { class: 'plan__price' }, plan.price), el('p', { class: 'hint' }, plan.duration), el('ul', { class: 'rules' }, plan.items.map((item) => el('li', {}, item))),
  plan.code === 'free' ? linkButton(entryPath(), 'Kiểm tra đầu vào') : null);
const head = (lead) => el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Gói học'), el('p', { class: 'lead' }, lead)));

const contactView = () => [section(head('Học thử miễn phí trước, thấy hợp rồi đăng ký.'),
  el('div', { class: 'plans' }, visiblePlans().map(card),
    el('section', { class: 'panel plan', id: 'dang-ky' }, el('h2', {}, 'Học đầy đủ'), el('p', {}, 'Mọi chuyên đề, lý thuyết và đề luyện của môn bạn chọn. Thầy gửi mã học, bạn nhập mã là vào học được.'),
      contactBox('Liên hệ để đăng ký'), linkButton(codePath, 'Đã có mã, nhập mã học', 'button--plain'))),
  communityBox())];

function shopView({ items, mine, now: serverNow, is_on: isOn }, isSignedIn) {
  const now = new Date(serverNow).getTime();
  let lines = parseSelection(params.get('chon'), items);
  const lineOf = (code) => lines.find((line) => line.item === code);
  const cards = new Map();
  const bar = el('div', { class: 'shop-bar', role: 'region', 'aria-label': 'Gói đã chọn' });

  const update = () => { setQuery({ chon: formatSelection(lines) }); for (const draw of cards.values()) draw(); drawBar(); };
  const choose = (code, term) => { const line = lineOf(code); if (line?.term === term) lines = lines.filter((entry) => entry !== line); else if (line) line.term = term; else lines = [...lines, { item: code, term, picks: [] }]; update(); };

  function itemCard(item) {
    const host = el('article', { class: 'panel shop-item', 'data-goi': item.code });
    const draw = () => {
      const focused = host.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      const line = lineOf(item.code);
      const picks = line?.picks ?? [];
      const terms = Object.keys(TERMS).filter((term) => priceOf(item, term));
      const owned = line ? coverageText(coverage(item, line.term, picks, mine, now)) : item.picks === 0 ? coverageText(coverage(item, terms[0], [], mine, now)) : null;
      const saving = line ? savingOf(item, line.term, picks, items) : 0;
      host.classList.toggle('shop-item--on', Boolean(line));
      host.replaceChildren(...[el('h3', {}, item.name),
        item.kind === 'service' ? el('p', { class: 'hint' }, 'Thầy trực tiếp kèm. Trả tiền xong thầy liên hệ với bạn, web không mở thêm khóa nào.')
          : item.subjects.length + item.picks > 1 ? el('p', { class: 'hint' }, item.picks > 0 ? `${item.subjects.map(subjectName).join(', ')} và ${item.picks} môn bạn chọn.` : `Mở: ${item.subjects.map(subjectName).join(', ')}.`) : null,
        el('div', { class: 'shop-terms', role: 'group', 'aria-label': `Thời hạn ${item.name}` }, terms.map((term) => el('button', { type: 'button', class: 'shop-term', 'data-key': term, 'aria-pressed': String(line?.term === term), onclick: () => choose(item.code, term) },
          el('span', {}, TERMS[term]), el('b', {}, money(priceOf(item, term))), el('small', {}, term === 'month' ? '30 ngày từ lúc mở' : `đến hết ${showDate(item.full_until)}`)))),
        line && item.picks > 0 ? el('div', { class: 'shop-picks', role: 'group', 'aria-label': `Chọn ${item.picks} môn` }, el('p', {}, `Chọn ${item.picks} môn: đã chọn ${picks.length}/${item.picks}`),
          item.choices.map((code) => el('button', { type: 'button', class: 'shop-pick', 'data-key': code, 'aria-pressed': String(picks.includes(code)), disabled: !picks.includes(code) && picks.length >= item.picks,
            onclick: () => { line.picks = picks.includes(code) ? picks.filter((entry) => entry !== code) : [...picks, code]; update(); } }, subjectName(code)))) : null,
        saving > 0 ? el('p', { class: 'shop-saving' }, `Tiết kiệm ${money(saving)} so với mua lẻ từng môn`) : null,
        owned ? el('p', { class: 'shop-owned' }, owned) : null].filter(Boolean));
      if (focused) host.querySelector(`[data-key="${focused}"]`)?.focus({ preventScroll: true });
    };
    cards.set(item.code, draw);
    draw();
    return host;
  }

  function drawBar() {
    bar.hidden = lines.length === 0;
    if (lines.length === 0) { bar.replaceChildren(); return; }
    const problem = selectionProblem(lines, items, mine, now);
    const total = lines.reduce((sum, line) => sum + priceOf(items.find((item) => item.code === line.item), line.term), 0);
    const buy = async () => location.assign(siteUrl(isSignedIn ? checkoutPath(await createOrder(lines, !isOn)) : loginPath(currentPath())));
    bar.replaceChildren(el('div', { class: 'wrap shop-bar__inner' },
      el('div', { class: 'shop-bar__sum' }, el('p', {}, `${lines.length} gói: `, el('b', {}, money(total))), el('small', {}, lines.map((line) => items.find((item) => item.code === line.item).name).join(', ')), problem ? el('p', { class: 'shop-bar__problem', role: 'status' }, problem) : null),
      problem ? el('button', { type: 'button', class: 'button', disabled: true }, 'Mua') : actionButton(isSignedIn ? (isOn ? 'Mua' : 'Tạo đơn thử') : 'Đăng nhập để mua', buy)));
  }

  const paid = items.filter((item) => item.kind !== 'free');
  const wanted = itemFor(params.get('mon') ?? '', items);
  const singles = paid.filter((item) => item.kind === 'grant' && item.picks === 0 && (item.subjects.length === 1 || item === itemFor(item.programs[0] ?? '', items))).toSorted((a, b) => (b === wanted) - (a === wanted));
  const combos = paid.filter((item) => item.kind === 'grant' && !singles.includes(item));
  const services = paid.filter((item) => item.kind === 'service');
  const free = items.filter((item) => item.kind === 'free');
  const group = (title, hint, list) => (list.length === 0 ? null : el('section', {}, el('h2', {}, title), hint ? el('p', {}, hint) : null, el('div', { class: 'shop-grid' }, list.map(itemCard))));
  const nodes = [isOn ? null : alertBox('Bạn đang xem trước, chức năng mua chưa bật nên học sinh chưa thấy phần này. Đơn tạo ở đây là đơn thử.'),
    group(wanted ? 'Chọn theo môn, môn bạn cần ở đầu' : 'Chọn theo môn', 'Mỗi gói mở mọi chuyên đề, lý thuyết và đề luyện của môn đó. Bạn chọn nhiều gói rồi trả một lần.', singles), group('Gói nhiều môn', null, combos), group('Học cùng thầy', null, services),
    free.length === 0 ? null : el('div', { class: 'plans' }, free.map((item) => el('article', { class: 'panel plan' }, el('h2', {}, `${item.name}, miễn phí`), el('p', {}, 'Bạn nhắn thầy qua Zalo để đăng ký.'), zaloLink('Nhắn Zalo cho thầy'))), visiblePlans().map(card)),
    el('section', { class: 'panel' }, el('h2', {}, 'Đã có mã học?'), el('p', {}, 'Thầy đưa mã thì bạn nhập mã, không cần mua.'), linkButton(codePath, 'Nhập mã học', 'button--plain'), contactBox('Cần hỏi trước khi mua')),
    el('p', { class: 'hint' }, 'Trả bằng chuyển khoản quét mã QR, tiền vào thẳng tài khoản của thầy. Khi mua, bạn đồng ý với ', el('a', { href: siteUrl(termsPath) }, 'điều khoản mua khóa và chính sách hoàn tiền'), '.'), communityBox(), bar];
  drawBar();
  return [section(head('Học thử miễn phí trước, thấy hợp rồi chọn gói. Trả tiền xong web tự mở khóa học.'), ...nodes)];
}

await runPage(async () => {
  setTitle('Gói học');
  const isPreview = params.get('xem_truoc') === '1';
  const [catalog, session] = await Promise.all([getCatalog(isPreview).catch(() => null), getSession()]);
  return catalog?.items?.length > 0 ? shopView(catalog, Boolean(session)) : contactView();
}, { needsLogin: false });
