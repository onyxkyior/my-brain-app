// Wins log: one Markdown file per quarter in "06 Wins/", one line per win.
import { WINS, stamp } from './brain.js';

export const AREAS = ['work', 'school', 'personal'];

export function quarterOf(date) { // "2026-12-08" -> "2026 Q4"
  const [y, m] = date.split('-').map(Number);
  return `${y} Q${Math.ceil(m / 3)}`;
}
export function winsFile(date = stamp().date) { return `${WINS}${quarterOf(date)}.md`; }
export function winsHeader(path) {
  const q = path.split('/').pop().replace(/\.md$/, '');
  return `# Wins ${q}\n\nOne line per win. Numbers, names and compliments make it better.\n\n`;
}
export function winLine(date, area, text) {
  return `- **${date}** · ${area} · ${text.replace(/\s*\n\s*/g, ' ').trim()}`;
}
export function parseWins(content = '') {
  return content.split('\n')
    .map((l) => l.match(/^- \*\*(\d{4}-\d{2}-\d{2})\*\* · (\w+) · (.*)$/))
    .filter(Boolean)
    .map((m) => ({ date: m[1], area: m[2], text: m[3] }));
}

// Which quarter files a period needs. period: "this-quarter" | "last-quarter" | "this-year" | "last-12-months" | "2026 Q3"
export function filesForPeriod(period, today = stamp().date) {
  const [y, m] = today.split('-').map(Number);
  const q = Math.ceil(m / 3);
  const name = (yy, qq) => `${WINS}${yy} Q${qq}.md`;
  if (/^\d{4} Q[1-4]$/.test(period)) return [`${WINS}${period}.md`];
  if (period === 'last-quarter') return [q === 1 ? name(y - 1, 4) : name(y, q - 1)];
  if (period === 'this-year') return Array.from({ length: q }, (_, i) => name(y, i + 1));
  if (period === 'last-12-months') {
    const out = []; let yy = y, qq = q;
    for (let i = 0; i < 5; i++) { out.unshift(name(yy, qq)); qq--; if (!qq) { qq = 4; yy--; } }
    return out;
  }
  return [name(y, q)];
}

export const STYLES = {
  review: 'a performance review self-assessment: 3-5 themes, each with the wins that prove it, impact and numbers first, confident but honest. End with 2-3 goals for next period.',
  resume: 'resume / LinkedIn bullets: 5-8 bullets, each starting with a strong verb, with numbers wherever possible.',
  school: 'a school, scholarship or internship application: short paragraphs showing growth, leadership and results.',
  brag: 'a friendly one-page "brag doc" she can send to her manager or mentor before a 1:1.',
};
