// My Brain front end. Plain JavaScript, no build step.
import { renderDashboard } from '/dashview.js';
const $ = (s) => document.querySelector(s);
const QUEUE = 'mybrain.queue';
let token = localStorage.getItem('mybrain.token');
let files = [];

// ---------- tiny safe markdown ----------
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\W)_(.+?)_(?=\W|$)/g, '$1<em>$2</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/!\[\[(.+?)\]\]/g, '<span class="small">[image: $1]</span>')
    .replace(/\[\[(.+?)\]\]/g, (m, t) => `<a href="#" data-wiki="${t}">${t}</a>`)
    .replace(/\[(.+?)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}
function md(text = '') {
  const out = []; let list = false;
  const lines = text.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n');
  for (const l of lines) {
    const h = l.match(/^(#{1,3})\s+(.*)/); const li = l.match(/^\s*[-*]\s+(\[( |x)\]\s+)?(.*)/); const ol = l.match(/^\s*\d+\.\s+(.*)/);
    if ((li || ol) && !list) { out.push('<ul>'); list = true; }
    if (!(li || ol) && list) { out.push('</ul>'); list = false; }
    if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    else if (li) out.push(`<li>${li[1] ? (li[2] === 'x' ? '<span class="box on"></span>' : '<span class="box"></span>') : ''}${inline(li[3])}</li>`);
    else if (ol) out.push(`<li>${inline(ol[1].replace(/^\[ \]\s*/, '<span class="box"></span>').replace(/^\[x\]\s*/i, '<span class="box on"></span>'))}</li>`);
    else if (l.startsWith('>')) out.push(`<blockquote>${inline(l.replace(/^>\s?/, ''))}</blockquote>`);
    else if (l.trim().startsWith('|')) out.push(`<p class="small">${inline(l)}</p>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('');
}

// ---------- api ----------
async function api(path, opts = {}) {
  const r = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { showLogin(); throw new Error('Please log in again.'); }
  if (!r.ok) { const e = new Error(d.message || d.error || 'Something went wrong'); e.code = d.error; throw e; }
  return d;
}

// ---------- login ----------
function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }
function showApp() { $('#login').hidden = true; $('#app').hidden = false; refresh(); flushQueue(); }
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pw').value }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) return ($('#loginErr').textContent = d.error || 'Could not log in');
  token = d.token; localStorage.setItem('mybrain.token', token); showApp();
};
$('#logout').onclick = () => { localStorage.removeItem('mybrain.token'); token = null; showLogin(); };

// ---------- tabs ----------
document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach((t) => (t.hidden = t.id !== 'tab-' + b.dataset.tab));
  ({ now: loadNow, browse: loadTree, settings: loadStatus, wins: loadWins, dash: loadDashList }[b.dataset.tab] || (() => {}))();
}));

// ---------- capture (works offline: queued until back online) ----------
const queue = () => JSON.parse(localStorage.getItem(QUEUE) || '[]');
function setNet() { const q = queue().length; $('#net').textContent = navigator.onLine ? (q ? `${q} waiting to sync` : 'synced') : 'offline, saving on phone'; }
const hasLink = (t) => /https?:\/\//.test(t);
let flushing = false;
async function flushQueue() {
  const items = queue(); setNet();
  if (!items.length || !navigator.onLine || !token || flushing) return;
  flushing = true;
  try {
    const plain = items.filter((i) => !hasLink(i.text));
    const links = items.filter((i) => hasLink(i.text));
    if (plain.length) await api('/api/capture', { method: 'POST', body: { items: plain } });
    let done = plain.length ? [...plain] : [];
    for (const l of links) {
      const r = await api('/api/clip', { method: 'POST', body: { text: l.text } });
      done.push(l);
      if (r.description) $('#processOut').innerHTML = `<p class="small">Saved this link${r.provider ? ' · described by ' + r.provider : ''}</p>` + md(r.description);
    }
    localStorage.setItem(QUEUE, JSON.stringify(queue().filter((q) => !done.some((d) => d.at === q.at))));
    refresh();
  } catch {}
  flushing = false; setNet();
}
window.addEventListener('online', flushQueue); window.addEventListener('offline', setNet);
$('#saveDump').onclick = async () => {
  const text = $('#dump').value.trim(); if (!text) return;
  localStorage.setItem(QUEUE, JSON.stringify([...queue(), { text, at: new Date().toISOString() }]));
  $('#dump').value = ''; $('#dumpMsg').textContent = 'Saved to Inbox.';
  setTimeout(() => ($('#dumpMsg').textContent = ''), 2500);
  await flushQueue();
};
// Keep a half-typed thought if the app closes
$('#dump').value = localStorage.getItem('mybrain.draft') || '';
$('#dump').oninput = () => localStorage.setItem('mybrain.draft', $('#dump').value);
$('#saveDump').addEventListener('click', () => localStorage.removeItem('mybrain.draft'));

// ---------- screenshots & screen recordings ----------
function shrink(source, w, h, max) {
  const scale = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}
async function imageToJpeg(file) {
  const url = URL.createObjectURL(file);
  const img = new Image(); img.src = url; await img.decode();
  const out = shrink(img, img.naturalWidth, img.naturalHeight, 1280); URL.revokeObjectURL(url); return out;
}
async function videoFrames(file, count = 8) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file);
  await new Promise((ok, bad) => { v.onloadeddata = ok; v.onerror = () => bad(new Error('Could not open that video')); });
  const frames = []; const d = v.duration || 1;
  for (let i = 0; i < count; i++) {
    v.currentTime = Math.min(d - 0.05, (d * (i + 0.5)) / count);
    await new Promise((ok) => (v.onseeked = ok));
    frames.push(shrink(v, v.videoWidth, v.videoHeight, 720));
  }
  URL.revokeObjectURL(v.src); return frames;
}
async function sendClip(kind, images) {
  const note = $('#dump').value.trim();
  $('#processOut').innerHTML = `<p class="small">Saving${kind === 'video' ? ' and watching' : ' and looking at'} it... (up to 30 seconds)</p>`;
  try {
    const r = await api('/api/clip', { method: 'POST', body: { kind, images, note } });
    $('#dump').value = ''; localStorage.removeItem('mybrain.draft');
    $('#processOut').innerHTML = `<p class="small">Saved to Inbox${r.provider ? ' · described by ' + r.provider : ''}</p>` + md(r.description || '');
    refresh();
  } catch (e) { $('#processOut').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
$('#pickImg').onchange = async (e) => {
  const fs = [...e.target.files].slice(0, 4); if (!fs.length) return;
  $('#processOut').innerHTML = '<p class="small">Getting your screenshots ready...</p>';
  try { sendClip('image', await Promise.all(fs.map(imageToJpeg))); } catch (err) { $('#processOut').innerHTML = `<p class="err">${esc(err.message)}</p>`; }
  e.target.value = '';
};
$('#pickVid').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  $('#processOut').innerHTML = '<p class="small">Pulling pictures out of your recording...</p>';
  try { sendClip('video', await videoFrames(f)); } catch (err) { $('#processOut').innerHTML = `<p class="err">${esc(err.message)}</p>`; }
  e.target.value = '';
};

// ---------- Android share menu (share_target) ----------
function takeShare() {
  const q = new URLSearchParams(location.search);
  const shared = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join(' ').trim();
  if (!shared) return;
  history.replaceState(null, '', '/');
  localStorage.setItem(QUEUE, JSON.stringify([...queue(), { text: shared, at: new Date().toISOString() }]));
  $('#dumpMsg').textContent = 'Saved from Share.';
}

// ---------- process inbox ----------
async function refresh() {
  try {
    files = (await api('/api/notes')).files;
    const n = files.filter((p) => p.startsWith('00 Inbox/') && !/READ ME/.test(p) && p.split('/').length === 2).length;
    $('#inboxCount').textContent = `${n} note${n === 1 ? '' : 's'}`;
  } catch (e) { $('#inboxCount').textContent = '?'; }
}
$('#processBtn').onclick = async () => {
  const b = $('#processBtn'); b.disabled = true; b.textContent = 'Sorting, this can take a minute';
  try {
    const r = await api('/api/process', { method: 'POST' });
    $('#processOut').innerHTML = (r.provider ? `<p class="small">Sorted by ${r.provider}</p>` : '') + md(r.report);
    refresh();
  } catch (e) {
    $('#processOut').innerHTML = e.code === 'NO_AI'
      ? '<p>No AI is connected yet. Tap <strong>Copy for any chat</strong> and paste it into ChatGPT, Claude or Gemini.</p>'
      : `<p class="err">${esc(e.message)}</p><p>Try <strong>Copy for any chat</strong> instead.</p>`;
  }
  b.disabled = false; b.textContent = 'Sort inbox';
};
async function copy(text, where) {
  try { await navigator.clipboard.writeText(text); where.innerHTML = '<p>Copied. Paste it into any AI chat.</p>'; }
  catch { where.innerHTML = `<textarea readonly>${esc(text)}</textarea>`; }
}
$('#copyProcess').onclick = async () => { const r = await api('/api/process'); copy(r.prompt, $('#processOut')); };

// ---------- now ----------
async function loadNow() {
  try { const r = await api('/api/notes?path=' + encodeURIComponent('03 Brain/Now.md')); $('#nowOut').innerHTML = md(r.content); }
  catch (e) { $('#nowOut').textContent = e.message; }
}

// ---------- browse ----------
let current = null;
function loadTree() {
  const q = $('#search').value.toLowerCase();
  const groups = {};
  files.filter((p) => p.toLowerCase().includes(q)).forEach((p) => {
    const parts = p.split('/'); const folder = parts.length > 1 ? parts[0] : 'Home';
    (groups[folder] ||= []).push(p);
  });
  $('#tree').innerHTML = Object.keys(groups).sort().map((g) =>
    `<div class="folder">${esc(g)}</div>` + groups[g].map((p) => `<a class="file" href="#" data-path="${esc(p)}">${esc(p.split('/').pop().replace(/\.md$/, ''))}</a>`).join('')
  ).join('');
  $('#tree').hidden = false; $('#note').hidden = true;
}
$('#search').oninput = () => { if (!$('#search').value) $('#searchOut').innerHTML = ''; loadTree(); };
async function smartSearch() {
  const q = $('#search').value.trim(); if (!q) return;
  $('#graphBox').hidden = true; $('#searchOut').innerHTML = '<p class="small">Searching...</p>';
  try {
    const r = await api('/api/search?q=' + encodeURIComponent(q));
    $('#searchOut').innerHTML = `<p class="small">${r.mode === 'meaning' ? 'Matched by meaning' : 'Matched by words (connect Gemini for meaning search)'}</p>`
      + (r.results.map((x) => `<a class="res" href="#" data-path="${esc(x.path)}"><strong>${esc(x.title)}</strong><span class="small">${esc(x.folder)} · ${esc(x.snippet)}</span></a>`).join('') || '<p>Nothing yet.</p>');
  } catch (e) { $('#searchOut').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
$('#smartSearch').onclick = smartSearch;
$('#search').onkeydown = (e) => { if (e.key === 'Enter') smartSearch(); };

// ---------- graph view ----------
const COLORS = { '00 Inbox': '#e0b04f', '01 Ideas': '#2a9d8f', '02 Projects': '#6cc5a0', '03 Brain': '#5b9bd5', '06 Wins': '#e07a5f', '05 Archive': '#6b7280', Home: '#eef0f2' };
let graph = null;
$('#graphBtn').onclick = async () => {
  $('#searchOut').innerHTML = ''; $('#tree').hidden = true; $('#graphBox').hidden = false;
  try { graph = await api('/api/graph'); layout(graph); drawGraph(); }
  catch (e) { $('#legend').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
};
$('#aiEdges').onchange = () => drawGraph();
function layout(g) {
  const N = g.nodes.length, idx = new Map(g.nodes.map((n, i) => [n.id, i]));
  g.nodes.forEach((n, i) => { const a = (i / N) * Math.PI * 2; n.x = Math.cos(a) * 200 + Math.random(); n.y = Math.sin(a) * 200 + Math.random(); n.deg = 0; });
  g.edges.forEach((e) => { e.s = idx.get(e.a); e.t = idx.get(e.b); g.nodes[e.s].deg++; g.nodes[e.t].deg++; });
  for (let it = 0; it < 300; it++) {
    const k = 1 - it / 300;
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const a = g.nodes[i], b = g.nodes[j]; let dx = a.x - b.x, dy = a.y - b.y; const d2 = dx * dx + dy * dy + 0.01;
      const f = Math.min((2500 / d2) * k, 2); a.x += dx * f / 10; a.y += dy * f / 10; b.x -= dx * f / 10; b.y -= dy * f / 10;
    }
    for (const e of g.edges) {
      const a = g.nodes[e.s], b = g.nodes[e.t]; const dx = b.x - a.x, dy = b.y - a.y; const d = Math.sqrt(dx * dx + dy * dy) + 0.01;
      const f = ((d - 70) / d) * 0.05 * (e.kind === 'ai' ? 0.5 : 1); a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f;
    }
    for (const n of g.nodes) { const d = Math.hypot(n.x, n.y) + 0.01, pull = n.deg ? 0.01 : 0.04; n.x -= (n.x / d) * d * pull; n.y -= (n.y / d) * d * pull; }
  }
}
let view = { scale: 1, ox: 0, oy: 0 };
function drawGraph() {
  if (!graph) return;
  const c = $('#graph'), dpr = window.devicePixelRatio || 1; c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr;
  const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
  const xs = graph.nodes.map((n) => n.x), ys = graph.nodes.map((n) => n.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const W = c.clientWidth, H = c.clientHeight, pad = 30, padR = 110;
  const sc = Math.min((W - pad - padR) / (maxX - minX || 1), (H - pad * 2) / (maxY - minY || 1));
  graph.nodes.forEach((n) => { n.sx = pad + (n.x - minX) * sc; n.sy = pad + (n.y - minY) * sc; });
  const showAi = $('#aiEdges').checked;
  for (const e of graph.edges) {
    if (e.kind === 'ai' && !showAi) continue;
    const a = graph.nodes[e.s], b = graph.nodes[e.t];
    ctx.beginPath(); ctx.setLineDash(e.kind === 'ai' ? [4, 4] : []); ctx.strokeStyle = e.kind === 'ai' ? 'rgba(224,176,79,.6)' : 'rgba(154,163,173,.45)';
    ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const n of graph.nodes) {
    const r = 4 + Math.min(n.deg, 8) * 1.5;
    ctx.beginPath(); ctx.fillStyle = COLORS[n.folder] || '#9aa3ad'; ctx.arc(n.sx, n.sy, r, 0, Math.PI * 2); ctx.fill();
    if (n.deg >= 2 || graph.nodes.length < 25) { ctx.fillStyle = '#eef0f2'; ctx.font = '11px system-ui'; ctx.fillText(n.title.slice(0, 22), n.sx + r + 3, n.sy + 4); }
  }
  const used = [...new Set(graph.nodes.map((n) => n.folder))];
  $('#legend').innerHTML = used.map((f) => `<span style="color:${COLORS[f] || '#9aa3ad'}">●</span> ${esc(f)}`).join(' &nbsp; ')
    + `<br>${graph.nodes.length} notes · ${graph.edges.filter((e) => e.kind === 'link').length} links · ${graph.edges.filter((e) => e.kind === 'ai').length} AI connections${graph.ai ? '' : ' (connect Gemini to see these)'} · tap a dot to open it`;
}
$('#graph').addEventListener('click', (ev) => {
  if (!graph) return;
  const r = $('#graph').getBoundingClientRect(); const x = ev.clientX - r.left, y = ev.clientY - r.top;
  const hit = graph.nodes.map((n) => ({ n, d: Math.hypot(n.sx - x, n.sy - y) })).sort((a, b) => a.d - b.d)[0];
  if (hit && hit.d < 24) { $('#graphBox').hidden = true; openNote(hit.n.id); }
});
window.addEventListener('resize', () => !$('#graphBox').hidden && drawGraph());
async function openNote(path) {
  current = path;
  const r = await api('/api/notes?path=' + encodeURIComponent(path));
  $('#noteOut').innerHTML = `<p class="small">${esc(path)}</p>` + md(r.content);
  $('#tree').hidden = true; $('#note').hidden = false;
}
document.addEventListener('click', (e) => {
  const f = e.target.closest('[data-path]'); const w = e.target.closest('[data-wiki]');
  if (f) { e.preventDefault(); openNote(f.dataset.path); }
  if (w) {
    e.preventDefault();
    const hit = files.find((p) => p.split('/').pop().replace(/\.md$/, '').toLowerCase() === w.dataset.wiki.toLowerCase());
    if (hit) { document.querySelector('[data-tab=browse]').click(); openNote(hit); }
  }
});
$('#back').onclick = () => { $('#graphBox').hidden = true; loadTree(); };
$('#addBtn').onclick = async () => {
  const text = $('#addText').value.trim(); if (!text || !current) return;
  await api('/api/notes', { method: 'POST', body: { path: current, text } });
  $('#addText').value = ''; openNote(current);
};

// ---------- ask ----------
$('#askBtn').onclick = async () => {
  const question = $('#question').value.trim(); if (!question) return;
  $('#answer').innerHTML = '<p class="small">Thinking...</p>';
  try { const r = await api('/api/ask', { method: 'POST', body: { question } }); $('#answer').innerHTML = `<p class="small">Answered by ${r.provider}</p>` + md(r.answer); }
  catch (e) { $('#answer').innerHTML = e.code === 'NO_AI' ? '<p>No AI connected. Use <strong>Copy for any chat</strong>.</p>' : `<p class="err">${esc(e.message)}</p>`; }
};
$('#copyAsk').onclick = async () => {
  const question = $('#question').value.trim(); if (!question) return;
  const r = await api('/api/ask', { method: 'POST', body: { question, copyOnly: true } }); copy(r.prompt, $('#answer'));
};

$('#getKey').onclick = async () => {
  const r = await api('/api/key');
  const url = location.origin + '/api/clip';
  $('#keyOut').innerHTML = `<p class="small">Web address:</p><textarea readonly rows="2">${esc(url)}</textarea>
    <p class="small">Your key (keep it private, like a password):</p><textarea readonly rows="3">Bearer ${esc(r.key)}</textarea>`;
};

// ---------- wins ----------
let area = 'work';
document.querySelectorAll('#areas .chip').forEach((c) => (c.onclick = () => {
  area = c.dataset.area; document.querySelectorAll('#areas .chip').forEach((x) => x.classList.toggle('on', x === c));
}));
async function loadWins() {
  try {
    const r = await api('/api/wins?period=this-year');
    $('#winList').innerHTML = r.wins.length
      ? '<ul>' + r.wins.slice(0, 30).map((w) => `<li><span class="small">${esc(w.date)} · ${esc(w.area)}</span><br>${esc(w.text)}</li>`).join('') + '</ul>'
      : '<p class="small">No wins yet this year. Add one from today.</p>';
  } catch (e) { $('#winList').textContent = e.message; }
}
$('#saveWin').onclick = async () => {
  const text = $('#winText').value.trim(); if (!text) return;
  try {
    await api('/api/wins', { method: 'POST', body: { text, area } });
    $('#winText').value = ''; $('#winMsg').textContent = 'Win saved.';
    setTimeout(() => ($('#winMsg').textContent = ''), 3000); loadWins();
  } catch (e) { $('#winMsg').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
};
$('#winSummary').onclick = async () => {
  const b = $('#winSummary'); b.disabled = true; $('#winOut').innerHTML = '<p class="small">Writing... (up to a minute)</p>';
  try {
    const r = await api('/api/wins', { method: 'POST', body: { action: 'summary', style: $('#winStyle').value, period: $('#winPeriod').value, save: true } });
    $('#winOut').innerHTML = (r.provider ? `<p class="small">From ${r.count} wins · written by ${r.provider}${r.saved ? ' · saved to your notes' : ''}</p>` : '') + md(r.summary)
      + '<button id="winCopyText" class="ghost">Copy this text</button>';
    $('#winCopyText').onclick = () => navigator.clipboard.writeText(r.summary);
  } catch (e) {
    $('#winOut').innerHTML = e.code === 'NO_AI' ? '<p>No AI connected. Use <strong>Copy for any chat</strong>.</p>' : `<p class="err">${esc(e.message)}</p>`;
  }
  b.disabled = false;
};
$('#winCopy').onclick = async () => {
  const r = await api('/api/wins', { method: 'POST', body: { action: 'summary', style: $('#winStyle').value, period: $('#winPeriod').value, copyOnly: true } });
  if (r.prompt) copy(r.prompt, $('#winOut')); else $('#winOut').innerHTML = md(r.summary);
};

// ---------- dashboards on a whim ----------
async function loadDashList() {
  $('#dashView').hidden = true; $('#dashMake').hidden = false;
  try {
    const r = await api('/api/dash');
    $('#dashList').innerHTML = r.dashboards.map((x) => `<a class="res" href="#" data-dash="${esc(x.id)}"><strong>${esc(x.title)}</strong><span class="small">${esc(x.created)} · ${x.source === 'practice' ? 'practice data' : 'your data'}</span></a>`).join('') || '<p class="small">None yet. Try any topic above!</p>';
  } catch (e) { $('#dashList').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
function showDash(meta, rows) {
  $('#dashMake').hidden = true; $('#dashView').hidden = false;
  renderDashboard($('#dashOut'), meta, rows, md); window.scrollTo(0, 0);
}
async function buildDash(body) {
  const b = $('#dashGo'); b.disabled = true;
  $('#dashMsg').textContent = 'Finding data, designing charts and writing insights... (about a minute)';
  try { const r = await api('/api/dash', { method: 'POST', body }); $('#dashMsg').textContent = ''; showDash(r, r.rows); }
  catch (e) { $('#dashMsg').innerHTML = e.code === 'NO_AI' ? 'This needs an AI key (the free Gemini one works). Add it in Setup.' : `<span class="err">${esc(e.message)}</span>`; }
  b.disabled = false;
}
$('#dashGo').onclick = () => {
  const topic = $('#dashTopic').value.trim(), csvUrl = $('#dashUrl').value.trim();
  if (!topic && !csvUrl) return ($('#dashMsg').textContent = 'Type a topic first.');
  buildDash(csvUrl ? { topic, csvUrl } : { topic });
};
$('#dashFile').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 3_000_000) { $('#dashMsg').textContent = 'That CSV is over 3 MB. Paste a link to it instead, or trim it first.'; return; }
  buildDash({ topic: $('#dashTopic').value.trim(), csvText: await f.text(), fileName: f.name }); e.target.value = '';
};
$('#dashBack').onclick = loadDashList;
document.addEventListener('click', async (e) => {
  const d = e.target.closest('[data-dash]'); if (!d) return; e.preventDefault();
  $('#dashMsg').textContent = 'Opening...';
  try { const r = await api('/api/dash?id=' + encodeURIComponent(d.dataset.dash)); $('#dashMsg').textContent = ''; showDash(r, r.rows); }
  catch (err) { $('#dashMsg').textContent = err.message; }
});

// ---------- settings ----------
async function loadStatus() {
  const s = await api('/api/status');
  $('#aiList').innerHTML = s.ai.map((a, i) => `<div class="ai"><span>${i + 1}. ${a.label} <span class="small">${esc(a.model)}</span></span><span>${a.connected ? 'Connected' : 'No key'}</span></div>`).join('')
    + `<p class="small">Notes stored in: ${esc(s.vault || 'not set')}</p>`;
}

// ---------- start ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
takeShare();
setNet();
token ? showApp() : showLogin();
