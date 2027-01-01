-- Đề miễn phí của kỳ thi riêng (TSA) cho khách xem trước khi đăng nhập, và số chuyên đề luyện được của khóa đề.
-- Cả hai chỉ đọc, chỉ trả về tên đề và con số, không có câu hỏi. Không mở thêm đề nào: danh sách lấy từ private.free_exams như trước.
-- Quay lại: chạy docs/upgrade/hoan-tac/20270101100000_free_offers.sql.

-- Mỗi phần thi có đề miễn phí một dòng. Kỳ thi đang ẩn hoặc sắp mở thì không có dòng nào. Người đã đăng nhập nhận thêm số lượt còn lại.
create function public.program_free() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('program', p.code, 'subject', s.code, 'free', o.free) order by p.position, s.position), '[]')
    from public.programs p join public.subjects s on s.program_id = p.id and s.status <> 'hidden'
    cross join lateral (select private.free_offer(s.id, '') as free) o
    where p.status = 'active' and o.free is not null
$$;

-- Số chuyên đề có từ 10 câu đã duyệt trong các đề đang mở, cùng mức với ENOUGH_QUESTIONS ở services/practice-service.js.
create function public.practice_topic_count(p_course text) returns integer
language sql stable security definer set search_path = '' as $$
  with recursive tree as (
    select t.id, t.id as root, c.id as course_id from public.courses c join public.course_topics ct on ct.course_id = c.id join public.topics t on t.id = ct.topic_id
      where c.code = p_course and c.status = 'active' and t.parent_id is null and t.code <> 'chua-phan-loai'
    union all select t.id, tree.root, tree.course_id from public.topics t join tree on t.parent_id = tree.id)
  select count(*)::integer from (
    select tree.root from tree join private.question_topics qt on qt.topic_id = tree.id and qt.is_primary join private.questions q on q.id = qt.question_id and q.review_status = 'approved'
      where exists (select 1 from private.exam_items i join public.exams e on e.id = i.exam_id where i.question_id = q.id and i.included and e.course_id = tree.course_id and e.status = 'published' and e.restricted_at is null)
      group by tree.root having count(*) >= 10) x
$$;

revoke all on function public.program_free(), public.practice_topic_count(text) from public;
grant execute on function public.program_free(), public.practice_topic_count(text) to anon, authenticated;
