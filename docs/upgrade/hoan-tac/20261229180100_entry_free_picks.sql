-- Hoàn tác 20261229180100_entry_free_picks.sql: tắt đề miễn phí của bảy môn mới. Bài học sinh đã làm vẫn còn.
delete from private.free_exams f using public.subjects s where s.id = f.subject_id and s.code in ('hoa-hoc', 'sinh-hoc', 'lich-su', 'dia-ly', 'gdktpl', 'tin-hoc', 'cong-nghe');
