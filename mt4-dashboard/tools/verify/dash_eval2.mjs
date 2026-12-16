// like dash_eval.mjs but also feeds .txt files (status_all / sync_all)
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();
import { readFileSync, readdirSync } from 'fs';
import { gunzipSync } from 'zlib';
const [feed, page, script] = process.argv.slice(2);
const names = readdirSync(feed).filter((f) => f.endsWith('.csv.gz') || f.endsWith('.txt')).sort();
const items = names.map((n) => { const b = readFileSync(feed + '/' + n); return { name: n, path: 'x', size: b.length, text: n.endsWith('.gz') ? gunzipSync(b).toString('utf8') : b.toString('utf8') }; });
const src = readFileSync(script, 'utf8');
const br = await chromium.launch(launchOptions()); const p = await br.newPage({ viewport: { width: 2000, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(fileUrl(page));
await p.evaluate(async (items) => { await loadSources(items); }, items);
const res = await p.evaluate(async (code) => { const fn = new Function('return (async () => { ' + code + '\n return await run(); })()'); return await fn(); }, src);
console.log(JSON.stringify(res, null, 1)); if (errs.length) console.log('PAGE ERRORS', errs); await br.close();
