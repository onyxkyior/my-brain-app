// Minimal ZIP reader (no libraries) for pulling text out of PowerPoint (.pptx) and Word (.docx)
// files right on the phone, so big decks never have to be uploaded. Works in browsers and Node 18+.

async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

export async function unzip(buffer, want = () => true) {
  const b = new Uint8Array(buffer);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a zip file');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = {};
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
    const nlen = v.getUint16(p + 28, true), elen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    if (!want(name)) continue;
    const lstart = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = b.subarray(lstart, lstart + csize);
    files[name] = method === 0 ? data : method === 8 ? await inflateRaw(data) : null;
  }
  return files;
}

const xmlText = (xml) => xml
  .replace(/<\/a:p>|<\/w:p>/g, '\n').replace(/<a:br\/>|<w:br\/>|<w:tab\/>/g, ' ')
  .replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
  .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');

export async function pptxText(buffer) {
  const files = await unzip(buffer, (n) => /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(n));
  const dec = new TextDecoder();
  const num = (n) => Number(n.match(/(\d+)\.xml$/)[1]);
  const slides = Object.keys(files).filter((n) => n.includes('/slides/')).sort((a, c) => num(a) - num(c));
  return slides.map((s) => {
    const notes = files[`ppt/notesSlides/notesSlide${num(s)}.xml`];
    const body = xmlText(dec.decode(files[s]));
    const nt = notes ? xmlText(dec.decode(notes)).replace(/^\d+$/m, '').trim() : '';
    return `--- Slide ${num(s)} ---\n${body}${nt ? `\n(Speaker notes: ${nt})` : ''}`;
  }).join('\n\n');
}

export async function docxText(buffer) {
  const files = await unzip(buffer, (n) => n === 'word/document.xml');
  return files['word/document.xml'] ? xmlText(new TextDecoder().decode(files['word/document.xml'])) : '';
}
