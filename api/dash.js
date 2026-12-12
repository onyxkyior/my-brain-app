// "Dashboard on a whim": name any topic (or bring a CSV) -> data, an interactive dashboard,
// insights + recommendations, a Tableau-ready CSV, and a Tableau/Alteryx build guide.
// GET -> list saved dashboards. GET ?id= -> one dashboard with its data.
import { requireAuth } from '../lib/auth.js';
import { body, fail } from '../lib/http.js';
import { listTree, readFile, readMany, commit } from '../lib/github.js';
import { ask, parseJson } from '../lib/router.js';
import { stamp, contextBlock } from '../lib/brain.js';
import { parseCSV, toCSV, profile, generate, compute, fmt } from '../shared/dash-core.js';

export const config = { maxDuration: 300 };
const ROOT = '02 Projects/Dashboards/';
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'dashboard';

const DESIGN_RULES = `Dashboard design rules:
- "kpis": 4-5 cards: {"label","measure","agg":"sum"|"avg"|"count"|"distinct","format":"number"|"currency"|"percent"}
- "charts": 4-6: {"title","type":"bar"|"line"|"donut","dim","measure","agg","top"}. One "line" over the date column if there is one; "donut" only for 2-6 slices.
- "filters": 2-4 category column names.
- "dateColumn": the date column name or null.
- measure must be a number column (for "count" use any column). dim must be a category or date column. Use EXACT column names.`;

function cleanDesign(d, prof) {
  const cols = new Map(prof.columns.map((c) => [c.name, c]));
  const okMeasure = (k) => cols.has(k.measure) && (k.agg === 'count' || k.agg === 'distinct' || cols.get(k.measure).type === 'number');
  const okDim = (c) => cols.has(c.dim) && cols.get(c.dim).type !== 'number';
  const date = prof.columns.find((c) => c.type === 'date');
  const firstNum = prof.columns.find((c) => c.type === 'number');
  const kpis = (d.kpis || []).filter(okMeasure).slice(0, 5);
  const charts = (d.charts || []).filter((c) => okMeasure(c) && okDim(c) && ['bar', 'line', 'donut'].includes(c.type)).slice(0, 6);
  if (!kpis.length) kpis.push(firstNum ? { label: 'Total ' + firstNum.name, measure: firstNum.name, agg: 'sum', format: 'number' } : { label: 'Rows', measure: prof.columns[0].name, agg: 'count', format: 'number' });
  if (!charts.length) {
    const cat = prof.columns.find((c) => c.type === 'category');
    if (cat) charts.push({ title: `${kpis[0].label} by ${cat.name}`, type: 'bar', dim: cat.name, measure: kpis[0].measure, agg: kpis[0].agg });
  }
  return {
    title: d.title || 'Dashboard', subtitle: d.subtitle || '',
    dateColumn: cols.get(d.dateColumn)?.type === 'date' ? d.dateColumn : date?.name || null,
    kpis, charts,
    filters: (d.filters || []).filter((f) => cols.get(f)?.type === 'category').slice(0, 4),
  };
}

async function loadCsvFromUrl(url) {
  if (!/^https:\/\//.test(url)) throw new Error('Use an https link to a .csv file');
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`Couldn't download that CSV (${r.status})`);
  const text = await r.text();
  if (text.length > 8_000_000) throw new Error('That file is over 8 MB. Try a smaller extract.');
  return text;
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  try {
    if (req.method === 'GET') {
      const id = req.query?.id;
      if (id) {
        if (!/^[a-z0-9-]+$/.test(id)) return res.status(400).json({ error: 'Bad id' });
        const [meta, csv] = [await readFile(`${ROOT}${id}/dashboard.json`), await readFile(`${ROOT}${id}/data.csv`)];
        if (!meta) return res.status(404).json({ error: 'Not found' });
        return res.status(200).json({ ...JSON.parse(meta), rows: parseCSV(csv || '') });
      }
      const metas = (await listTree()).filter((e) => e.path.startsWith(ROOT) && e.path.endsWith('/dashboard.json')).map((e) => e.path);
      const all = await readMany(metas.slice(-30));
      return res.status(200).json({ dashboards: Object.values(all).filter(Boolean).map((m) => JSON.parse(m)).map((m) => ({ id: m.id, title: m.design.title, topic: m.topic, created: m.created, source: m.source.type })).reverse() });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST' });

    const b = await body(req);
    const topic = String(b.topic || '').trim();
    if (!topic && !b.csvText && !b.csvUrl) return res.status(400).json({ error: 'Name a topic or add a CSV' });
    const about = await readMany(['03 Brain/About Me.md']);
    let rows, design, source, sources = [], dataNote = '';

    if (b.csvText || b.csvUrl) {
      rows = parseCSV(b.csvText || (await loadCsvFromUrl(b.csvUrl)), 20000);
      if (rows.length < 2) return res.status(400).json({ error: "Couldn't read rows from that CSV" });
      source = b.csvUrl ? { type: 'link', url: b.csvUrl } : { type: 'yours', name: b.fileName || 'uploaded.csv' };
      const prof = profile(rows);
      const r = await ask({
        system: 'You are a senior BI developer. Reply with ONLY JSON.',
        prompt: `Topic: ${topic || '(infer from the data)'}\nColumns:\n${JSON.stringify(prof.columns)}\nFirst rows:\n${JSON.stringify(rows.slice(0, 5))}\n\n${DESIGN_RULES}\nReturn {"title","subtitle","dateColumn","kpis","charts","filters"}.`,
        json: true,
      });
      design = cleanDesign(parseJson(r.text), prof);
    } else {
      const r = await ask({
        system: 'You are a senior BI developer and data engineer. Reply with ONLY JSON.',
        prompt: `Jessica wants a dashboard about: "${topic}".
${contextBlock(about)}

1) "sources": 2-4 REAL public datasets she could use for a real version (well-known publishers only, e.g. Kaggle, data.gov, World Bank, FRED, BLS, Census, city open-data portals, sports-reference). {"name","publisher","url","why"}. Only include ones you are confident exist.
2) "practiceData": a realistic synthetic dataset spec so she can build right now:
{"rows":1500,"seed":<any int>,"columns":[
 {"name":"Date","type":"date","start":"YYYY-MM-DD","end":"YYYY-MM-DD"},
 {"name":"...","type":"category","values":[{"value":"...","weight":3,"effects":{"<number column>":1.2}}]},
 {"name":"...","type":"number","mean":..,"sd":..,"min":0,"decimals":0|2,"trendPerYear":0.1,"seasonality":0.2,"from":{"column":"<number column defined earlier>","op":"mul"}}
]}
Use 1 date column, 3-5 category columns (with realistic values and weights, and effects that create interesting patterns), and 2-4 number columns. For revenue-like columns use "from" a units column with mean = price. Number columns used in "from" must come before the column that uses them.
3) The dashboard: ${DESIGN_RULES}
Return {"title","subtitle","sources","practiceData","dateColumn","kpis","charts","filters"}.`,
        json: true,
      });
      const plan = parseJson(r.text);
      rows = generate(plan.practiceData || {});
      sources = Array.isArray(plan.sources) ? plan.sources.slice(0, 4) : [];
      source = { type: 'practice', note: 'Made-up practice data (realistic patterns, not real numbers).' };
      design = cleanDesign(plan, profile(rows));
      dataNote = 'Note: this is **made-up practice data** with realistic patterns. Swap in a real source below before you publish numbers as fact.';
    }

    // Insights from the ACTUAL computed numbers (so the AI can't invent them).
    const numbers = compute(rows, design, {});
    const readable = {
      rows: numbers.rows,
      kpis: numbers.kpis.map((k) => ({ label: k.label, value: fmt(k.value, k.format), change_second_half_vs_first: k.change == null ? null : (k.change * 100).toFixed(1) + '%' })),
      charts: numbers.charts.map((c) => ({ title: c.title, data: c.data.slice(0, 12).map((d) => [d.key, Math.round(d.value * 100) / 100]) })),
    };
    const prof = profile(rows);
    const r2 = await ask({
      system: 'You are a senior analytics consultant. Reply with ONLY JSON.',
      prompt: `Dashboard: ${design.title} (${topic || 'from her data'})\nData source: ${source.type}\nColumns: ${JSON.stringify(prof.columns.map((c) => ({ name: c.name, type: c.type })))}\nComputed numbers:\n${JSON.stringify(readable)}\n\nReturn {
"insights": ["4-5 key insights, each one sentence with a specific number from above"],
"recommendations": ["3-4 numbered, actionable recommendations tied to the insights"],
"takeaway": "one sentence",
"tableauGuide": "markdown: step-by-step to rebuild this in Tableau Public (connect CSV, calculated fields if any, each sheet, dashboard layout, filters as actions, an Insights page, publishing). Short numbered steps.",
"alteryxGuide": "markdown: an Alteryx workflow to prep this data (Input, Data Cleansing, Select/types, Formula, Summarize, Output to .hyper or .csv). Short numbered steps.",
"portfolioBlurb": "3-sentence description for her portfolio / LinkedIn"
}. Use ONLY the numbers given.`,
      json: true,
    });
    const story = parseJson(r2.text);

    const s = stamp();
    const id = `${slugify(design.title)}-${s.date.replace(/-/g, '')}${s.time.slice(0, 4)}`;
    const meta = { id, topic, created: s.pretty, source, sources, design, story, provider: r2.provider };
    const dict = prof.columns.map((c) => `| ${c.name} | ${c.type} | ${c.type === 'number' ? `${c.min} to ${c.max}` : c.type === 'date' ? `${c.min} to ${c.max}` : (c.top || []).join(', ')} |`).join('\n');
    const note = `# ${design.title}

${design.subtitle}

**Topic:** ${topic || '(from my data)'} · **Made:** ${s.pretty} · **Rows:** ${rows.length}
Open it in the app: Dash > ${design.title}

${dataNote}

## Key insights
${(story.insights || []).map((x) => '- ' + x).join('\n')}

## Recommendations
${(story.recommendations || []).map((x, i) => `${i + 1}. ${x}`).join('\n')}

**Takeaway:** ${story.takeaway || ''}

## Data
- File: \`data.csv\` in this folder (Tableau-ready, one row per record)
${source.type === 'practice' ? '- Practice data generated by My Brain' : `- Source: ${source.url || source.name}`}

| Column | Type | Values |
|---|---|---|
${dict}

${sources.length ? `## Real data you could use\n${sources.map((x) => `- **${x.name}** (${x.publisher || ''}): ${x.url} · ${x.why || ''} _(check the link)_`).join('\n')}\n` : ''}
## Build it in Tableau
${story.tableauGuide || ''}

## Prep it in Alteryx
${story.alteryxGuide || ''}

## Portfolio blurb
${story.portfolioBlurb || ''}
`;
    await commit(`Dashboard: ${design.title}`, [
      { path: `${ROOT}${id}/data.csv`, content: toCSV(rows) },
      { path: `${ROOT}${id}/dashboard.json`, content: JSON.stringify(meta, null, 1) },
      { path: `${ROOT}${id}/${design.title.replace(/[<>:"/\\|?*]/g, '')}.md`, content: note },
    ]);
    res.status(200).json({ ...meta, rows });
  } catch (e) { fail(res, e); }
}
