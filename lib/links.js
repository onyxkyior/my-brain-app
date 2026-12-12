// Pull what we can from a link without "watching" it.
// TikTok: the public oEmbed endpoint gives the caption, creator and thumbnail.
// Other sites: the page title and description tags.

export const URL_RE = /https?:\/\/[^\s<>"')]+/g;

async function get(url, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: ctl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' },
    });
  } finally { clearTimeout(t); }
}

const decode = (s = '') => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
function meta(html, name) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${name}["']`, 'i');
  return decode((html.match(re) || html.match(re2) || [])[1] || '');
}

export function site(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\.|^m\.|^vm\./, '');
    if (h.includes('tiktok')) return 'TikTok';
    if (h.includes('instagram')) return 'Instagram';
    if (h.includes('youtu')) return 'YouTube';
    if (h.includes('x.com') || h.includes('twitter')) return 'X';
    return h;
  } catch { return 'link'; }
}

export async function linkInfo(url) {
  const info = { url, site: site(url) };
  try {
    if (info.site === 'TikTok' || info.site === 'YouTube') {
      let full = url;
      if (info.site === 'TikTok' && /\/t\/|vm\.tiktok|vt\.tiktok/.test(url)) {
        const r = await get(url); full = r.url || url; // short link -> full video link
      }
      const endpoint = info.site === 'TikTok'
        ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(full)}`
        : `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(full)}`;
      const r = await get(endpoint);
      if (r.ok) {
        const d = await r.json();
        Object.assign(info, { url: full, title: d.title || '', author: d.author_name || '', thumbnail: d.thumbnail_url || '' });
        return info;
      }
    }
    const r = await get(url);
    const html = (await r.text()).slice(0, 300000);
    info.title = meta(html, 'og:title') || decode((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '');
    info.description = meta(html, 'og:description') || meta(html, 'description');
    info.thumbnail = meta(html, 'og:image');
  } catch (e) {
    info.error = 'Could not read this link automatically';
  }
  return info;
}

export function linkMarkdown(i) {
  const lines = [`**${i.site}:** ${i.url}`];
  if (i.author) lines.push(`**By:** ${i.author}`);
  if (i.title) lines.push(`**Caption / title:** ${i.title}`);
  if (i.description && i.description !== i.title) lines.push(`**Description:** ${i.description}`);
  if (i.error) lines.push(`_${i.error}. Add a screenshot or a note about why you saved it._`);
  return lines.join('\n');
}

export async function thumbnailAsImage(i) {
  if (!i.thumbnail) return null;
  try {
    const r = await get(i.thumbnail, 6000);
    if (!r.ok) return null;
    const type = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
    if (!type.startsWith('image/')) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 3_000_000) return null;
    return { mime: type, data: buf.toString('base64') };
  } catch { return null; }
}
