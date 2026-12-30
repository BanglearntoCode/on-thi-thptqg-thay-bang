import { mountSiteFooter } from '../components/site-footer.js';
import { mountSiteHeader } from '../components/site-header.js';
import { startApp } from '../services/app-service.js';

export async function mountLayout() {
  mountSiteHeader(document.getElementById('site-header'));
  startApp();
  await mountSiteFooter(document.getElementById('site-footer'));
}
