// Seeds two weeks of practice and screenshots the progress page, to check the chart by eye.
import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.goto('http://localhost:8321/');
await page.waitForSelector('.lesson-card');
await page.evaluate(() => {
  const pad = (x) => String(x).padStart(2, '0');
  const s = JSON.parse(localStorage.getItem('yingyu-yike.v1'));
  const mins = [12, 0, 16, 14, 21, 0, 9, 15, 17, 0, 13, 38, 15, 11];
  mins.forEach((m, i) => {
    const d = new Date(); d.setDate(d.getDate() - (13 - i));
    if (m) s.log[`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`] = { rev: m + 3, add: i % 4, sec: m * 60, steps: ['listen'], lessons: 1 };
  });
  localStorage.setItem('yingyu-yike.v1', JSON.stringify(s));
});
await page.goto('http://localhost:8321/#/me');
await page.reload();
await page.waitForSelector('.chart');
await page.locator('.col').nth(11).click();
await page.locator('.viz').screenshot({ path: 'shots-chromium/chart.png' });
console.log(await page.locator('.chart-tip').textContent());
await browser.close();
