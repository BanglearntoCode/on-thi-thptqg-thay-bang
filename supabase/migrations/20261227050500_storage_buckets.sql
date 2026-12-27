-- Hai bucket riêng tư. Không có policy trên storage.objects, nên trình duyệt không đọc trực tiếp được:
-- máy chủ tạo đường dẫn có chữ ký, hết hạn nhanh.
-- Không nhận SVG vì tệp SVG có thể chứa mã chạy được.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('source-documents', 'source-documents', false, 52428800, array['application/pdf']),
  ('question-media', 'question-media', false, 10485760,
    array['image/png', 'image/jpeg', 'image/webp', 'audio/mpeg', 'audio/mp4', 'audio/ogg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
