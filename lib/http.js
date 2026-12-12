export async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

export function fail(res, e) {
  if (e && e.code === 'NO_AI') return res.status(409).json({ error: 'NO_AI', message: 'No AI key is connected yet. Use "Copy for any chat" instead.' });
  console.error(e);
  return res.status(500).json({ error: e.message || String(e) });
}
