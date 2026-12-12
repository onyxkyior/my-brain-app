// Browse and read notes. GET /api/notes -> list. GET /api/notes?path=... -> one note.
// POST {path, text} -> add text to the end of a note.
import { requireAuth } from '../lib/auth.js';
import { body, fail } from '../lib/http.js';
import { listFiles, readFile, commit } from '../lib/github.js';
import { isSafePath, stamp } from '../lib/brain.js';

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  try {
    if (req.method === 'GET') {
      const path = req.query?.path;
      if (path) {
        if (typeof path !== 'string' || path.includes('..')) return res.status(400).json({ error: 'Bad path' });
        const content = await readFile(path);
        if (content == null) return res.status(404).json({ error: 'Not found' });
        return res.status(200).json({ path, content });
      }
      return res.status(200).json({ files: await listFiles() });
    }
    if (req.method === 'POST') {
      const { path, text } = await body(req);
      if (!isSafePath(path) || !String(text || '').trim()) return res.status(400).json({ error: 'Bad request' });
      const old = (await readFile(path)) || '';
      const s = stamp();
      const content = `${old.trimEnd()}\n\n**${s.pretty}:** ${String(text).trim()}\n`;
      await commit(`Add to ${path}`, [{ path, content }]);
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'GET or POST' });
  } catch (e) { fail(res, e); }
}
