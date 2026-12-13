// usage: node bench_aggregate.mjs <out_dir> <labelA> <labelB> <pairs>   median and worst of the paired runs per condition, A against B
import { readFileSync, existsSync } from 'fs';
const [dir, LA, LB, nArg] = process.argv.slice(2); const N = +nArg || 3;
const med = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const mx = (a) => { const s = a.filter((x) => x != null); return s.length ? Math.max(...s) : null; };
const load = (L) => { const rows = []; for (let i = 1; i <= N; i++) { const f = `${dir}/${L}_r${i}/bench_${L}_r${i}.json`; if (existsSync(f)) rows.push(...JSON.parse(readFileSync(f, 'utf8')).rows); } return rows; };
const A = load(LA), B = load(LB); const conds = ['cold', 'warm', 'unchanged', 'changed', 'interrupted'];
const f = (v) => (v == null ? '–' : (v / 1000).toFixed(1));
console.log(`paired runs: ${A.length} x ${LA}, ${B.length} x ${LB} · seconds · median / worst of the runs\n`);
console.log('condition    | ' + [LA, LB].map((l) => `${l}: total | first view | verified view | longest stall | heap MB`).join(' || '));
for (const c of conds) {
  const cells = [A, B].map((R) => { const r = R.map((x) => x[c]).filter(Boolean); if (!r.length) return '–'; const g = (k) => r.map((x) => x[k]); return `${f(med(g('totalMs')))} / ${f(mx(g('totalMs')))} | ${f(med(g('firstViewMs')))} | ${f(med(g('verifiedViewMs')))} | ${f(mx(g('longestStallMs')))} (worst) | ${mx(g('heapMaxMB'))} (worst)`; });
  console.log(c.padEnd(12) + ' | ' + cells.join(' || '));
}
console.log('\nphases of a cold open (median, ms): parse / ingest / derive / render / downloads (sum) / gunzip');
for (const [L, R] of [[LA, A], [LB, B]]) { const r = R.map((x) => x.cold).filter(Boolean); if (r.length) console.log(L.padEnd(6), ['parseCsvMs', 'ingestMs', 'deriveMs', 'renderMs', 'downloadSumMs', 'gunzipMs'].map((k) => med(r.map((x) => x[k]))).join(' / '), '· loadSources runs', med(r.map((x) => x.loadSourcesRuns))); }
const nat = B.map((x) => x.native).filter(Boolean); if (nat.length) { console.log('\nnative load timings of ' + LB + ' (the page\'s own measurement, first rep): ' + JSON.stringify(nat[0].map((c) => ({ kind: c.kind, result: c.result, total: c.total, first: c.first, verified: c.verified, stall: c.stall })))); }
