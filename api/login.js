import { checkPassword, makeToken } from '../lib/auth.js';
import { body } from '../lib/http.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { password } = await body(req);
  if (!checkPassword(password)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return res.status(401).json({ error: 'Wrong password' });
  }
  res.status(200).json({ token: makeToken() });
}
