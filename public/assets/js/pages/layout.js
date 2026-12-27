import { mountSiteFooter } from '../components/site-footer.js';
import { mountSiteHeader } from '../components/site-header.js';

export async function mountLayout() {
  mountSiteHeader(document.getElementById('site-header'));
  await mountSiteFooter(document.getElementById('site-footer'));
}
