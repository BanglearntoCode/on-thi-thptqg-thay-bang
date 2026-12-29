-- Chọn 12 câu thử và một đề miễn phí cho ba môn. Chỉ có mã, không có nội dung hay đáp án. Database chưa có học liệu thì bỏ qua môn đó.
-- Câu thử: đáp án đã soát lại từng câu ngày 29/12/2026, không có hình, không nằm trong đề miễn phí của môn.
insert into private.trial_sets (subject_id, engine, questions)
select s.id, x.engine, x.questions from (values
  ('toan', 'reading', array['TOAN-MH23-Q02', 'TOAN-MH45-Q08', 'TOAN-MH25-Q03', 'TOAN-MH45-Q04', 'TOAN-MH45-Q03', 'TOAN-MH23-Q11', 'TOAN-MH25-Q10', 'TOAN-MH23-Q13', 'TOAN-MH33-Q16', 'TOAN-MH26-Q19', 'TOAN-MH29-Q17', 'TOAN-MH33-Q18']),
  ('tieng-anh', 'reading', array['TA26-06-Q06', 'TA26-06-Q07', 'TA26-06-Q08', 'TA26-06-Q09', 'TA26-06-Q10', 'TA26-06-Q11', 'TA26-06-Q14', 'TA26-06-Q16', 'TA26-06-Q24', 'TA26-06-Q25', 'TA26-06-Q27', 'TA26-06-Q28']),
  ('vat-ly', 'standard', array['VL26-06-02', 'VL26-05-05', 'VL26-03-11', 'VL26-26-17', 'VL26-04-17', 'VL26-26-09', 'VL26-26-06', 'VL26-26-15', 'VL26-05-20', 'VL26-07-19', 'VL26-26-27', 'VL26-04-24'])
) x(subject, engine, questions) join public.subjects s on s.code = x.subject
where cardinality(x.questions) = case x.engine when 'reading' then (select count(*) from private.thpt_questions q where q.id = any (x.questions))
  else (select count(*) from private.questions q where q.external_id = any (x.questions)) end;

insert into private.free_exams (subject_id, resource_id)
select s.id, x.resource from (values ('toan', 'reading:exam:TOAN-MH22'), ('tieng-anh', 'reading:exam:TA26-01'), ('vat-ly', 'standard:exam:VL26-08')) x(subject, resource)
join public.subjects s on s.code = x.subject where private.free_problem(s.id, x.resource) is null;
