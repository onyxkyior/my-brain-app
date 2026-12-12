// POST -> run "process my inbox" with the first AI that works.
// GET  -> just build the prompt, for pasting into any chat (the free fallback).
import { requireAuth } from '../lib/auth.js';
import { fail } from '../lib/http.js';
import { gather, buildPrompt, runProcess } from '../lib/process.js';

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  try {
    if (req.method === 'GET') {
      const g = await gather();
      const prompt = `${buildPrompt(g)}

Process these inbox dumps following the rules in CLAUDE.md. For each idea, give me a ready-to-paste Markdown note with its file name and folder, or tell me which existing note to add it to. End with my top 3 for today and up to 3 questions.`;
      return res.status(200).json({ count: g.inbox.length, prompt });
    }
    if (req.method === 'POST') return res.status(200).json(await runProcess());
    res.status(405).json({ error: 'GET or POST' });
  } catch (e) { fail(res, e); }
}
