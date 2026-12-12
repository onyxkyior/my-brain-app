// "Process my inbox": the AI reads your rules + inbox and returns file changes as JSON.
import { listFiles, readMany, commit } from './github.js';
import { ask, parseJson } from './router.js';
import { winsFile, winsHeader } from './wins.js';
import { CORE_NOTES, ARCHIVE_INBOX, inboxFiles, isSafePath, contextBlock, stamp } from './brain.js';

export const SYSTEM = `You are the organizer of Jessica's second brain, a folder of Markdown notes.
Follow the rules in CLAUDE.md exactly (they apply to any AI). Be warm, short, and concrete.`;

const FORMAT = `Reply with ONLY a JSON object, no other text, shaped like this:
{
  "files": [
    {"path": "01 Ideas/Short clear title.md", "action": "create", "content": "full markdown"},
    {"path": "01 Ideas/Existing note.md", "action": "append", "content": "markdown to add at the end (under ## Updates with today's date)"},
    {"path": "03 Brain/Now.md", "action": "replace", "content": "full new markdown"}
  ],
  "report": "short markdown report: what you filed, connections, top 3 for today, up to 3 questions"
}
Rules: paths must start with "01 Ideas/", "02 Projects/", "03 Brain/" or "06 Wins/" and end with ".md".
If a dump is a WIN (something she did well, a result, a compliment, a finished project), "append" a line to the wins file named in the rules, formatted "- **YYYY-MM-DD** · work|school|personal · the win (with numbers if any)".
Use "append" for notes that already exist (see the file list). Never delete anything.
Keep each original dump's text in the note under "## Original dump".
Do not move inbox files yourself; the app archives them after you finish.`;

export async function gather() {
  const all = await listFiles();
  const inbox = inboxFiles(all);
  const notes = await readMany([...CORE_NOTES, 'Templates/Idea.md', ...inbox]);
  const others = all.filter((p) => /^(01 Ideas|02 Projects|03 Brain|06 Wins)\//.test(p));
  return { all, inbox, notes, others };
}

export function buildPrompt({ inbox, notes, others }) {
  const today = stamp().date;
  const core = Object.fromEntries(Object.entries(notes).filter(([k]) => !inbox.includes(k)));
  const dumps = Object.fromEntries(inbox.map((k) => [k, notes[k]]));
  return `Today is ${today}. This quarter's wins file is "${winsFile()}".

YOUR RULES AND WHAT YOU KNOW ABOUT JESSICA:
${contextBlock(core)}

NOTES THAT ALREADY EXIST (titles only):
${others.map((p) => '- ' + p).join('\n') || '(none yet)'}

INBOX DUMPS TO PROCESS:
${contextBlock(dumps)}`;
}

export async function runProcess() {
  const g = await gather();
  if (!g.inbox.length) return { empty: true, report: 'Your inbox is empty.' };
  const prompt = buildPrompt(g) + '\n\n' + FORMAT;
  const { text, provider } = await ask({ system: SYSTEM, prompt, json: true });
  const plan = parseJson(text);
  const existing = new Set(g.all);
  const toRead = (plan.files || []).filter((f) => f.action === 'append' && existing.has(f.path)).map((f) => f.path);
  const current = await readMany(toRead);
  const changes = [];
  const skipped = [];
  for (const f of plan.files || []) {
    if (!isSafePath(f.path) || f.path.startsWith('00 Inbox/') || typeof f.content !== 'string') { skipped.push(f.path); continue; }
    if (f.action === 'append' && !existing.has(f.path) && f.path.startsWith('06 Wins/')) {
      changes.push({ path: f.path, content: winsHeader(f.path) + f.content.trim() + '\n' });
    } else if (f.action === 'append' && existing.has(f.path)) {
      changes.push({ path: f.path, content: `${current[f.path].trimEnd()}\n\n${f.content.trim()}\n` });
    } else if (f.action === 'create' && existing.has(f.path)) {
      // Never overwrite a note silently: add to it instead.
      const old = (await readMany([f.path]))[f.path];
      changes.push({ path: f.path, content: `${old.trimEnd()}\n\n## Updates\n${f.content.trim()}\n` });
    } else {
      changes.push({ path: f.path, content: f.content.trimEnd() + '\n' });
    }
  }
  // Archive the processed inbox notes (copy, then delete the inbox copy) in the same commit.
  for (const p of g.inbox) changes.push({ path: ARCHIVE_INBOX + p.split('/').pop(), content: g.notes[p] || '' });
  await commit(`Process inbox (${g.inbox.length} notes) with ${provider}`, changes, g.inbox);
  return { provider, report: plan.report || 'Done.', written: changes.map((c) => c.path), skipped };
}
