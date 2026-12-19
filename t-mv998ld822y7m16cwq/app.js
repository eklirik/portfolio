/* EKLIRIK · удалённая панель задач для Claude.
   Хранилище — приватный репозиторий GitHub (задача = issue, сообщения = комментарии).
   Без библиотек и внешних шрифтов: работает на слабом интернете, офлайн-очередь в IndexedDB. */
'use strict';

const VER = '1.0.0';
const API = 'https://api.github.com';
const LS_CFG = 'rt.cfg', LS_SEEN = 'rt.seen', LS_DRAFT = 'rt.draft';
const ST = {
  new: 'Отправлено', queued: 'В очереди', working: 'Работает', approval: 'Нужно разрешение',
  waiting: 'Ждёт ответа', done: 'Готово', error: 'Ошибка', stopped: 'Остановлено', closed: 'В архиве', local: 'Ждёт сети'
};
const MODES = {
  auto: ['Авто', 'Claude сам решает, спрашивает только о рискованном'],
  ask: ['Спрашивать меня', 'Каждое изменение и команда — через кнопку «Разрешить»'],
  plan: ['Только план', 'Ничего не меняет: изучает и присылает план']
};
const ACTIVE = new Set(['new', 'queued', 'working', 'approval', 'waiting', 'error', 'local']);
const BUSY = new Set(['new', 'queued', 'working']);

/* ---------- утилиты ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const touch = matchMedia('(pointer: coarse)').matches;

function ago(ts) {
  if (!ts) return '';
  const t = typeof ts === 'number' ? ts : Date.parse(ts);
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 45) return 'сейчас';
  if (s < 3600) return Math.round(s / 60) + ' мин';
  if (s < 86400) return Math.round(s / 3600) + ' ч';
  const d = new Date(t);
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}
const hhmm = ts => new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dur = s => { s = Math.round(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

/* маркер служебных данных в начале комментария: <!--rt {...}--> */
function mark(obj) { return '<!--rt ' + JSON.stringify(obj).replace(/>/g, '\\u003e') + '-->'; }
function parse(body) {
  const m = /^\s*<!--rt (\{[\s\S]*?\})-->\s*/.exec(body || '');
  if (!m) return { by: 'me', k: 'msg', text: (body || '').trim(), raw: true };
  let meta = {};
  try { meta = JSON.parse(m[1]); } catch (e) { /* битый маркер — показываем как текст */ }
  return Object.assign({ by: 'me', k: 'msg' }, meta, { text: body.slice(m[0].length).trim() });
}

/* ---------- мини-markdown (всё экранируется) ---------- */
function inl(t) {
  let s = esc(t);
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => '<code>' + codes[i] + '</code>');
}
function mdBlocks(t) {
  const lines = t.split('\n');
  let html = '', list = null, para = [], table = [];
  const flush = () => { if (para.length) { html += '<p>' + para.map(inl).join('<br>') + '</p>'; para = []; } };
  const endList = () => { if (list) { html += '</' + list + '>'; list = null; } };
  const endTable = () => {
    if (table.length) {
      html += '<pre>' + esc(table.filter(l => !/^\s*\|?[\s:|-]+\|?\s*$/.test(l)).map(l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()).join('  ·  ')).join('\n')) + '</pre>';
      table = [];
    }
  };
  for (const ln of lines) {
    let m;
    if (/^\s*\|/.test(ln)) { flush(); endList(); table.push(ln); continue; } else endTable();
    if (!ln.trim()) { flush(); endList(); continue; }
    if ((m = ln.match(/^\s*#{1,6}\s+(.*)/))) { flush(); endList(); html += '<h4>' + inl(m[1]) + '</h4>'; continue; }
    if ((m = ln.match(/^\s*[-*•]\s+(.*)/))) { flush(); if (list !== 'ul') { endList(); html += '<ul>'; list = 'ul'; } html += '<li>' + inl(m[1]) + '</li>'; continue; }
    if ((m = ln.match(/^\s*\d+[.)]\s+(.*)/))) { flush(); if (list !== 'ol') { endList(); html += '<ol>'; list = 'ol'; } html += '<li>' + inl(m[1]) + '</li>'; continue; }
    if ((m = ln.match(/^\s*>\s?(.*)/))) { flush(); endList(); html += '<blockquote>' + inl(m[1]) + '</blockquote>'; continue; }
    endList(); para.push(ln);
  }
  endTable(); flush(); endList();
  return html;
}
function md(src) {
  const parts = String(src || '').replace(/\r/g, '').split(/```[^\n]*\n?/);
  return parts.map((p, i) => i % 2 ? '<pre><code>' + esc(p.replace(/\n$/, '')) + '</code></pre>' : mdBlocks(p)).join('');
}
const plain = s => String(s || '').replace(/```[\s\S]*?```/g, ' [код] ').replace(/\[\[file:[^|\]]+\|([^|\]]*)\|\d+\]\]/g, '📎 $1').replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, ' ').replace(/[*`#>|]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();

/* ---------- иконки ---------- */
const I = {
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  sync: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4"/></svg>'
};

/* ---------- IndexedDB (key-value) ---------- */
const db = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('rt', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction('kv', mode), st = t.objectStore('kv');
      const q = fn(st);
      t.oncomplete = () => res(q && q.result);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    get: k => tx('readonly', s => s.get(k)),
    set: (k, v) => tx('readwrite', s => s.put(v, k)),
    del: k => tx('readwrite', s => s.delete(k)),
    clear: () => tx('readwrite', s => s.clear())
  };
})();

/* ---------- шифрование ключа PIN-кодом (PBKDF2 + AES-GCM) ---------- */
async function pinKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(text, pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await pinKey(pin, salt), new TextEncoder().encode(text));
  return { s: b64(salt), i: b64(iv), d: b64(data) };
}
async function unseal(enc, pin) {
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.i) }, await pinKey(pin, unb64(enc.s)), unb64(enc.d));
  return new TextDecoder().decode(data);
}

/* ---------- состояние ---------- */
const S = {
  cfg: JSON.parse(localStorage.getItem(LS_CFG) || 'null'),
  token: null,
  C: { issues: {}, comments: {}, full: {}, lastSync: null, etag: null },
  out: [],
  seen: JSON.parse(localStorage.getItem(LS_SEEN) || '{}'),
  drafts: JSON.parse(localStorage.getItem(LS_DRAFT) || '{}'),
  route: { v: 'list' },
  filter: 'active',
  opt: { session: 'new', mode: 'auto' },
  sync: { busy: false, fails: 0, err: null, last: 0, fast: 0, timer: 0 },
  rate: null,
  rec: null,
  audio: { el: null, id: null, urls: new Map() },
  files: new Map(),
  hiddenAt: 0,
  pinFails: +(localStorage.getItem('rt.pinf') || 0),
  installEvt: null,
  notifiedMax: +(localStorage.getItem('rt.notif') || 0)
};
const R = () => S.cfg.repo;
const saveCfg = () => localStorage.setItem(LS_CFG, JSON.stringify(S.cfg));
let saveT = 0;
function saveCache() { clearTimeout(saveT); saveT = setTimeout(() => db.set('cache', S.C).catch(() => {}), 300); }
const saveOut = () => db.set('outbox', S.out).catch(() => {});
const saveSeen = () => localStorage.setItem(LS_SEEN, JSON.stringify(S.seen));

/* ---------- GitHub ---------- */
class NetErr extends Error {}
async function gh(path, { method = 'GET', body, etag, accept, timeout = 25000, raw = false } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  const h = { Authorization: 'Bearer ' + S.token, Accept: accept || 'application/vnd.github+json' };
  if (etag) h['If-None-Match'] = etag;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  let r;
  try {
    r = await fetch(path.startsWith('http') ? path : API + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, cache: 'no-store', signal: ctl.signal, referrerPolicy: 'no-referrer' });
  } catch (e) {
    throw new NetErr(e.name === 'AbortError' ? 'Сеть не ответила вовремя' : 'Нет соединения');
  } finally { clearTimeout(t); }
  const rem = r.headers.get('x-ratelimit-remaining');
  if (rem !== null) S.rate = { rem: +rem, reset: +r.headers.get('x-ratelimit-reset') * 1000 };
  if (r.status === 304) return { status: 304 };
  if (!r.ok) {
    let msg = r.status + '';
    try { const j = await r.json(); msg = j.message || msg; } catch (e) { /* */ }
    const err = new Error(msg); err.status = r.status; throw err;
  }
  const data = raw ? await r.blob() : (r.status === 204 ? null : await r.json());
  return { status: r.status, etag: r.headers.get('etag'), data };
}
async function gql(query, variables) {
  const r = await gh('/graphql', { method: 'POST', body: { query, variables } });
  if (r.data.errors) { const e = new Error(r.data.errors.map(x => x.message).join('; ')); e.status = 400; throw e; }
  return r.data.data;
}
const Q_SYNC = `query($o:String!,$n:String!,$since:DateTime,$c:Int!){repository(owner:$o,name:$n){issues(first:30,orderBy:{field:UPDATED_AT,direction:DESC},filterBy:{since:$since}){nodes{number title state body createdAt updatedAt labels(first:10){nodes{name}} comments(last:$c){totalCount nodes{databaseId body createdAt updatedAt}}}}}}`;

function mergeIssue(it, limit) {
  const n = it.number, C = S.C;
  C.issues[n] = { n, title: it.title, state: it.state.toLowerCase(), body: it.body, created: it.createdAt, updated: it.updatedAt, labels: it.labels.nodes.map(l => l.name), total: it.comments.totalCount };
  const have = C.comments[n] || [];
  const ids = new Map(have.map(c => [c.id, c]));
  const got = it.comments.nodes.map(c => ({ id: c.databaseId, body: c.body, created: c.createdAt, updated: c.updatedAt }));
  const maxHave = have.length ? have[have.length - 1].id : 0;
  if (got.length >= limit && have.length && got[0].id > maxHave) C.full[n] = false; // пропуск между кэшем и свежими
  for (const c of got) ids.set(c.id, c);
  C.comments[n] = [...ids.values()].sort((a, b) => a.id - b.id);
  if (!have.length) C.full[n] = C.comments[n].length >= it.comments.totalCount;
  else if (C.full[n] !== false) C.full[n] = C.comments[n].length >= it.comments.totalCount;
}
async function pull() {
  const [o, n] = R().split('/');
  const since = S.C.lastSync ? new Date(Date.parse(S.C.lastSync) - 120000).toISOString() : null;
  const limit = since ? 25 : 12;
  const d = await gql(Q_SYNC, { o, n, since, c: limit });
  const nodes = d.repository.issues.nodes;
  let max = S.C.lastSync;
  for (const it of nodes) { mergeIssue(it, limit); if (!max || it.updatedAt > max) max = it.updatedAt; }
  S.C.lastSync = max;
  saveCache();
  notifyNew();
}
async function loadAll(n) {
  let page = 1, all = [];
  for (;;) {
    const r = await gh(`/repos/${R()}/issues/${n}/comments?per_page=100&page=${page}`);
    all = all.concat(r.data.map(c => ({ id: c.id, body: c.body, created: c.created_at, updated: c.updated_at })));
    if (r.data.length < 100) break;
    page++;
  }
  S.C.comments[n] = all;
  S.C.full[n] = true;
  saveCache();
}

/* ---------- синхронизация ---------- */
async function syncNow(force) {
  if (!S.token || S.sync.busy) return;
  if (!navigator.onLine) { render(); schedule(); return; }
  S.sync.busy = true; paintNet();
  try {
    await flushOut();
    const r = await gh(`/repos/${R()}/issues?state=all&sort=updated&direction=desc&per_page=1`, { etag: force ? null : S.C.etag });
    if (r.status !== 304) { await pull(); S.C.etag = r.etag; saveCache(); }
    const v = S.route;
    if (v.v === 'task' && v.n && S.C.full[v.n] === false) await loadAll(v.n);
    S.sync.fails = 0; S.sync.err = null; S.sync.last = Date.now();
  } catch (e) {
    S.sync.fails++; S.sync.err = e;
    if (e.status === 401) S.sync.err = new Error('Ключ GitHub не принят — замените его в настройках');
  } finally {
    S.sync.busy = false;
    render();
    schedule();
  }
}
function schedule() {
  clearTimeout(S.sync.timer);
  if (!S.token) return;
  let ms;
  const busy = Object.values(S.C.issues).some(i => i.state === 'open' && BUSY.has(status(i)));
  if (document.hidden) ms = 60000;
  else if (Date.now() < S.sync.fast || busy || S.out.some(o => !o.done)) ms = 4000;
  else ms = 15000;
  if (S.cfg.eco) ms *= 3;
  if (S.sync.fails) ms = Math.min(120000, 3000 * 2 ** Math.min(S.sync.fails, 6));
  if (S.rate && S.rate.rem < 200) ms = Math.max(ms, 60000);
  S.sync.timer = setTimeout(() => syncNow(), ms);
}
const fast = () => { S.sync.fast = Date.now() + 120000; };

/* ---------- очередь отправки (работает офлайн) ---------- */
function enqueue(item) {
  Object.assign(item, { cid: item.cid || uid(), at: Date.now(), tries: 0, done: false });
  S.out.push(item); saveOut(); fast();
  render();
  syncNow();
  return item;
}
function findCid(cid) {
  for (const i of Object.values(S.C.issues)) if (parse(i.body).cid === cid) return { issue: i.n };
  for (const [n, list] of Object.entries(S.C.comments)) for (const c of list) if (parse(c.body).cid === cid) return { issue: +n, id: c.id };
  return null;
}
async function upVoice(it) {
  if (it.path) return;
  const ext = /mp4|aac/.test(it.mime) ? 'm4a' : /ogg/.test(it.mime) ? 'ogg' : 'webm';
  const d = new Date(it.at);
  const path = `voice/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}/${it.cid}.${ext}`;
  const content = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(',')[1]); fr.onerror = rej; fr.readAsDataURL(it.blob); });
  try { await gh(`/repos/${R()}/contents/${path}`, { method: 'PUT', body: { message: 'voice ' + it.cid, content }, timeout: 90000 }); }
  catch (e) { if (e.status !== 422) throw e; } // 422 = файл уже загружен прошлой попыткой
  it.path = path; saveOut();
}
async function sendItem(it) {
  if (it.unsure) { // прошлая попытка могла дойти — сначала проверяем
    await pull();
    const f = findCid(it.cid);
    if (f) { if (it.type === 'task') it.issue = f.issue; return; }
  }
  const base = { cid: it.cid };
  if (it.type === 'task') {
    if (it.blob) await upVoice(it);
    const meta = Object.assign({ by: 'me', k: 'task', session: it.session, mode: it.mode }, base);
    if (it.blob) Object.assign(meta, { voice: it.path, dur: it.dur, mime: it.mime });
    const title = it.text ? plain(it.text).slice(0, 90) || 'Задача' : '🎤 Голосовая задача';
    const r = await gh(`/repos/${R()}/issues`, { method: 'POST', body: { title, body: mark(meta) + '\n\n' + (it.text || ''), labels: ['st:new'] } });
    it.issue = r.data.number;
    for (const o of S.out) if (o.taskCid === it.cid) o.issue = it.issue;
    if (S.route.v === 'task' && S.route.cid === it.cid) go('#t/' + it.issue, true);
    return;
  }
  if (!it.issue) throw new Error('wait-task');
  if (it.type === 'close' || it.type === 'reopen') {
    await gh(`/repos/${R()}/issues/${it.issue}`, { method: 'PATCH', body: { state: it.type === 'close' ? 'closed' : 'open' } });
    return;
  }
  let meta, text = it.text || '';
  if (it.type === 'voice') { await upVoice(it); meta = { by: 'me', k: 'voice', voice: it.path, dur: it.dur, mime: it.mime }; text = '🎤 Голосовое ' + dur(it.dur); }
  else if (it.type === 'decide') { meta = { by: 'me', k: 'decide', id: it.id, ok: it.ok, scope: it.scope }; text = it.ok ? (it.scope === 'task' ? '✅ Разрешено до конца задачи' : '✅ Разрешено') : '⛔ Запрещено'; }
  else if (it.type === 'stop') { meta = { by: 'me', k: 'stop' }; text = '⏹ Остановить'; }
  else meta = { by: 'me', k: 'msg' };
  await gh(`/repos/${R()}/issues/${it.issue}/comments`, { method: 'POST', body: { body: mark(Object.assign(meta, base)) + '\n\n' + text } });
}
async function flushOut() {
  let changed = false;
  for (const it of S.out) {
    if (it.done || it.fatal) continue;
    if (it.wait && Date.now() < it.wait) continue;
    if (it.type !== 'task' && !it.issue) continue; // ждёт создания своей задачи
    it.sending = true; paintNet();
    try {
      await sendItem(it);
      it.done = true; it.doneAt = Date.now(); it.err = null; changed = true;
    } catch (e) {
      it.tries++;
      if (e instanceof NetErr) { it.unsure = true; it.err = e.message; it.wait = Date.now() + Math.min(60000, 2000 * 2 ** it.tries); it.sending = false; saveOut(); break; }
      it.err = e.message;
      if (e.status && e.status !== 429 && e.status < 500 && e.status !== 409) it.fatal = true;
      else it.wait = Date.now() + Math.min(60000, 2000 * 2 ** it.tries);
    }
    it.sending = false; saveOut();
  }
  // отправленные держим, пока их не увидим в синхронизации (чтобы сообщение не «мигало»)
  const before = S.out.length;
  S.out = S.out.filter(o => !(o.done && (findCid(o.cid) || Date.now() - o.doneAt > 600000 || ['close', 'reopen'].includes(o.type))));
  if (changed || before !== S.out.length) { saveOut(); fast(); }
}

/* ---------- модель задач ---------- */
function status(i) {
  const l = (i.labels || []).find(x => x.startsWith('st:'));
  return l ? l.slice(3) : 'new';
}
const isSys = i => (i.labels || []).includes('sys');
function sysInfo() {
  const i = Object.values(S.C.issues).find(isSys);
  if (!i) return null;
  const m = /```json\s*([\s\S]*?)```/.exec(i.body || '');
  try { return m ? JSON.parse(m[1]) : null; } catch (e) { return null; }
}
function tasks() {
  const list = Object.values(S.C.issues).filter(i => !isSys(i)).map(i => {
    const meta = parse(i.body);
    return { n: i.n, cid: meta.cid, title: i.title, st: i.state === 'closed' ? 'closed' : status(i), raw: i, updated: i.updated };
  });
  const known = new Set(list.map(t => t.cid));
  for (const o of S.out) if (o.type === 'task' && !known.has(o.cid)) {
    list.push({ n: o.issue || null, cid: o.cid, title: o.text ? plain(o.text).slice(0, 90) : '🎤 Голосовая задача', st: 'local', local: o, updated: new Date(o.at).toISOString() });
  }
  return list;
}
const needsMe = t => t.st === 'approval' || t.st === 'waiting';
function lastAi(n) {
  const cs = S.C.comments[n] || [];
  for (let k = cs.length - 1; k >= 0; k--) { const p = parse(cs[k].body); if (p.by === 'ai' && p.k !== 'transcript') return Object.assign(p, { _id: cs[k].id, created: cs[k].created }); }
  return null;
}
function unread(n) {
  const a = lastAi(n);
  return a && a._id > (S.seen[n] || 0);
}
function notifyNew() {
  if (!S.cfg.notify || !('Notification' in window) || Notification.permission !== 'granted') { bumpNotified(); return; }
  let max = S.notifiedMax, fresh = [];
  for (const [n, cs] of Object.entries(S.C.comments)) for (const c of cs) {
    if (c.id <= S.notifiedMax) continue;
    max = Math.max(max, c.id);
    const p = parse(c.body);
    if (p.by === 'ai' && ['result', 'approval', 'error'].includes(p.k)) fresh.push({ n, p });
  }
  S.notifiedMax = max; localStorage.setItem('rt.notif', max);
  if (!fresh.length || (!document.hidden && S.route.v === 'task' && fresh.every(f => +f.n === S.route.n))) return;
  const f = fresh[fresh.length - 1], i = S.C.issues[f.n];
  const title = f.p.k === 'approval' ? 'Нужно разрешение' : f.p.k === 'error' ? 'Ошибка в задаче' : 'Claude ответил';
  navigator.serviceWorker?.ready.then(reg => reg.showNotification(title, { body: (i ? i.title + ': ' : '') + plain(f.p.text).slice(0, 140), tag: 'rt-' + f.n, icon: 'icon-192.png', badge: 'icon-192.png', data: { url: location.pathname + '#t/' + f.n }, renotify: true })).catch(() => {});
  if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
}
function bumpNotified() {
  let max = S.notifiedMax;
  for (const cs of Object.values(S.C.comments)) for (const c of cs) max = Math.max(max, c.id);
  if (max !== S.notifiedMax) { S.notifiedMax = max; localStorage.setItem('rt.notif', max); }
}

/* ---------- маршрутизация ---------- */
function go(h, replace) { if (replace) history.replaceState(null, '', h); else location.hash = h; route(); }
function route() {
  const h = location.hash.slice(1);
  let m;
  if ((m = /^t\/(\d+)$/.exec(h))) S.route = { v: 'task', n: +m[1] };
  else if ((m = /^t\/c-(.+)$/.exec(h))) {
    const o = S.out.find(x => x.cid === m[1]);
    S.route = o && o.issue ? { v: 'task', n: o.issue } : { v: 'task', cid: m[1] };
  }
  else if (h === 'settings') S.route = { v: 'settings' };
  else S.route = { v: 'list' };
  stopAudio();
  render(true);
  if (S.route.v === 'task' && S.route.n && S.C.full[S.route.n] === false && navigator.onLine) loadAll(S.route.n).then(() => render()).catch(() => {});
}

/* ---------- отрисовка ---------- */
let lastSig = '';
function render(forceScroll) {
  const app = $('#app');
  if (!S.cfg || !S.cfg.enc) return renderSetup();
  if (!S.token) return renderLock();
  if (S.rec) { paintRec(); return; }
  const v = S.route;
  let html;
  if (v.v === 'task') html = viewTask();
  else if (v.v === 'settings') html = viewSettings();
  else html = viewList();
  if (html === lastSig) { paintNet(); return; }
  const main = $('.main', app);
  const atBottom = main ? main.scrollHeight - main.scrollTop - main.clientHeight < 80 : true;
  const keep = main ? main.scrollTop : 0;
  const ta = $('.comp__in', app);
  const focus = ta && document.activeElement === ta, sel = ta ? [ta.selectionStart, ta.selectionEnd] : null;
  const prevView = app.dataset.view;
  app.innerHTML = html;
  app.dataset.view = v.v + (v.n || v.cid || '');
  lastSig = html;
  paintNet();
  const m2 = $('.main', app), ta2 = $('.comp__in', app);
  if (ta2) { ta2.value = S.drafts[draftKey()] || ''; grow(ta2); if (focus) { ta2.focus(); ta2.setSelectionRange(...sel); } }
  if (m2) {
    if (v.v === 'task' && (forceScroll || atBottom || prevView !== app.dataset.view)) m2.scrollTop = m2.scrollHeight;
    else if (prevView === app.dataset.view) m2.scrollTop = keep;
  }
  if (v.v === 'task' && v.n) { const a = lastAi(v.n); if (a && a._id > (S.seen[v.n] || 0) && !document.hidden) { S.seen[v.n] = a._id; saveSeen(); } }
  setTitle();
}
function setTitle() {
  const n = tasks().filter(t => t.raw && t.raw.state === 'open' && (needsMe(t) || unread(t.n))).length;
  document.title = (n ? '(' + n + ') ' : '') + 'Задачи · EKLIRIK';
}
function pcState() {
  const s = sysInfo();
  if (!s) return ['', 'ПК ещё не подключался'];
  const age = (Date.now() - Date.parse(s.ts)) / 60000;
  const busy = s.busy && s.busy.length ? ' · в работе ' + s.busy.length : '';
  if (age < 7) return ['ok', 'ПК на связи' + busy];
  if (age < 30) return ['warn', 'ПК молчит ' + Math.round(age) + ' мин'];
  return ['bad', 'ПК не на связи с ' + ago(s.ts)];
}
function header(title, left, right) {
  const [cls, txt] = pcState();
  return `<header class="hdr">${left || '<span class="mark">e</span>'}<div class="hdr__title"><b>${esc(title)}</b><div class="hdr__sub"><i class="dot ${cls ? 'dot--' + cls : ''}"></i><span>${esc(txt)}</span></div></div>${right || ''}</header><div class="net" id="net"></div>`;
}
function paintNet() {
  const el = $('#net');
  if (!el) return;
  const pending = S.out.filter(o => !o.done).length;
  let txt = '', cls = 'netbar';
  if (!navigator.onLine) { txt = 'Нет сети' + (pending ? ` — ${pending} отправится, когда появится связь` : ' — показаны сохранённые данные'); cls += ' netbar--off'; }
  else if (S.sync.err && S.sync.fails > 1) { txt = S.sync.err.message.startsWith('Ключ') ? S.sync.err.message : 'Нет связи с GitHub · повтор автоматически'; cls += ' netbar--off'; }
  else if (pending) txt = 'Отправка… ' + pending;
  el.innerHTML = txt ? `<div class="${cls}">${esc(txt)}</div>` : '';
}
function composer(placeholder, withOpts) {
  let opts = '';
  if (withOpts) {
    const sess = S.opt.session === 'new' ? 'новая' : sessTitle(S.opt.session);
    opts = `<div class="comp__opts"><button class="chip" data-a="pick-session">Сессия: <b>${esc(sess)}</b></button><button class="chip" data-a="pick-mode">Режим: <b>${esc(MODES[S.opt.mode][0])}</b></button></div>`;
  }
  return `<div class="comp">${opts}<div class="comp__row"><textarea class="comp__in" rows="1" placeholder="${esc(placeholder)}" enterkeyhint="${touch ? 'enter' : 'send'}"></textarea><button class="rbtn" data-a="rec" aria-label="Записать голосовое">${I.mic}</button><button class="rbtn rbtn--acc" data-a="send" aria-label="Отправить">${I.send}</button></div></div>`;
}
function sessTitle(id) {
  const s = (sysInfo()?.sessions || []).find(x => x.id === id);
  return s ? s.title : id.slice(0, 8);
}
function viewList() {
  const all = tasks();
  const groups = {
    active: all.filter(t => t.st !== 'closed' && ACTIVE.has(t.st)),
    done: all.filter(t => t.st !== 'closed' && !ACTIVE.has(t.st)),
    closed: all.filter(t => t.st === 'closed')
  };
  const list = groups[S.filter].sort((a, b) => (needsMe(b) - needsMe(a)) || (b.updated > a.updated ? 1 : -1));
  const nAct = groups.active.filter(t => needsMe(t) || (t.n && unread(t.n))).length;
  const tab = (k, t, n) => `<button class="tab" data-a="filter" data-f="${k}" aria-pressed="${S.filter === k}">${t}${n ? `<span class="n">${n}</span>` : ''}</button>`;
  let body = list.map(card).join('');
  if (!body) body = `<div class="empty"><span class="mark">e</span><div>${S.filter === 'active' ? (S.C.lastSync || !navigator.onLine ? 'Активных задач нет. Напишите или наговорите новую задачу внизу.' : 'Загрузка…') : 'Здесь пусто.'}</div></div>`;
  return header('Задачи', '', `<button class="ibtn" data-a="refresh" aria-label="Обновить">${I.sync}</button><button class="ibtn" data-a="settings" aria-label="Настройки">${I.gear}</button>`) +
    `<div class="tabs">${tab('active', 'Активные', nAct)}${tab('done', 'Готовые', 0)}${tab('closed', 'Архив', 0)}</div>` +
    `<main class="main"><div class="list">${body}</div></main>` + composer('Новая задача…', true);
}
function card(t) {
  let prev = '';
  if (t.n) { const a = lastAi(t.n); if (a) prev = plain(a.text); }
  if (!prev && t.raw) prev = plain(parse(t.raw.body).text);
  if (!prev && t.local) prev = t.local.text || '🎤 ' + dur(t.local.dur);
  const un = t.n && unread(t.n);
  const href = t.n ? '#t/' + t.n : '#t/c-' + t.cid;
  return `<a class="card ${needsMe(t) || un ? 'card--act' : ''}" href="${href}"><div class="card__top"><span class="card__t">${esc(t.title)}</span><span class="card__time">${ago(t.updated)}</span></div>${prev ? `<div class="card__p">${esc(prev.slice(0, 220))}</div>` : ''}<div class="card__meta"><span class="pill pill--${t.st}">${ST[t.st] || t.st}</span>${t.n ? `<span class="hint">#${t.n}</span>` : ''}${un ? '<span class="pill pill--waiting">новое</span>' : ''}</div></a>`;
}
function viewTask() {
  const v = S.route;
  const i = v.n ? S.C.issues[v.n] : null;
  const lo = !i ? S.out.find(o => o.type === 'task' && (o.cid === v.cid || (v.n && o.issue === v.n))) : null;
  if (!i && !lo) {
    return header('Задача', `<button class="ibtn" data-a="back" aria-label="Назад">${I.back}</button>`) + `<main class="main"><div class="empty">${navigator.onLine ? 'Загрузка…' : 'Задача ещё не загружена — нет сети.'}</div></main>`;
  }
  const st = i ? (i.state === 'closed' ? 'closed' : status(i)) : 'local';
  const title = i ? i.title : (lo.text ? plain(lo.text).slice(0, 90) : '🎤 Голосовая задача');
  const items = [];
  const cs = i ? S.C.comments[i.n] || [] : [];
  const parsed = cs.map(c => Object.assign(parse(c.body), { _id: c.id, created: c.created }));
  const tr = {}, decided = {}, decideMine = {};
  for (const p of parsed) {
    if (p.k === 'transcript') tr[p.for] = p.text;
    if (p.k === 'decided') decided[p.id] = p;
    if (p.k === 'decide') decideMine[p.id] = p;
  }
  for (const o of S.out) if (o.type === 'decide' && !o.done) decideMine[o.id] = { ok: o.ok, scope: o.scope, local: true };
  // первое сообщение — сама задача
  if (i) { const t = parse(i.body); items.push(msgMe(Object.assign(t, { created: i.created }), tr)); }
  else items.push(msgMe({ text: lo.text, voice: lo.blob ? 'local:' + lo.cid : null, dur: lo.dur, created: new Date(lo.at).toISOString(), cid: lo.cid }, tr, lo));
  if (i && S.C.full[i.n] === false) items.push('<button class="older" data-a="older">Показать ранние сообщения</button>');
  let prog = [];
  const flushProg = () => { if (prog.length) { items.push(msgProg(prog)); prog = []; } };
  for (const p of parsed) {
    if (p.by === 'ai' && p.k === 'progress') { prog.push(p); continue; }
    if (p.k === 'transcript' || p.k === 'decided' || p.k === 'decide') continue;
    flushProg();
    if (p.by === 'ai') items.push(msgAi(p, decided, decideMine, st));
    else if (p.k === 'stop') items.push(`<div class="msg msg--sys">⏹ Вы остановили задачу · ${hhmm(p.created)}</div>`);
    else items.push(msgMe(p, tr));
  }
  flushProg();
  for (const o of S.out) if (o.type !== 'task' && (o.issue === v.n || (lo && o.taskCid === lo.cid)) && !o.done && ['msg', 'voice', 'stop'].includes(o.type)) {
    items.push(msgMe({ text: o.type === 'stop' ? '⏹ Остановить' : o.text, voice: o.blob ? 'local:' + o.cid : null, dur: o.dur, created: new Date(o.at).toISOString(), cid: o.cid }, tr, o));
  }
  if (st === 'working' || st === 'queued' || st === 'new') items.push(`<div class="msg msg--sys">${st === 'working' ? '⏳ Claude работает…' : st === 'queued' ? '🕒 В очереди на компьютере' : '📨 Ждёт, когда компьютер заберёт задачу'}</div>`);
  const right = `<button class="ibtn" data-a="task-menu" aria-label="Действия">${I.dots}</button>`;
  return header(title, `<button class="ibtn" data-a="back" aria-label="Назад">${I.back}</button>`, right) +
    `<main class="main"><div class="thread">${items.join('')}</div></main>` + (st === 'closed' ? '' : composer(st === 'approval' ? 'Ответ или уточнение…' : 'Сообщение…', false));
}
function localState(o) {
  if (!o) return '';
  if (o.fatal) return `<div class="msg__state msg__state--err">Не отправлено: ${esc(o.err)} · <button data-a="retry" data-cid="${o.cid}" class="more">повторить</button> · <button data-a="drop" data-cid="${o.cid}" class="more">удалить</button></div>`;
  if (o.done) return '<div class="msg__time">✓ отправлено</div>';
  return `<div class="msg__state">${o.sending ? 'отправка…' : navigator.onLine ? (o.err ? 'повтор: ' + esc(o.err) : 'в очереди') : 'ждёт сети'}</div>`;
}
function voiceEl(path, d, key) {
  const playing = S.audio.id === key;
  return `<div class="voice"><button class="voice__play" data-a="play" data-p="${esc(path)}" data-k="${esc(key)}" aria-label="Слушать">${playing ? I.pause : I.play}</button><div class="voice__bar"><i id="vb-${esc(key)}"></i></div><span class="voice__dur">${dur(d)}</span></div>`;
}
function msgMe(p, tr, local) {
  let inner = '';
  if (p.voice) {
    inner += voiceEl(p.voice, p.dur, p.cid || p.id);
    const t = tr[p.cid];
    inner += t ? `<div class="transcript"><b>Распознано:</b> ${esc(t)}</div>` : (local ? '' : '<div class="transcript">Распознаётся на компьютере…</div>');
    if (p.text && !/^🎤/.test(p.text)) inner += `<div class="md">${md(p.text)}</div>`;
  } else inner = `<div class="md">${md(p.text)}</div>`;
  return `<div class="msg msg--me">${inner}${local ? localState(local) : `<div class="msg__time">${hhmm(p.created)}</div>`}</div>`;
}
function msgProg(list) {
  const steps = [];
  for (const p of list) for (const s of (p.steps || [p.text])) if (s) steps.push(s);
  const open = S.progOpen === list[0]._id;
  const show = open ? steps : steps.slice(-5);
  return `<div class="msg msg--prog"><div class="msg__who">Ход работы</div><ul class="steps">${show.map(s => `<li>${esc(s)}</li>`).join('')}</ul>${steps.length > 5 ? `<button class="more" data-a="prog" data-id="${list[0]._id}">${open ? 'свернуть' : 'все шаги (' + steps.length + ')'}</button>` : ''}<div class="msg__time">${hhmm(list[list.length - 1].created)}</div></div>`;
}
function msgAi(p, decided, mine, st) {
  const t = hhmm(p.created);
  if (p.k === 'ack') return `<div class="msg msg--sys">▶ Взято в работу${p.title ? ' · ' + esc(p.title) : ''} · ${t}</div>`;
  if (p.k === 'info') return `<div class="msg msg--sys">${esc(p.text)} · ${t}</div>`;
  if (p.k === 'approval') {
    const d = decided[p.id], m = mine[p.id];
    let foot;
    if (d) foot = `<div class="appr__done appr__done--${d.ok ? 'yes' : 'no'}">${d.ok ? '✅ Разрешено' : '⛔ Запрещено'}${d.reason === 'timeout' ? ' (время ожидания вышло)' : ''}</div>`;
    else if (m) foot = `<div class="appr__done appr__done--${m.ok ? 'yes' : 'no'}">${m.ok ? '✅ Разрешаю' : '⛔ Запрещаю'} — ${m.local ? 'отправляется…' : 'передано на компьютер'}</div>`;
    else if (st === 'closed' || st === 'stopped') foot = '<div class="appr__done">Задача остановлена</div>';
    else foot = `<div class="appr__btns"><button class="btn btn--ok" data-a="decide" data-id="${esc(p.id)}" data-ok="1">Разрешить</button><button class="btn btn--bad" data-a="decide" data-id="${esc(p.id)}" data-ok="0">Запретить</button><button class="btn btn--wide" data-a="decide" data-id="${esc(p.id)}" data-ok="1" data-scope="task">Разрешать такое до конца задачи</button></div>`;
    return `<div class="msg appr"><div class="appr__h">🔐 Нужно разрешение <span class="appr__tool">${esc(p.tool || '')}</span></div><div class="md">${md(p.text)}</div>${p.detail ? `<pre>${esc(p.detail)}</pre>` : ''}${foot}<div class="msg__time">${t}</div></div>`;
  }
  if (p.k === 'error') return `<div class="msg msg--ai"><div class="msg__who">Ошибка</div><div class="md">${md(p.text)}</div><div class="msg__time">${t}</div></div>`;
  return `<div class="msg msg--ai"><div class="msg__who">Claude${p.question ? ' · вопрос' : ''}</div><div class="md">${rich(p.text)}</div><div class="msg__time">${t}</div></div>`;
}
/* вложения от Claude: [[file:путь|имя|байты]] — грузятся только по нажатию (экономия трафика) */
const FILE_RE = /\[\[file:([^|\]]+)\|([^|\]]*)\|(\d+)\]\]/g;
function rich(text) {
  let out = '', last = 0, m;
  FILE_RE.lastIndex = 0;
  while ((m = FILE_RE.exec(text))) {
    out += md(text.slice(last, m.index));
    const [, path, name, size] = m;
    const shown = S.files.get(path);
    const img = /\.(png|jpe?g|webp|gif)$/i.test(name);
    out += shown && img ? `<img class="att-img" src="${shown}" alt="${esc(name)}">` :
      `<button class="att" data-a="att" data-p="${esc(path)}" data-n="${esc(name)}">${img ? '🖼' : '📎'} ${esc(name)} · ${kb(+size)}${img ? ' · показать' : ' · скачать'}</button>`;
    last = m.index + m[0].length;
  }
  return out + md(text.slice(last));
}
const kb = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' МБ' : Math.max(1, Math.round(b / 1024)) + ' КБ';
async function openFile(path, name, btn) {
  btn.textContent = 'Загрузка…';
  try {
    let url = S.files.get(path);
    if (!url) {
      const blob = (await gh(`/repos/${R()}/contents/${path}`, { accept: 'application/vnd.github.raw', raw: true, timeout: 120000 })).data;
      url = URL.createObjectURL(blob.type ? blob : new Blob([blob]));
      S.files.set(path, url);
    }
    if (/\.(png|jpe?g|webp|gif)$/i.test(name)) { lastSig = ''; render(); return; }
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    btn.textContent = '📎 ' + name + ' · скачано';
  } catch (e) { btn.textContent = e instanceof NetErr ? 'Нет сети — попробуйте ещё раз' : 'Не удалось загрузить'; }
}
function viewSettings() {
  const s = sysInfo();
  const [cls, txt] = pcState();
  const sw = (k, on, t, d) => `<div class="row"><div><b>${t}</b><div class="hint">${d}</div></div><button class="sw" role="switch" aria-checked="${!!on}" data-a="toggle" data-k="${k}"></button></div>`;
  const kv = s ? `<div class="kv"><span>Последний сигнал</span><b>${esc(ago(s.ts))}</b><span>В работе / в очереди</span><b>${(s.busy || []).length} / ${s.queue || 0}</b><span>Claude</span><b>${esc(s.claude || '—')}</b><span>Распознавание голоса</span><b>${esc(s.whisper || '—')}</b><span>Связка</span><b>${esc(s.ver || '—')}</b></div>` : '<p>Компьютер ещё не выходил на связь.</p>';
  return header('Настройки', `<button class="ibtn" data-a="back" aria-label="Назад">${I.back}</button>`) + `<main class="main"><div class="page">
    <div class="box"><div class="row"><b>Компьютер</b><span class="hdr__sub"><i class="dot dot--${cls}"></i>${esc(txt)}</span></div>${kv}</div>
    <div class="box">${sw('notify', S.cfg.notify, 'Уведомления', 'Когда Claude ответил или ждёт разрешения (пока панель открыта или свёрнута)')}${sw('eco', S.cfg.eco, 'Экономия трафика', 'Проверять реже, голосовые не загружать заранее')}</div>
    ${S.installEvt ? '<button class="btn btn--acc" data-a="install">Установить как приложение</button>' : ''}
    <div class="box"><button class="btn" data-a="lock">Заблокировать сейчас</button><button class="btn" data-a="chpin">Сменить PIN</button><button class="btn" data-a="sync-full">Перезагрузить данные</button></div>
    <div class="box"><div class="kv"><span>Хранилище</span><b>${esc(R())}</b><span>Лимит GitHub</span><b>${S.rate ? S.rate.rem + ' запросов/ч' : '—'}</b><span>Синхронизация</span><b>${S.sync.last ? ago(S.sync.last) : '—'}</b><span>Версия панели</span><b>${VER}</b></div>
    <a class="btn btn--ghost" href="https://github.com/${esc(R())}/issues" target="_blank" rel="noopener noreferrer">Открыть задачи на GitHub</a></div>
    <button class="btn btn--bad" data-a="logout">Выйти и стереть данные с этого устройства</button>
  </div></main>`;
}

/* ---------- экраны входа ---------- */
function renderSetup() {
  const app = $('#app');
  if (app.dataset.view === 'setup') return;
  app.dataset.view = 'setup'; lastSig = '';
  app.innerHTML = header('Подключение', '', '') + `<main class="main"><form class="page" id="setup" autocomplete="off">
    <h2>Панель задач</h2>
    <p>Задачи и ответы хранятся в вашем приватном репозитории GitHub. Ключ сохраняется только на этом устройстве, зашифрованный PIN-кодом.</p>
    <label class="fld"><span>Репозиторий</span><input class="inp" name="repo" value="${esc((S.cfg && S.cfg.repo) || 'eklirik/remote-tasks')}" autocapitalize="off" spellcheck="false"></label>
    <label class="fld"><span>Ключ доступа GitHub</span><input class="inp" name="token" type="password" placeholder="github_pat_…" autocapitalize="off" spellcheck="false"></label>
    <p class="hint">Ключ: GitHub → Settings → Developer settings → Fine-grained tokens → только репозиторий remote-tasks, права Issues и Contents: Read and write. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">Создать ключ</a></p>
    <div class="err" id="serr"></div>
    <button class="btn btn--acc" type="submit">Проверить и продолжить</button>
  </form></main>`;
  paintNet();
  $('#setup').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, repo = f.repo.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, ''), token = f.token.value.trim();
    const err = $('#serr');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { err.textContent = 'Формат: владелец/репозиторий'; return; }
    if (token.length < 20) { err.textContent = 'Вставьте ключ целиком'; return; }
    err.textContent = 'Проверяю…';
    S.token = token;
    try {
      const r = await gh('/repos/' + repo);
      if (!r.data.private) { err.textContent = 'Репозиторий публичный — для задач нужен приватный.'; S.token = null; return; }
      if (r.data.permissions && !r.data.permissions.push) { err.textContent = 'У ключа нет права записи.'; S.token = null; return; }
      S.cfg = Object.assign(S.cfg || {}, { repo, owner: r.data.owner.login, v: 1 });
      S.pendingToken = token; S.token = null;
      pinScreen('new');
    } catch (x) {
      S.token = null;
      err.textContent = x instanceof NetErr ? 'Нет связи с GitHub. Попробуйте ещё раз.' : x.status === 401 ? 'Ключ не принят GitHub.' : x.status === 404 ? 'Репозиторий не найден или ключ к нему не допущен.' : 'Ошибка: ' + x.message;
    }
  };
}
function renderLock() { pinScreen('unlock'); }
function pinScreen(mode, first) {
  const app = $('#app');
  const key = 'pin-' + mode + (first ? '2' : '');
  if (app.dataset.view === key) return;
  app.dataset.view = key; lastSig = '';
  const t = { unlock: 'Введите PIN', new: 'Придумайте PIN (4–8 цифр)', chg: 'Новый PIN' }[mode];
  app.innerHTML = `<div class="lock"><span class="mark">e</span><b id="pt">${first ? 'Повторите PIN' : t}</b><div class="pins" id="pins"></div><div class="err" id="perr"></div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-d="${d}">${d}</button>`).join('')}<button class="ghost" data-d="del">⌫</button><button data-d="0">0</button><button class="ghost" data-d="ok">${mode === 'unlock' ? 'Войти' : 'Готово'}</button></div>
    ${mode === 'unlock' ? '<button class="more" data-a="forgot">Забыли PIN?</button>' : ''}</div>`;
  let pin = '';
  const dots = () => { $('#pins').innerHTML = Array.from({ length: Math.max(4, pin.length) }, (_, k) => `<i class="${k < pin.length ? 'on' : ''}"></i>`).join(''); };
  dots();
  const fail = msg => { $('#perr').textContent = msg; const p = $('#pins'); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); pin = ''; dots(); };
  const submit = async () => {
    if (pin.length < 4) return fail('Минимум 4 цифры');
    if (mode === 'unlock') {
      if (S.pinWait && Date.now() < S.pinWait) return fail('Подождите ' + Math.ceil((S.pinWait - Date.now()) / 1000) + ' с');
      $('#perr').textContent = 'Проверяю…';
      try {
        S.token = await unseal(S.cfg.enc, pin);
        S.pinFails = 0; localStorage.setItem('rt.pinf', 0);
        app.dataset.view = ''; start();
      } catch (e) {
        S.pinFails++; localStorage.setItem('rt.pinf', S.pinFails);
        if (S.pinFails >= 10) { await wipe(); return; }
        if (S.pinFails >= 5) S.pinWait = Date.now() + 30000;
        fail('Неверный PIN' + (S.pinFails >= 5 ? ` · осталось попыток: ${10 - S.pinFails}` : ''));
      }
      return;
    }
    if (!first) { S.pinFirst = pin; app.dataset.view = ''; return pinScreen(mode, true); }
    if (pin !== S.pinFirst) { S.pinFirst = null; app.dataset.view = ''; pinScreen(mode); $('#perr').textContent = 'PIN не совпал, ещё раз'; return; }
    $('#perr').textContent = 'Сохраняю…';
    const tok = mode === 'new' ? S.pendingToken : S.token;
    S.cfg.enc = await seal(tok, pin);
    S.cfg.pinLen = pin.length;
    saveCfg();
    S.token = tok; S.pendingToken = null; S.pinFirst = null;
    app.dataset.view = '';
    if (mode === 'new') start(); else { toast('PIN изменён'); go('#settings', true); }
  };
  app.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.a === 'forgot') { if (confirm('Стереть ключ с этого устройства? Задачи на GitHub останутся, ключ нужно будет ввести заново.')) wipe(); return; }
    const d = b.dataset.d;
    if (!d) return;
    if (d === 'del') pin = pin.slice(0, -1);
    else if (d === 'ok') return submit();
    else if (pin.length < 8) pin += d;
    dots();
    if (mode === 'unlock' && pin.length === (S.cfg.pinLen || 0)) submit();
  };
  document.onkeydown = e => {
    if (!app.dataset.view.startsWith('pin')) return;
    if (/^\d$/.test(e.key) && pin.length < 8) { pin += e.key; dots(); if (mode === 'unlock' && pin.length === (S.cfg.pinLen || 0)) submit(); }
    else if (e.key === 'Backspace') { pin = pin.slice(0, -1); dots(); }
    else if (e.key === 'Enter') submit();
  };
}
async function wipe() {
  localStorage.clear();
  await db.clear().catch(() => {});
  location.hash = '';
  location.reload();
}

/* ---------- старт после разблокировки ---------- */
async function start() {
  document.onkeydown = null;
  $('#app').onclick = null;
  const [c, o] = await Promise.all([db.get('cache').catch(() => null), db.get('outbox').catch(() => null)]);
  if (c && c.repo === R()) S.C = c; else S.C = { repo: R(), issues: {}, comments: {}, full: {}, lastSync: null, etag: null };
  S.out = (o || []).map(x => Object.assign(x, { sending: false }));
  bind();
  route();
  syncNow(true);
}

/* ---------- действия ---------- */
const draftKey = () => S.route.v === 'task' ? 't' + (S.route.n || S.route.cid) : 'new';
function grow(ta) {
  const max = innerHeight * 0.4;
  ta.style.height = 'auto';
  const h = ta.scrollHeight + 2;
  ta.style.height = Math.min(h, max) + 'px';
  ta.style.overflowY = h > max ? 'auto' : 'hidden';
}
function sendText() {
  const ta = $('.comp__in');
  const text = ta ? ta.value.trim() : '';
  if (!text) return;
  ta.value = ''; delete S.drafts[draftKey()]; localStorage.setItem(LS_DRAFT, JSON.stringify(S.drafts)); grow(ta);
  post({ text });
}
function post({ text, blob, dur: d, mime }) {
  const v = S.route;
  if (v.v === 'task') {
    const lo = v.cid ? S.out.find(o => o.cid === v.cid) : null;
    enqueue({ type: blob ? 'voice' : 'msg', issue: v.n || (lo && lo.issue) || null, taskCid: lo ? lo.cid : null, text, blob, dur: d, mime });
  } else {
    const it = enqueue({ type: 'task', text, blob, dur: d, mime, session: S.opt.session, mode: S.opt.mode });
    S.opt.session = 'new';
    go('#t/c-' + it.cid);
  }
}
function sheet(title, html, onPick) {
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(title)}"><div class="sheet__grab"></div><h3>${esc(title)}</h3>${html}</div>`;
  const close = () => bg.remove();
  bg.onclick = e => {
    if (e.target === bg) return close();
    const b = e.target.closest('[data-v]');
    if (b) { close(); onPick(b.dataset.v); }
  };
  document.body.appendChild(bg);
  return close;
}
const opt = (v, t, d, on) => `<button class="opt" data-v="${esc(v)}" aria-checked="${!!on}"><span class="opt__t"><b>${esc(t)}</b>${d ? `<span>${esc(d)}</span>` : ''}</span><i class="opt__chk"></i></button>`;
function pickSession() {
  const ss = sysInfo()?.sessions || [];
  let html = opt('new', 'Новая сессия', 'Чистый лист в папке eklirik', S.opt.session === 'new');
  if (ss.length) html += '<div class="sep"></div>' + ss.map(s => opt(s.id, s.title || s.id.slice(0, 8), ago(s.ts) + (s.live ? ' · сейчас открыта на ПК' : ''), S.opt.session === s.id)).join('');
  else html += '<p class="hint">Список сессий появится, когда компьютер выйдет на связь.</p>';
  sheet('Где выполнить задачу', html, v => { S.opt.session = v; lastSig = ''; render(); });
}
function pickMode() {
  sheet('Режим работы', Object.entries(MODES).map(([k, [t, d]]) => opt(k, t, d, S.opt.mode === k)).join(''), v => { S.opt.mode = v; lastSig = ''; render(); });
}
function taskMenu() {
  const v = S.route, i = v.n ? S.C.issues[v.n] : null;
  if (!i) return;
  const st = i.state === 'closed' ? 'closed' : status(i);
  let html = '';
  if (['new', 'queued', 'working', 'approval', 'waiting'].includes(st)) html += opt('stop', '⏹ Остановить', 'Прервать текущую работу Claude', false);
  html += st === 'closed' ? opt('reopen', '↩ Вернуть из архива', '', false) : opt('close', '🗄 В архив', 'Задача скроется из списков', false);
  html += opt('gh', '↗ Открыть на GitHub', 'Запасной способ, если панель не работает', false);
  sheet('Задача #' + i.n, html, a => {
    if (a === 'stop') { enqueue({ type: 'stop', issue: i.n }); toast('Команда остановки отправлена'); }
    else if (a === 'close' || a === 'reopen') {
      enqueue({ type: a, issue: i.n });
      i.state = a === 'close' ? 'closed' : 'open'; saveCache();
      if (a === 'close') go('#', true); else { lastSig = ''; render(); }
    } else if (a === 'gh') window.open(`https://github.com/${R()}/issues/${i.n}`, '_blank', 'noopener');
  });
}
function toast(text, btn, fn, ms = 2600) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status');
  t.innerHTML = esc(text) + (btn ? ` <button>${esc(btn)}</button>` : '');
  if (btn) t.querySelector('button').onclick = () => { t.remove(); fn(); };
  document.body.appendChild(t);
  if (!btn) setTimeout(() => t.remove(), ms);
}

/* ---------- голос: запись ---------- */
async function recStart() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('Запись голоса здесь не поддерживается');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { return toast('Нет доступа к микрофону'); }
  const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(m => MediaRecorder.isTypeSupported(m)) || '';
  const mr = new MediaRecorder(stream, Object.assign({ audioBitsPerSecond: 24000 }, mime ? { mimeType: mime } : {}));
  const chunks = [];
  mr.ondataavailable = e => e.data.size && chunks.push(e.data);
  let ctx, an, buf;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    an = ctx.createAnalyser(); an.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(an);
    buf = new Uint8Array(an.fftSize);
  } catch (e) { /* без индикатора уровня */ }
  S.rec = { mr, stream, chunks, ctx, an, buf, t0: Date.now(), lv: [], mime: mr.mimeType || mime };
  mr.start(1000);
  if (navigator.vibrate) navigator.vibrate(30);
  paintRec(true);
  const tick = () => {
    if (!S.rec) return;
    if (S.rec.an) {
      S.rec.an.getByteTimeDomainData(S.rec.buf);
      let peak = 0; for (const v of S.rec.buf) peak = Math.max(peak, Math.abs(v - 128));
      S.rec.lv.push(Math.min(1, peak / 64));
      if (S.rec.lv.length > 60) S.rec.lv.shift();
    }
    const sec = (Date.now() - S.rec.t0) / 1000;
    if (sec > 600) return recStop(true);
    paintRec();
    S.rec.raf = setTimeout(tick, 100);
  };
  tick();
}
function paintRec(full) {
  const comp = $('.comp .comp__row');
  if (!comp) return;
  if (full || !$('.rec', comp)) {
    comp.innerHTML = `<button class="rbtn" data-a="rec-cancel" aria-label="Отменить">${I.x}</button><div class="rec"><i class="rec__dot"></i><span class="rec__t">0:00</span><div class="rec__lvl"></div></div><button class="rbtn rbtn--acc" data-a="rec-send" aria-label="Отправить голосовое">${I.send}</button>`;
  }
  $('.rec__t', comp).textContent = dur((Date.now() - S.rec.t0) / 1000);
  const lvl = $('.rec__lvl', comp);
  lvl.innerHTML = S.rec.lv.map(v => `<i></i>`).join('');
  [...lvl.children].forEach((el, k) => { el.style.height = Math.max(3, S.rec.lv[k] * 24) + 'px'; });
}
function recStop(send) {
  const r = S.rec;
  if (!r) return;
  clearTimeout(r.raf);
  S.rec = null;
  const d = (Date.now() - r.t0) / 1000;
  r.mr.onstop = () => {
    r.stream.getTracks().forEach(t => t.stop());
    if (r.ctx) r.ctx.close().catch(() => {});
    if (send && d >= 1 && r.chunks.length) {
      const blob = new Blob(r.chunks, { type: r.mime || 'audio/webm' });
      post({ blob, dur: d, mime: blob.type });
    } else if (send) toast('Слишком коротко');
    lastSig = ''; render();
  };
  try { r.mr.stop(); } catch (e) { r.mr.onstop(); }
}

/* ---------- голос: прослушивание ---------- */
function stopAudio() {
  const a = S.audio;
  if (a.el) { a.el.pause(); a.el = null; }
  a.id = null;
}
async function play(path, key, btn) {
  const a = S.audio;
  if (a.id === key) { stopAudio(); lastSig = ''; render(); return; }
  stopAudio();
  a.id = key;
  btn.innerHTML = '…';
  try {
    let url = a.urls.get(path);
    if (!url) {
      let blob;
      if (path.startsWith('local:')) blob = (S.out.find(o => o.cid === path.slice(6)) || {}).blob;
      else blob = (await gh(`/repos/${R()}/contents/${path}`, { accept: 'application/vnd.github.raw', raw: true, timeout: 90000 })).data;
      if (!blob) throw new Error('нет файла');
      url = URL.createObjectURL(blob); a.urls.set(path, url);
    }
    if (a.id !== key) return;
    const el = new Audio(url);
    a.el = el;
    el.ontimeupdate = () => { const b = document.getElementById('vb-' + key); if (b && el.duration && isFinite(el.duration)) b.style.width = (el.currentTime / el.duration * 100) + '%'; };
    el.onended = () => { stopAudio(); lastSig = ''; render(); };
    await el.play();
    lastSig = ''; render();
  } catch (e) {
    a.id = null; lastSig = ''; render();
    toast(e instanceof NetErr ? 'Нет сети — голосовое не загрузить' : 'Не удалось воспроизвести');
  }
}

/* ---------- события ---------- */
function bind() {
  const app = $('#app');
  app.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'send') sendText();
    else if (a === 'rec') recStart();
    else if (a === 'rec-send') recStop(true);
    else if (a === 'rec-cancel') recStop(false);
    else if (a === 'back') { if (history.length > 1 && S.cameFromList) history.back(); else go('#', true); }
    else if (a === 'settings') go('#settings');
    else if (a === 'refresh') { b.disabled = true; syncNow(true).then(() => toast(navigator.onLine ? 'Обновлено' : 'Нет сети')); }
    else if (a === 'filter') { S.filter = b.dataset.f; lastSig = ''; render(); }
    else if (a === 'pick-session') pickSession();
    else if (a === 'pick-mode') pickMode();
    else if (a === 'task-menu') taskMenu();
    else if (a === 'decide') {
      const ok = b.dataset.ok === '1';
      if (!ok || b.dataset.scope !== 'task' || confirm('Разрешать такие действия без вопросов до конца этой задачи?')) {
        enqueue({ type: 'decide', issue: S.route.n, id: b.dataset.id, ok, scope: b.dataset.scope || 'once' });
        if (navigator.vibrate) navigator.vibrate(20);
      }
    }
    else if (a === 'play') play(b.dataset.p, b.dataset.k, b);
    else if (a === 'att') openFile(b.dataset.p, b.dataset.n, b);
    else if (a === 'prog') { S.progOpen = S.progOpen === +b.dataset.id ? null : +b.dataset.id; lastSig = ''; render(); }
    else if (a === 'older') { b.textContent = 'Загрузка…'; loadAll(S.route.n).then(() => { lastSig = ''; render(); }).catch(() => toast('Нет сети')); }
    else if (a === 'retry') { const o = S.out.find(x => x.cid === b.dataset.cid); if (o) { o.fatal = false; o.tries = 0; o.wait = 0; saveOut(); syncNow(); } }
    else if (a === 'drop') { S.out = S.out.filter(x => x.cid !== b.dataset.cid); saveOut(); lastSig = ''; render(); }
    else if (a === 'toggle') {
      const k = b.dataset.k;
      S.cfg[k] = !S.cfg[k]; saveCfg();
      if (k === 'notify' && S.cfg.notify && 'Notification' in window) Notification.requestPermission().then(p => { if (p !== 'granted') { S.cfg.notify = false; saveCfg(); toast('Уведомления запрещены в браузере'); } bumpNotified(); lastSig = ''; render(); });
      lastSig = ''; render(); schedule();
    }
    else if (a === 'lock') lock();
    else if (a === 'chpin') { $('#app').dataset.view = ''; pinScreen('chg'); }
    else if (a === 'sync-full') { S.C = { repo: R(), issues: {}, comments: {}, full: {}, lastSync: null, etag: null }; saveCache(); lastSig = ''; render(); syncNow(true); }
    else if (a === 'install' && S.installEvt) { S.installEvt.prompt(); S.installEvt = null; }
    else if (a === 'logout') { if (confirm('Стереть ключ, PIN и сохранённые задачи с этого устройства? На GitHub всё останется.')) wipe(); }
  };
  app.oninput = e => {
    if (!e.target.matches('.comp__in')) return;
    grow(e.target);
    S.drafts[draftKey()] = e.target.value;
    clearTimeout(S.draftT); S.draftT = setTimeout(() => localStorage.setItem(LS_DRAFT, JSON.stringify(S.drafts)), 400);
  };
  app.onkeydown = e => {
    if (e.target.matches('.comp__in') && e.key === 'Enter' && !e.shiftKey && !touch) { e.preventDefault(); sendText(); }
  };
  document.onkeydown = null;
}
function lock() {
  S.token = null; stopAudio(); clearTimeout(S.sync.timer);
  if (S.rec) recStop(false);
  $('#app').onclick = null;
  $('#app').dataset.view = ''; lastSig = '';
  renderLock();
}

addEventListener('hashchange', () => { S.cameFromList = S.route.v === 'list'; if (S.token) route(); });
addEventListener('online', () => { paintNet(); syncNow(); });
addEventListener('offline', () => { paintNet(); render(); });
document.addEventListener('visibilitychange', () => {
  if (!S.token) return;
  if (document.hidden) { S.hiddenAt = Date.now(); schedule(); return; }
  if (S.hiddenAt && Date.now() - S.hiddenAt > 30 * 60000 && !S.rec) return lock(); // автоблокировка через 30 мин в фоне
  lastSig = ''; render(); syncNow();
});
addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.installEvt = e; });
setInterval(() => { if (S.token && !document.hidden && !S.rec) { lastSig = ''; render(); } }, 60000); // «5 мин назад» и т.п.

/* ---------- service worker: офлайн-запуск и обновления ---------- */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Есть новая версия панели', 'Обновить', () => w.postMessage('skip'), 0);
      });
    });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker?.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}

/* запуск */
if (S.cfg && S.cfg.enc) renderLock(); else renderSetup();
