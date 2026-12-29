/** Hằng số của bộ nhận xét cần khi chạy. Nguồn: docs/ke-hoach-2027/du-lieu/cau-goc.mjs, kiểm thử so hai nơi phải giống nhau. */
export const MUC = [
  {
    ma: 'M1',
    tu: 0,
    tieu_de: 'Dựng lại từ phần cơ bản',
    nhom: 'thap'
  },
  {
    ma: 'M2',
    tu: 15,
    tieu_de: 'Đã có chỗ bắt đầu',
    nhom: 'thap'
  },
  {
    ma: 'M3',
    tu: 30,
    tieu_de: 'Nền tảng đang hình thành',
    nhom: 'thap'
  },
  {
    ma: 'M4',
    tu: 45,
    tieu_de: 'Có nền, cần chắc hơn',
    nhom: 'vua'
  },
  {
    ma: 'M5',
    tu: 60,
    tieu_de: 'Khá vững',
    nhom: 'vua'
  },
  {
    ma: 'M6',
    tu: 75,
    tieu_de: 'Vững',
    nhom: 'cao'
  },
  {
    ma: 'M7',
    tu: 90,
    tieu_de: 'Rất vững',
    nhom: 'cao'
  },
  {
    ma: 'M8',
    tu: 100,
    tieu_de: 'Trọn điểm',
    nhom: 'tuyet'
  }
];

export const KIEU = {
  het_gio: [
    'M1',
    'M2',
    'M3',
    'M4',
    'M5'
  ],
  bo_trong: [
    'M1',
    'M2',
    'M3',
    'M4',
    'M5'
  ],
  lam_nhanh: [
    'M1',
    'M2',
    'M3',
    'M4'
  ],
  sai_cau_de: [
    'M3',
    'M4',
    'M5',
    'M6'
  ],
  yeu_dung_sai: [
    'M2',
    'M3',
    'M4',
    'M5',
    'M6'
  ],
  yeu_tra_loi_ngan: [
    'M2',
    'M3',
    'M4',
    'M5',
    'M6'
  ],
  yeu_van_dung: [
    'M3',
    'M4',
    'M5',
    'M6',
    'M7'
  ],
  tap_trung: [
    'M3',
    'M4',
    'M5',
    'M6',
    'M7'
  ],
  dan_trai: [
    'M2',
    'M3',
    'M4',
    'M5'
  ],
  can_bang: [
    'M1',
    'M2',
    'M3',
    'M4',
    'M5',
    'M6',
    'M7',
    'M8'
  ]
};

export const MAT_DIEM_CHUNG = [
  'Điểm mất nằm ở {sai} câu chưa đúng, nên xem lại từng câu.',
  'Em còn {sai} câu cần sửa trong bài này.',
  'Phần cần xem lại là {sai} câu chưa trọn điểm.',
  '{sai} câu chưa đúng là chỗ lấy lại điểm nhanh nhất.'
];

export const VIEC_TIEP_CHUNG = [
  'Mở lời giải từng câu sai, rồi tự làm lại mà không nhìn.',
  'Hôm nay chỉ cần sửa 5 câu sai đầu tiên của bài.',
  'Ghi lại lý do sai của từng câu trước khi làm đề mới.',
  'Sửa các câu sai hôm nay, làm lại chúng sau 3 ngày.'
];
