/** Các gói học ở trang goi-hoc.html, theo docs/ke-hoach-2027/THONG-TIN.md. Thiếu giá, thời hạn hoặc mô tả thì gói bị ẩn. */
export const PLANS = Object.freeze([
  { code: 'free', name: 'Miễn phí', price: '0 đồng', duration: 'Không giới hạn thời gian', items: ['Kiểm tra đầu vào 12 câu cho mỗi môn, không cần đăng nhập', 'Một đề đầy đủ cho mỗi môn, làm tối đa 15 lượt', 'Lời giải từng câu và nhận xét sau mỗi bài', 'Sổ câu sai và luyện lại câu sai'] },
  { code: 'full', name: 'Khóa đầy đủ', price: '', duration: '', items: ['Mọi chuyên đề và đề luyện của môn đã chọn'] },
  { code: 'mock', name: 'Thi thử có thầy chữa', price: '', duration: '', items: [] },
  { code: 'group', name: 'Nhóm kèm', price: '', duration: '', items: [] },
]);

export const visiblePlans = (plans = PLANS) => plans.filter((plan) => plan.price && plan.duration && plan.items.length > 0);
