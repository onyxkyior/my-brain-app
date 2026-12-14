// Morning brief: top 3, today's events, events that aren't on her calendar, dress codes,
// what's on her mind, and one thing Alter would push her on. Saved once per day.
import { listFiles, readMany, readFile, commit } from './github.js';
import { ask } from './router.js';
import { PERSONA } from './style.js';
import { stamp, contextBlock } from './brain.js';
import { loadCalendars, eventsBetween } from './calendar.js';
import { calendarUrls } from './settings.js';

export const BRIEFS = '03 Brain/Briefs/';

export async function morningBrief({ refresh = false } = {}) {
  const s = stamp();
  const path = `${BRIEFS}${s.date}.md`;
  if (!refresh) { const cached = await readFile(path); if (cached) return { brief: cached, cached: true, date: s.date }; }

  const tz = process.env.TIMEZONE || 'America/Chicago';
  const urls = await calendarUrls();
  const cal = urls.length ? await loadCalendars(urls, tz) : { events: [], errors: [] };
  const week = eventsBetween(cal.events, s.date, 7);
  const today = week.filter((e) => e.date === s.date);

  const files = await listFiles();
  const recent = files
    .filter((p) => /^(00 Inbox|01 Ideas|02 Projects)\//.test(p) && /\d{4}-\d{2}-\d{2}/.test(p))
    .sort().slice(-15);
  const notes = await readMany(['03 Brain/Now.md', '03 Brain/Goals.md', '03 Brain/About Me.md', ...recent]);
  const snip = Object.fromEntries(Object.entries(notes).map(([k, v]) => [k, (v || '').slice(0, recent.includes(k) ? 700 : 3000)]));

  const fmtEv = (e) => `- ${e.date} ${e.time || 'all day'}${e.end ? '-' + e.end : ''}: ${e.title}${e.location ? ' @ ' + e.location : ''}${e.description ? ' | ' + e.description.replace(/\s+/g, ' ').slice(0, 200) : ''}`;
  const r = await ask({
    system: PERSONA,
    prompt: `Today is ${s.date}. Write her morning brief.

HER CALENDAR, NEXT 7 DAYS:
${week.map(fmtEv).join('\n') || (urls.length ? '(nothing on the calendar)' : '(no calendar connected yet)')}

HER NOTES (top 3, goals, about her, and recent captures like screenshots of invites or flyers):
${contextBlock(snip)}

Write in Markdown, short, using exactly these sections (skip a section only if it would be empty):
### Today
Times and events today, in order. Add the dress code next to any event where the details say one, or where one is obvious (interview, career fair, gala); say "dress code not stated" if it matters and isn't given.
### Not on your calendar
Events in her recent notes (invites, flyers, screenshots, emails she saved) in the next 7 days that are NOT in the calendar list above. Say if an RSVP is needed and by when if known.
### Top 3
From her Now note, adjusted for today.
### On your mind
1-2 lines: what she keeps coming back to in recent notes.
### My push
One sentence where you call her out or push her, as her older self.${urls.length ? '' : '\nEnd with one line: connect your calendar in Settings so I can see your day.'}`,
  });
  const brief = r.text.trim();
  try { await commit(`Morning brief ${s.date}`, [{ path, content: `# Brief ${s.date}\n\n${brief}\n` }]); } catch { /* still show it */ }
  return { brief, cached: false, date: s.date, today, provider: r.provider, calendarErrors: cal.errors };
}
