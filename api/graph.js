// Graph view data: notes are dots, [[links]] are lines, and (if meaning vectors exist)
// dashed lines show connections the AI noticed between notes that aren't linked yet.
import { requireAuth } from '../lib/auth.js';
import { fail } from '../lib/http.js';
import { buildIndex, resolver } from '../lib/notesindex.js';
import { cosine } from '../lib/embed.js';
import { lobeOf, LOBES } from '../lib/lobes.js';

export const config = { maxDuration: 60 };
const AI_THRESHOLD = Number(process.env.GRAPH_AI_THRESHOLD || 0.72);

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  try {
    const index = await buildIndex();
    const notes = Object.values(index.notes);
    const find = resolver(index);
    const key = (a, b) => [a, b].sort().join('\u0000');
    const seen = new Set();
    const edges = [];
    for (const n of notes) for (const l of n.links) {
      const t = find(l);
      if (t && t !== n.path && !seen.has(key(n.path, t))) { seen.add(key(n.path, t)); edges.push({ a: n.path, b: t, kind: 'link' }); }
    }
    const withVec = notes.filter((n) => n.vec);
    for (const n of withVec) {
      const best = withVec.filter((m) => m !== n).map((m) => ({ m, s: cosine(n.vec, m.vec) }))
        .filter((x) => x.s >= AI_THRESHOLD).sort((x, y) => y.s - x.s).slice(0, 2);
      for (const { m, s } of best) {
        if (!seen.has(key(n.path, m.path))) { seen.add(key(n.path, m.path)); edges.push({ a: n.path, b: m.path, kind: 'ai', score: Math.round(s * 100) / 100 }); }
      }
    }
    res.status(200).json({
      lobes: LOBES,
      nodes: notes.map((n) => ({ id: n.path, title: n.title, folder: n.folder, tags: n.tags, lobe: lobeOf(n) })),
      edges,
      ai: withVec.length > 0,
    });
  } catch (e) { fail(res, e); }
}
