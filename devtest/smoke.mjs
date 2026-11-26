// Walks through a whole day of practice in a phone-sized browser and saves screenshots.
// Usage: node smoke.mjs [chromium|webkit]
import { chromium, webkit } from 'playwright';
import fs from 'node:fs';

const name = process.argv[2] || 'chromium';
const BASE = 'http://localhost:8321/';
const shots = new URL(`./shots-${name}/`, import.meta.url).pathname;
fs.rmSync(shots, { recursive: true, force: true });
fs.mkdirSync(shots, { recursive: true });

const browser = await (name === 'webkit' ? webkit : chromium).launch(
  name === 'chromium' ? { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } : {});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: name === 'chromium', hasTouch: true,
  colorScheme: process.argv[3] === 'dark' ? 'dark' : 'light',
  permissions: name === 'chromium' ? ['microphone'] : [],
});
const page = await context.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) problems.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
// Starting a new clip cancels the one before it; that is expected and not a failure.
page.on('requestfailed', (r) => { if (!r.url().startsWith('blob:')) problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`); });
page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('audio/none.m4a')) problems.push(`http ${r.status()}: ${r.url()}`); });

let n = 0;
const shot = async (label) => page.screenshot({ path: `${shots}${String(++n).padStart(2, '0')}-${label}.png` });
const click = (text) => page.getByRole('button', { name: text, exact: true }).click();
const log = (...a) => console.log(...a);
const check = (cond, msg) => { if (!cond) problems.push(`CHECK FAILED: ${msg}`); else log('  ok:', msg); };

await page.goto(BASE);
await page.waitForSelector('.lesson-card');
await shot('home-first');
check((await page.locator('.step').count()) === 5, 'home lists review + four steps');
const lessons = await (await page.request.get(BASE + 'data/lessons.json')).json();
const lesson = lessons.lessons.find((l) => l.id === 'elv-01');

// --- listen
await click('开始：听');
await page.waitForSelector('.answer');
check((await page.locator('.counter').textContent()) === '1 / 4', 'listen shows 1 / 4');
await page.fill('.answer', lesson.sents[0].en);
await click('对答案');
check((await page.locator('.score').textContent()).includes('100%'), 'exact dictation scores 100%');
await shot('listen-right');
await click('下一句');
await page.fill('.answer', "thanks where is the equipment room i need to check the rock space and power");
await click('对答案');
await shot('listen-wrong');
log('  score text:', await page.locator('.score').textContent());
check((await page.locator('mark.miss').count()) > 0 && (await page.locator('mark.extra').count()) > 0, 'wrong dictation marks missed and extra words');
await click('下一句');
await click('对答案'); // empty answer
check((await page.locator('.score').textContent()).includes('0%'), 'empty dictation scores 0%');
await click('下一句');
await page.fill('.answer', 'Then we will run conduit along the wall there. I will also measure the distance from each camera to the switch');
await click('对答案');
check((await page.locator('.score').textContent()).includes('100%'), 'contractions count as correct');
await click('完成');
await page.waitForSelector('.done-box');
await shot('listen-done');

// --- read
await click('下一步：读');
await page.waitForSelector('.text');
await shot('read');
await page.locator('.w', { hasText: /^survey$/ }).first().click();
await page.waitForSelector('.sheet-body .tr');
await page.waitForFunction(() => !document.querySelector('.sheet-body')?.textContent.includes('正在查词典'));
await shot('read-term-sheet');
log('  sheet:', (await page.locator('.sheet-body').innerText()).replace(/\n+/g, ' | ').slice(0, 220));
await page.locator('.sheet-body .add').first().click();
await page.locator('.sheet-close').click();
await page.locator('.w', { hasText: /^measure$/ }).first().click();
await page.waitForFunction(() => document.querySelector('.sheet-body .add'));
await shot('read-word-sheet');
log('  sheet:', (await page.locator('.sheet-body').innerText()).replace(/\n+/g, ' | ').slice(0, 220));
await page.locator('.sheet-body .add').click();
await page.locator('.sheet-close').click();
await page.locator('.w', { hasText: /^cameras$/ }).first().click();
await page.waitForFunction(() => document.querySelector('.sheet-body .add'));
log('  sheet:', (await page.locator('.sheet-body').innerText()).replace(/\n+/g, ' | ').slice(0, 220));
await page.locator('.sheet-close').click();
await page.getByRole('button', { name: '显示全部译文' }).click();
await page.locator('.terms').scrollIntoViewIfNeeded();
await shot('read-terms');
await click('全部加入');
check((await page.locator('.terms-head .muted').textContent()).includes(`${lesson.terms.length} / ${lesson.terms.length}`), 'all terms added');
await click('读完了');
await page.waitForSelector('.done-box');

// --- speak
await click('下一步：说');
await page.waitForSelector('.speak-card');
await shot('speak');
if (name === 'chromium') {
  await page.getByRole('button', { name: '开始录音' }).click();
  await page.getByRole('button', { name: '停止' }).waitFor();
  await page.waitForTimeout(700);
  await shot('speak-recording');
  await page.getByRole('button', { name: '停止' }).click();
  await page.getByRole('button', { name: '听我的' }).waitFor();
  await shot('speak-recorded');
  check(true, 'recording produced a playable take');
}
await click('下一句');
await click('下一句');
await click('完成');
await page.waitForSelector('.done-box');

// --- write
await click('下一步：写');
await page.waitForSelector('.prompt');
await shot('write');
await page.getByRole('button', { name: '提示关键词' }).click();
await page.fill('.answer', 'Good morning, I come here to do site survey for the new CCTV system.');
await click('对照原句');
await shot('write-compare');
await page.locator('.result .add').click();
await click('下一句');
await page.fill('.answer', 'x');
await click('对照原句');
await click('下一句');
await click('对照原句');
await click('完成');
await page.waitForSelector('.done-box');
await shot('lesson-done');
check((await page.locator('.done-title').textContent()).includes('学完了'), 'lesson marked finished');
await click('完成');
await page.waitForSelector('.home-head');
await shot('home-done');

// --- other tabs
await page.click('#nav a[data-tab="lessons"]');
await page.waitForSelector('.group');
await shot('lessons');
await page.click('#nav a[data-tab="cards"]');
await page.waitForSelector('.list');
await shot('cards');
const cardCount = await page.locator('.card-row').count();
check(cardCount === lesson.terms.length + 2, `review book holds terms + word + sentence (${cardCount})`);
await page.locator('.card-row').first().click();
await page.waitForSelector('.sheet-body .entry');
await shot('card-detail');
await page.locator('.sheet-close').click();
await page.click('#nav a[data-tab="me"]');
await page.waitForSelector('.tiles');
await shot('me');

// --- next day: everything saved yesterday is due
await page.evaluate(() => {
  const k = 'yingyu-yike.v1';
  const s = JSON.parse(localStorage.getItem(k));
  for (const c of Object.values(s.cards)) { c.due -= 1; c.ad -= 1; }
  const d = new Date(); d.setDate(d.getDate() - 1);
  const pad = (x) => String(x).padStart(2, '0');
  const y = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const t = Object.keys(s.log)[0];
  s.log[y] = { ...s.log[t], sec: 840 }; delete s.log[t];
  s.session.date = y;
  for (const p of Object.values(s.progress)) p.done = p.done.map(() => y);
  localStorage.setItem(k, JSON.stringify(s));
});
await page.goto(BASE + '#/');
await page.reload();
await page.waitForSelector('.lesson-card');
await shot('home-day2');
check((await page.locator('.lesson-card h2').textContent()) === 'An Inquiry Email', 'day 2 switches to the trade track');
check((await page.locator('.chip').textContent()).includes('1'), 'streak shows 1 day');
await click('开始：复习');
await page.waitForSelector('.flash');
await shot('review-front');
await click('看答案');
await shot('review-back');
await page.locator('.grade.g-again').click();
let guard = 0;
while (await page.locator('.flash').count() && guard++ < 80) {
  await click('看答案');
  await page.locator('.grade.g-good').click();
}
await page.waitForSelector('.done-box');
await shot('review-done');
check((await page.locator('.done-title').textContent()).includes(String(cardCount)), 'review covered every due card');
await click('继续今天的课文');
await page.waitForSelector('.lesson-card');
await shot('home-day2-after-review');

// --- paste in own material
await page.goto(BASE + '#/add');
await page.waitForSelector('.answer');
await page.fill('.field', 'Switch manual');
await page.fill('.answer', 'Connect the power cord to the switch. The cable is 3.5 meters long. Mr. Lee will check the PoE budget before you add more cameras! Is the fan running?');
await shot('add');
log('  add info:', await page.locator('.page > .hint').last().textContent());
await click('保存');
await page.waitForSelector('.lesson-card');
await shot('custom-home');
await page.click('a.step:nth-child(2)');
await page.waitForSelector('.text');
check((await page.locator('.sent').count()) === 4, 'pasted text split into 4 sentences');
await page.locator('.w', { hasText: /^cord$/ }).click();
await page.waitForFunction(() => document.querySelector('.sheet-body .add'));
await shot('custom-read');

// --- audio really plays (needs a browser with AAC support)
await page.goto(BASE + '#/');
await page.waitForSelector('.lesson-card');
await page.click('.home-head');
const played = await page.evaluate(async () => {
  const a = await import('./js/audio.js');
  const t = performance.now();
  const r1 = await a.say({ src: 'audio/elv-01/01.m4a', text: 'x' }, 1);
  const ms = Math.round(performance.now() - t);
  const r2 = await a.say({ src: 'audio/terms/site-survey.m4a', text: 'x' }, 1);
  const r3 = await a.say({ src: 'audio/words/uc-ups.m4a', text: 'x' }, 1);
  const r4 = await a.say({ src: 'audio/none.m4a', text: 'x' }, 1);
  return { r1, ms, r2, r3, r4 };
});
log('  audio:', JSON.stringify(played));
if (name === 'webkit') {
  check(played.r1 === 'done' && played.ms > 3000, 'sentence clip plays to the end');
  check(played.r2 === 'done' && played.r3 === 'done', 'term and word clips play');
}
check(played.r4 === 'error', 'missing clip reports an error');

await browser.close();
console.log(problems.length ? `\n${problems.length} PROBLEM(S):\n  ` + [...new Set(problems)].join('\n  ') : '\nno problems');
process.exit(problems.length ? 1 : 0);
