// Shared rules about the vault: folders, safe paths, and what context the AI gets.
export const INBOX = '00 Inbox/';
export const ARCHIVE_INBOX = '05 Archive/Processed inbox/';
export const CORE_NOTES = [
  'CLAUDE.md',
  '03 Brain/About Me.md',
  '03 Brain/How My Brain Works.md',
  '03 Brain/Goals.md',
  '03 Brain/Now.md',
];
const WRITABLE = ['00 Inbox/', '01 Ideas/', '02 Projects/', '03 Brain/', '05 Archive/', '06 Wins/'];
export const WINS = '06 Wins/';

export function isSafePath(p) {
  return (
    typeof p === 'string' &&
    p.endsWith('.md') &&
    !p.includes('..') &&
    !p.startsWith('/') &&
    !/[<>:"|?*\\]/.test(p) &&
    WRITABLE.some((w) => p.startsWith(w))
  );
}

export function inboxFiles(all) {
  return all.filter((p) => p.startsWith(INBOX) && !/READ ME\.md$/i.test(p) && p.split('/').length === 2);
}

export function stamp(d = new Date(), tz = process.env.TIMEZONE || 'America/New_York') {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    }).formatToParts(d).map((x) => [x.type, x.value])
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, time: `${parts.hour}${parts.minute}${parts.second}`, pretty: `${date} ${parts.hour}:${parts.minute}` };
}

export function titleFromText(text) {
  const first = text.trim().split('\n')[0].replace(/[#*_>`\[\]]/g, '').trim();
  const words = first.split(/\s+/).slice(0, 7).join(' ');
  return words.replace(/[<>:"/\\|?*]/g, '').slice(0, 60) || 'Dump';
}

export function contextBlock(notes) {
  return Object.entries(notes)
    .filter(([, v]) => v)
    .map(([k, v]) => `===== FILE: ${k} =====\n${v}`)
    .join('\n\n');
}
