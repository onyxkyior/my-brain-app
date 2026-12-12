// Makes a long-lasting key for the iPhone Shortcut (so it doesn't need your password).
import { requireAuth, makeToken } from '../lib/auth.js';

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  res.status(200).json({ key: makeToken(3650) });
}
