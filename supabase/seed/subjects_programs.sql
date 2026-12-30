-- TỆP SINH TỰ ĐỘNG từ public/assets/js/config/programs.js bằng npm run seed:build. Không sửa tay.
-- Bản database cũ chưa có bảng kỳ thi thì bỏ qua.
do $$ begin
if to_regclass('public.programs') is null then return; end if;
insert into public.programs (code, name, position) values
  ('tsa', 'TSA', 1),
  ('hsa', 'HSA', 2)
on conflict (code) do update set name = excluded.name, position = excluded.position;
insert into public.subjects (code, name, status, position, program_id)
  select v.code, v.name, 'active', v.position, p.id from (values
  ('tsa-toan', 'TSA Tư duy Toán học', 'tsa', 101),
  ('tsa-doc-hieu', 'TSA Tư duy Đọc hiểu', 'tsa', 102),
  ('tsa-khoa-hoc', 'TSA Tư duy Khoa học, giải quyết vấn đề', 'tsa', 103)
  ) v(code, name, program, position) join public.programs p on p.code = v.program
on conflict (code) do update set name = excluded.name, status = excluded.status, position = excluded.position, program_id = excluded.program_id;
end $$;
