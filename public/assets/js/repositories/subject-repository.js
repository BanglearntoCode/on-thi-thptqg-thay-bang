/**
 * Truy cập dữ liệu môn học.
 *
 * Hiện đọc từ cấu hình tĩnh. Các hàm trả về Promise để sau này đổi sang
 * Supabase mà không phải sửa service hay giao diện.
 */
import { SUBJECTS } from '../config/subjects.js';

export async function listSubjects() {
  return SUBJECTS;
}

export async function findSubjectByCode(code) {
  return SUBJECTS.find((subject) => subject.code === code) ?? null;
}
