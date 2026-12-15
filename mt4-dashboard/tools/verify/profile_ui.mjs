// usage: node profile_ui.mjs <index.html> <gen_dir> <out_dir> <js snippet run inside the page, e.g. "state.tab='faders'; SPLIT.fm=false; renderTab();"> [warmup snippet]
// CPU profile (Chrome sampling profiler through CDP) of ONE interaction on a loaded real generation: self time and inclusive time of the page's own functions.
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, out, snippet, warm] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out, paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 } });
const page = S.page, cdp = await page.context().newCDPSession(page);
if (warm) await page.evaluate((w) => { (0, eval)(w); }, warm);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start');
const ms = await page.evaluate((s) => { const t0 = performance.now(); (0, eval)(s); return Math.round(performance.now() - t0); }, snippet);
const { profile } = await cdp.send('Profiler.stop');
const byId = new Map(profile.nodes.map((n) => [n.id, n])); const self = new Map(); const dt = profile.timeDeltas; let total = 0;
profile.samples.forEach((id, i) => { const d = dt[i] || 0; total += d; self.set(id, (self.get(id) || 0) + d); });
const key = (n) => { const cf = n.callFrame; return (cf.functionName || '(anonymous)') + ' :' + cf.lineNumber; };
const agg = new Map(); for (const [id, t] of self) { const k = key(byId.get(id)); agg.set(k, (agg.get(k) || 0) + t); }
const parent = new Map(); for (const n of profile.nodes) for (const c of (n.children || [])) parent.set(c, n.id);
const incl = new Map(); for (const [id, t] of self) { const seen = new Set(); let cur = id; while (cur !== undefined) { const k = key(byId.get(cur)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + t); } cur = parent.get(cur); } }
const top = (m, n) => [...m].filter(([k]) => !/^\((root|program|idle|garbage)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n);
console.log('snippet took', ms, 'ms; sampled', Math.round(total / 1000), 'ms');
console.log('--- self time'); for (const [k, t] of top(agg, 22)) console.log(String(Math.round(t / 1000)).padStart(6) + ' ms ' + ((100 * t) / total).toFixed(1).padStart(5) + '%  ' + k);
console.log('--- inclusive time'); for (const [k, t] of top(incl, 32)) console.log(String(Math.round(t / 1000)).padStart(6) + ' ms ' + ((100 * t) / total).toFixed(1).padStart(5) + '%  ' + k);
writeFileSync(out + '/profile_ui.json', JSON.stringify({ snippet, ms, self: top(agg, 40), incl: top(incl, 60) }, null, 1));
await S.close();
