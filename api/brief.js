import { requireAuth } from '../lib/auth.js';
import { fail } from '../lib/http.js';
import { morningBrief } from '../lib/brief.js';

export const config = { maxDuration: 120 };

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  try { res.status(200).json(await morningBrief({ refresh: req.query?.refresh === '1' })); }
  catch (e) { fail(res, e); }
}
