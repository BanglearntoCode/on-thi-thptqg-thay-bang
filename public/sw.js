/**
 * Chạy nền tối giản: nhận thông báo và hiện trang "Đang mất mạng". KHÔNG lưu đệm bất cứ thứ gì, nên bản mới lên web là máy đã cài thấy ngay và máy dùng chung không lẫn dữ liệu.
 * Gỡ từ xa khi hỏng: xem docs/NHAC-HOC.md.
 */
const OFFLINE = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Đang mất mạng</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:1.125rem/1.6 system-ui,sans-serif;color:#14213d;background:#fff}main{max-width:24rem;padding:1.5rem}h1{margin:0;font-size:1.5rem}a{display:inline-block;margin-top:.5rem;padding:.75rem 1.25rem;border-radius:.5rem;background:#14213d;color:#fff;text-decoration:none}</style></head>
<body><main><h1>Đang mất mạng</h1><p>Bạn kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại. Câu đã trả lời trong bài đang làm vẫn nằm trên máy này.</p><a href="">Thử lại</a></main></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })));
});

self.addEventListener('push', (event) => {
  let message = {};
  try { message = event.data.json(); } catch { /* thông báo trống */ }
  const { title = 'Đến giờ học rồi', body = 'Bạn chọn một bài ngắn để bắt đầu nhé.', url = 'hoc-tap.html', tag = 'nhac-hoc' } = message;
  event.waitUntil(self.registration.showNotification(title, { body, tag, lang: 'vi', icon: 'assets/img/icon-192.png', badge: 'assets/img/icon-badge.png', data: { url } }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url ?? '', self.registration.scope);
  if (target.origin !== self.location.origin) return;
  // Luôn mở cửa sổ mới hoặc đưa ứng dụng lên trước, không thay trang đang mở: học sinh có thể đang làm bài.
  event.waitUntil(self.clients.openWindow(target.href));
});
