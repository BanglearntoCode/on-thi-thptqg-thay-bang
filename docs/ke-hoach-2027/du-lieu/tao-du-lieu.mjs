/**
 * Sinh các tệp dữ liệu từ cau-goc.mjs:
 *   nhan-xet/M1.json … M8.json     1.000 kịch bản nhận xét, chia theo mức để mỗi lần chỉ tải một tệp
 *   1000-nhan-xet.csv              bản mở bằng Excel để thầy đọc
 *   hoc-sinh-gia.json              1.000 bài làm giả, mỗi bài ứng với một kịch bản, chỉ dùng để kiểm thử
 * Chạy: node tao-du-lieu.mjs [thư mục ghi ra]. Đổi câu gốc thì chép lại nhan-xet/ vào public/assets/data/nhan-xet/; tests/unit/remark.test.mjs báo khi hai nơi lệch nhau.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BOI_CANH, BOI_CANH_CAU, BOI_CANH_TRON_DIEM, KIEU, LAM_NHANH, MAT_DIEM, MAT_DIEM_CAN_BANG, MO_DAU, MUC, VIEC_TIEP, VIEC_TIEP_CAN_BANG } from './cau-goc.mjs';
import { chonKichBan } from './chon-nhan-xet.mjs';

const OUT = process.argv[2] ? pathToFileURL(`${process.argv[2]}/`) : new URL('./', import.meta.url);
const kichBan = [];
for (const muc of MUC) for (const kieu of Object.keys(KIEU).filter((k) => KIEU[k].includes(muc.ma))) {
  const tron = muc.ma === 'M8';
  for (const canh of tron ? BOI_CANH_TRON_DIEM : BOI_CANH) for (let v = 0; v < 4; v += 1) {
    const canBang = kieu === 'can_bang';
    const nhanh = kieu === 'lam_nhanh';
    kichBan.push({ ma: `${muc.ma}-${kieu}-${canh}-${v + 1}`, tieu_de: nhanh ? LAM_NHANH.tieu_de : muc.tieu_de, ket_qua: (nhanh ? LAM_NHANH.ket_qua : MO_DAU)[muc.ma][v], boi_canh: (nhanh ? LAM_NHANH.boi_canh : BOI_CANH_CAU)[tron ? `tron_${canh}` : canh][v],
      mat_diem: tron ? null : (canBang ? MAT_DIEM_CAN_BANG[muc.nhom] : MAT_DIEM[kieu])[v], viec_tiep: (canBang ? VIEC_TIEP_CAN_BANG[muc.nhom] : VIEC_TIEP[kieu])[v] });
  }
}
mkdirSync(new URL('nhan-xet/', OUT), { recursive: true });
for (const { ma } of MUC) {
  const cua = kichBan.filter((k) => k.ma.startsWith(ma));
  writeFileSync(new URL(`nhan-xet/${ma}.json`, OUT), `{\n${cua.map(({ ma: key, ...rest }) => `${JSON.stringify(key)}: ${JSON.stringify(rest)}`).join(',\n')}\n}\n`);
}

const o = (text) => `"${String(text ?? '').replaceAll('"', '""')}"`;
writeFileSync(new URL('1000-nhan-xet.csv', OUT), `\uFEFF${[['Mã', 'Tiêu đề', 'Kết quả', 'So với lần trước', 'Mất điểm ở', 'Làm ngay'], ...kichBan.map((k) => [k.ma, k.tieu_de, k.ket_qua, k.boi_canh, k.mat_diem, k.viec_tiep])].map((dong) => dong.map(o).join(',')).join('\r\n')}\r\n`);

// Học sinh giả: thử ngẫu nhiên có hạt giống cố định cho tới khi bài rơi đúng kịch bản cần có.
let hat = 20261229;
const so = () => { hat = (hat + 0x6D2B79F5) | 0; let t = Math.imul(hat ^ (hat >>> 15), 1 | hat); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const chon = (list) => list[Math.floor(so() * list.length)];
const PHAN = { Toán: ['Lượng giác', 'Đạo hàm và ứng dụng', 'Nguyên hàm, tích phân', 'Hình học không gian', 'Xác suất có điều kiện', 'Cấp số cộng, cấp số nhân'], 'Vật lý': ['Vật lý nhiệt', 'Khí lý tưởng', 'Từ trường', 'Vật lý hạt nhân', 'Cảm ứng điện từ'],
  'Hóa học': ['Ester và lipid', 'Carbohydrate', 'Polymer', 'Điện hóa', 'Kim loại'], 'Lịch sử': ['Cách mạng tháng Tám', 'Chiến tranh lạnh', 'ASEAN', 'Công cuộc Đổi mới', 'Hồ Chí Minh'], 'Địa lý': ['Địa lý tự nhiên', 'Dân cư', 'Ngành kinh tế', 'Vùng kinh tế', 'Biểu đồ và số liệu'] };
const DIEM = { single_choice: 0.25, true_false_group: 1, short_answer: 0.25 };

function boBai(ngan, kieu, dich) {
  const mon = chon(Object.keys(PHAN));
  const [a, b, c] = ngan ? chon([[8, 2, 2], [6, 2, 4], [10, 2, 3]]) : chon([[18, 4, 6], [12, 4, 6]]);
  const yeuPhan = chon(PHAN[mon]);
  const nen = Math.min(1, Math.max(0, dich + (so() - 0.5) * 0.3));
  const cau = [...Array(a).fill('single_choice'), ...Array(b).fill('true_false_group'), ...Array(c).fill('short_answer')].map((dang, i) => {
    const chuyen_de = kieu === 'tap_trung' && so() < 0.25 ? yeuPhan : chon(PHAN[mon]);
    const do_kho = kieu === 'yeu_van_dung' && dich > 0.85 ? (i < 2 ? 3 : chon([1, 2])) : chon([1, 1, 2, 2, 3, 3, 4]);
    let p = nen;
    if (kieu === 'sai_cau_de') p += do_kho <= 2 ? -0.2 : 0.3;
    if (kieu === 'yeu_van_dung') p = do_kho <= 2 ? Math.max(0.85, nen) : Math.max(0, nen - 0.55) * (dich > 0.85 ? 0 : 1);
    if (kieu === 'yeu_dung_sai') p += dang === 'true_false_group' ? -0.35 : 0.3;
    if (kieu === 'yeu_tra_loi_ngan') p += dang === 'short_answer' ? -0.6 : 0.15;
    if (kieu === 'tap_trung') p = chuyen_de === yeuPhan ? 0.1 : Math.min(1, nen + 0.25);
    const trong = ['het_gio', 'bo_trong'].includes(kieu) && so() < (kieu === 'het_gio' ? 0.2 : 0.32);
    const toi_da = DIEM[dang];
    if (['het_gio', 'bo_trong'].includes(kieu)) p = Math.min(1, p + 0.3);
    let diem = !trong && so() < p ? toi_da : 0;
    if (!trong && dang === 'true_false_group' && diem === 0) diem = chon([0, 0.1, 0.25, 0.5]);
    return { diem, toi_da, chuyen_de, dang, do_kho, trong };
  });
  if (dich === 1) for (const item of cau) Object.assign(item, { diem: item.toi_da, trong: false });
  const giay_toi_da = ngan ? 900 : 3000;
  return { mon, cau, tu_nop: kieu === 'het_gio', giay_toi_da, giay: Math.round(giay_toi_da * (kieu === 'het_gio' ? 1 : kieu === 'lam_nhanh' ? 0.2 + so() * 0.1 : 0.5 + so() * 0.45)) };
}

const giua = { M1: 0.06, M2: 0.22, M3: 0.37, M4: 0.52, M5: 0.67, M6: 0.82, M7: 0.95, M8: 1 };
const hocSinh = kichBan.map(({ ma }, n) => {
  const [muc, kieu, canh] = ma.split('-');
  for (let lan = 0; lan < 400000; lan += 1) {
    const bai = { ma: `gia-${n + 1}-${lan}`, ...boBai(canh === 'ngan', kieu, giua[muc]), lich_su: [], da_gap: [] };
    const ti = (bai.cau.reduce((s, c) => s + c.diem, 0) / bai.cau.reduce((s, c) => s + c.toi_da, 0)) * 100;
    const quanh = (lech) => [0, 1, 2].map((i) => Math.round(Math.min(100, Math.max(0, ti + lech + (i - 1)))));
    if (canh === 'tang') bai.lich_su = quanh(-14); else if (canh === 'giam') bai.lich_su = quanh(14); else if (canh === 'giu') bai.lich_su = muc === 'M8' ? [96, 97, 95] : quanh(0); else if (canh === 'lien_tiep') bai.lich_su = [100, 100, 100];
    if (chonKichBan(bai).ma === ma) return { ...bai, mong_doi: ma };
  }
  throw new Error(`Không tạo được học sinh giả cho ${ma}`);
});
writeFileSync(new URL('hoc-sinh-gia.json', OUT), `[\n${hocSinh.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
console.log(`${kichBan.length} kịch bản, ${hocSinh.length} học sinh giả`);
