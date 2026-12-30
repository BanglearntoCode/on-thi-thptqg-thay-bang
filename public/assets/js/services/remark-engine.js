/**
 * Chọn đoạn nhận xét từ kết quả bài làm. Hàm thuần: không gọi mạng, không dùng AI, cùng đầu vào luôn ra cùng kết quả.
 *
 * bai = {
 *   ma, mon,                      mã lượt làm và tên môn
 *   giay, giay_toi_da,            thời gian làm và thời gian cho phép; thiếu thì để null
 *   tu_nop,                       true khi hết giờ và máy tự nộp
 *   lich_su: [phần trăm điểm],    tối đa 3 bài gần nhất cùng môn, cùng loại, mới nhất trước
 *   da_gap: [mã kịch bản],        nhận xét gần đây, để không lặp cách viết
 *   cau: [{ diem, toi_da, chuyen_de, dang, do_kho, trong }]
 * }
 * dang: single_choice, true_false_group, short_answer. do_kho: 1 đến 4 hoặc null. chuyen_de: tên hoặc null.
 */
import { KIEU, MAT_DIEM_CHUNG, MUC, VIEC_TIEP_CHUNG } from '../config/remark-rules.js';

const NGAN = 15; // từ 15 câu trở xuống là bài ngắn
const VOI = 15; // trung bình dưới 15 giây một câu là làm quá nhanh, kể cả bài không giới hạn giờ
const LECH = 7; // chênh từ 7 điểm phần trăm mới coi là tăng hoặc giảm

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const rate = (list) => (list.length === 0 ? null : (sum(list, (c) => c.diem) / sum(list, (c) => c.toi_da)) * 100);
const full = (c) => c.diem >= c.toi_da - 1e-9;

export function thongKe(bai) {
  const { cau } = bai;
  const phan = [...Map.groupBy(cau.filter((c) => c.chuyen_de), (c) => c.chuyen_de)]
    .map(([ten, list]) => ({ ten, so: list.length, sai: list.filter((c) => !full(c)).length, mat: sum(list, (c) => c.toi_da - c.diem), ti_le: rate(list) }));
  return {
    ti_le: rate(cau), mat: sum(cau, (c) => c.toi_da - c.diem), trong: cau.filter((c) => c.trong).length / cau.length,
    yeu: phan.filter((p) => p.sai > 0).sort((a, b) => b.mat - a.mat || a.ti_le - b.ti_le || a.ten.localeCompare(b.ten, 'vi')),
    manh: phan.filter((p) => p.ti_le >= 70).sort((a, b) => b.ti_le - a.ti_le || b.so - a.so || a.ten.localeCompare(b.ten, 'vi')),
    so_phan: phan.length,
    lon: phan.toSorted((a, b) => b.so - a.so || a.ten.localeCompare(b.ten, 'vi'))[0],
  };
}

/** Các kiểu mất điểm khớp với bài, theo thứ tự ưu tiên. can_bang luôn khớp. */
export function cacKieu(bai, tk) {
  const { cau } = bai;
  const de = cau.filter((c) => c.do_kho === 1 || c.do_kho === 2);
  const kho = cau.filter((c) => c.do_kho >= 3);
  const lech = (dang, toiThieu) => {
    const co = cau.filter((c) => c.dang === dang);
    const khac = cau.filter((c) => c.dang !== dang);
    return co.length >= toiThieu && khac.length >= 3 && rate(khac) - rate(co) >= 25;
  };
  const [dau] = tk.yeu;
  const khop = {
    het_gio: bai.tu_nop && tk.trong >= 0.1,
    bo_trong: tk.trong >= 0.25,
    lam_nhanh: bai.giay !== null && bai.giay < Math.max(VOI * cau.length, 0.35 * (bai.giay_toi_da ?? 0)) && tk.ti_le < 60,
    sai_cau_de: de.length >= 3 && kho.length >= 2 && rate(de) < rate(kho) - 5,
    yeu_dung_sai: lech('true_false_group', 2),
    yeu_tra_loi_ngan: lech('short_answer', 2),
    yeu_van_dung: de.length >= 3 && kho.length >= 2 && rate(de) >= 75 && rate(de) - rate(kho) >= 35,
    tap_trung: Boolean(dau) && dau.sai >= 2 && tk.so_phan >= 2 && dau.mat / tk.mat >= 0.5,
    dan_trai: tk.yeu.length >= 4 && dau.mat / tk.mat <= 0.35,
    can_bang: true,
  };
  return Object.keys(KIEU).filter((kieu) => khop[kieu]);
}

function boiCanh(bai, tiLe) {
  if (bai.cau.length <= NGAN) return 'ngan';
  const cu = bai.lich_su ?? [];
  if (cu.length === 0) return 'dau';
  if (tiLe >= 100) { if (cu.length >= 2 && cu.every((x) => x >= 100)) return 'lien_tiep'; }
  const chenh = tiLe - cu.reduce((a, b) => a + b, 0) / cu.length;
  return chenh >= LECH ? 'tang' : chenh <= -LECH && tiLe < 100 ? 'giam' : 'giu';
}

const bam = (text) => { let h = 2166136261; for (const char of text) h = Math.imul(h ^ char.codePointAt(0), 16777619); return h >>> 0; };

/** Trả về { ma, muc, kieu, boi_canh, cho_dien }. ma là khóa trong bộ 1.000 kịch bản. */
export function chonKichBan(bai) {
  const tk = thongKe(bai);
  const ti = Math.round(tk.ti_le * 100) / 100;
  const muc = MUC.findLast((m) => ti >= m.tu).ma;
  const kieu = cacKieu(bai, tk).find((k) => KIEU[k].includes(muc));
  const canh = boiCanh(bai, ti);
  const goc = `${muc}-${kieu}-${canh}`;
  const gap = new Set((bai.da_gap ?? []).slice(0, 3));
  const batDau = bam(bai.ma) % 4;
  const cach = [0, 1, 2, 3].map((i) => (batDau + i) % 4).find((i) => !gap.has(`${goc}-${i + 1}`)) ?? batDau;
  const manh = muc === 'M8' ? tk.lon : tk.manh.find((p) => p.ten !== tk.yeu[0]?.ten);
  return { ma: `${goc}-${cach + 1}`, muc, kieu, boi_canh: canh, cach, cho_dien: {
    mon: bai.mon, dung: bai.cau.filter(full).length, tong: bai.cau.length, sai: bai.cau.filter((c) => !full(c)).length,
    manh: manh?.ten ?? null, yeu1: tk.yeu[0]?.ten ?? null, yeu2: tk.yeu[1]?.ten ?? null } };
}

const dien = (text, cho) => text.replace(/\{(\w+)\}/g, (_, ten) => cho[ten]);

/**
 * kho: Map hoặc object mã -> kịch bản { tieu_de, ket_qua, boi_canh, mat_diem, viec_tiep }.
 * Trả về các ý riêng để vẽ bằng văn bản thuần: loi_nhan_xet, lam_tot (có thể null), mat_diem (null khi trọn điểm), lam_ngay.
 */
export function nhanXet(bai, kho) {
  const chon = chonKichBan(bai);
  const kb = kho instanceof Map ? kho.get(chon.ma) : kho[chon.ma];
  const cho = chon.cho_dien;
  const duoc = (text) => [...text.matchAll(/\{(\w+)\}/g)].every(([, ten]) => cho[ten] !== null);
  const lay = (text, thay) => (text === null ? null : dien(duoc(text) ? text : thay[chon.cach], cho));
  return { ma: chon.ma, tieu_de: kb.tieu_de, loi_nhan_xet: `${dien(kb.ket_qua, cho)} ${kb.boi_canh}`, lam_tot: cho.manh,
    mat_diem: lay(kb.mat_diem, MAT_DIEM_CHUNG), lam_ngay: lay(kb.viec_tiep, VIEC_TIEP_CHUNG) };
}
