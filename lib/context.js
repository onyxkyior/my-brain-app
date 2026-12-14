// Picks the notes that matter for a question: always her core notes, plus the closest
// notes by meaning (or by words when no embeddings are available).
import { readMany } from './github.js';
import { buildIndex } from './notesindex.js';
import { embed, cosine } from './embed.js';
import { CORE_NOTES } from './brain.js';

const STOP = new Set(['about', 'what', 'should', 'this', 'that', 'with', 'from', 'have', 'today', 'there', 'which', 'when', 'where', 'they', 'your', 'does', 'into', 'more', 'some', 'want', 'need', 'help', 'make', 'like', 'just']);

export async function pickNotes(question, k = 8) {
  let index = { notes: {} };
  try { index = await buildIndex(); } catch { /* vault unreachable: answer with core notes only */ }
  const notes = Object.values(index.notes).filter((n) => !CORE_NOTES.includes(n.path));
  let scored = [];
  if (index.model && notes.some((n) => n.vec)) {
    const r = await embed([question], 'query', index.model).catch(() => ({}));
    if (r?.vectors && r.model === index.model) scored = notes.filter((n) => n.vec).map((n) => ({ n, s: cosine(r.vectors[0], n.vec) })).filter((x) => x.s > 0.45);
  }
  if (!scored.length) {
    const words = (question.toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter((w) => !STOP.has(w));
    scored = notes.map((n) => ({ n, s: words.filter((w) => (n.title + ' ' + n.text).toLowerCase().includes(w)).length })).filter((x) => x.s > 0);
  }
  const picked = scored.sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.n.path);
  const contents = await readMany([...CORE_NOTES, '03 Brain/How My Brain Works.md', ...picked]).catch(() => ({}));
  return { picked, contents, index };
}
