/** Web cài lên màn hình chính và nhận thông báo trên trình duyệt này. Không vẽ DOM. */
import { siteUrl } from '../components/dom.js';
import { forgetDevice, registerDevice } from '../repositories/push-repository.js';
import { getSession } from '../repositories/auth-repository.js';

/** false thì mọi máy tự gỡ phần chạy nền ở lần mở sau. Xem docs/NHAC-HOC.md. */
const HAS_WORKER = true;
const SNOOZE_KEY = 'on-thi-moi-cai';
const OWNER_KEY = 'on-thi-nhac-hoc'; // tài khoản đã bật thông báo trên máy này
const SNOOZE_DAYS = 30;
const HOUR = 3_600_000;

const store = { get: (key) => { try { return localStorage.getItem(key); } catch { return null; } }, set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* bộ nhớ bị tắt */ } }, remove: (key) => { try { localStorage.removeItem(key); } catch { /* bộ nhớ bị tắt */ } } };

// iPad mới tự nhận là máy Mac, nhưng Mac không có màn hình cảm ứng.
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// Cài đặt ------------------------------------------------------------------------------------------
let installEvent = null;
const listeners = new Set();
addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installEvent = event; for (const listener of listeners) listener(); });
addEventListener('appinstalled', () => { installEvent = null; for (const listener of listeners) listener(); });
export const onInstallChange = (listener) => listeners.add(listener);

const isSnoozed = () => Date.now() - Number(store.get(SNOOZE_KEY) ?? 0) < SNOOZE_DAYS * 24 * HOUR;
export const snoozeInstall = () => store.set(SNOOZE_KEY, String(Date.now()));
/** 'button': trình duyệt có nút cài; 'steps': iPhone, iPad phải tự thêm; null: đã cài, đã hẹn sau hoặc trình duyệt không cài được. */
export const installWay = () => (isInstalled() || isSnoozed() ? null : installEvent ? 'button' : isApple() ? 'steps' : null);
export async function install() {
  const event = installEvent;
  installEvent = null; // mỗi lời mời của trình duyệt chỉ dùng được một lần
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome !== 'accepted') snoozeInstall();
}

// Thông báo ----------------------------------------------------------------------------------------
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
/** 'install': iPhone, iPad cần thêm web vào màn hình chính trước; 'none': trình duyệt không hỗ trợ; 'denied': đã bị chặn; 'ask' hoặc 'granted'. */
export const pushSupport = () => (canPush() ? { default: 'ask' }[Notification.permission] ?? Notification.permission : isApple() && !isInstalled() ? 'install' : 'none');

const registration = () => navigator.serviceWorker.getRegistration(siteUrl(''));
const subscription = async () => (canPush() ? (await registration())?.pushManager.getSubscription() : null) ?? null;
const keyBytes = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));
const sameKey = (current, key) => { const own = current.options?.applicationServerKey; return !own || String(new Uint8Array(own)) === String(keyBytes(key)); };

/** Máy này có đang nhận thông báo cho tài khoản đang mở không. */
export async function isReceiving(userId) { return store.get(OWNER_KEY)?.split(' ')[0] === userId && Notification.permission === 'granted' && (await subscription()) !== null; }

const remember = (userId) => store.set(OWNER_KEY, `${userId} ${Date.now()}`);

/** Xin quyền và đăng ký máy này. Chỉ gọi khi học sinh vừa bấm nút. */
export async function receive(key, userId) {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Trình duyệt đang chặn thông báo của website. Bạn mở phần cài đặt của trình duyệt để cho phép nhé.');
  await startWorker();
  const { pushManager } = await navigator.serviceWorker.ready;
  let current = await pushManager.getSubscription();
  // Đăng ký của tài khoản khác hoặc của khóa cũ thì bỏ, để không lẫn thông báo giữa hai người dùng chung máy.
  if (current && (store.get(OWNER_KEY)?.split(' ')[0] !== userId || !sameKey(current, key))) { await current.unsubscribe(); current = null; }
  try { current ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }); } catch { throw new Error('Trình duyệt này chưa bật được thông báo. Bạn thử lại hoặc dùng trình duyệt khác nhé.'); }
  await registerDevice(current.toJSON());
  remember(userId);
}

/** Gỡ thông báo khỏi máy này: khi tắt nhắc học hoặc trước khi đăng xuất. Mất mạng thì địa chỉ cũ tự hỏng, máy chủ xóa ở lần gửi sau. */
export async function stopReceiving() {
  if (store.get(OWNER_KEY) === null) return;
  store.remove(OWNER_KEY);
  const current = await subscription();
  if (!current) return;
  await forgetDevice(current.endpoint).catch(() => {});
  await current.unsubscribe();
}

/** Mỗi giờ báo một lần là máy còn dùng, để nhắc đúng máy vừa dùng và không giảm nhắc. Phiên đăng nhập đã hết hoặc đổi người thì gỡ. */
async function refreshDevice() {
  const saved = store.get(OWNER_KEY);
  if (!saved) return;
  const [owner, at] = saved.split(' ');
  const userId = (await getSession())?.user.id;
  if (userId !== owner) { await stopReceiving(); return; }
  if (Date.now() - Number(at) < HOUR && new URLSearchParams(location.search).get('tu') !== 'nhac') return;
  const current = await subscription();
  if (!current) { store.remove(OWNER_KEY); return; }
  await registerDevice(current.toJSON());
  remember(owner);
}

const startWorker = () => navigator.serviceWorker.register(siteUrl('sw.js'), { scope: siteUrl(''), updateViaCache: 'none' });

/** Chạy sau khi trang đã hiện. Lỗi ở đây không được làm hỏng trang. */
export async function startApp() {
  if (!('serviceWorker' in navigator)) return;
  try {
    if (!HAS_WORKER) { await stopReceiving(); await (await registration())?.unregister(); return; }
    await startWorker();
    await refreshDevice();
  } catch (error) { console.warn('Phần chạy nền chưa bật được:', error.message); }
}
