// A small index of every note: title, links, tags, a text snippet, and a meaning vector.
// Saved in the vault as .brain/index.json and only re-reads notes that changed (by Git sha).
import { listTree, readFile, readMany, commit } from './github.js';
import { embed } from './embed.js';

export const INDEX_PATH = '.brain/index.json';
const SKIP = /^(Templates|Prompts|\.)|\/READ ME\.md$|^05 Archive\/Processed inbox\/|^(CLAUDE|AGENTS|GEMINI)\.md$|^03 Brain\/Briefs\/|^02 Projects\/Dashboards\/.*\.(csv|json)$/;
const MAX_NEW_PER_RUN = 150;

export const titleOf = (p) => p.split('/').pop().replace(/\.md$/, '');

export function parseNote(path, content) {
  const body = content.replace(/^---\n[\s\S]*?\n---\n/, '');
  const links = [...new Set([...body.matchAll(/(?<!!)\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g)].map((m) => m[1].trim()))];
  const tags = [...new Set([...content.matchAll(/(?:^|\s)#([a-zA-Z][\w/-]*)/g)].map((m) => m[1].toLowerCase()))];
  const tagsFm = (content.match(/^---\n[\s\S]*?tags:\s*\[([^\]]*)\]/) || [])[1];
  if (tagsFm) tagsFm.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean).forEach((t) => tags.includes(t) || tags.push(t));
  const text = body.replace(/!\[\[[^\]]*\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 1500);
  return { path, title: titleOf(path), folder: path.includes('/') ? path.split('/')[0] : 'Home', links, tags, text };
}

export async function loadIndex() {
  const raw = await readFile(INDEX_PATH);
  try { return raw ? JSON.parse(raw) : { model: null, notes: {} }; } catch { return { model: null, notes: {} }; }
}

export async function buildIndex() {
  const [tree, old] = await Promise.all([listTree(), loadIndex()]);
  const want = tree.filter((e) => e.path.endsWith('.md') && !SKIP.test(e.path));
  const notes = {};
  const changed = [];
  for (const e of want) {
    const prev = old.notes[e.path];
    if (prev && prev.sha === e.sha) notes[e.path] = prev;
    else if (changed.length < MAX_NEW_PER_RUN) changed.push(e);
  }
  const contents = await readMany(changed.map((e) => e.path));
  for (const e of changed) notes[e.path] = { sha: e.sha, ...parseNote(e.path, contents[e.path] || ''), vec: null };

  // Meaning vectors: if the embedder changed, redo everything; else only missing ones.
  let model = old.model;
  const missing = Object.values(notes).filter((n) => !n.vec);
  if (missing.length && (process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY)) {
    const r = await embed(missing.map((n) => `${n.title}\n${n.text}`), 'doc', old.model || undefined);
    if (r.vectors) {
      if (old.model && r.model !== old.model) {
        Object.values(notes).forEach((n) => (n.vec = null));
        const all = Object.values(notes);
        const again = await embed(all.map((n) => `${n.title}\n${n.text}`), 'doc', r.model);
        if (again.vectors) all.forEach((n, i) => (n.vec = again.vectors[i]));
      } else missing.forEach((n, i) => (n.vec = r.vectors[i]));
      model = r.model;
    }
  }

  const index = { model, built: new Date().toISOString(), notes };
  const dirty = changed.length || Object.keys(old.notes).length !== Object.keys(notes).length || missing.some((n) => n.vec) || model !== old.model;
  if (dirty) {
    try { await commit('Update brain index', [{ path: INDEX_PATH, content: JSON.stringify(index) }]); } catch { /* another save happened at the same moment; next run catches up */ }
  }
  return index;
}

// Resolve [[Link]] text to a note path.
export function resolver(index) {
  const byTitle = new Map(Object.values(index.notes).map((n) => [n.title.toLowerCase(), n.path]));
  return (link) => byTitle.get(link.toLowerCase()) || byTitle.get(link.split('/').pop().toLowerCase()) || null;
}
