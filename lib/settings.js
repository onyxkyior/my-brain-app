// Settings she changes from the app (calendar links, name). Stored in her private vault.
import { readFile, commit } from './github.js';
const PATH = '.brain/settings.json';

export async function getSettings() {
  try { return { calendars: [], ...(JSON.parse((await readFile(PATH)) || '{}')) }; } catch { return { calendars: [] }; }
}
export async function saveSettings(patch) {
  const s = { ...(await getSettings()), ...patch };
  await commit('Update settings', [{ path: PATH, content: JSON.stringify(s, null, 1) }]);
  return s;
}
export async function calendarUrls() {
  const s = await getSettings();
  const env = (process.env.CALENDAR_ICS_URLS || '').split(',').map((x) => x.trim()).filter(Boolean);
  return [...new Set([...env, ...(s.calendars || [])])];
}
