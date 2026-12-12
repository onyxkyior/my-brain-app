// Save a link, screenshot or screen recording to the Inbox.
// The AI looks at the pictures (and the TikTok/YouTube thumbnail) and writes what it shows.
// Body: { text?, note?, images?: [dataURL or base64 jpeg], kind?: 'image'|'video'|'link' }
// Works with no AI: it still saves the link info and the pictures.
import { requireAuth } from '../lib/auth.js';
import { body, fail } from '../lib/http.js';
import { commit } from '../lib/github.js';
import { ask } from '../lib/router.js';
import { INBOX, stamp, titleFromText } from '../lib/brain.js';
import { URL_RE, linkInfo, linkMarkdown, thumbnailAsImage } from '../lib/links.js';

export const config = { maxDuration: 120 };
const MAX_IMAGES = 8;

function toImage(x) {
  if (typeof x !== 'string') return null;
  const m = x.match(/^data:(image\/[a-z+]+);base64,(.*)$/s);
  const data = (m ? m[2] : x).replace(/\s/g, '');
  if (!data || data.length > 6_000_000) return null;
  return { mime: m ? m[1] : 'image/jpeg', data };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!requireAuth(req, res)) return;
  try {
    const b = await body(req);
    const text = String(b.text || b.url || '').trim();
    const note = String(b.note || '').trim();
    const kind = b.kind || (b.images?.length ? 'image' : 'link');
    const images = (Array.isArray(b.images) ? b.images : b.image ? [b.image] : []).map(toImage).filter(Boolean).slice(0, MAX_IMAGES);
    const urls = [...new Set(text.match(URL_RE) || [])].slice(0, 3);
    if (!text && !note && !images.length) return res.status(400).json({ error: 'Nothing to save' });

    const links = await Promise.all(urls.map(linkInfo));
    // If there are no pictures, use the video's thumbnail so the AI has something to look at.
    const seen = images.length ? images : (await Promise.all(links.map(thumbnailAsImage))).filter(Boolean);

    let description = '', provider = '';
    if (seen.length || links.some((l) => l.title || l.description)) {
      try {
        const r = await ask({
          system: 'You help Jessica save ideas she found online, often TikToks. Be short and concrete.',
          prompt: `She saved this${kind === 'video' ? ' (pictures are frames from a screen recording, in order)' : ''}.
${links.map(linkMarkdown).join('\n\n')}
${note ? 'Her note: ' + note : ''}
${text && !urls.length ? 'Text she shared: ' + text : ''}

Write in Markdown:
### What it shows
2-4 bullets describing what's in it (read any on-screen text).
### The idea worth keeping
1-2 sentences: the useful idea, tip, or inspiration.
### Why she might have saved it
One guess, tied to what she's building if you can tell.`,
          images: seen,
        });
        description = r.text.trim(); provider = r.provider;
      } catch (e) {
        description = e.code === 'NO_AI' ? '' : `_AI couldn't look at this right now (${e.message.slice(0, 80)}). It will still get sorted._`;
      }
    }

    const s = stamp();
    const label = links[0]?.title || note || text || (kind === 'video' ? 'Screen recording' : 'Screenshot');
    const base = `${s.date} ${s.time} ${titleFromText(label)}`;
    const changes = [];
    const embeds = [];
    // Keep up to 3 pictures (first, middle, last) so the vault doesn't get huge.
    const keep = images.length <= 3 ? images : [images[0], images[Math.floor(images.length / 2)], images[images.length - 1]];
    keep.forEach((img, n) => {
      const ext = img.mime.includes('png') ? 'png' : 'jpg';
      const path = `05 Archive/Attachments/${base}${keep.length > 1 ? ' ' + (n + 1) : ''}.${ext}`;
      changes.push({ path, base64: img.data });
      embeds.push(`![[${path.split('/').pop()}]]`);
    });
    const md = [
      `# ${titleFromText(label)}`,
      note && `**My note:** ${note}`,
      ...links.map(linkMarkdown),
      text && !urls.length && text,
      embeds.join('\n'),
      description && `${description}\n\n_described by ${provider || 'AI'}_`,
      `_captured ${s.pretty}_`,
    ].filter(Boolean).join('\n\n') + '\n';
    const path = `${INBOX}${base}.md`;
    changes.push({ path, content: md });
    await commit(`Clip: ${titleFromText(label)}`, changes);
    res.status(200).json({ saved: path, provider, description, links });
  } catch (e) { fail(res, e); }
}
