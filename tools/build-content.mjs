#!/usr/bin/env node
// Turns content/lessons/*.txt into site/data/lessons.json and content/audio-manifest.json.
// Usage: node tools/build-content.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORD_RE, wordKey, wordFile } from '../site/js/text.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'content', 'lessons');
const outFile = path.join(root, 'site', 'data', 'lessons.json');
const manifestFile = path.join(root, 'content', 'audio-manifest.json');

const TERM_VOICE = 'af_heart';
// Voice names starting with "b" are British, the rest American.
const langOf = (voice) => (voice.startsWith('b') ? 'en-gb' : 'en-us');
const clipOf = (file, voice, speed, text) => ({ file, voice, lang: langOf(voice), speed, text });
const problems = [];

// Written forms the speech model reads wrongly; the display text is left untouched.
const SPEECH_FIXES = [
  [/\bT\/T\b/g, 'T T'],
  [/\bL\/C\b/g, 'L C'],
  [/\bCat6\b/g, 'Cat 6'],
  [/\bT568B\b/g, 'T 5 6 8 B'],
  [/\bPoE\b/g, 'P O E'],
  [/\bFOB\b/g, 'F O B'],
  [/\bLCL\b/g, 'L C L'],
  [/\bNVR\b/g, 'N V R'],
  [/\bUPS\b/g, 'U P S'],
  [/\bCCTV\b/g, 'C C T V'],
  [/\bRJ45\b/g, 'R J 45'],
  [/\bHS code\b/g, 'H S code'],
  [/\bCE\b/g, 'C E'],
  [/\bIP\b/g, 'I P'],
  [/\bUS\b/g, 'U S'],
  [/\b4-megapixel\b/g, '4 megapixel'],
  [/\b11:30\b/g, 'eleven thirty'],
];
const forSpeech = (text) => SPEECH_FIXES.reduce((s, [re, to]) => s.replace(re, to), text);

// Changes whenever a clip would sound different; the app puts it in the clip's address.
const clipCode = (c) => crypto.createHash('sha1').update(`${c.voice}|${c.speed}|${c.text}`).digest('hex').slice(0, 6);

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const isWordChar = (c) => c !== undefined && /[A-Za-z0-9]/.test(c);

function parsePairs(value) {
  // "A=Samantha, B=Daniel" -> {A:'Samantha', B:'Daniel'}; "Daniel" -> {'*':'Daniel'}
  if (!value) return null;
  if (!value.includes('=')) return { '*': value.trim() };
  const out = {};
  for (const part of value.split(',')) {
    const [k, ...v] = part.split('=');
    out[k.trim()] = v.join('=').trim();
  }
  return out;
}

function findSpans(en, terms, file) {
  const lower = en.toLowerCase();
  const found = [];
  terms.forEach((term, i) => {
    for (const variant of term.variants) {
      const needle = variant.toLowerCase();
      let from = 0;
      for (;;) {
        const at = lower.indexOf(needle, from);
        if (at < 0) break;
        const end = at + needle.length;
        if (!isWordChar(en[at - 1]) && !isWordChar(en[end])) found.push([at, end, i]);
        from = at + 1;
      }
    }
  });
  found.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]) || a[0] - b[0]);
  const kept = [];
  for (const span of found) {
    if (kept.every((k) => span[1] <= k[0] || span[0] >= k[1])) kept.push(span);
  }
  return kept.sort((a, b) => a[0] - b[0]);
}

function parseLesson(txt, file) {
  const [head, ...rest] = txt.split(/^== /m);
  const meta = {};
  for (const line of head.split('\n')) {
    const m = line.match(/^(\w+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  const sections = {};
  for (const r of rest) {
    const nl = r.indexOf('\n');
    sections[r.slice(0, nl).trim()] = r.slice(nl + 1);
  }
  for (const key of ['id', 'cat', 'kind', 'title', 'title_zh', 'scene', 'voice']) {
    if (!meta[key]) problems.push(`${file}: missing "${key}"`);
  }
  if (!sections.text || !sections.terms) problems.push(`${file}: needs "== text" and "== terms"`);

  const roles = parsePairs(meta.roles);
  const voices = parsePairs(meta.voice) || {};

  const terms = [];
  for (const line of (sections.terms || '').split('\n')) {
    if (!line.trim()) continue;
    const eq = line.indexOf(' = ');
    if (eq < 0) { problems.push(`${file}: bad term line "${line}"`); continue; }
    const variants = line.slice(0, eq).split('|').map((s) => s.trim()).filter(Boolean);
    terms.push({ t: variants[0], zh: line.slice(eq + 3).trim(), a: slug(variants[0]), variants, hits: 0 });
  }

  const sents = [];
  const blocks = (sections.text || '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim());
    if (lines.length !== 2) { problems.push(`${file}: expected 2 lines, got ${lines.length}: "${lines[0]}"`); continue; }
    let [en, zh] = lines;
    let sp;
    if (roles) {
      const m = en.match(/^([A-Z]): (.*)$/);
      if (!m || !roles[m[1]]) { problems.push(`${file}: no speaker on "${en}"`); continue; }
      sp = m[1];
      en = m[2];
    }
    const voice = voices[sp] || voices['*'];
    if (!voice) problems.push(`${file}: no voice for "${en}"`);
    const spans = findSpans(en, terms, file);
    for (const s of spans) terms[s[2]].hits++;
    const sent = { en, zh, t: spans };
    if (sp) sent.sp = sp;
    sents.push({ sent, voice });
  }
  for (const term of terms) {
    if (!term.hits) problems.push(`${file}: term "${term.t}" never appears in the text`);
  }

  return {
    lesson: {
      id: meta.id,
      cat: meta.cat,
      kind: meta.kind,
      title: meta.title,
      titleZh: meta.title_zh,
      scene: meta.scene,
      roles: roles || undefined,
      sents: sents.map((s) => s.sent),
      terms: terms.map(({ t, zh, a }) => ({ t, zh, a })),
    },
    voices: sents.map((s) => s.voice),
  };
}

const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.txt')).sort();
const lessons = [];
const manifest = [];
const termAudio = new Map();

for (const file of files) {
  const { lesson, voices } = parseLesson(fs.readFileSync(path.join(srcDir, file), 'utf8'), file);
  if (lesson.id !== path.basename(file, '.txt')) problems.push(`${file}: id "${lesson.id}" does not match the file name`);
  lessons.push(lesson);
  lesson.sents.forEach((s, i) => {
    const clip = clipOf(`${lesson.id}/${String(i + 1).padStart(2, '0')}.m4a`, voices[i], 0.95, forSpeech(s.en));
    s.h = clipCode(clip);
    manifest.push(clip);
  });
  for (const term of lesson.terms) {
    if (!termAudio.has(term.a)) termAudio.set(term.a, term.t);
    else if (termAudio.get(term.a).toLowerCase() !== term.t.toLowerCase()) {
      problems.push(`${file}: term "${term.t}" collides with "${termAudio.get(term.a)}"`);
    }
  }
}
const termCodes = new Map();
for (const [a, t] of termAudio) {
  const clip = clipOf(`terms/${a}.m4a`, TERM_VOICE, 0.9, forSpeech(t));
  termCodes.set(a, clipCode(clip));
  manifest.push(clip);
}
for (const lesson of lessons) for (const term of lesson.terms) term.h = termCodes.get(term.a);

// One clip per distinct word, so tapping a word in a lesson can pronounce it on any phone.
const wordKeys = new Map();
for (const lesson of lessons) {
  for (const s of lesson.sents) {
    for (const w of s.en.match(WORD_RE) || []) {
      const key = wordKey(w);
      if (!wordKeys.has(key)) wordKeys.set(key, w);
    }
  }
}
const wordFiles = new Map();
const wordCodes = {};
for (const [key, w] of wordKeys) {
  const f = wordFile(key);
  if (wordFiles.has(f)) problems.push(`word "${key}" and "${wordFiles.get(f)}" map to the same audio file`);
  wordFiles.set(f, key);
  const clip = clipOf(`words/${f}.m4a`, TERM_VOICE, 0.9, forSpeech(/[A-Z]/.test(key.slice(1)) ? key : w.toLowerCase() === 'i' ? 'I' : key));
  wordCodes[key] = clipCode(clip);
  manifest.push(clip);
}
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(path.join(path.dirname(outFile), 'words.json'), JSON.stringify(Object.fromEntries(Object.entries(wordCodes).sort(([a], [b]) => (a < b ? -1 : 1)))));

// Lessons alternate between the two tracks so each day's material differs from the last.
const order = { elv: lessons.filter((l) => l.cat === 'elv').map((l) => l.id), trd: lessons.filter((l) => l.cat === 'trd').map((l) => l.id) };

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ order, lessons }));
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1));

const sentCount = lessons.reduce((n, l) => n + l.sents.length, 0);
console.log(`${lessons.length} lessons, ${sentCount} sentences, ${termAudio.size} distinct terms, ${wordKeys.size} distinct words`);
console.log(`wrote ${path.relative(root, outFile)} (${(fs.statSync(outFile).size / 1024).toFixed(0)} KB) and ${path.relative(root, manifestFile)} (${manifest.length} clips)`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
