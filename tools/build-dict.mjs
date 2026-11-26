#!/usr/bin/env node
// Cuts the ECDICT csv down to common words and splits it into small files the app loads on demand.
// Usage: node tools/build-dict.mjs <path/to/ecdict.csv>
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const csvPath = process.argv[2];
if (!csvPath) { console.error('usage: node tools/build-dict.mjs <ecdict.csv>'); process.exit(1); }
const outDir = path.join(root, 'site', 'data', 'dict');
const RANK_LIMIT = 45000;

function* rows(text) {
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); yield row; row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); yield row; }
}

function cleanTranslation(raw) {
  let lines = raw.split('\\n').map((l) => l.trim()).filter(Boolean);
  const main = lines.filter((l) => !l.startsWith('[网络]'));
  if (main.length) lines = main;
  const out = [];
  let total = 0;
  for (let line of lines) {
    if (line.length > 70) line = line.slice(0, 68).replace(/[,，;；、][^,，;；、]*$/, '') + '…';
    if (out.length >= 4 || total + line.length > 170) break;
    out.push(line);
    total += line.length;
  }
  return out.join('\n');
}

export const shardOf = (w) => (/^[a-z]{2}/.test(w) ? w.slice(0, 2) : /^[a-z]/.test(w) ? w[0] + '_' : '__');

// Words used in the lessons are always kept, whatever their frequency rank.
const lessons = JSON.parse(fs.readFileSync(path.join(root, 'site', 'data', 'lessons.json'), 'utf8')).lessons;
const lessonWords = new Set();
for (const l of lessons) {
  const all = l.sents.map((s) => s.en).concat(l.terms.map((t) => t.t)).join(' ');
  for (const w of all.match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g) || []) {
    lessonWords.add(w.toLowerCase());
    for (const part of w.toLowerCase().split('-')) lessonWords.add(part);
  }
}

console.log('reading csv…');
const text = fs.readFileSync(csvPath, 'utf8');
const all = new Map();
let header = true;
for (const r of rows(text)) {
  if (header) { header = false; continue; }
  const word = r[0];
  if (!/^[A-Za-z][A-Za-z'-]*$/.test(word) || !r[3]) continue;
  const key = word.toLowerCase();
  const frq = Number(r[9]) || 0;
  const bnc = Number(r[8]) || 0;
  const rank = Math.min(frq || 1e9, bnc || 1e9);
  const entry = { word, ph: r[1], tr: r[3], tagged: Boolean(r[7] || Number(r[5]) || r[6]), rank, ex: r[10] };
  const prev = all.get(key);
  // "china" and "China" share a key: prefer the lowercase spelling, then the more common one.
  if (!prev || (prev.word !== key && word === key) || (prev.word !== key && rank < prev.rank)) all.set(key, entry);
}
console.log(`${all.size} single-word entries with a translation`);

const lemmaOf = (e) => {
  const m = /(?:^|\/)0:([^/]+)/.exec(e.ex || '');
  return m ? m[1].toLowerCase() : null;
};

const keep = new Set();
for (const [key, e] of all) if (e.tagged || e.rank <= RANK_LIMIT) keep.add(key);
for (const w of lessonWords) {
  if (!all.has(w)) continue;
  keep.add(w);
  const lemma = lemmaOf(all.get(w));
  if (lemma && all.has(lemma)) keep.add(lemma);
}

const shards = new Map();
const shard = (w) => {
  const k = shardOf(w);
  if (!shards.has(k)) shards.set(k, { e: {}, f: {} });
  return shards.get(k);
};
for (const key of keep) {
  const e = all.get(key);
  const row = [e.ph || '', cleanTranslation(e.tr)];
  const lemma = lemmaOf(e);
  if (lemma && lemma !== key && keep.has(lemma)) row.push(lemma);
  shard(key).e[key] = row;
}
let forms = 0;
for (const key of keep) {
  for (const part of (all.get(key).ex || '').split('/')) {
    const [kind, value] = part.split(':');
    if (!value || kind === '0' || kind === '1') continue;
    const form = value.toLowerCase();
    if (form === key || keep.has(form) || !/^[a-z][a-z'-]*$/.test(form)) continue;
    const s = shard(form);
    if (!s.f[form]) { s.f[form] = key; forms++; }
  }
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
let bytes = 0;
let biggest = 0;
const digest = crypto.createHash('sha1');
for (const [k, data] of [...shards].sort(([a], [b]) => (a < b ? -1 : 1))) {
  const json = JSON.stringify(data);
  digest.update(k).update(json);
  fs.writeFileSync(path.join(outDir, `${k}.json`), json);
  bytes += json.length;
  biggest = Math.max(biggest, Buffer.byteLength(json));
}
// `v` changes when any dictionary file does; the app adds it to their addresses.
const abbr = {};
for (const line of fs.readFileSync(path.join(root, 'content', 'abbr.txt'), 'utf8').split('\n')) {
  const m = /^([A-Z0-9]+) = (.+)$/.exec(line.trim());
  if (m) abbr[m[1]] = m[2];
}
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({ v: digest.digest('hex').slice(0, 8), shards: [...shards.keys()].sort(), abbr }));

const resolve = (w) => {
  const s = shards.get(shardOf(w));
  return Boolean(s && (s.e[w] || s.f[w]));
};
const missing = [...lessonWords].filter((w) => !resolve(w)).sort();
console.log(`${keep.size} headwords, ${forms} inflected forms, ${shards.size} files, ${(bytes / 1048576).toFixed(1)} MB (largest file ${(biggest / 1024).toFixed(0)} KB)`);
console.log(`lesson words not in the dictionary (${missing.length}): ${missing.join(', ') || 'none'}`);
