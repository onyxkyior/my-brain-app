// GET -> settings + which AIs are connected. POST {calendars:[...]} -> save calendar links.
import { requireAuth } from '../lib/auth.js';
import { body, fail } from '../lib/http.js';
import { getSettings, saveSettings } from '../lib/settings.js';
import { status } from '../lib/router.js';

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  try {
    if (req.method === 'POST') {
      const b = await body(req);
      const calendars = (Array.isArray(b.calendars) ? b.calendars : String(b.calendars || '').split(/\s+/))
        .map((u) => u.trim()).filter((u) => /^(https|webcal):\/\//.test(u)).slice(0, 10);
      const s = await saveSettings({ calendars });
      return res.status(200).json({ ok: true, calendars: s.calendars.length });
    }
    const s = await getSettings();
    res.status(200).json({
      name: process.env.APP_NAME || 'Alter',
      calendars: (s.calendars || []).length + (process.env.CALENDAR_ICS_URLS ? process.env.CALENDAR_ICS_URLS.split(',').length : 0),
      ai: status(),
      vault: process.env.VAULT_REPO || null,
    });
  } catch (e) { fail(res, e); }
}
