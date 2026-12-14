// Study skills: quiz, flashcards, essay outline coaching, explain, and grading like her professor.
import { ask, parseJson } from './router.js';
import { readFile, listFiles, commit } from './github.js';
import { PERSONA } from './style.js';
import { contextBlock, stamp } from './brain.js';

const SCHOOL = '02 Projects/School/';
const clipText = (t, n = 60000) => (t || '').slice(0, n);

export async function professorNotes(text) {
  const files = (await listFiles().catch(() => [])).filter((p) => p.startsWith(SCHOOL + 'Professors/'));
  const hit = files.find((p) => {
    const name = p.split('/').pop().replace(/\.md$/, '');
    const last = name.split(/\s+/).pop();
    return new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '')}\\b`, 'i').test(text);
  });
  return hit ? { path: hit, content: await readFile(hit) } : null;
}

function material(files, text) {
  const t = files.filter((f) => f.text).map((f) => `===== ${f.name} =====\n${clipText(f.text)}`).join('\n\n');
  return (t ? `MATERIAL:\n${t}\n\n` : '') + `HER REQUEST:\n${text}`;
}

async function save(title, kind, md) {
  const s = stamp();
  const path = `${SCHOOL}Study/${s.date} ${kind} ${title.replace(/[<>:"/\\|?*]/g, '').slice(0, 60)}.md`;
  try { await commit(`Study: ${kind} ${title}`, [{ path, content: md }]); return path; } catch { return null; }
}

export async function study({ mode, text, files = [], about = {} }) {
  const media = files.filter((f) => f.mime && f.data);
  const base = { system: PERSONA, images: media };
  const who = contextBlock(about);

  if (mode === 'quiz') {
    const r = await ask({ ...base, json: true, prompt: `${who}\n\n${material(files, text)}\n\nMake a practice quiz from the material (or the topic she named). 8-12 multiple choice questions that test understanding, not trivia, mixed difficulty. Return JSON {"title","questions":[{"q","choices":["a","b","c","d"],"answer":0,"why":"one sentence"}]}.` });
    const quiz = parseJson(r.text);
    const md = `# Quiz: ${quiz.title}\n\n${quiz.questions.map((q, i) => `${i + 1}. ${q.q}\n${q.choices.map((c, j) => `   - ${j === q.answer ? '**' + c + '**' : c}`).join('\n')}\n   - Why: ${q.why}`).join('\n\n')}\n`;
    return { kind: 'quiz', quiz, provider: r.provider, saved: await save(quiz.title, 'Quiz', md) };
  }
  if (mode === 'flashcards') {
    const r = await ask({ ...base, json: true, prompt: `${who}\n\n${material(files, text)}\n\nMake 15-25 flashcards covering the key terms, formulas and ideas. Front: a short prompt. Back: a short answer in plain words. Return JSON {"title","cards":[{"front","back"}]}.` });
    const deck = parseJson(r.text);
    const md = `# Flashcards: ${deck.title}\n\n${deck.cards.map((c) => `- ${c.front} :: ${c.back}`).join('\n')}\n`;
    return { kind: 'flashcards', deck, provider: r.provider, saved: await save(deck.title, 'Flashcards', md) };
  }
  if (mode === 'grade') {
    const prof = await professorNotes(text);
    const r = await ask({ ...base, prompt: `${who}\n\n${prof ? `WHAT SHE KNOWS ABOUT THIS PROFESSOR (past comments, preferences):\n${prof.content}\n\n` : ''}${material(files, text)}\n\nAct as ${prof ? 'this professor' : 'her professor'} grading her work. If a rubric is included, score each rubric line with points and one sentence why. Then:
### Likely grade
### What this professor would write in the margins
(3-5 comments in the professor's voice${prof ? ', based on their past comments' : ''})
### Top 3 fixes before you submit
Point to exact spots. Do NOT rewrite her paragraphs. Coach only.
${prof ? '' : 'At the end, one line: tell her she can save a professor\'s past comments by saying "remember Prof. Name said ..." so future grading sounds like them.'}` });
    return { kind: 'text', reply: r.text, provider: r.provider, used: prof ? [prof.path] : [] };
  }
  if (mode === 'outline') {
    const r = await ask({ ...base, prompt: `${who}\n\n${material(files, text)}\n\nCoach her toward an essay outline. Do not write the essay or any full paragraphs. Give:
### Questions to pick your thesis (3)
### Possible structure (sections with one-line purpose each)
### Evidence to find (from the readings/material, with where to look)
### First 25-minute step` });
    return { kind: 'text', reply: r.text, provider: r.provider };
  }
  const r = await ask({ ...base, prompt: `${who}\n\n${material(files, text)}\n\nTeach this to her like a great tutor who knows her: plain words, one real-world example tied to her interests or work, then 2 quick check questions (answers hidden at the very end under "Answers").` });
  return { kind: 'text', reply: r.text, provider: r.provider };
}

export async function rememberProfessor(name, comment) {
  const clean = name.replace(/^(prof\.?|professor|dr\.?)\s+/i, '').trim();
  const path = `${SCHOOL}Professors/${clean}.md`;
  const old = (await readFile(path)) || `# ${clean}\n\nPast comments, grading habits and what they care about.\n`;
  await commit(`Professor note: ${clean}`, [{ path, content: `${old.trimEnd()}\n- **${stamp().date}:** ${comment.trim()}\n` }]);
  return path;
}
