// One place to talk. Alter works out what she wants and does it, using the skills built earlier.
import { ask, parseJson } from './router.js';
import { PERSONA } from './style.js';
import { makeToken } from './auth.js';
import { readFile, commit } from './github.js';
import { contextBlock, stamp } from './brain.js';
import { pickNotes } from './context.js';
import { study, rememberProfessor } from './study.js';
import { morningBrief } from './brief.js';
import { runProcess } from './process.js';
import capture from '../api/capture.js';
import clip from '../api/clip.js';
import wins from '../api/wins.js';
import dash from '../api/dash.js';

// Run an existing API skill in-process.
function run(handler, { method = 'POST', body, query = {} } = {}) {
  return new Promise((resolve, reject) => {
    const res = {
      code: 200,
      status(c) { this.code = c; return this; },
      json(d) { this.code >= 400 ? reject(Object.assign(new Error(d.message || d.error || 'failed'), { code: d.error })) : resolve(d); },
    };
    Promise.resolve(handler({ method, body, query, headers: { authorization: 'Bearer ' + makeToken(1) } }, res)).catch(reject);
  });
}

const URL_RE = /https?:\/\/\S+/;
const STUDY_WORDS = /\b(quiz|flash ?cards?|study|outline|grade|rubric|explain|teach|test me|exam|lecture|slides?)\b/i;

export function quickRoute(text, files) {
  const t = text.trim();
  let m;
  if ((m = t.match(/^(?:hey (?:twin|alter)[, ]*)?(?:map|directions|navigate|take|drive|get)(?: me)?(?: to| home)\s*(.*)$/i))) {
    const dest = m[1] || 'Home';
    return { intent: 'map', args: { destination: dest } };
  }
  if ((m = t.match(/^(?:hey (?:twin|alter)[, ]*)?play\s+(.+)$/i))) return { intent: 'music', args: { query: m[1] } };
  if (/what(?:'s| is) (?:this|that) song|shazam/i.test(t)) return { intent: 'song' };
  if (URL_RE.test(t) && !STUDY_WORDS.test(t) && !/\?\s*$/.test(t)) return { intent: 'clip' };
  if (files.some((f) => f.kind === 'image') && !files.some((f) => f.text) && !STUDY_WORDS.test(t) && !/\?\s*$/.test(t)) return { intent: 'clip' };
  return null;
}

async function classify(text, files, history) {
  const r = await ask({
    system: 'You route messages for a personal AI. Reply with ONLY JSON.',
    json: true,
    prompt: `Recent chat: ${JSON.stringify(history.slice(-4))}
Attached files: ${files.map((f) => `${f.name} (${f.kind})`).join(', ') || 'none'}
Her message: "${text}"

Pick ONE intent:
- "save": she is dumping a thought, to-do or reminder to keep (not asking anything)
- "idea": she pitches a new idea, business, app or plan and wants a reaction or a verdict
- "ask": a question, advice, planning, brainstorm, or anything conversational
- "fact": she tells you something about herself to remember (preference, life update, fact)
- "sort": sort/process/organize her inbox
- "win": she reports something she did well (result, compliment, finished project)
- "wins_summary": wants a review, brag doc or resume bullets from her wins. args: style review|brag|resume|school, period this-quarter|last-quarter|this-year|last-12-months
- "dashboard": wants a dashboard about a topic. args: topic
- "study": quiz, flashcards, outline, grading, or explaining school material. args: mode quiz|flashcards|outline|grade|explain
- "professor": she tells you what a professor said, likes or grades on. args: name, comment
- "brief": wants her morning brief / what's today / what's on her plate
Return {"intent":"...","args":{...}}`,
  });
  return parseJson(r.text);
}

export async function talk({ text = '', files = [], history = [] }) {
  text = String(text).trim();
  const route = quickRoute(text, files) || (await classify(text, files, history).catch((e) => {
    if (e.code === 'NO_AI') return { intent: 'save', args: {}, noAi: true };
    throw e;
  }));
  const a = route.args || {};
  const intent = route.intent;

  if (intent === 'map') {
    const href = `https://maps.apple.com/?daddr=${encodeURIComponent(a.destination)}&dirflg=d`;
    return { kind: 'actions', reply: `Directions to ${a.destination}.`, actions: [{ label: 'Open Apple Maps', href }, { label: 'Open Google Maps', href: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.destination)}` }], autoOpen: href };
  }
  if (intent === 'music') {
    const href = `https://music.youtube.com/search?q=${encodeURIComponent(a.query)}`;
    return { kind: 'actions', reply: `Playing ${a.query} in YouTube Music.`, actions: [{ label: 'Open YouTube Music', href }], autoOpen: href };
  }
  if (intent === 'song') {
    return { kind: 'actions', reply: 'Open Shazam and hold your phone near the music. Tell me the song after and I can save it.', actions: [{ label: 'Open Shazam', href: 'shazam://' }] };
  }
  if (intent === 'clip') {
    const images = files.filter((f) => f.kind === 'image').map((f) => `data:${f.mime};base64,${f.data}`);
    const r = await run(clip, { body: { text, images, kind: images.length ? 'image' : 'link', note: images.length ? text : '' } });
    return { kind: 'text', reply: `Saved to your Inbox.${r.description ? '\n\n' + r.description : ''}`, provider: r.provider, used: [r.saved] };
  }
  if (intent === 'save' || route.noAi) {
    const r = await run(capture, { body: { text } });
    return { kind: 'text', reply: route.noAi ? 'Saved to your Inbox. Connect an AI key in Settings so I can do more than save.' : 'Saved to your Inbox.', used: r.saved };
  }
  if (intent === 'fact') {
    const path = '03 Brain/About Me.md';
    const old = (await readFile(path)) || '# About Me\n\n## Facts Claude learned about me\n';
    await commit('Remember a fact about Jessica', [{ path, content: `${old.trimEnd()}\n- ${stamp().date}: ${text}\n` }]);
    return { kind: 'text', reply: "Got it. I'll remember that.", used: [path] };
  }
  if (intent === 'sort') {
    const r = await runProcess();
    return { kind: 'text', reply: r.report, provider: r.provider, used: r.written || [] };
  }
  if (intent === 'win') {
    await run(wins, { body: { text, area: /class|school|grade|exam|professor|msba/i.test(text) ? 'school' : /venture|client|airbnb|star care|violet|studio onyx/i.test(text) ? 'personal' : 'work' } });
    return { kind: 'text', reply: 'Win logged. Keep stacking these.' };
  }
  if (intent === 'wins_summary') {
    const r = await run(wins, { body: { action: 'summary', style: a.style || 'review', period: a.period || 'this-quarter', save: true } });
    return { kind: 'text', reply: r.summary, provider: r.provider, used: r.saved ? [r.saved] : [] };
  }
  if (intent === 'dashboard') {
    const r = await run(dash, { body: { topic: a.topic || text } });
    return { kind: 'dashboard', reply: `Built "${r.design.title}". Tap to open it.`, dashboard: r, provider: r.provider };
  }
  if (intent === 'brief') {
    const r = await morningBrief({ refresh: /refresh|again|update/i.test(text) });
    return { kind: 'text', reply: r.brief, provider: r.provider };
  }
  if (intent === 'professor') {
    const path = await rememberProfessor(a.name || 'Unknown professor', a.comment || text);
    return { kind: 'text', reply: `Noted for ${path.split('/').pop().replace(/\.md$/, '')}. I'll grade like them from now on.`, used: [path] };
  }

  // Everything else needs her context.
  const { picked, contents } = await pickNotes(text + ' ' + files.map((f) => f.name).join(' '));
  const about = Object.fromEntries(Object.entries(contents).filter(([k]) => k.startsWith('03 Brain/')));
  if (intent === 'study') {
    const r = await study({ mode: a.mode || 'explain', text, files, about });
    return { ...r, used: [...(r.used || []), ...picked] };
  }
  const chat = history.slice(-6).map((h) => `${h.role === 'me' ? 'Jessica' : 'Alter'}: ${h.text}`).join('\n');
  const fileText = files.filter((f) => f.text).map((f) => `===== ${f.name} =====\n${f.text.slice(0, 40000)}`).join('\n\n');
  if (intent === 'idea') {
    try { await run(capture, { body: { text } }); } catch { /* still answer */ }
  }
  const r = await ask({
    system: PERSONA,
    images: files.filter((f) => f.mime && f.data),
    prompt: `WHAT YOU KNOW ABOUT HER AND RELATED NOTES:
${contextBlock(contents)}
${fileText ? `\nFILES SHE SHARED:\n${fileText}\n` : ''}
${chat ? `\nRECENT CHAT:\n${chat}\n` : ''}
HER MESSAGE:
${text}
${intent === 'idea' ? '\nThis is a new idea (already saved to her Inbox). Judge it against her goals and current load. Start with the verdict in bold: Do it, Change it, or Drop it. Then why in 2-3 lines, how it connects to her other notes, and the smallest next step.' : ''}`,
  });
  return { kind: 'text', reply: r.text, provider: r.provider, used: picked };
}
