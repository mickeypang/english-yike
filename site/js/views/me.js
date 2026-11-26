// Progress, settings and backup.
import { h, dayKey, daysAgoKey, add } from '../util.js';
import { state, save, streak, dayActive, exportData, importData } from '../store.js';
import { isMature } from '../srs.js';
import { builtin, prog, allAudio } from '../lessons.js';
import { dictFiles } from '../dict.js';
import { go, toast } from '../ui.js';

const minutes = (sec) => Math.round((sec || 0) / 60);
const niceMax = (v) => [5, 10, 15, 20, 30, 40, 60, 90, 120, 180, 240].find((n) => n >= v) || Math.ceil(v / 60) * 60;

// Minutes practised on each of the last 14 days, as thin columns on one baseline.
function chart() {
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const key = daysAgoKey(i);
    const log = state.log[key] || {};
    const [, m, d] = key.split('-').map(Number);
    days.push({ key, label: `${m}月${d}日`, d, min: minutes(log.sec), rev: log.rev || 0, add: log.add || 0, today: i === 0 });
  }
  const peak = Math.max(...days.map((x) => x.min));
  const max = niceMax(Math.max(peak, 10));
  const tip = h('p', { class: 'chart-tip' }, '点一根柱子看那天的记录');
  const describe = (x) => `${x.label}${x.today ? '（今天）' : ''}：${x.min} 分钟，复习 ${x.rev} 个，新加 ${x.add} 个`;
  let labelled = false;

  const cols = days.map((x) => {
    // Only the tallest day and today carry a number; the rest are a tap away.
    const showValue = x.min > 0 && (x.today || (!labelled && x.min === peak));
    if (showValue && x.min === peak) labelled = true;
    const col = h('button', { class: `col ${x.today ? 'today' : ''}`, type: 'button', 'aria-label': describe(x) },
      h('span', { class: 'col-plot' },
        showValue && h('span', { class: 'col-val', style: `bottom:${(x.min / max) * 100}%` }, x.min),
        x.min > 0 && h('span', { class: 'bar', style: `height:${Math.max((x.min / max) * 100, 3)}%` })),
      h('span', { class: 'col-x' }, x.today ? '今天' : x.d % 2 === days[13].d % 2 ? x.d : ''));
    const select = () => {
      for (const c of col.parentNode.children) c.classList.toggle('sel', c === col);
      tip.textContent = describe(x);
    };
    col.addEventListener('click', select);
    col.addEventListener('mouseenter', select);
    col.addEventListener('focus', select);
    return col;
  });

  return h('section', { class: 'card viz' },
    h('h2', null, '最近 14 天每天练习的分钟数'),
    h('div', { class: 'chart' },
      h('div', { class: 'grid' },
        h('span', { class: 'gl', style: 'bottom:100%' }, h('i', null, max)),
        h('span', { class: 'gl', style: 'bottom:50%' }, h('i', null, max / 2)),
        h('span', { class: 'gl base', style: 'bottom:0' }, h('i', null, 0))),
      h('div', { class: 'cols' }, cols)),
    tip,
    h('details', null,
      h('summary', null, '用表格查看'),
      h('div', { class: 'table-wrap' },
        h('table', null,
          h('thead', null, h('tr', null, ['日期', '分钟', '复习', '新加'].map((t) => h('th', null, t)))),
          h('tbody', null, [...days].reverse().map((x) =>
            h('tr', null, h('td', null, x.label), h('td', null, x.min), h('td', null, x.rev), h('td', null, x.add))))))));
}

function seg(options, current, onPick) {
  const buttons = options.map(([value, label]) => {
    const b = h('button', { type: 'button', onclick: () => { onPick(value); save(); paint(); } }, label);
    b.value_ = value;
    return b;
  });
  const paint = () => { for (const b of buttons) b.classList.toggle('on', b.value_ === current()); };
  paint();
  return h('div', { class: 'seg' }, buttons);
}

function backup() {
  const note = h('p', { class: 'hint' });
  const fileName = () => `yingyu-yike-${dayKey()}.json`;
  const markDone = () => { state.backupAt = Date.now(); save(); };

  const download = h('button', { class: 'btn', type: 'button' }, '导出备份文件');
  download.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([exportData()], { type: 'application/json' }));
    const a = h('a', { href: url, download: fileName() });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    markDone();
    note.textContent = `备份文件 ${fileName()} 已交给浏览器下载。如果没有看到下载（比如在微信里打开时），请改用「复制备份文本」。`;
  });

  const copy = h('button', { class: 'btn', type: 'button' }, '复制备份文本');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(exportData());
      markDone();
      note.textContent = '备份文本已复制。把它粘贴到备忘录或发给自己保存；恢复时粘贴到下面的框里。';
    } catch {
      note.textContent = '这个浏览器不允许复制，请改用「导出备份文件」。';
    }
  });

  const paste = h('textarea', { class: 'answer', rows: 3, placeholder: '恢复：把备份文本粘贴到这里，或者用下面的按钮选择备份文件', spellcheck: 'false' });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const pick = h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, '选择备份文件');
  const restore = h('button', { class: 'btn danger', type: 'button', hidden: true });
  let pending = '';
  const stage = (text) => {
    pending = text;
    restore.hidden = !text.trim();
    restore.textContent = '用这份备份覆盖当前记录';
    delete restore.dataset.sure;
  };
  paste.addEventListener('input', () => stage(paste.value));
  file.addEventListener('change', async () => {
    if (!file.files[0]) return;
    stage(await file.files[0].text());
    note.textContent = `已读取 ${file.files[0].name}。`;
    file.value = '';
  });
  restore.addEventListener('click', () => {
    if (!restore.dataset.sure) {
      restore.dataset.sure = '1';
      restore.textContent = '这台设备上现有的记录会被替换。再点一次确认';
      return;
    }
    try {
      const n = importData(pending);
      toast(`已恢复，复习本里有 ${n} 个词句`);
      go('/me');
    } catch {
      note.textContent = '这不是本应用导出的备份，没有做任何改动。';
      stage('');
    }
  });

  return h('section', { class: 'card' },
    h('h2', null, '备份与恢复'),
    h('p', { class: 'muted small' }, '学习记录只保存在这台设备的这个浏览器里，电脑和手机之间不会自动同步。清理浏览器数据或换设备之前，先导出一份备份；在另一台设备上导入，就能接着学。'),
    h('div', { class: 'row wrap' }, download, copy),
    paste,
    h('div', { class: 'row wrap' }, pick, file, restore),
    note);
}

// Fetches every clip and dictionary file; the service worker keeps what passes through it.
function offline() {
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return null;
  const note = h('p', { class: 'hint' });
  const btn = h('button', { class: 'btn', type: 'button' }, '下载全部音频和词典');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const urls = [...allAudio(), ...(await dictFiles().catch(() => []))];
    let done = 0;
    let failed = 0;
    let next = 0;
    const worker = async () => {
      while (next < urls.length) {
        const url = urls[next++];
        try {
          const r = await fetch(url);
          if (!r.ok) failed++;
          await r.arrayBuffer();
        } catch {
          failed++;
        }
        if (++done % 20 === 0) note.textContent = `已下载 ${done} / ${urls.length}`;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    btn.disabled = false;
    note.textContent = failed
      ? `有 ${failed} 个文件没有下载成功。请在网络好的时候再点一次，已下载的不会重复下载。`
      : '全部下载完成，没有网络时也能学习了。';
  });
  return h('section', { class: 'card' },
    h('h2', null, '离线使用'),
    h('p', { class: 'muted small' }, '学过的课文会自动留在这台设备里。要在没有网络的地方（比如地下室、工地）学新课，可以先连着 Wi-Fi 把全部音频和词典下载好，大约 20 MB。'),
    btn, note);
}

export default function me(root) {
  const cards = Object.values(state.cards);
  const total = builtin('elv').length + builtin('trd').length;
  const finished = [...builtin('elv'), ...builtin('trd')].filter((l) => prog(l.id).done.length > 0).length;
  const tile = (label, value, unit, sub) => h('div', { class: 'tile' },
    h('span', { class: 'tile-label' }, label),
    h('span', { class: 'tile-value' }, value, unit && h('small', null, unit)),
    sub && h('span', { class: 'tile-sub' }, sub));
  const s = state.settings;

  add(root, h('div', { class: 'page' },
    h('header', { class: 'home-head' }, h('h1', null, '我的')),
    h('section', { class: 'tiles' },
      tile('连续练习', streak(), '天'),
      tile('累计练习', Object.keys(state.log).filter(dayActive).length, '天'),
      tile('学完课文', finished, `/ ${total} 篇`),
      tile('复习本', cards.length, '个', cards.length ? `已掌握 ${cards.filter(isMature).length} 个` : '')),
    chart(),
    h('section', { class: 'card settings' },
      h('h2', null, '设置'),
      h('div', { class: 'setting' }, h('span', null, '每天练习量', h('small', null, '精简约 15 分钟；完整是每句都练')),
        seg([['short', '精简'], ['full', '完整']], () => s.load, (v) => { s.load = v; })),
      h('div', { class: 'setting' }, h('span', null, '学习方向', h('small', null, '两个都学时，弱电和外贸隔天交替')),
        seg([['both', '都学'], ['elv', '弱电'], ['trd', '外贸']], () => s.track, (v) => { s.track = v; })),
      h('div', { class: 'setting' }, h('span', null, '朗读语速'),
        seg([[0.85, '稍慢'], [1, '正常']], () => s.rate, (v) => { s.rate = v; })),
      h('div', { class: 'setting' }, h('span', null, '自动播放', h('small', null, '进入听写、跟读和复习时自动读一遍')),
        seg([[true, '开'], [false, '关']], () => s.autoplay, (v) => { s.autoplay = v; }))),
    offline(),
    backup(),
    h('p', { class: 'muted small about' }, '词典数据来自开源项目 ECDICT（MIT 许可）。课文朗读由开源语音模型 Kokoro（Apache 2.0 许可）合成，不是真人录音。')));
}
