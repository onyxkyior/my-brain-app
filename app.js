// Alter: one screen. A living brain, a morning brief, and one place to talk.
import { renderDashboard } from '/dashview.js';
import { pptxText, docxText } from '/shared/zipread.js';

const $ = (s) => document.querySelector(s);
const QUEUE = 'alter.queue';
let token = localStorage.getItem('mybrain.token');
let history = JSON.parse(localStorage.getItem('alter.history') || '[]');
let attached = [];

// ---------- tiny safe markdown ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\W)_(.+?)_(?=\W|$)/g, '$1<em>$2</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/!\[\[(.+?)\]\]/g, '<span class="small">[image: $1]</span>')
    .replace(/\[\[(.+?)\]\]/g, (m, t) => `<a href="#" data-wiki="${t}">${t}</a>`)
    .replace(/\[(.+?)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}
const box = (on) => `<span class="box${on ? ' on' : ''}"></span>`;
function md(text = '') {
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const l of text.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n')) {
    const h = l.match(/^(#{1,4})\s+(.*)/), li = l.match(/^\s*[-*]\s+(\[( |x)\]\s+)?(.*)/i), ol = l.match(/^\s*\d+\.\s+(\[( |x)\]\s+)?(.*)/i);
    if (li || ol) { const t = li ? 'ul' : 'ol'; if (list !== t) { close(); out.push(`<${t}>`); list = t; } const m = li || ol; out.push(`<li>${m[1] ? box(m[2].toLowerCase() === 'x') : ''}${inline(m[3])}</li>`); continue; }
    close();
    if (h) out.push(`<h3>${inline(h[2])}</h3>`);
    else if (l.startsWith('>')) out.push(`<blockquote>${inline(l.replace(/^>\s?/, ''))}</blockquote>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  close();
  return out.join('');
}

// ---------- api ----------
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { showLogin(); throw new Error('Please log in again.'); }
  if (!r.ok) throw Object.assign(new Error(d.message || d.error || 'Something went wrong'), { code: d.error });
  return d;
}

// ---------- login ----------
function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }
function showApp() { $('#login').hidden = true; $('#app').hidden = false; start(); }
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pw').value }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) return ($('#loginErr').textContent = d.error || 'Could not log in');
  token = d.token; localStorage.setItem('mybrain.token', token); showApp();
};

// ---------- the brain ----------
const brain = { nodes: [], edges: [], lobes: [], centers: {}, lit: new Map(), thinking: false, t: 0 };
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295; }
async function loadBrain() {
  try {
    const g = await api('/api/graph');
    brain.lobes = g.lobes || ['Career', 'School', 'Ventures', 'Ideas', 'Money', 'Creative', 'Me'];
    brain.nodes = g.nodes; brain.edges = g.edges;
    const idx = new Map(g.nodes.map((n, i) => [n.id, i]));
    brain.edges.forEach((e) => { e.s = idx.get(e.a); e.t = idx.get(e.b); });
    $('#brainHint').textContent = `${g.nodes.length} notes. Tap a part of your brain.`;
  } catch (e) { $('#brainHint').textContent = 'Brain offline. You can still talk and save.'; }
}
function layout(W, H) {
  const cx = W / 2, cy = H / 2, rx = W * 0.36, ry = H * 0.33;
  brain.lobes.forEach((l, i) => {
    const a = -Math.PI / 2 + (i / brain.lobes.length) * Math.PI * 2;
    brain.centers[l] = { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
  });
  brain.nodes.forEach((n) => {
    const c = brain.centers[n.lobe] || { x: cx, y: cy };
    const a = hash(n.id) * Math.PI * 2, d = 6 + hash(n.id + 'r') * Math.min(W, H) * 0.12;
    n.bx = c.x + Math.cos(a) * d; n.by = c.y + Math.sin(a) * d * 0.8;
  });
}
function drawBrain() {
  const c = $('#brain'); const dpr = devicePixelRatio || 1;
  const W = c.clientWidth, H = c.clientHeight;
  if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; layout(W, H); }
  const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  brain.t += 0.016;
  const now = performance.now();
  // brain outline
  ctx.strokeStyle = 'rgba(154,163,173,.18)'; ctx.lineWidth = 1.2; ctx.beginPath();
  ctx.ellipse(W / 2, H / 2, W * 0.47, H * 0.46, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W / 2, H * 0.08); ctx.bezierCurveTo(W * 0.47, H * 0.4, W * 0.53, H * 0.6, W / 2, H * 0.92); ctx.stroke();
  // links
  for (const e of brain.edges) {
    const a = brain.nodes[e.s], b = brain.nodes[e.t]; if (!a || !b) continue;
    const lit = brain.lit.has(a.id) && brain.lit.has(b.id);
    ctx.strokeStyle = lit ? 'rgba(42,157,143,.8)' : e.kind === 'ai' ? 'rgba(154,163,173,.12)' : 'rgba(154,163,173,.22)';
    ctx.setLineDash(e.kind === 'ai' ? [3, 4] : []); ctx.beginPath(); ctx.moveTo(a.bx, a.by); ctx.lineTo(b.bx, b.by); ctx.stroke();
  }
  ctx.setLineDash([]);
  // nodes
  for (const n of brain.nodes) {
    const wob = Math.sin(brain.t * 1.3 + hash(n.id) * 9) * 1.2;
    const until = brain.lit.get(n.id) || 0;
    const lit = until > now;
    const think = brain.thinking && hash(n.id + Math.floor(brain.t * 4)) > 0.86;
    ctx.beginPath(); ctx.fillStyle = lit || think ? '#2a9d8f' : 'rgba(238,240,242,.55)';
    ctx.arc(n.bx + wob, n.by - wob * 0.6, lit ? 4.5 : think ? 3.6 : 2.4, 0, Math.PI * 2); ctx.fill();
    if (lit) { ctx.beginPath(); ctx.strokeStyle = 'rgba(42,157,143,.35)'; ctx.arc(n.bx + wob, n.by - wob * 0.6, 9, 0, Math.PI * 2); ctx.stroke(); }
  }
  // lobe labels
  ctx.font = '600 11px system-ui'; ctx.textAlign = 'center';
  for (const l of brain.lobes) {
    const c0 = brain.centers[l]; if (!c0) continue;
    const active = brain.nodes.some((n) => n.lobe === l && (brain.lit.get(n.id) || 0) > now);
    ctx.fillStyle = active ? '#2a9d8f' : 'rgba(154,163,173,.9)';
    ctx.fillText(l, c0.x, c0.y + (c0.y < H / 2 ? -Math.min(H, W) * 0.13 : Math.min(H, W) * 0.15));
  }
  requestAnimationFrame(drawBrain);
}
function lightUp(paths = []) {
  const until = performance.now() + 9000;
  paths.forEach((p) => p && brain.lit.set(p, until));
  const lobes = [...new Set(brain.nodes.filter((n) => paths.includes(n.id)).map((n) => n.lobe))];
  if (lobes.length) $('#brainHint').textContent = `Used: ${lobes.join(', ')}`;
}
$('#brain').addEventListener('click', (ev) => {
  const r = $('#brain').getBoundingClientRect(); const x = ev.clientX - r.left, y = ev.clientY - r.top;
  const hit = brain.nodes.map((n) => ({ n, d: Math.hypot(n.bx - x, n.by - y) })).sort((a, b) => a.d - b.d)[0];
  if (hit && hit.d < 14) return openNote(hit.n.id);
  const lobe = Object.entries(brain.centers).map(([l, c]) => ({ l, d: Math.hypot(c.x - x, c.y - y) })).sort((a, b) => a.d - b.d)[0];
  if (lobe) openLobe(lobe.l);
});
window.addEventListener('resize', () => { $('#brain').width = 0; });

// ---------- sheets ----------
function sheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').hidden = false; }
$('#sheetClose').onclick = () => ($('#sheet').hidden = true);
$('#sheet').onclick = (e) => { if (e.target.id === 'sheet') $('#sheet').hidden = true; };
function openLobe(l) {
  const list = brain.nodes.filter((n) => n.lobe === l).sort((a, b) => a.title.localeCompare(b.title));
  sheet(`<h2>${esc(l)}</h2>` + (list.map((n) => `<p><a href="#" data-path="${esc(n.id)}">${esc(n.title)}</a></p>`).join('') || '<p class="small">Nothing here yet. Talk to me about it and I\'ll file it here.</p>'));
}
async function openNote(path) {
  sheet('<p class="small">Opening...</p>');
  try {
    const r = await api('/api/notes?path=' + encodeURIComponent(path));
    sheet(`<p class="small">${esc(path)}</p><div class="md">${md(r.content)}</div><div class="row"><button id="askAbout">Ask about this</button></div>`);
    $('#askAbout').onclick = () => { $('#sheet').hidden = true; $('#msg').value = `About "${path.split('/').pop().replace(/\.md$/, '')}": `; $('#msg').focus(); };
  } catch (e) { sheet(`<p class="err">${esc(e.message)}</p>`); }
}
document.addEventListener('click', (e) => {
  const p = e.target.closest('[data-path]'); const w = e.target.closest('[data-wiki]');
  if (p) { e.preventDefault(); openNote(p.dataset.path); }
  if (w) { e.preventDefault(); const hit = brain.nodes.find((n) => n.title.toLowerCase() === w.dataset.wiki.toLowerCase()); if (hit) openNote(hit.id); }
});

// ---------- morning brief ----------
async function loadBrief(force) {
  const today = new Date().toLocaleDateString('en-CA');
  if (!force && localStorage.getItem('alter.briefHidden') === today) return;
  if (!force && new Date().getHours() < 4) return;
  $('#brief').hidden = false;
  try {
    const r = await api('/api/brief' + (force ? '?refresh=1' : ''));
    $('#briefBody').innerHTML = md(r.brief);
  } catch (e) {
    $('#briefBody').innerHTML = e.code === 'NO_AI' ? '<p>Connect an AI key in Settings and your brief shows up here each morning.</p>' : `<p class="err">${esc(e.message)}</p>`;
  }
}
$('#briefHide').onclick = () => { $('#brief').hidden = true; localStorage.setItem('alter.briefHidden', new Date().toLocaleDateString('en-CA')); };

// ---------- chat ----------
function bubble(role, html, extra = '') {
  const d = document.createElement('div'); d.className = `msg ${role} ${extra}`; d.innerHTML = html;
  $('#chat').appendChild(d); $('#chat').scrollTop = $('#chat').scrollHeight; return d;
}
function remember(role, text) { history.push({ role, text: String(text).slice(0, 1500) }); history = history.slice(-12); localStorage.setItem('alter.history', JSON.stringify(history)); }
function renderHistory() { history.slice(-6).forEach((h) => (h.role === 'me' ? bubble('me', esc(h.text)) : bubble('alter', `<div class="md">${md(h.text)}</div>`))); }

function renderQuiz(el, quiz) {
  let score = 0, done = 0;
  el.innerHTML = `<div class="quiz"><strong>${esc(quiz.title)}</strong>${quiz.questions.map((q, i) => `<div class="q">${i + 1}. ${esc(q.q)}</div>${q.choices.map((c, j) => `<button class="c" data-q="${i}" data-c="${j}">${esc(c)}</button>`).join('')}<div class="small" id="why${i}"></div>`).join('')}<p id="score" class="small"></p></div>`;
  el.querySelectorAll('button.c').forEach((b) => (b.onclick = () => {
    const q = quiz.questions[b.dataset.q]; if (b.parentElement.querySelector(`[data-q="${b.dataset.q}"].right, [data-q="${b.dataset.q}"].wrong`)) return;
    const right = Number(b.dataset.c) === q.answer; done++; if (right) score++;
    b.classList.add(right ? 'right' : 'wrong');
    el.querySelector(`[data-q="${b.dataset.q}"][data-c="${q.answer}"]`).classList.add('right');
    el.querySelector('#why' + b.dataset.q).textContent = (right ? 'Right. ' : 'Not quite. ') + q.why;
    if (done === quiz.questions.length) el.querySelector('#score').textContent = `Score: ${score} of ${quiz.questions.length}. Ask me to quiz you again on what you missed.`;
  }));
}
function renderCards(el, deck) {
  let i = 0, back = false;
  const draw = () => {
    const c = deck.cards[i];
    el.innerHTML = `<strong>${esc(deck.title)}</strong><div class="card-flip">${esc(back ? c.back : c.front)}</div><div class="row"><button class="ghost" data-a="prev">Back</button><span class="small">${i + 1} of ${deck.cards.length}. Tap card to flip.</span><button data-a="next">Next</button></div>`;
    el.querySelector('.card-flip').onclick = () => { back = !back; draw(); };
    el.querySelector('[data-a=prev]').onclick = () => { i = (i - 1 + deck.cards.length) % deck.cards.length; back = false; draw(); };
    el.querySelector('[data-a=next]').onclick = () => { i = (i + 1) % deck.cards.length; back = false; draw(); };
  };
  draw();
}

async function readFiles(list) {
  const out = [];
  for (const f of list) {
    const name = f.name, lower = name.toLowerCase();
    if (lower.endsWith('.pptx')) out.push({ name, kind: 'slides', text: await pptxText(await f.arrayBuffer()) });
    else if (lower.endsWith('.docx')) out.push({ name, kind: 'doc', text: await docxText(await f.arrayBuffer()) });
    else if (/\.(txt|md|csv)$/.test(lower)) out.push({ name, kind: 'doc', text: await f.text() });
    else if (lower.endsWith('.pdf')) {
      if (f.size > 3_000_000) throw new Error(`${name} is over 3 MB. Export a smaller PDF or the slides as .pptx.`);
      out.push({ name, kind: 'pdf', mime: 'application/pdf', data: await toBase64(f) });
    } else if (f.type.startsWith('image/')) out.push({ name, kind: 'image', mime: 'image/jpeg', data: (await imageToJpeg(f)).split(',')[1] });
    else if (f.type.startsWith('video/')) {
      const frames = await videoFrames(f);
      frames.forEach((fr, n) => out.push({ name: `${name} frame ${n + 1}`, kind: 'image', mime: 'image/jpeg', data: fr.split(',')[1] }));
    }
  }
  return out;
}
const toBase64 = (f) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(f); });
function shrink(src, w, h, max) { const s = Math.min(1, max / Math.max(w, h)); const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.72); }
async function imageToJpeg(f) { const u = URL.createObjectURL(f); const i = new Image(); i.src = u; await i.decode(); const o = shrink(i, i.naturalWidth, i.naturalHeight, 1280); URL.revokeObjectURL(u); return o; }
async function videoFrames(f, count = 6) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(f);
  await new Promise((ok, bad) => { v.onloadeddata = ok; v.onerror = () => bad(new Error('Could not open that video')); });
  const fr = []; const d = v.duration || 1;
  for (let i = 0; i < count; i++) { v.currentTime = Math.min(d - 0.05, (d * (i + 0.5)) / count); await new Promise((ok) => (v.onseeked = ok)); fr.push(shrink(v, v.videoWidth, v.videoHeight, 720)); }
  URL.revokeObjectURL(v.src); return fr;
}
$('#files').onchange = (e) => {
  attached.push(...e.target.files); e.target.value = '';
  drawChips();
};
function drawChips() {
  $('#chips').innerHTML = attached.map((f, i) => `<span class="chip">${esc(f.name)}<button type="button" data-rm="${i}" aria-label="Remove">x</button></span>`).join('');
  $('#chips').querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { attached.splice(Number(b.dataset.rm), 1); drawChips(); }));
}

const queue = () => JSON.parse(localStorage.getItem(QUEUE) || '[]');
function setNet() { const q = queue().length; $('#net').textContent = navigator.onLine ? (q ? `${q} waiting to sync` : '') : 'Offline. Saving on this phone.'; }
async function flushQueue() {
  const items = queue(); setNet(); if (!items.length || !navigator.onLine) return;
  try { await api('/api/capture', { method: 'POST', body: { items } }); localStorage.setItem(QUEUE, '[]'); } catch {}
  setNet();
}
addEventListener('online', flushQueue); addEventListener('offline', setNet);

async function send(text) {
  text = text.trim(); if (!text && !attached.length) return;
  const names = attached.map((f) => f.name);
  bubble('me', esc(text) + (names.length ? `<div class="meta">${names.map(esc).join(', ')}</div>` : ''));
  remember('me', text + (names.length ? ` [files: ${names.join(', ')}]` : ''));
  $('#msg').value = ''; autosize();
  if (!navigator.onLine) {
    localStorage.setItem(QUEUE, JSON.stringify([...queue(), { text, at: new Date().toISOString() }])); setNet();
    bubble('alter', '<p>You are offline. I saved this on your phone and will add it to your Inbox when you are back online.</p>'); return;
  }
  const wait = bubble('alter', 'Thinking...', 'thinking'); brain.thinking = true; $('#send').disabled = true;
  try {
    const files = await readFiles(attached); attached = []; drawChips();
    const r = await api('/api/talk', { method: 'POST', body: { text, files, history: history.slice(-8, -1) } });
    wait.classList.remove('thinking');
    const meta = r.provider ? `<div class="meta">${esc(r.provider)}${r.saved ? ' · saved to your notes' : ''}</div>` : '';
    if (r.kind === 'quiz') { renderQuiz(wait, r.quiz); wait.insertAdjacentHTML('beforeend', meta); remember('alter', `Made a quiz: ${r.quiz.title}`); }
    else if (r.kind === 'flashcards') { renderCards(wait, r.deck); wait.insertAdjacentHTML('beforeend', meta); remember('alter', `Made flashcards: ${r.deck.title}`); }
    else if (r.kind === 'dashboard') {
      wait.innerHTML = `<div class="md">${md(r.reply)}</div><div class="actions"><button id="d${Date.now()}">Open dashboard</button></div>${meta}`;
      wait.querySelector('button').onclick = () => { sheet('<div id="dashOut"></div>'); renderDashboard($('#dashOut'), r.dashboard, r.dashboard.rows, md); };
      remember('alter', r.reply);
    } else {
      wait.innerHTML = `<div class="md">${md(r.reply)}</div>` + (r.actions ? `<div class="actions">${r.actions.map((a) => `<a href="${esc(a.href)}" target="_blank" rel="noopener">${esc(a.label)}</a>`).join('')}</div>` : '') + meta;
      remember('alter', r.reply);
      if (r.autoOpen) location.href = r.autoOpen;
    }
    lightUp([...(r.used || []), ...(r.saved ? [r.saved] : [])].flat());
    if ((r.used || []).some((p) => p && !brain.nodes.find((n) => n.id === p))) loadBrain();
  } catch (e) {
    wait.classList.remove('thinking');
    wait.innerHTML = e.code === 'NO_AI' ? '<p>No AI is connected yet. Open Settings to add one. Anything you type still gets saved.</p>' : `<p class="err">${esc(e.message)}</p>`;
  }
  brain.thinking = false; $('#send').disabled = false;
}
$('#bar').onsubmit = (e) => { e.preventDefault(); send($('#msg').value); };
$('#msg').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer:coarse)').matches) { e.preventDefault(); send($('#msg').value); } });
function autosize() { const m = $('#msg'); m.style.height = 'auto'; m.style.height = Math.min(m.scrollHeight, 140) + 'px'; }
$('#msg').addEventListener('input', autosize);

// ---------- settings ----------
$('#openSettings').onclick = async () => {
  sheet('<p class="small">Loading...</p>');
  try {
    const s = await api('/api/settings');
    sheet(`<h2>Settings</h2>
      <h3>AI engines</h3>${s.ai.map((a, i) => `<div class="ai"><span>${i + 1}. ${esc(a.label)} <span class="small">${esc(a.model)}</span></span><span>${a.connected ? 'Connected' : 'No key'}</span></div>`).join('')}
      <p class="small">If one runs out, the next one takes over.</p>
      <h3>Calendar</h3><p class="small">${s.calendars} connected. Paste your Google Calendar "Secret address in iCal format" or an iCloud public calendar link. One per line.</p>
      <textarea id="cals" rows="3" placeholder="https://calendar.google.com/calendar/ical/..."></textarea>
      <div class="row"><button id="saveCals">Save calendar links</button><button id="refreshBrief" class="ghost">Redo today's brief</button></div>
      <h3>iPhone</h3><p class="small">Save to Alter from any app with a Shortcut. Steps are in your notes: iPhone Shortcut.</p>
      <button id="getKey" class="ghost">Get my Shortcut key</button><div id="keyOut"></div>
      <div class="row"><button id="clearChat" class="ghost">Clear chat on this phone</button><button id="logout" class="ghost">Log out</button></div>`);
    $('#saveCals').onclick = async () => { const r = await api('/api/settings', { method: 'POST', body: { calendars: $('#cals').value } }); $('#cals').value = ''; $('#saveCals').textContent = `Saved ${r.calendars}`; };
    $('#refreshBrief').onclick = () => { $('#sheet').hidden = true; loadBrief(true); };
    $('#getKey').onclick = async () => { const r = await api('/api/key'); $('#keyOut').innerHTML = `<p class="small">Web address</p><textarea readonly rows="2">${esc(location.origin + '/api/clip')}</textarea><p class="small">Key (private, like a password)</p><textarea readonly rows="3">Bearer ${esc(r.key)}</textarea>`; };
    $('#clearChat').onclick = () => { history = []; localStorage.removeItem('alter.history'); $('#chat').innerHTML = ''; $('#sheet').hidden = true; };
    $('#logout').onclick = () => { localStorage.removeItem('mybrain.token'); token = null; $('#sheet').hidden = true; showLogin(); };
  } catch (e) { sheet(`<p class="err">${esc(e.message)}</p>`); }
};

// ---------- share sheet (Android) and ?q= (Siri Shortcut "Ask Alter") ----------
function takeShare() {
  const q = new URLSearchParams(location.search);
  const shared = [q.get('title'), q.get('text'), q.get('url'), q.get('q')].filter(Boolean).join(' ').trim();
  if (shared) { window.history.replaceState(null, '', '/'); return shared; }
  return '';
}

// ---------- start ----------
let started = false;
async function start() {
  if (started) return; started = true;
  renderHistory(); setNet(); flushQueue();
  requestAnimationFrame(drawBrain); loadBrain(); loadBrief(false);
  try { const s = await api('/api/settings'); $('#brandName').textContent = s.name; document.title = s.name; } catch {}
  const shared = takeShare(); if (shared) send(shared);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
token ? showApp() : showLogin();
