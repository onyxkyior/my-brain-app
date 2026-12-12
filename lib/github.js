// Tiny GitHub client: your notes live as Markdown files in a private repo.
const API = 'https://api.github.com';

function cfg() {
  const repo = process.env.VAULT_REPO; // "owner/name"
  const token = process.env.GITHUB_TOKEN;
  const branch = process.env.VAULT_BRANCH || 'main';
  if (!repo || !token) throw new Error('VAULT_REPO and GITHUB_TOKEN must be set');
  return { repo, token, branch };
}

async function gh(path, opts = {}) {
  const { token } = cfg();
  const r = await fetch(API + path, {
    ...opts,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'my-brain-app',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!r.ok) {
    const text = await r.text();
    const err = new Error(`GitHub ${r.status}: ${text.slice(0, 200)}`);
    err.status = r.status;
    throw err;
  }
  return r.status === 204 ? null : r.json();
}

const enc = (p) => p.split('/').map(encodeURIComponent).join('/');

export async function listTree() {
  const { repo, branch } = cfg();
  const t = await gh(`/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  return t.tree.filter((e) => e.type === 'blob').map((e) => ({ path: e.path, sha: e.sha }));
}

export async function listFiles() {
  const { repo, branch } = cfg();
  const t = await gh(`/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  return t.tree
    .filter((e) => e.type === 'blob' && e.path.endsWith('.md') && !e.path.startsWith('.'))
    .map((e) => e.path);
}

export async function readRaw(path) {
  const { repo, branch } = cfg();
  const f = await gh(`/repos/${repo}/contents/${enc(path)}?ref=${encodeURIComponent(branch)}`);
  return f.content.replace(/\n/g, '');
}

export async function readFile(path) {
  const { repo, branch } = cfg();
  try {
    const f = await gh(`/repos/${repo}/contents/${enc(path)}?ref=${encodeURIComponent(branch)}`);
    return Buffer.from(f.content, 'base64').toString('utf8');
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

export async function readMany(paths) {
  const out = {};
  await Promise.all(paths.map(async (p) => { out[p] = await readFile(p); }));
  return out;
}

// Write many files (and delete some) as ONE commit.
// changes: [{path, content}] for text, or [{path, base64}] for images ; deletes: [path]
export async function commit(message, changes = [], deletes = []) {
  const { repo, branch } = cfg();
  for (const c of changes) {
    if (c.base64 != null) {
      const b = await gh(`/repos/${repo}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: c.base64, encoding: 'base64' }) });
      c.sha = b.sha;
    }
  }
  const ref = await gh(`/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  const parent = ref.object.sha;
  const parentCommit = await gh(`/repos/${repo}/git/commits/${parent}`);
  const tree = [
    ...changes.map((c) => (c.sha ? { path: c.path, mode: '100644', type: 'blob', sha: c.sha } : { path: c.path, mode: '100644', type: 'blob', content: c.content })),
    ...deletes.map((p) => ({ path: p, mode: '100644', type: 'blob', sha: null })),
  ];
  const newTree = await gh(`/repos/${repo}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({ base_tree: parentCommit.tree.sha, tree }),
  });
  const c = await gh(`/repos/${repo}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message, tree: newTree.sha, parents: [parent] }),
  });
  await gh(`/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
    method: 'PATCH',
    body: JSON.stringify({ sha: c.sha }),
  });
  return c.sha;
}
