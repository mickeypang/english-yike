// Playback of lesson clips, a speech-synthesis fallback for pasted-in text, and microphone recording.
import { state } from './store.js';

let el = null;
let token = 0;      // bumps whenever playback is replaced or stopped
let finish = null;  // resolves the promise of whatever is playing now
let unlocked = false;
const blobs = new Map();

function element() {
  if (!el) {
    el = new Audio();
    el.preload = 'auto';
  }
  return el;
}

function silentWav() {
  const n = 800;
  const buf = new Uint8Array(44 + n);
  const v = new DataView(buf.buffer);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  buf.fill(128, 44);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

// Phones only let a page start audio from inside a tap. Playing a moment of silence on the
// first tap unlocks the shared element, so later clips can start after an await or a timer.
export function unlock() {
  if (unlocked) return;
  unlocked = true;
  const a = element();
  a.src = silentWav();
  a.play().catch(() => {});
}

function settle(result) {
  if (finish) {
    const f = finish;
    finish = null;
    f(result);
  }
}

export function stop() {
  token++;
  settle('stopped');
  if (el) el.pause();
  if (window.speechSynthesis) speechSynthesis.cancel();
}

async function blobUrl(src) {
  if (blobs.has(src)) return blobs.get(src);
  const r = await fetch(src);
  if (!r.ok) throw new Error(`audio ${r.status}`);
  const url = URL.createObjectURL(await r.blob());
  blobs.set(src, url);
  if (blobs.size > 120) {
    const [oldSrc, oldUrl] = blobs.entries().next().value;
    URL.revokeObjectURL(oldUrl);
    blobs.delete(oldSrc);
  }
  return url;
}

export function preload(srcs) {
  for (const s of srcs) if (s) blobUrl(s).catch(() => {});
}

function playUrl(url, rate, my) {
  const a = element();
  return new Promise((resolve) => {
    finish = resolve;
    a.onended = () => { if (my === token) settle('done'); };
    a.onerror = () => { if (my === token) settle('error'); };
    a.src = url;
    a.defaultPlaybackRate = rate;
    a.playbackRate = rate;
    a.play().catch((err) => {
      if (my === token) settle(err && err.name === 'AbortError' ? 'stopped' : 'error');
    });
  });
}

// Every play function resolves to 'done', 'stopped', 'error' or 'none' (nothing can speak this).
async function play(src, rate) {
  stop();
  const my = token;
  let url;
  try {
    url = await blobUrl(src);
  } catch {
    return 'error';
  }
  if (my !== token) return 'stopped';
  return playUrl(url, rate, my);
}

export function playRecording(url) {
  stop();
  return playUrl(url, 1, token);
}

let voices = [];
function loadVoices() {
  voices = window.speechSynthesis ? speechSynthesis.getVoices().filter((v) => /^en([-_]|$)/i.test(v.lang)) : [];
}
if (window.speechSynthesis) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
}
export const canTTS = () => voices.length > 0;
// Browsers fill in their voice list a moment after the page loads.
export function voicesReady() {
  if (voices.length || !window.speechSynthesis) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setInterval(() => { loadVoices(); if (voices.length) done(); }, 150);
    const done = () => { clearInterval(t); resolve(); };
    setTimeout(done, 1200);
  });
}

function speak(text, rate, my) {
  return new Promise((resolve) => {
    finish = resolve;
    const u = new SpeechSynthesisUtterance(text);
    const us = voices.filter((v) => /en[-_]US/i.test(v.lang));
    const voice = us.find((v) => v.localService) || us[0] || voices[0];
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = rate >= 1 ? 0.95 : 0.75;
    u.onend = () => { if (my === token) settle('done'); };
    u.onerror = () => { if (my === token) settle('error'); };
    speechSynthesis.speak(u);
  });
}

// item: { src, text }. Uses the recorded clip when there is one, otherwise the device's own voice.
export async function say(item, rate) {
  const r = rate ?? state.settings.rate ?? 1;
  if (item.src) return play(item.src, r);
  if (!canTTS()) return 'none';
  stop();
  return speak(item.text, r, token);
}

export const canSay = (item) => Boolean(item.src) || canTTS();
export const failText = (r) => (r === 'none' ? '这台设备没有英文朗读功能' : '音频没能播放，请检查网络后再试');

export const recSupported = () => Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

// Starts recording. The returned stop() resolves to a playable URL. The microphone is released
// after every take, because phones play back quietly while it is held open.
export async function startRec() {
  stop();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise((resolve) => {
    rec.onstop = () => {
      for (const t of stream.getTracks()) t.stop();
      resolve(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' })));
    };
  });
  rec.start();
  return {
    stop() {
      if (rec.state !== 'inactive') rec.stop();
      return stopped;
    },
  };
}
