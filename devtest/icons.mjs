// Renders site/icons/icon.svg to the PNG sizes phones ask for. Usage: node icons.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const dir = new URL('../site/icons/', import.meta.url).pathname;
const svg = fs.readFileSync(dir + 'icon.svg', 'utf8');
const browser = await chromium.launch();
for (const size of [180, 192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: `${dir}icon-${size}.png` });
  await page.close();
}
await browser.close();
console.log('icons written');
