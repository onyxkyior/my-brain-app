// "Ask my brain": answers using your notes as context.
import { requireAuth } from '../lib/auth.js';
import { body, fail } from '../lib/http.js';
import { listFiles, readMany } from '../lib/github.js';
import { ask } from '../lib/router.js';
import { CORE_NOTES, contextBlock } from '../lib/brain.js';

export const config = { maxDuration: 120 };

function pickRelevant(question, files, max = 12) {
  const STOP = new Set(['about', 'what', 'should', 'this', 'that', 'with', 'from', 'have', 'week', 'today', 'there', 'which', 'when', 'where', 'they', 'your', 'mine', 'does', 'into', 'more', 'some']);
  const words = (question.toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter((w) => !STOP.has(w));
  return files
    .filter((p) => /^(01 Ideas|02 Projects|03 Brain)\//.test(p) && !CORE_NOTES.includes(p))
    .map((p) => ({ p, score: words.filter((w) => p.toLowerCase().includes(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.p);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!requireAuth(req, res)) return;
  try {
    const { question, prefer, copyOnly } = await body(req);
    if (!String(question || '').trim()) return res.status(400).json({ error: 'Ask something' });
    const files = await listFiles();
    const picked = pickRelevant(question, files);
    const notes = await readMany([...CORE_NOTES, ...picked]);
    const titles = files.filter((p) => /^(01 Ideas|02 Projects)\//.test(p));
    const prompt = `MY NOTES:\n${contextBlock(notes)}\n\nALL MY IDEA AND PROJECT TITLES:\n${titles.map((t) => '- ' + t).join('\n')}\n\nMY QUESTION:\n${question}`;
    if (copyOnly) return res.status(200).json({ prompt });
    const system = `You are Jessica's second brain. Answer using her notes. Follow the tone rules in CLAUDE.md: short, warm, concrete, one recommendation instead of a menu. Mention note titles you used.`;
    const r = await ask({ system, prompt, prefer });
    res.status(200).json({ answer: r.text, provider: r.provider, used: picked });
  } catch (e) { fail(res, e); }
}
