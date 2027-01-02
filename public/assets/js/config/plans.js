/** Phần miễn phí ở trang goi-hoc.html. Gói có giá nằm trong database, sửa ở Quản trị, mục Giá bán. */
export const PLANS = Object.freeze([
  { code: 'free', name: 'Miễn phí', price: '0 đồng', duration: 'Không giới hạn thời gian', items: ['Kiểm tra đầu vào 12 câu cho mỗi môn, không cần đăng nhập', 'Một đề đầy đủ cho mỗi môn, làm tối đa 15 lượt', 'Lời giải từng câu và nhận xét sau mỗi bài', 'Sổ câu sai và luyện lại câu sai'] },
]);

export const visiblePlans = (plans = PLANS) => plans.filter((plan) => plan.price && plan.duration && plan.items.length > 0);
