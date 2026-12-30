import { NAVIGATION } from '../config/site.js';
import { looksSignedIn } from '../repositories/auth-repository.js';
import { isConfigured } from '../repositories/supabase-client.js';
import { learningPath, programListPath } from '../services/navigation.js';
import { brandLink } from './brand.js';
import { el, icon, siteUrl } from './dom.js';

export function mountSiteHeader(host) {
  const nav = el(
    'nav',
    { class: 'site-nav', id: 'site-nav', 'aria-label': 'Menu chính' },
    NAVIGATION.map(({ label, href }) => el('a', { href: siteUrl(href) }, label)),
    isConfigured ? el('a', { class: 'site-nav__account', href: siteUrl(looksSignedIn() ? learningPath : 'dang-nhap.html') }, looksSignedIn() ? 'Góc học tập' : 'Đăng nhập') : null,
  );

  const toggle = el(
    'button',
    { class: 'nav-toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'site-nav', 'aria-label': 'Mở menu' },
    icon('menu'),
  );

  const setOpen = (open) => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu');
    toggle.replaceChildren(icon(open ? 'close' : 'menu'));
  };

  /** Mục TSA, HSA nằm ngay sau Môn học, chỉ có khi máy chủ cho biết có kỳ thi được mở. */
  const programs = el('a', { href: siteUrl(programListPath) }, 'TSA, HSA');
  const showPrograms = (on) => { if (on) nav.children[0].after(programs); else programs.remove(); };

  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) setOpen(false);
  });
  host.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && nav.classList.contains('is-open')) {
      setOpen(false);
      toggle.focus();
    }
  });

  host.replaceChildren(
    el(
      'div',
      { class: 'wrap site-header__inner' },
      brandLink(),
      toggle,
      nav,
    ),
  );
  return { showPrograms };
}
