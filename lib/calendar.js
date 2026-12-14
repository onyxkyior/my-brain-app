// Reads calendars from private iCal links (Google "Secret address in iCal format", iCloud public link).
// Handles one-off, all-day, and repeating events (daily and weekly, like class schedules).

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function unfold(text) { return text.replace(/\r?\n[ \t]/g, ''); }
function unescape(s = '') { return s.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\;/g, ';').replace(/\\\\/g, '\\'); }

// Local wall-clock parts of an instant in a time zone.
function partsIn(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}` };
}

// Parse an ICS date value into { date: 'YYYY-MM-DD', time: 'HH:MM' | null } in the user's zone.
function parseWhen(prop, value, tz) {
  if (/VALUE=DATE(?!-)/.test(prop) || /^\d{8}$/.test(value)) return { date: `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`, time: null };
  const m = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  if (m[7] === 'Z') return partsIn(new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])), tz);
  // TZID=... or floating: treat as wall-clock time (good enough when the calendar and user share a zone).
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
}

export function parseICS(text, tz = 'America/Chicago') {
  const events = [];
  for (const block of unfold(text).split('BEGIN:VEVENT').slice(1)) {
    const body = block.split('END:VEVENT')[0];
    const ev = { exdates: [] };
    for (const line of body.split(/\r?\n/)) {
      const i = line.indexOf(':'); if (i < 0) continue;
      const prop = line.slice(0, i), val = line.slice(i + 1), name = prop.split(';')[0];
      if (name === 'SUMMARY') ev.title = unescape(val);
      else if (name === 'LOCATION') ev.location = unescape(val);
      else if (name === 'DESCRIPTION') ev.description = unescape(val).slice(0, 600);
      else if (name === 'DTSTART') ev.start = parseWhen(prop, val, tz);
      else if (name === 'DTEND') ev.end = parseWhen(prop, val, tz);
      else if (name === 'RRULE') ev.rrule = Object.fromEntries(val.split(';').map((kv) => kv.split('=')));
      else if (name === 'EXDATE') val.split(',').forEach((d) => { const w = parseWhen(prop, d, tz); if (w) ev.exdates.push(w.date); });
      else if (name === 'STATUS') ev.status = val;
    }
    if (ev.start && ev.status !== 'CANCELLED') events.push(ev);
  }
  return events;
}

const dayNum = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / 864e5);

function occursOn(ev, iso) {
  if (ev.exdates.includes(iso)) return false;
  const d0 = dayNum(ev.start.date), d = dayNum(iso);
  if (d === d0) return true;
  if (!ev.rrule || d < d0) return false;
  const r = ev.rrule, every = Number(r.INTERVAL || 1);
  if (r.UNTIL) { const u = r.UNTIL.slice(0, 8); if (iso > `${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}`) return false; }
  if (r.FREQ === 'DAILY') return (d - d0) % every === 0 && (!r.COUNT || (d - d0) / every < Number(r.COUNT));
  if (r.FREQ === 'WEEKLY') {
    const wd = DAYS[new Date(iso + 'T00:00:00Z').getUTCDay()];
    const by = r.BYDAY ? r.BYDAY.split(',') : [DAYS[new Date(ev.start.date + 'T00:00:00Z').getUTCDay()]];
    const weeks = Math.floor((d - d0 + new Date(ev.start.date + 'T00:00:00Z').getUTCDay()) / 7);
    return by.includes(wd) && weeks % every === 0 && (!r.COUNT || true);
  }
  if (r.FREQ === 'MONTHLY' && !r.BYDAY) return iso.slice(8) === ev.start.date.slice(8);
  if (r.FREQ === 'YEARLY') return iso.slice(5) === ev.start.date.slice(5);
  return false;
}

export function eventsBetween(events, fromIso, days) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const iso = new Date(Date.parse(fromIso + 'T00:00:00Z') + i * 864e5).toISOString().slice(0, 10);
    for (const ev of events) if (occursOn(ev, iso)) out.push({ date: iso, time: ev.start.time, end: ev.end?.time || null, title: ev.title || '(no title)', location: ev.location || '', description: ev.description || '' });
  }
  return out.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
}

export async function loadCalendars(urls, tz) {
  const all = [];
  const errors = [];
  await Promise.all(urls.map(async (u) => {
    try {
      const r = await fetch(u.replace(/^webcal:/, 'https:'), { redirect: 'follow' });
      if (!r.ok) throw new Error(String(r.status));
      all.push(...parseICS(await r.text(), tz));
    } catch (e) { errors.push(`A calendar link didn't load (${e.message})`); }
  }));
  return { events: all, errors };
}
