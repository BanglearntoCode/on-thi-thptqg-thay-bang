/**
 * Khóa học, chuyên đề và kỹ năng của từng phần thi thuộc kỳ thi riêng. Mục con theo chương trình 2018. TSA không có số phức.
 * Mã trong database là mã môn, dấu gạch, rồi mã ở đây (ví dụ tsa-toan-ham-so), để không trùng với chuyên đề của mười môn tốt nghiệp.
 * Đổi tên hiển thị thì được, không đổi mã sau khi đã nhập đề. Sửa xong chạy npm run seed:build.
 */
const topic = (code, title, children = []) => ({ code, title, children: children.map(([key, name]) => ({ code: key, title: name })) });

export const PROGRAM_TOPICS = {
  'tsa-toan': {
    course: { code: 'tsa-toan-2027', title: 'TSA 2027: Tư duy Toán học' },
    topics: [
      topic('so-hoc', 'Số học', [['chia-het', 'Chia hết, số dư, đồng dư'], ['uoc-boi', 'Số nguyên tố, ước và bội'], ['chu-so', 'Chữ số và cấu tạo số']]),
      topic('dai-so', 'Đại số', [['day-so', 'Dãy số, cấp số cộng, cấp số nhân'], ['to-hop', 'Tổ hợp, nhị thức Newton'], ['phuong-trinh', 'Phương trình, bất phương trình, hệ phương trình'], ['dai-so-khac', 'Đại số tổng hợp']]),
      topic('ham-so', 'Hàm số', [['khao-sat', 'Đạo hàm và khảo sát hàm số'], ['gioi-han', 'Giới hạn, hàm số liên tục'], ['luong-giac', 'Hàm số lượng giác'], ['mu-logarit', 'Hàm số mũ và logarit'], ['tich-phan', 'Nguyên hàm, tích phân']]),
      topic('hinh-hoc', 'Hình học', [['hinh-hoc-phang', 'Hình học phẳng'], ['hinh-hoc-khong-gian', 'Hình học không gian'], ['oxyz', 'Tọa độ trong không gian']]),
      topic('thong-ke-xac-suat', 'Thống kê và xác suất', [['thong-ke', 'Thống kê mẫu số liệu'], ['xac-suat', 'Xác suất'], ['xac-suat-co-dieu-kien', 'Xác suất có điều kiện']]),
    ],
    skills: [['doc-do-thi-bang', 'Đọc đồ thị, bảng'], ['mo-hinh-hoa', 'Mô hình hóa thực tế'], ['suy-luan-logic', 'Suy luận lôgic']],
  },
  'tsa-doc-hieu': {
    course: { code: 'tsa-doc-hieu-2027', title: 'TSA 2027: Tư duy Đọc hiểu' },
    topics: [topic('khoa-hoc', 'Văn bản khoa học'), topic('van-hoc', 'Văn bản văn học'), topic('bao-chi', 'Văn bản báo chí')],
    skills: [['y-chinh', 'Ý chính'], ['chi-tiet', 'Chi tiết'], ['suy-luan', 'Suy luận'], ['tu-ngu', 'Từ ngữ'], ['thai-do-muc-dich', 'Thái độ, mục đích']],
  },
  'tsa-khoa-hoc': {
    course: { code: 'tsa-khoa-hoc-2027', title: 'TSA 2027: Tư duy Khoa học, giải quyết vấn đề' },
    topics: [
      topic('vat-ly', 'Vật lý', [['co-hoc', 'Cơ học'], ['nhiet', 'Vật lý nhiệt, khí lí tưởng'], ['dao-dong-song', 'Dao động, sóng'], ['dien-tu', 'Điện và từ'], ['hat-nhan', 'Vật lý hạt nhân, lượng tử']]),
      topic('hoa-hoc', 'Hóa học', [['hoa-dai-cuong', 'Hóa học đại cương'], ['hoa-vo-co', 'Hóa học vô cơ'], ['hoa-huu-co', 'Hóa học hữu cơ']]),
      topic('sinh-hoc', 'Sinh học', [['te-bao-vi-sinh', 'Tế bào, vi sinh vật'], ['sinh-ly', 'Sinh học cơ thể'], ['di-truyen', 'Di truyền'], ['tien-hoa-sinh-thai', 'Tiến hóa, sinh thái']]),
      topic('trai-dat-cong-nghe', 'Trái Đất và công nghệ'),
    ],
    skills: [['doc-du-lieu', 'Đọc dữ liệu'], ['thiet-ke-thi-nghiem', 'Thiết kế thí nghiệm'], ['so-sanh-quan-diem', 'So sánh quan điểm']],
  },
};

export const topicCode = (subject, code) => `${subject}-${code}`;

/** Mọi dòng của bảng topics: [môn, mã, mã cha, tên, loại, thứ tự], cha đứng trước con. */
export const topicRows = () => Object.entries(PROGRAM_TOPICS).flatMap(([subject, { topics, skills }]) => {
  const row = (code, parent, title, kind, position) => [subject, topicCode(subject, code), parent && topicCode(subject, parent), title, kind, position];
  return [...topics.map((item, index) => row(item.code, null, item.title, 'topic', index + 1)),
    ...topics.flatMap((item) => item.children.map((child, index) => row(child.code, item.code, child.title, 'topic', index + 1))),
    ...skills.map(([code, title], index) => row(code, null, title, 'skill', 101 + index))];
});
