-- Hoàn tác 20270101100000_free_offers.sql. Website bản mới vẫn chạy: nút TSA không có nhãn Miễn phí, khu Khóa đầy đủ không ghi số chuyên đề.
begin;
drop function if exists public.program_free();
drop function if exists public.practice_topic_count(text);
commit;
