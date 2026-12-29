/**
 * Phòng thi có cổng "Vào phòng thi". Bài kiểm thử không xét tới cổng thì bỏ qua nó bằng cách ghi sẵn là đã vào.
 * Muốn thấy cổng: đặt localStorage 'giu-cong' trước khi mở trang làm bài.
 */
export const skipGate = (context) => context.addInitScript(() => {
  const id = new URLSearchParams(location.search).get('luot');
  if (id && !localStorage.getItem('giu-cong')) sessionStorage.setItem(`on-thi-da-vao:${id}`, '1');
});

/** Bấm "Nộp bài": trên thanh đầu ở màn hình rộng, trong bảng câu ở điện thoại. */
export async function pressSubmit(page) {
  await page.locator('.player').waitFor();
  if (await page.locator('.player__submit').isVisible()) { await page.locator('.player__submit').click(); return; }
  if (!(await page.locator('.player__side').isVisible())) await page.locator('.player__toggle').click();
  await page.locator('.player__side-submit').click();
}
