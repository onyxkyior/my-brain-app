// Runs every API route against a fake GitHub and fake AIs. No network needed.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.APP_PASSWORD = 'secret-pw';
process.env.VAULT_REPO = 'me/vault';
process.env.GITHUB_TOKEN = 'x';
process.env.TIMEZONE = 'America/New_York';

// ---- fake GitHub repo held in memory ----
let repo, commits, aiCalls, aiBehaviour, blobs, lastAiBody, embedCalls = 0;
// fake meaning: dimension per topic word, so 'money' notes land near 'income' queries
const TOPICS = [['money', 'income', 'sales', 'revenue', 'earn'], ['video', 'tiktok', 'content', 'post'], ['school', 'class', 'professor', 'sql'], ['dashboard', 'tableau', 'data', 'chart']];
function fakeVec(t) { t = t.toLowerCase(); const v = TOPICS.map((ws) => ws.filter((w) => t.includes(w)).length + 0.01); while (v.length < 256) v.push(0); return v; }
function resetRepo() {
  repo = {
    'CLAUDE.md': '# rules',
    '03 Brain/About Me.md': 'Jessica',
    '03 Brain/Now.md': '# Now',
    '01 Ideas/Newsletter.md': '# Newsletter\n## Updates',
    '00 Inbox/READ ME.md': 'readme',
    'Templates/Idea.md': '# {{title}}',
  };
  commits = []; aiCalls = []; blobs = []; lastAiBody = null;
  aiBehaviour = { gemini: 'ok', claude: 'ok', openai: 'ok' };
}
const plan = JSON.stringify({
  files: [
    { path: '01 Ideas/AI tool videos.md', action: 'create', content: '# AI tool videos' },
    { path: '01 Ideas/Newsletter.md', action: 'append', content: '- 2026-12-08: weekly' },
    { path: '03 Brain/Now.md', action: 'replace', content: '# Now\n1. [ ] email professor' },
    { path: '../evil.md', action: 'create', content: 'x' },
    { path: 'CLAUDE.md', action: 'replace', content: 'hacked' },
  ],
  report: 'Filed 1 idea',
});
const DASH_PLAN = JSON.stringify({ title: 'Dallas Coffee Sales', subtitle: 'Practice', sources: [{ name: 'Dallas Open Data', publisher: 'City of Dallas', url: 'https://www.dallasopendata.com', why: 'business data' }],
  practiceData: { rows: 600, seed: 3, columns: [{ name: 'Date', type: 'date', start: '2025-01-01', end: '2025-12-31' }, { name: 'Shop', type: 'category', values: [{ value: 'Deep Ellum', weight: 3, effects: { Revenue: 1.4 } }, { value: 'Uptown' }, { value: 'Bishop Arts' }] }, { name: 'Drink', type: 'category', values: [{ value: 'Latte' }, { value: 'Cold Brew' }] }, { name: 'Cups', type: 'number', mean: 30, sd: 8, decimals: 0 }, { name: 'Revenue', type: 'number', mean: 5, sd: 1, from: { column: 'Cups', op: 'mul' } }] },
  dateColumn: 'Date', kpis: [{ label: 'Revenue', measure: 'Revenue', agg: 'sum', format: 'currency' }, { label: 'Bogus', measure: 'Nope', agg: 'sum' }],
  charts: [{ title: 'Revenue by shop', type: 'bar', dim: 'Shop', measure: 'Revenue', agg: 'sum' }, { title: 'Trend', type: 'line', dim: 'Date', measure: 'Revenue', agg: 'sum' }, { title: 'Bad', type: 'bar', dim: 'Revenue', measure: 'Cups', agg: 'sum' }], filters: ['Shop', 'Cups'] });
const DASH_STORY = JSON.stringify({ insights: ['Deep Ellum leads revenue.'], recommendations: ['Open longer in Deep Ellum.'], takeaway: 'Focus on Deep Ellum.', tableauGuide: '1. Connect the CSV', alteryxGuide: '1. Input Data tool', portfolioBlurb: 'I built a dashboard.' });
const DASH_DESIGN = JSON.stringify({ title: 'My Grades', dateColumn: 'When', kpis: [{ label: 'Avg score', measure: 'Score', agg: 'avg' }], charts: [{ title: 'By class', type: 'bar', dim: 'Class', measure: 'Score', agg: 'avg' }], filters: ['Class'] });
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, opts = {}) => {
  url = String(url);
  const body = opts.body ? JSON.parse(opts.body) : null;
  if (url.startsWith('https://cal.example/')) return new Response(globalThis.ICS || '', { status: 200 });
  if (url.includes('tiktok.com/t/')) { const r = new Response('<html></html>', { status: 200 }); Object.defineProperty(r, 'url', { value: 'https://www.tiktok.com/@coach/video/123' }); return r; }
  if (url.includes('tiktok.com/oembed')) { assert.match(decodeURIComponent(url), /video\/123/); return json({ title: '3 AI tools for overwhelmed students #ai', author_name: 'coach', thumbnail_url: 'https://p16.tiktokcdn.com/thumb.jpg' }); }
  if (url.includes('tiktokcdn.com')) return new Response(Buffer.from('fakejpeg'), { headers: { 'content-type': 'image/jpeg' } });
  if (url.endsWith('/git/blobs')) { blobs.push(body); return json({ sha: 'blob' + blobs.length }); }
  if (url.includes(':batchEmbedContents')) {
    embedCalls++;
    if (aiBehaviour.gemini === 'quota') return new Response('quota', { status: 429 });
    return json({ embeddings: body.requests.map((q) => ({ values: fakeVec(q.content.parts[0].text) })) });
  }
  for (const [name, host] of [['gemini', 'googleapis'], ['claude', 'anthropic'], ['openai', 'openai.com']]) {
    if (url.includes(host)) {
      aiCalls.push(name); lastAiBody = body;
      if (aiBehaviour[name] === 'quota') return new Response('quota exceeded', { status: 429 });
      const text = body.contents ? body.contents[0].parts.at(-1).text : (typeof body.messages.at(-1).content === 'string' ? body.messages.at(-1).content : body.messages.at(-1).content.at(-1).text);
      const hooked = globalThis.aiHook && globalThis.aiHook(text, body);
      const answer = hooked ? hooked : text.includes('practiceData') ? DASH_PLAN : text.includes('Computed numbers') ? DASH_STORY : text.includes('"dateColumn","kpis","charts","filters"}') ? DASH_DESIGN : text.includes('Reply with ONLY a JSON') ? plan : `answer from ${name}`;
      if (name === 'gemini') return json({ candidates: [{ content: { parts: [{ text: answer }] } }] });
      if (name === 'claude') return json({ content: [{ type: 'text', text: answer }] });
      return json({ choices: [{ message: { content: answer } }] });
    }
  }
  const u = new URL(url); const p = decodeURIComponent(u.pathname);
  if (p.includes('/git/trees/') && opts.method !== 'POST') return json({ tree: Object.keys(repo).map((k) => ({ path: k, type: 'blob' })) });
  if (p.includes('/contents/')) {
    const path = p.split('/contents/')[1];
    return repo[path] == null ? json({}, 404) : json({ content: Buffer.from(repo[path]).toString('base64') });
  }
  if (p.endsWith('/git/ref/heads/main')) return json({ object: { sha: 'c1' } });
  if (p.includes('/git/commits/')) return json({ tree: { sha: 't1' } });
  if (p.endsWith('/git/trees')) { commits.push(body.tree); return json({ sha: 't2' }); }
  if (p.endsWith('/git/commits')) return json({ sha: 'c2' });
  if (p.includes('/git/refs/heads/')) {
    for (const e of commits.at(-1)) { if (e.sha === null) delete repo[e.path]; else repo[e.path] = e.content ?? ('<binary ' + e.sha + '>'); }
    return json({ ok: true });
  }
  throw new Error('unexpected fetch ' + url);
};

// ---- tiny req/res shim like Vercel's ----
function call(handler, { method = 'GET', body, query = {}, token } = {}) {
  return new Promise((resolve) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(d) { resolve({ status: this.statusCode, data: d }); } };
    handler({ method, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} }, res);
  });
}
const route = async (n) => (await import(`../api/${n}.js`)).default;
async function login() { return (await call(await route('login'), { method: 'POST', body: { password: 'secret-pw' } })).data.token; }

beforeEach(() => { resetRepo(); delete process.env.GEMINI_API_KEY; delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY; delete process.env.AI_ORDER; });

test('login rejects wrong password and blocks routes without a token', async () => {
  const bad = await call(await route('login'), { method: 'POST', body: { password: 'nope' } });
  assert.equal(bad.status, 401);
  const r = await call(await route('notes'));
  assert.equal(r.status, 401);
});

test('capture saves to the Inbox with no AI connected', async () => {
  const t = await login();
  const r = await call(await route('capture'), { method: 'POST', token: t, body: { items: [{ text: 'video idea about AI tools' }, { text: 'second' }] } });
  assert.equal(r.status, 200);
  assert.equal(r.data.saved.length, 2);
  assert.ok(r.data.saved[0].startsWith('00 Inbox/'));
  assert.match(repo[r.data.saved[0]], /video idea/);
});

test('process with no AI says NO_AI, and copy-prompt still works', async () => {
  const t = await login();
  repo['00 Inbox/a.md'] = 'idea about newsletter';
  const r = await call(await route('process'), { method: 'POST', token: t });
  assert.equal(r.status, 409); assert.equal(r.data.error, 'NO_AI');
  const c = await call(await route('process'), { token: t });
  assert.equal(c.data.count, 1); assert.match(c.data.prompt, /idea about newsletter/);
  assert.match(c.data.prompt, /# rules/);
});

test('router falls back from Gemini (out of quota) to Claude, and processing is safe', async () => {
  process.env.GEMINI_API_KEY = 'g'; process.env.ANTHROPIC_API_KEY = 'a';
  aiBehaviour.gemini = 'quota';
  const t = await login();
  repo['00 Inbox/a.md'] = 'make AI tool videos; also newsletter';
  const r = await call(await route('process'), { method: 'POST', token: t });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.provider, 'Claude');
  assert.deepEqual(aiCalls, ['gemini', 'claude']);
  assert.equal(repo['01 Ideas/AI tool videos.md'], '# AI tool videos\n');
  assert.match(repo['01 Ideas/Newsletter.md'], /## Updates\n\n- 2026-12-08: weekly/);
  assert.match(repo['03 Brain/Now.md'], /email professor/);
  assert.equal(repo['CLAUDE.md'], '# rules');           // rules file protected
  assert.ok(!repo['../evil.md']);                       // path escape blocked
  assert.ok(!repo['00 Inbox/a.md']);                    // inbox emptied
  assert.ok(repo['05 Archive/Processed inbox/a.md']);   // ...but archived, not lost
  assert.deepEqual(r.data.skipped.sort(), ['../evil.md', 'CLAUDE.md']);
});

test('ask uses the first working AI and AI_ORDER', async () => {
  process.env.OPENAI_API_KEY = 'o'; process.env.GEMINI_API_KEY = 'g';
  process.env.AI_ORDER = 'openai,gemini';
  const t = await login();
  const r = await call(await route('ask'), { method: 'POST', token: t, body: { question: 'what about my newsletter?' } });
  assert.equal(r.data.provider, 'ChatGPT');
  assert.deepEqual(r.data.used, ['01 Ideas/Newsletter.md']);
  delete process.env.AI_ORDER;
});

test('append to a note and status listing', async () => {
  const t = await login();
  const a = await call(await route('notes'), { method: 'POST', token: t, body: { path: '01 Ideas/Newsletter.md', text: 'try Substack' } });
  assert.equal(a.status, 200); assert.match(repo['01 Ideas/Newsletter.md'], /try Substack/);
  const bad = await call(await route('notes'), { method: 'POST', token: t, body: { path: 'CLAUDE.md', text: 'x' } });
  assert.equal(bad.status, 400);
  const s = await call(await route('status'), { token: t });
  assert.equal(s.data.ai.length, 3);
});

test('TikTok link: follows short link, reads caption, AI looks at the cover', async () => {
  process.env.GEMINI_API_KEY = 'g';
  const t = await login();
  const r = await call(await route('clip'), { method: 'POST', token: t, body: { text: 'https://www.tiktok.com/t/ZPN3d7q16/' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.provider, 'Gemini');
  const note = repo[r.data.saved];
  assert.match(note, /3 AI tools for overwhelmed students/);
  assert.match(note, /\*\*By:\*\* coach/);
  assert.match(note, /answer from gemini/);
  assert.equal(lastAiBody.contents[0].parts[0].inline_data.mime_type, 'image/jpeg'); // thumbnail was sent
});

test('screen recording frames: AI sees them, 3 pictures kept, works with no AI too', async () => {
  process.env.ANTHROPIC_API_KEY = 'a';
  const t = await login();
  const frames = Array.from({ length: 8 }, (_, i) => 'data:image/jpeg;base64,' + Buffer.from('frame' + i).toString('base64'));
  const r = await call(await route('clip'), { method: 'POST', token: t, body: { kind: 'video', images: frames, note: 'morning routine idea' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.provider, 'Claude');
  assert.equal(lastAiBody.messages[0].content.filter((c) => c.type === 'image').length, 8);
  assert.equal(blobs.length, 3);
  assert.equal(Object.keys(repo).filter((k) => k.startsWith('05 Archive/Attachments/')).length, 3);
  assert.match(repo[r.data.saved], /morning routine idea/);
  assert.match(repo[r.data.saved], /!\[\[/);
  delete process.env.ANTHROPIC_API_KEY;
  const r2 = await call(await route('clip'), { method: 'POST', token: t, body: { kind: 'image', images: [frames[0]] } });
  assert.equal(r2.status, 200); assert.equal(r2.data.provider, '');
});

test('shortcut key works as a login', async () => {
  const t = await login();
  const k = await call(await route('key'), { token: t });
  const r = await call(await route('capture'), { method: 'POST', token: k.data.key, body: { text: 'from shortcut' } });
  assert.equal(r.status, 200);
});

test('wins: log, list, summary with AI, copy fallback with none', async () => {
  const t = await login();
  const w = await route('wins');
  assert.equal((await call(w, { method: 'POST', token: t, body: { text: 'Shipped the SME dashboard, cut report time by 40%', area: 'work' } })).status, 200);
  await call(w, { method: 'POST', token: t, body: { text: 'Got an A on the SQL project', area: 'school' } });
  const file = Object.keys(repo).find((k) => k.startsWith('06 Wins/'));
  assert.match(file, /^06 Wins\/\d{4} Q[1-4]\.md$/);
  assert.match(repo[file], /^# Wins/);
  const list = await call(w, { token: t, query: { period: 'this-quarter' } });
  assert.equal(list.data.wins.length, 2);
  assert.equal(list.data.wins[0].area, 'school'); // newest first
  const none = await call(w, { method: 'POST', token: t, body: { action: 'summary', period: 'this-quarter' } });
  assert.equal(none.status, 409); // no AI: app says use copy
  const copy = await call(w, { method: 'POST', token: t, body: { action: 'summary', copyOnly: true, style: 'resume' } });
  assert.match(copy.data.prompt, /cut report time by 40%/); assert.match(copy.data.prompt, /resume/);
  process.env.GEMINI_API_KEY = 'g';
  const r = await call(w, { method: 'POST', token: t, body: { action: 'summary', period: 'this-year', style: 'review', save: true } });
  assert.equal(r.data.provider, 'Gemini'); assert.equal(r.data.count, 2);
  assert.ok(repo[r.data.saved].includes('from 2 wins'));
});

test('wins: quarter math', async () => {
  const { filesForPeriod, quarterOf } = await import('../lib/wins.js');
  assert.equal(quarterOf('2026-12-08'), '2026 Q4');
  assert.deepEqual(filesForPeriod('last-quarter', '2027-02-01'), ['06 Wins/2026 Q4.md']);
  assert.deepEqual(filesForPeriod('this-year', '2026-08-01'), ['06 Wins/2026 Q1.md', '06 Wins/2026 Q2.md', '06 Wins/2026 Q3.md']);
  assert.equal(filesForPeriod('last-12-months', '2026-12-08').length, 5);
});

test('smart search: finds by meaning with Gemini, by words without; index is saved and reused', async () => {
  repo['01 Ideas/Side income from TikTok.md'] = '# Side income\nearn money with sponsored posts';
  repo['01 Ideas/Study plan.md'] = '# Study\nSQL class with professor';
  const t = await login();
  const s = await route('search');
  const w = await call(s, { token: t, query: { q: 'study' } });
  assert.equal(w.data.mode, 'words'); assert.equal(w.data.results[0].title, 'Study plan');
  process.env.GEMINI_API_KEY = 'g';
  const m = await call(s, { token: t, query: { q: 'ways to make revenue' } });
  assert.equal(m.data.mode, 'meaning', JSON.stringify(m.data));
  assert.equal(m.data.results[0].title, 'Side income from TikTok'); // no shared words, same meaning
  assert.ok(repo['.brain/index.json']);
  const before = embedCalls;
  await call(s, { token: t, query: { q: 'school' } });
  assert.equal(embedCalls, before + 1); // only the query was embedded; notes reused from the index
});

test('graph: link lines plus AI-noticed connections', async () => {
  repo['01 Ideas/Side income from TikTok.md'] = '# Side income\nearn money, see [[Newsletter]]';
  repo['01 Ideas/Sales funnel.md'] = '# Funnel\nrevenue and sales from content';
  const t = await login();
  const g0 = await call(await route('graph'), { token: t });
  assert.ok(g0.data.edges.some((e) => e.kind === 'link' && e.b === '01 Ideas/Newsletter.md'));
  assert.equal(g0.data.ai, false);
  process.env.GEMINI_API_KEY = 'g';
  const g = await call(await route('graph'), { token: t });
  assert.ok(g.data.edges.some((e) => e.kind === 'ai'), JSON.stringify(g.data.edges));
  assert.ok(!g.data.nodes.some((n) => n.id.startsWith('Templates/')));
});

test('dashboard on a whim: practice data, bad chart fields dropped, insights, saved to vault, reopen', async () => {
  process.env.GEMINI_API_KEY = 'g';
  const t = await login();
  const d = await route('dash');
  const r = await call(d, { method: 'POST', token: t, body: { topic: 'coffee shop sales in Dallas' } });
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  assert.equal(r.data.rows.length, 600);
  assert.deepEqual(r.data.design.kpis.map((k) => k.measure), ['Revenue']);
  assert.deepEqual(r.data.design.charts.map((c) => c.title), ['Revenue by shop', 'Trend']);
  assert.deepEqual(r.data.design.filters, ['Shop']);
  assert.equal(r.data.source.type, 'practice');
  const folder = `02 Projects/Dashboards/${r.data.id}/`;
  assert.match(repo[folder + 'data.csv'], /^Date,Shop,Drink,Cups,Revenue\n/);
  const note = repo[folder + 'Dallas Coffee Sales.md'];
  assert.match(note, /made-up practice data/); assert.match(note, /Connect the CSV/); assert.match(note, /Dallas Open Data/);
  const list = await call(d, { token: t });
  assert.equal(list.data.dashboards[0].title, 'Dallas Coffee Sales');
  const open = await call(d, { token: t, query: { id: r.data.id } });
  assert.equal(open.data.rows.length, 600);
});

test('dashboard from her own CSV', async () => {
  process.env.GEMINI_API_KEY = 'g';
  const t = await login();
  const csvText = 'When,Class,Score\n2026-01-10,SQL,91\n2026-02-10,Stats,84\n2026-03-10,SQL,95\n';
  const r = await call(await route('dash'), { method: 'POST', token: t, body: { csvText, fileName: 'grades.csv' } });
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  assert.equal(r.data.source.type, 'yours'); assert.equal(r.data.design.dateColumn, 'When');
  assert.equal(r.data.rows.length, 3);
});

test('style: AI answers lose em dashes and emojis, and every AI call gets the rules', async () => {
  const { clean } = await import('../lib/style.js');
  assert.equal(clean('Great idea — ship it 🚀✨'), 'Great idea, ship it ');
  assert.equal(clean('- ✅ Filed 2 ideas\n🎯 Top 3'), '- Filed 2 ideas\nTop 3');
  assert.equal(clean('2020–2021 stays'), '2020–2021 stays');
  process.env.GEMINI_API_KEY = 'g';
  const t = await login();
  await call(await route('ask'), { method: 'POST', token: t, body: { question: 'newsletter?' } });
  assert.match(lastAiBody.systemInstruction.parts[0].text, /No em dashes/);
});
