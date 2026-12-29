/** Google chặn đăng nhập trong trình duyệt nhúng của các ứng dụng nhắn tin, mạng xã hội. */
const APPS = [[/Zalo/i, 'Zalo'], [/MessengerForiOS|Orca-Android|Messenger/i, 'Messenger'], [/Instagram/i, 'Instagram'], [/FBAN|FBAV|FB_IAB/i, 'Facebook'], [/\bLine\//i, 'Line'], [/TikTok|musical_ly|BytedanceWebview/i, 'TikTok']];

/** { app, browser }: đang mở trong ứng dụng nào và nên chuyển sang trình duyệt nào. Trình duyệt thường thì trả về null. */
export function embeddedBrowser(agent = navigator.userAgent) {
  const app = APPS.find(([pattern]) => pattern.test(agent))?.[1];
  return app ? { app, browser: /iPhone|iPad|iPod/i.test(agent) ? 'Safari' : 'Chrome' } : null;
}
