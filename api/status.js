import { requireAuth } from '../lib/auth.js';
import { status } from '../lib/router.js';

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  res.status(200).json({
    ai: status(),
    vault: process.env.VAULT_REPO || null,
    timezone: process.env.TIMEZONE || 'America/New_York',
  });
}
