/** Nhận xét riêng của kỳ thi TSA, HSA, thêm vào sau nhận xét chung. Mỗi mục: when(số liệu) trả về dữ kiện hoặc null, text(dữ kiện). Thứ tự là thứ tự ưu tiên. */
const DATA_SKILLS = ['doc-do-thi-bang', 'doc-du-lieu'];

export const PROGRAM_REMARKS = [
  { code: 'thieu_mot_y', when: ({ missedOne }) => (missedOne.length >= 2 ? missedOne.length : null),
    text: (count) => `Em mất cả câu vì sai hoặc thiếu đúng một ý ở ${count} câu. Đây là chỗ lấy lại điểm nhanh nhất: trước khi chuyển câu, em đọc lại từng ý một lần.` },
  { code: 'chua_kip_cuoi', when: ({ parts }) => parts.filter((part) => part.unfinished > 0).toSorted((a, b) => b.unfinished - a.unfinished)[0] ?? null,
    text: (part, nameOf) => `Em chưa kịp ${part.unfinished} câu cuối phần ${nameOf(part.subject)}. Lần tới, câu nào nghĩ quá hai phút thì đánh dấu rồi đi tiếp, để dành giờ cho các câu cuối.` },
  { code: 'doc_so_lieu', when: ({ skills }) => skills.find((skill) => DATA_SKILLS.some((code) => skill.code.endsWith(code)) && !skill.few && skill.correct / skill.questions < 0.5) ?? null,
    text: (skill) => `Em đọc số liệu chưa chắc: đúng ${skill.correct}/${skill.questions} câu có bảng hoặc đồ thị. Trước khi tính, em đọc tên trục, đơn vị và chú thích.` },
];
