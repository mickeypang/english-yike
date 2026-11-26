// Downloads everything for offline use, cuts the network, and checks the app still works.
import { chromium } from 'playwright';

const BASE = 'http://localhost:8321/';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
const page = await context.newPage();
const problems = [];
const check = (cond, msg) => { if (!cond) problems.push(msg); else console.log('  ok:', msg); };
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

await page.goto(BASE);
await page.waitForSelector('.lesson-card');
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForFunction(() => navigator.serviceWorker.controller);
await page.goto(BASE + '#/me');
await page.getByRole('button', { name: '下载全部音频和词典' }).click();
await page.getByText('全部下载完成').waitFor({ timeout: 120000 });
const cached = await page.evaluate(async () => (await (await caches.open('media-v1')).keys()).length);
console.log('  cached media files:', cached);
check(cached === 1214 + 562, 'every clip and dictionary file is stored');

await context.setOffline(true);
await page.goto(BASE + '#/');
await page.reload();
await page.waitForSelector('.lesson-card');
check(true, 'home screen opens with no network');
await page.goto(BASE + '#/lesson/trd-02/read');
await page.waitForSelector('.text');
await page.locator('.w', { hasText: /^FOB$/ }).first().click();
await page.waitForFunction(() => { const t = document.querySelector('.sheet-body')?.textContent || ''; return t.includes('离岸价') && !t.includes('正在查词典'); });
const sheet = (await page.locator('.sheet-body').innerText()).replace(/\n+/g, ' | ');
console.log('  FOB:', sheet.slice(0, 160));
check(!sheet.includes('诡计') && sheet.includes('Free On Board'), 'FOB is explained as a trade term, not a watch chain');
await page.locator('.sheet-close').click();
await page.locator('.w', { hasText: /^discount$/ }).first().click();
await page.waitForFunction(() => document.querySelector('.sheet-body .ph'));
check(true, 'dictionary lookup works offline');
const played = await page.evaluate(async () => {
  const a = await import('./js/audio.js');
  const l = await import('./js/lessons.js');
  const lesson = l.getLesson('trd-09');
  return [await a.say(l.sentAudio(lesson, 8), 1), await a.say(l.termAudio(lesson.terms[0]), 1), await a.say(l.wordAudio('UPS'), 1)];
});
console.log('  offline playback:', played.join(', '));
check(played.every((r) => r === 'done'), 'sentence, term and word audio play offline');

await browser.close();
console.log(problems.length ? `\nPROBLEMS:\n  ${problems.join('\n  ')}` : '\nno problems');
process.exit(problems.length ? 1 : 0);
