import { NAVIGATION, SITE } from '../config/site.js';
import { el, icon, siteUrl } from './dom.js';

export function mountSiteHeader(host) {
  const nav = el(
    'nav',
    { class: 'site-nav', id: 'site-nav', 'aria-label': 'Menu chính' },
    NAVIGATION.map(({ label, href }) => el('a', { href: siteUrl(href) }, label)),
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
      el(
        'a',
        { class: 'brand', href: siteUrl('index.html'), 'aria-label': `${SITE.name}, về trang chủ` },
        icon('logo', 'brand__mark'),
        el('span', { class: 'brand__text' }, el('span', { class: 'brand__small' }, SITE.tagline), SITE.shortName),
      ),
      toggle,
      nav,
    ),
  );
}
