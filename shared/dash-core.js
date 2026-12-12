// Shared by the server and the browser: CSV in/out, column profiling,
// practice-data generator, filters and aggregations for dashboards.

// ---------- CSV ----------
export function parseCSV(text, maxRows = 20000) {
  const rows = []; let row = [], cell = '', q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
      if (rows.length > maxRows) break;
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); if (row.some((x) => x !== '')) rows.push(row); }
  const [head, ...body] = rows;
  if (!head) return [];
  const names = head.map((h, i) => h.trim() || `col${i + 1}`);
  return body.map((r) => Object.fromEntries(names.map((n, i) => [n, r[i] ?? ''])));
}

export function toCSV(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.map(esc).join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
}

// ---------- typing & profiling ----------
const isNum = (v) => v !== '' && v != null && !isNaN(Number(String(v).replace(/[$,%\s]/g, '')));
const isDate = (v) => /^\d{4}-\d{2}(-\d{2})?/.test(String(v)) || (/\d{1,2}\/\d{1,2}\/\d{2,4}/.test(String(v)) && !isNaN(Date.parse(v)));
export const num = (v) => Number(String(v).replace(/[$,%\s]/g, '')) || 0;
export function toISODate(v) {
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{4}-\d{2}$/.test(s)) return s + '-01';
  const d = new Date(s); return isNaN(d) ? '' : d.toISOString().slice(0, 10);
}

export function profile(rows) {
  if (!rows.length) return { rows: 0, columns: [] };
  const cols = Object.keys(rows[0]);
  const sample = rows.slice(0, 500);
  return {
    rows: rows.length,
    columns: cols.map((c) => {
      const vals = sample.map((r) => r[c]).filter((v) => v !== '' && v != null);
      const uniq = new Set(vals);
      let type = 'category';
      if (vals.length && vals.filter(isDate).length / vals.length > 0.9) type = 'date';
      else if (vals.length && vals.filter(isNum).length / vals.length > 0.9) type = uniq.size <= 12 && vals.every((v) => /^\d+$/.test(v)) && uniq.size < vals.length / 5 ? 'category' : 'number';
      const p = { name: c, type, distinct: uniq.size };
      if (type === 'number') { const ns = vals.map(num); p.min = Math.min(...ns); p.max = Math.max(...ns); }
      if (type === 'category') p.top = [...uniq].slice(0, 8);
      if (type === 'date') { const ds = vals.map(toISODate).filter(Boolean).sort(); p.min = ds[0]; p.max = ds.at(-1); }
      return p;
    }),
  };
}

// ---------- practice data generator (seeded, so the same spec makes the same data) ----------
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function pick(r, values) {
  const total = values.reduce((a, v) => a + (v.weight ?? 1), 0); let x = r() * total;
  for (const v of values) { x -= v.weight ?? 1; if (x <= 0) return v; }
  return values.at(-1);
}
function gauss(r) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); }

// spec: { rows, seed, columns: [
//   {name, type:'date', start:'2025-01-01', end:'2025-12-31'},
//   {name, type:'category', values:[{value, weight, effects:{Measure: 1.2}}]},
//   {name, type:'number', mean, sd, min, decimals, trendPerYear, seasonality, from:{column, op:'mul'|'add'}}
// ]}
export function generate(spec) {
  const r = rng(spec.seed || 42);
  const n = Math.min(Math.max(spec.rows || 1000, 50), 5000);
  const cols = spec.columns || [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const row = {}; const mult = {};
    let t = 0, month = 0;
    for (const c of cols) {
      if (c.type === 'date') {
        const a = Date.parse(c.start || '2025-01-01'), b = Date.parse(c.end || '2025-12-31');
        const d = new Date(a + r() * (b - a)); row[c.name] = d.toISOString().slice(0, 10);
        t = (d - a) / (365 * 864e5); month = d.getUTCMonth();
      } else if (c.type === 'category') {
        const v = pick(r, c.values?.length ? c.values : [{ value: 'A' }]); row[c.name] = v.value;
        for (const [m, f] of Object.entries(v.effects || {})) mult[m] = (mult[m] || 1) * Number(f || 1);
      }
    }
    for (const c of cols.filter((c) => c.type === 'number')) {
      let v = (c.mean ?? 100) + gauss(r) * (c.sd ?? (c.mean ?? 100) * 0.3);
      v *= mult[c.name] || 1;
      v *= 1 + (c.trendPerYear || 0) * t;
      v *= 1 + (c.seasonality || 0) * Math.sin(((month - 2) / 12) * 2 * Math.PI);
      if (c.from && row[c.from.column] != null) v = c.from.op === 'add' ? v + num(row[c.from.column]) : v * num(row[c.from.column]);
      v = Math.max(c.min ?? 0, v);
      row[c.name] = Number(v.toFixed(c.decimals ?? 2));
    }
    out.push(row);
  }
  return out.sort((a, b) => { const d = cols.find((c) => c.type === 'date'); return d ? a[d.name].localeCompare(b[d.name]) : 0; });
}

// ---------- filters & aggregations ----------
export function applyFilters(rows, filters = {}) {
  const active = Object.entries(filters).filter(([, v]) => v && v !== 'All');
  return active.length ? rows.filter((r) => active.every(([k, v]) => String(r[k]) === v)) : rows;
}

export function agg(rows, measure, how = 'sum') {
  if (how === 'count') return rows.length;
  if (how === 'distinct') return new Set(rows.map((r) => r[measure])).size;
  const vals = rows.map((r) => num(r[measure]));
  const s = vals.reduce((a, b) => a + b, 0);
  return how === 'avg' ? (vals.length ? s / vals.length : 0) : s;
}

export function groupBy(rows, dim, measure, how = 'sum', { top = 10, time } = {}) {
  const g = new Map();
  for (const r of rows) {
    let k = r[dim];
    if (time) { const d = toISODate(k); k = time === 'year' ? d.slice(0, 4) : d.slice(0, 7); }
    if (!g.has(k)) g.set(k, []); g.get(k).push(r);
  }
  const out = [...g].map(([k, rs]) => ({ key: k, value: agg(rs, measure, how) }));
  if (time) return out.sort((a, b) => String(a.key).localeCompare(String(b.key)));
  out.sort((a, b) => b.value - a.value);
  if (out.length > top) {
    const rest = out.slice(top - 1).reduce((a, b) => a + b.value, 0);
    return [...out.slice(0, top - 1), { key: 'Other', value: how === 'avg' ? rest / (out.length - top + 1) : rest }];
  }
  return out;
}

// Everything the dashboard shows, as numbers (used for drawing and for grounded AI insights).
export function compute(rows, design, filters) {
  const rs = applyFilters(rows, filters);
  const dateCol = design.dateColumn;
  let prev = null, cur = rs;
  if (dateCol && rs.length) {
    const ds = rs.map((r) => toISODate(r[dateCol])).filter(Boolean).sort();
    const mid = ds[Math.floor(ds.length / 2)];
    cur = rs.filter((r) => toISODate(r[dateCol]) >= mid); prev = rs.filter((r) => toISODate(r[dateCol]) < mid);
  }
  return {
    rows: rs.length,
    kpis: (design.kpis || []).map((k) => {
      const value = agg(rs, k.measure, k.agg);
      const c = prev ? agg(cur, k.measure, k.agg) : null, p = prev ? agg(prev, k.measure, k.agg) : null;
      return { ...k, value, change: prev && p && k.agg !== 'distinct' ? (c - p) / Math.abs(p) : null };
    }),
    charts: (design.charts || []).map((c) => ({ ...c, data: groupBy(rs, c.dim, c.measure, c.agg, { top: c.top || (c.type === 'donut' ? 5 : 10), time: c.type === 'line' ? (c.time || 'month') : null }) })),
  };
}

export function fmt(v, f) {
  if (v == null || isNaN(v)) return '–';
  const big = (x) => Math.abs(x) >= 1e9 ? (x / 1e9).toFixed(2) + 'B' : Math.abs(x) >= 1e6 ? (x / 1e6).toFixed(2) + 'M' : Math.abs(x) >= 1e4 ? (x / 1e3).toFixed(1) + 'K' : Math.abs(x) >= 100 ? Math.round(x).toLocaleString() : x.toFixed(2).replace(/\.00$/, '');
  if (f === 'currency') return '$' + big(v);
  if (f === 'percent') return (v * (Math.abs(v) <= 1 ? 100 : 1)).toFixed(1) + '%';
  return big(v);
}
