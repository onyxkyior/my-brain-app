// GET  /api/wins?period=this-quarter      -> list wins
// POST { text, area }                     -> log a win
// POST { action:'summary', period, style, save?, copyOnly? } -> AI summary for reviews etc.
import { requireAuth } from '../lib/auth.js';
import { body, fail } from '../lib/http.js';
import { readMany, readFile, commit } from '../lib/github.js';
import { ask } from '../lib/router.js';
import { stamp, contextBlock, WINS } from '../lib/brain.js';
import { AREAS, STYLES, winsFile, winsHeader, winLine, parseWins, filesForPeriod } from '../lib/wins.js';

export const config = { maxDuration: 120 };

async function collect(period) {
  const paths = filesForPeriod(period || 'this-quarter');
  const files = await readMany(paths);
  return paths.flatMap((p) => parseWins(files[p] || ''));
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  try {
    if (req.method === 'GET') {
      const wins = await collect(req.query?.period);
      return res.status(200).json({ wins: wins.reverse() });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST' });
    const b = await body(req);

    if (b.action === 'summary') {
      const period = b.period || 'this-quarter';
      const style = STYLES[b.style] ? b.style : 'review';
      const wins = await collect(period);
      if (!wins.length) return res.status(200).json({ summary: 'No wins logged for that time yet. Add a few and try again.', count: 0 });
      const about = await readMany(['03 Brain/About Me.md', '03 Brain/Goals.md']);
      const prompt = `ABOUT JESSICA:\n${contextBlock(about)}\n\nHER WINS (${period.replace(/-/g, ' ')}):\n${wins.map((w) => `- ${w.date} [${w.area}] ${w.text}`).join('\n')}\n\nWrite ${STYLES[style]}\nUse only these wins. Don't invent numbers. Where a number would help but is missing, put [add number] so she can fill it in. Markdown.`;
      if (b.copyOnly) return res.status(200).json({ prompt, count: wins.length });
      const r = await ask({ system: 'You write in Jessica\'s voice, first person, clear and confident, no fluff.', prompt });
      let saved = null;
      if (b.save) {
        const s = stamp();
        saved = `${WINS}Summaries/${s.date} ${style} ${period}.md`;
        await commit(`Wins summary (${style}, ${period})`, [{ path: saved, content: `# ${style} summary · ${period.replace(/-/g, ' ')}\n\n${r.text.trim()}\n\n_from ${wins.length} wins, written by ${r.provider} on ${s.date}_\n` }]);
      }
      return res.status(200).json({ summary: r.text, provider: r.provider, count: wins.length, saved });
    }

    const text = String(b.text || '').trim();
    if (!text) return res.status(400).json({ error: 'What did you win at?' });
    const area = AREAS.includes(b.area) ? b.area : 'work';
    const s = stamp();
    const path = winsFile(s.date);
    const old = (await readFile(path)) || winsHeader(path);
    await commit(`Win: ${text.slice(0, 50)}`, [{ path, content: `${old.trimEnd()}\n${winLine(s.date, area, text)}\n` }]);
    res.status(200).json({ saved: path });
  } catch (e) { fail(res, e); }
}
