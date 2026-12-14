import { STYLE_RULES, clean } from './style.js';

// The model router: tries each AI you have a key for, in your chosen order.
// If one is out of quota or down, it quietly moves to the next.

const DEFAULT_ORDER = 'gemini,claude,openai';

export const providers = {
  gemini: {
    label: 'Gemini',
    key: () => process.env.GEMINI_API_KEY,
    model: () => process.env.GEMINI_MODEL || 'gemini-flash-latest',
    async call({ system, prompt, json, images = [] }) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model()}:generateContent`;
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.key() },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [...images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.data } })), { text: prompt }] }],
          generationConfig: json ? { responseMimeType: 'application/json' } : {},
        }),
      });
      if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const d = await r.json();
      return (d.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    },
  },
  claude: {
    label: 'Claude',
    key: () => process.env.ANTHROPIC_API_KEY,
    model: () => process.env.CLAUDE_MODEL || 'claude-haiku-5-5',
    async call({ system, prompt, images = [] }) {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.key(),
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: this.model(),
          max_tokens: 8000,
          system,
          messages: [{ role: 'user', content: images.length
            ? [...images.map((i) => (i.mime === 'application/pdf'
              ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: i.data } }
              : { type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } })), { type: 'text', text: prompt }]
            : prompt }],
        }),
      });
      if (!r.ok) throw new Error(`Claude ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const d = await r.json();
      return (d.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    },
  },
  openai: {
    label: 'ChatGPT',
    key: () => process.env.OPENAI_API_KEY,
    model: () => process.env.OPENAI_MODEL || 'gpt-5-mini',
    async call({ system, prompt, json, images = [] }) {
      if (images.some((i) => !i.mime.startsWith('image/'))) throw new Error('ChatGPT here only reads pictures, not PDFs');
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key()}` },
        body: JSON.stringify({
          model: this.model(),
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: images.length
              ? [...images.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data}` } })), { type: 'text', text: prompt }]
              : prompt },
          ],
          ...(json ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (!r.ok) throw new Error(`ChatGPT ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const d = await r.json();
      return d.choices?.[0]?.message?.content || '';
    },
  },
};

export function order() {
  return (process.env.AI_ORDER || DEFAULT_ORDER)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((n) => providers[n]);
}

export function status() {
  return order().map((n) => ({ id: n, label: providers[n].label, connected: !!providers[n].key(), model: providers[n].model() }));
}

export async function ask({ system, prompt, json = false, prefer, images }) {
  system = `${system}\n\n${STYLE_RULES}`;
  const names = order();
  if (prefer && providers[prefer]) names.sort((a, b) => (a === prefer ? -1 : b === prefer ? 1 : 0));
  const tried = [];
  for (const n of names) {
    const p = providers[n];
    if (!p.key()) continue;
    try {
      const text = await p.call({ system, prompt, json, images });
      if (!text.trim()) throw new Error('empty answer');
      return { text: clean(text), provider: p.label, tried };
    } catch (e) {
      tried.push(`${p.label}: ${e.message}`);
    }
  }
  const err = new Error(tried.length ? 'Every AI failed: ' + tried.join(' | ') : 'NO_AI');
  err.code = tried.length ? 'ALL_FAILED' : 'NO_AI';
  throw err;
}

export function parseJson(text) {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  return JSON.parse(t.slice(start, end + 1));
}
