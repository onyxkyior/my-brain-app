// Turns text into "meaning vectors" so search can find notes by idea, not exact words.
// Free: Gemini embeddings. Backup: OpenAI. None: the app falls back to word search.
const DIM = 256;

function normalize(v) {
  const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
  return v.map((x) => Math.round((x / n) * 10000) / 10000);
}

export function cosine(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

async function gemini(texts, kind) {
  const model = process.env.EMBED_MODEL || 'gemini-embedding-001';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      requests: texts.map((t) => ({
        model: `models/${model}`,
        content: { parts: [{ text: t }] },
        taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
        outputDimensionality: DIM,
      })),
    }),
  });
  if (!r.ok) throw new Error(`Gemini embed ${r.status}: ${(await r.text()).slice(0, 150)}`);
  const d = await r.json();
  return { model: 'gemini:' + model, vectors: d.embeddings.map((e) => normalize(e.values)) };
}

async function openai(texts) {
  const model = process.env.OPENAI_EMBED_MODEL || 'text-embedding-3-small';
  const r = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model, input: texts, dimensions: DIM }),
  });
  if (!r.ok) throw new Error(`OpenAI embed ${r.status}: ${(await r.text()).slice(0, 150)}`);
  const d = await r.json();
  return { model: 'openai:' + model, vectors: d.data.map((e) => normalize(e.embedding)) };
}

// Use the same embedder the index was built with, or the first that's available.
export async function embed(texts, kind = 'doc', prefer) {
  const options = [];
  if (process.env.GEMINI_API_KEY) options.push(['gemini', (chunk) => gemini(chunk, kind)]);
  if (process.env.OPENAI_API_KEY) options.push(['openai', (chunk) => openai(chunk)]);
  if (prefer) options.sort((a, b) => (prefer.startsWith(a[0]) ? -1 : prefer.startsWith(b[0]) ? 1 : 0));
  const errors = [];
  for (const [, fn] of options) {
    try {
      const vectors = []; let model = null;
      for (let i = 0; i < texts.length; i += 90) {
        const r = await fn(texts.slice(i, i + 90));
        vectors.push(...r.vectors); model = r.model;
      }
      return { model, vectors };
    } catch (e) { errors.push(e.message); }
  }
  return { model: null, vectors: null, errors };
}
