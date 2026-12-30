import { mountSiteFooter } from '../components/site-footer.js';
import { mountSiteHeader } from '../components/site-header.js';
import { startApp } from '../services/app-service.js';
import { watchPrograms } from '../services/program-service.js';

export async function mountLayout() {
  const { showPrograms } = mountSiteHeader(document.getElementById('site-header'));
  watchPrograms((list) => showPrograms(list.length > 0));
  startApp();
  await mountSiteFooter(document.getElementById('site-footer'));
}
