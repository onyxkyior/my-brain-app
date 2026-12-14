// The one endpoint behind Alter's talk bar.
import { requireAuth } from '../lib/auth.js';
import { body, fail } from '../lib/http.js';
import { talk } from '../lib/talk.js';

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!requireAuth(req, res)) return;
  try {
    const b = await body(req);
    const files = (Array.isArray(b.files) ? b.files : []).slice(0, 6).map((f) => ({
      name: String(f.name || 'file').slice(0, 80),
      kind: f.kind,
      mime: f.mime && f.data ? String(f.mime) : undefined,
      data: f.data ? String(f.data).replace(/^data:[^,]+,/, '') : undefined,
      text: f.text ? String(f.text).slice(0, 120000) : undefined,
    }));
    if (!String(b.text || '').trim() && !files.length) return res.status(400).json({ error: 'Say something' });
    res.status(200).json(await talk({ text: b.text || '', files, history: Array.isArray(b.history) ? b.history.slice(-8) : [] }));
  } catch (e) { fail(res, e); }
}
