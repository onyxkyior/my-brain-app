// Smart search: finds notes by meaning (free Gemini embeddings), with word matching as backup.
import { requireAuth } from '../lib/auth.js';
import { fail } from '../lib/http.js';
import { buildIndex } from '../lib/notesindex.js';
import { embed, cosine } from '../lib/embed.js';

export const config = { maxDuration: 60 };

function wordScore(q, n) {
  const words = (q.toLowerCase().match(/[a-z0-9]{3,}/g) || []);
  if (!words.length) return 0;
  const hay = (n.title + ' ' + n.tags.join(' ') + ' ' + n.text).toLowerCase();
  const title = n.title.toLowerCase();
  return words.reduce((s, w) => s + (title.includes(w) ? 2 : 0) + (hay.includes(w) ? 1 : 0), 0) / (words.length * 3);
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  try {
    const q = String(req.query?.q || '').trim();
    if (!q) return res.status(400).json({ error: 'Type something to search' });
    const index = await buildIndex();
    const notes = Object.values(index.notes);
    let qv = null;
    if (index.model && notes.some((n) => n.vec)) {
      const r = await embed([q], 'query', index.model);
      if (r.vectors && r.model === index.model) qv = r.vectors[0];
    }
    const results = notes.map((n) => {
      const meaning = qv && n.vec ? cosine(qv, n.vec) : 0;
      const words = wordScore(q, n);
      return { path: n.path, title: n.title, folder: n.folder, snippet: n.text.slice(0, 160), score: qv ? meaning * 0.8 + words * 0.2 : words };
    }).filter((r) => r.score > (qv ? 0.35 : 0)).sort((a, b) => b.score - a.score).slice(0, 12);
    res.status(200).json({ mode: qv ? 'meaning' : 'words', results });
  } catch (e) { fail(res, e); }
}
