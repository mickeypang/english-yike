// Opens the published site in a phone-sized Safari-engine browser and checks the basics.
// Usage: node live.mjs <site address ending in />
import { webkit } from 'playwright';
const BASE = process.argv[2];
const browser = await webkit.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('response', (r) => { if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`); });
await page.goto(BASE);
await page.waitForSelector('.lesson-card');
console.log('  lesson of the day:', await page.locator('.lesson-card h2').textContent());
await page.goto(BASE + '#/lesson/trd-02/read');
await page.waitForSelector('.text');
await page.locator('.w', { hasText: /^discount$/ }).first().click();
await page.waitForFunction(() => document.querySelector('.sheet-body .ph'));
console.log('  lookup:', (await page.locator('.sheet-body').innerText()).replace(/\n+/g, ' | ').slice(0, 120));
const played = await page.evaluate(async () => {
  const a = await import('./js/audio.js');
  const l = await import('./js/lessons.js');
  const lesson = l.getLesson('elv-01');
  return [await a.say(l.sentAudio(lesson, 0), 1), await a.say(l.termAudio(lesson.terms[0]), 1), await a.say(l.wordAudio('UPS'), 1)];
});
console.log('  playback:', played.join(', '));
if (!played.every((r) => r === 'done')) problems.push('audio did not play');
console.log('  service worker:', await page.evaluate(() => navigator.serviceWorker.ready.then((r) => Boolean(r.active))));
await browser.close();
console.log(problems.length ? `PROBLEMS:\n  ${problems.join('\n  ')}` : 'no problems');
process.exit(problems.length ? 1 : 0);
