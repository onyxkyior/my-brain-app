// Tests for Alter's one-screen brain: routing, study, brief, facts, lobes.
// Reuses the fake GitHub + fake AI from app.test.js by importing it first.
import './app.test.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const route = async (n) => (await import(`../api/${n}.js`)).default;
function call(handler, { method = 'GET', body, query = {}, token } = {}) {
  return new Promise((resolve) => {
    const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json(d) { resolve({ status: this.statusCode, data: d }); } };
    handler({ method, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} }, res);
  });
}
const login = async () => (await call(await route('login'), { method: 'POST', body: { password: 'secret-pw' } })).data.token;
const say = async (t, body) => call(await route('talk'), { method: 'POST', token: t, body });
function routeTo(intent, args = {}, answers = {}) {
  globalThis.aiHook = (text) => {
    if (text.includes('Pick ONE intent')) return JSON.stringify({ intent, args });
    for (const [k, v] of Object.entries(answers)) if (text.includes(k)) return typeof v === 'function' ? v(text) : v;
    return null;
  };
}

test('quick routes: maps, music, links never need an AI', async () => {
  const { quickRoute } = await import('../lib/talk.js');
  assert.deepEqual(quickRoute('hey twin map me to Target in Uptown', []), { intent: 'map', args: { destination: 'Target in Uptown' } });
  assert.equal(quickRoute('play SZA Ctrl', []).args.query, 'SZA Ctrl');
  assert.equal(quickRoute('https://www.tiktok.com/t/abc/', []).intent, 'clip');
  assert.equal(quickRoute('quiz me on https://example.com/notes', []), null);
  delete process.env.GEMINI_API_KEY;
  const t = await login();
  const r = await say(t, { text: 'take me to SMU Cox' });
  assert.match(r.data.actions[0].href, /maps\.apple\.com\/\?daddr=SMU%20Cox/);
});

test('no AI connected: talking still saves to the Inbox', async () => {
  delete process.env.GEMINI_API_KEY; delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY;
  globalThis.aiHook = null;
  const t = await login();
  const r = await say(t, { text: 'remember to email the Hegi team about IMPACT' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.reply, /Saved to your Inbox/);
});

test('idea: saved, judged with a verdict, as her older self', async () => {
  process.env.GEMINI_API_KEY = 'g';
  let system = '';
  routeTo('idea', {}, { 'HER MESSAGE': '**Change it.** Start with one vending machine at the Cox gym.' });
  const orig = globalThis.aiHook;
  globalThis.aiHook = (text, body) => { if (body?.systemInstruction) system = body.systemInstruction.parts[0].text; return orig(text); };
  const t = await login();
  const r = await say(t, { text: 'what if I put vending machines in every gym in Dallas' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.reply, /Change it/);
  assert.match(system, /five years older/); assert.match(system, /Do it, Change it, or Drop it/);
});

test('study: PowerPoint text becomes an interactive quiz saved to School', async () => {
  process.env.GEMINI_API_KEY = 'g';
  const quiz = { title: 'Supply and Demand', questions: [{ q: 'What raises price?', choices: ['More demand', 'Less demand', 'Tax cut', 'None'], answer: 0, why: 'Demand up, price up.' }] };
  let saw = '';
  routeTo('study', { mode: 'quiz' }, { 'practice quiz': (txt) => { saw = txt; return JSON.stringify(quiz); } });
  const t = await login();
  const r = await say(t, { text: 'quiz me on this', files: [{ name: 'week3.pptx', kind: 'slides', text: '--- Slide 1 ---\nSupply & Demand' }] });
  assert.equal(r.data.kind, 'quiz', JSON.stringify(r.data));
  assert.equal(r.data.quiz.questions.length, 1);
  assert.match(saw, /Supply & Demand/);
  assert.match(r.data.saved, /^02 Projects\/School\/Study\/.* Quiz Supply and Demand\.md$/);
});

test('professor memory feeds grading', async () => {
  process.env.GEMINI_API_KEY = 'g';
  const t = await login();
  routeTo('professor', { name: 'Prof. Rivera', comment: 'Hates passive voice. Wants a clear so-what in every chart.' });
  const p = await say(t, { text: 'remember Prof. Rivera hates passive voice' });
  assert.match(p.data.reply, /Rivera/);
  let saw = '';
  routeTo('study', { mode: 'grade' }, { 'grading her work': (txt) => { saw = txt; return '### Likely grade\nB+'; } });
  const g = await say(t, { text: 'grade my memo like Rivera would', files: [{ name: 'memo.docx', kind: 'doc', text: 'Sales were increased by the team.' }] });
  assert.match(g.data.reply, /B\+/);
  assert.match(saw, /Hates passive voice/);
  assert.match(saw, /Do NOT rewrite/);
});

test('fact: saved to About Me so she never repeats it', async () => {
  process.env.GEMINI_API_KEY = 'g';
  routeTo('fact');
  const t = await login();
  const r = await say(t, { text: 'I switched to oat milk in my matcha' });
  assert.match(r.data.reply, /remember/);
  const n = await call(await route('notes'), { token: t, query: { path: '03 Brain/About Me.md' } });
  assert.match(n.data.content, /oat milk/);
});

test('morning brief: calendar events, invites not on the calendar, cached for the day', async () => {
  process.env.GEMINI_API_KEY = 'g';
  process.env.CALENDAR_ICS_URLS = 'https://cal.example/me.ics';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()).replace(/-/g, '');
  globalThis.ICS = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Career fair\nDTSTART:${today}T150000\nDESCRIPTION:Dress code: business professional\nEND:VEVENT\nEND:VCALENDAR`;
  let saw = '', calls = 0;
  routeTo('brief', {}, { 'morning brief': (txt) => { saw = txt; calls++; return '### Today\n- 3:00 Career fair (business professional)'; } });
  const t = await login();
  await call(await route('capture'), { method: 'POST', token: t, body: { text: 'Flyer: Cox alumni mixer Thursday 6pm, RSVP by Wed, cocktail attire' } });
  const b = await call(await route('brief'), { token: t });
  assert.equal(b.status, 200, JSON.stringify(b.data));
  assert.match(saw, /Career fair/); assert.match(saw, /alumni mixer/); assert.match(saw, /Not on your calendar/);
  const again = await call(await route('brief'), { token: t });
  assert.equal(again.data.cached, true); assert.equal(calls, 1);
  delete process.env.CALENDAR_ICS_URLS;
});

test('brain graph puts notes into the 7 lobes', async () => {
  const { lobeOf } = await import('../lib/lobes.js');
  assert.equal(lobeOf({ title: 'Star Care Solutions clients', folder: '01 Ideas' }), 'Ventures');
  assert.equal(lobeOf({ title: 'Quiz Supply and Demand', path: '02 Projects/School/Study/x.md', folder: '02 Projects' }), 'School');
  assert.equal(lobeOf({ title: 'About Me', folder: '03 Brain' }), 'Me');
  assert.equal(lobeOf({ title: 'Low maintenance income ideas', folder: '01 Ideas', tags: ['side-income'] }), 'Money');
  assert.equal(lobeOf({ title: 'Creative projects to revisit', folder: '01 Ideas' }), 'Creative');
  assert.equal(lobeOf({ title: '2026 Q4', folder: '06 Wins' }), 'Career');
  const t = await login();
  const g = await call(await route('graph'), { token: t });
  assert.deepEqual(g.data.lobes, ['Career', 'School', 'Ventures', 'Ideas', 'Money', 'Creative', 'Me']);
  assert.ok(g.data.nodes.every((n) => g.data.lobes.includes(n.lobe)));
});
