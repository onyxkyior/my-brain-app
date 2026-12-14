// Draws a dashboard in the browser from its design + rows. Filters recompute everything live.
import { compute, fmt, toCSV, parseCSV } from '/shared/dash-core.js';

const PAL = ['#2a9d8f', '#5b9bd5', '#e0b04f', '#e07a5f', '#6cc5a0', '#9aa3ad', '#c9a227', '#4f6d7a', '#d17a8a', '#8fb339'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function bar(c, f) {
  const max = Math.max(...c.data.map((d) => d.value), 1);
  return c.data.map((d, i) => `<div class="hb"><span class="hbl">${esc(d.key)}</span><span class="hbt"><span style="width:${(d.value / max) * 100}%;background:${PAL[i % PAL.length]}"></span></span><span class="hbv">${fmt(d.value, f)}</span></div>`).join('');
}
function line(c, f) {
  const W = 320, H = 140, p = 24, d = c.data; if (d.length < 2) return bar(c, f);
  const max = Math.max(...d.map((x) => x.value)), min = Math.min(0, ...d.map((x) => x.value));
  const X = (i) => p + (i * (W - p * 2)) / (d.length - 1), Y = (v) => H - p - ((v - min) / (max - min || 1)) * (H - p * 2);
  const pts = d.map((x, i) => `${X(i)},${Y(x.value)}`).join(' ');
  const lbl = (i) => `<text x="${X(i)}" y="${H - 6}" font-size="9" fill="#9aa3ad" text-anchor="middle">${esc(String(d[i].key).slice(2))}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart"><polyline points="${pts}" fill="none" stroke="#2a9d8f" stroke-width="2.5"/>
    ${d.map((x, i) => `<circle cx="${X(i)}" cy="${Y(x.value)}" r="3" fill="#2a9d8f"><title>${esc(x.key)}: ${fmt(x.value, f)}</title></circle>`).join('')}
    ${lbl(0)}${lbl(Math.floor((d.length - 1) / 2))}${lbl(d.length - 1)}
    <text x="${p}" y="12" font-size="9" fill="#9aa3ad">max ${fmt(max, f)}</text></svg>`;
}
function donut(c, f) {
  const total = c.data.reduce((a, b) => a + b.value, 0) || 1; let a0 = -Math.PI / 2;
  const arcs = c.data.map((d, i) => {
    const a1 = a0 + (d.value / total) * Math.PI * 2, large = a1 - a0 > Math.PI ? 1 : 0;
    const P = (a, r) => `${60 + r * Math.cos(a)},${60 + r * Math.sin(a)}`;
    const path = `M${P(a0, 50)} A50,50 0 ${large} 1 ${P(a1, 50)} L${P(a1, 30)} A30,30 0 ${large} 0 ${P(a0, 30)}Z`; a0 = a1;
    return `<path d="${path}" fill="${PAL[i % PAL.length]}"><title>${esc(d.key)}</title></path>`;
  }).join('');
  const legend = c.data.map((d, i) => `<div><span style="color:${PAL[i % PAL.length]}">●</span> ${esc(d.key)} <span class="small">${((d.value / total) * 100).toFixed(1)}%</span></div>`).join('');
  return `<div class="donut"><svg viewBox="0 0 120 120" width="120">${arcs}</svg><div>${legend}</div></div>`;
}

export function renderDashboard(el, meta, rows, mdRender) {
  const d = meta.design; const filters = {};
  const fmtOf = (m, how) => (d.kpis.find((k) => k.measure === m && k.agg === how) || {}).format || 'number';
  const opts = (col) => ['All', ...[...new Set(rows.map((r) => r[col]))].sort()].map((v) => `<option>${esc(v)}</option>`).join('');
  el.innerHTML = `
    <div class="dhead"><h2>${esc(d.title)}</h2><p class="small">${esc(d.subtitle)}</p>
      ${meta.source?.type === 'practice' ? '<p class="warn">Practice data (made up, realistic patterns). Swap in a real source before publishing numbers.</p>' : ''}</div>
    <div class="chipbar dtabs"><button class="chip2 on" data-p="ov">Overview</button><button class="chip2" data-p="in">Insights</button><button class="chip2" data-p="bg">Build guide</button></div>
    <div data-page="ov">
      <div class="filters">${d.filters.map((f) => `<label class="small">${esc(f)}<select data-f="${esc(f)}">${opts(f)}</select></label>`).join('')}</div>
      <div class="kpis"></div><div class="charts"></div>
    </div>
    <div data-page="in" hidden class="md">
      <h3>Key insights</h3><ul>${(meta.story?.insights || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <h3>Recommendations</h3><ol>${(meta.story?.recommendations || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
      <p><strong>Takeaway:</strong> ${esc(meta.story?.takeaway || '')}</p>
      ${(meta.sources || []).length ? `<h3>Real data you could use</h3><ul>${meta.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a> <span class="small">${esc(s.publisher || '')} · ${esc(s.why || '')} (check the link)</span></li>`).join('')}</ul>` : ''}
    </div>
    <div data-page="bg" hidden class="md">
      <button class="dl">Download CSV for Tableau</button>
      <h3>Tableau</h3><div>${mdRender(meta.story?.tableauGuide || '')}</div>
      <h3>Alteryx</h3><div>${mdRender(meta.story?.alteryxGuide || '')}</div>
      <h3>Portfolio blurb</h3><p>${esc(meta.story?.portfolioBlurb || '')}</p>
    </div>`;
  const draw = () => {
    const c = compute(rows, d, filters);
    el.querySelector('.kpis').innerHTML = c.kpis.map((k) => `<div class="kpi"><span class="small">${esc(k.label)}</span><strong>${fmt(k.value, k.format)}</strong>${k.change == null ? '' : `<span class="${k.change >= 0 ? 'up' : 'down'}">${k.change >= 0 ? '+' : '-'}${(Math.abs(k.change) * 100).toFixed(1)}% <span class="small">2nd half vs 1st</span></span>`}</div>`).join('');
    el.querySelector('.charts').innerHTML = c.charts.map((ch) => {
      const f = fmtOf(ch.measure, ch.agg);
      return `<div class="cardd"><strong>${esc(ch.title)}</strong>${ch.type === 'line' ? line(ch, f) : ch.type === 'donut' ? donut(ch, f) : bar(ch, f)}</div>`;
    }).join('') + `<p class="small">${c.rows.toLocaleString()} rows</p>`;
  };
  el.querySelectorAll('select[data-f]').forEach((s) => (s.onchange = () => { filters[s.dataset.f] = s.value; draw(); }));
  el.querySelectorAll('.dtabs .chip2').forEach((b) => (b.onclick = () => {
    el.querySelectorAll('.dtabs .chip2').forEach((x) => x.classList.toggle('on', x === b));
    el.querySelectorAll('[data-page]').forEach((p) => (p.hidden = p.dataset.page !== b.dataset.p));
  }));
  el.querySelector('.dl').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toCSV(rows)], { type: 'text/csv' }));
    a.download = (meta.id || 'dashboard') + '.csv'; a.click();
  };
  draw();
}
export { parseCSV };
