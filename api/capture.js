// Drop a thought into the Inbox. Works with no AI at all.
import { requireAuth } from '../lib/auth.js';
import { body, fail } from '../lib/http.js';
import { commit } from '../lib/github.js';
import { INBOX, stamp, titleFromText } from '../lib/brain.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!requireAuth(req, res)) return;
  try {
    const { text, items } = await body(req);
    // items lets the phone send several offline captures at once
    const list = (Array.isArray(items) ? items : [{ text }]).filter((i) => i && String(i.text || '').trim());
    if (!list.length) return res.status(400).json({ error: 'Nothing to save' });
    const changes = list.map((i, n) => {
      const s = stamp(i.at ? new Date(i.at) : new Date());
      const path = `${INBOX}${s.date} ${s.time}${n ? '-' + n : ''} ${titleFromText(i.text)}.md`;
      return { path, content: `${String(i.text).trim()}\n\n_captured ${s.pretty}_\n` };
    });
    await commit(`Capture ${changes.length} thought(s)`, changes);
    res.status(200).json({ saved: changes.map((c) => c.path) });
  } catch (e) { fail(res, e); }
}
