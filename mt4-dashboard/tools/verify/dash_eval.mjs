// usage: node dash_eval.mjs <feed_dir> <page.html> <script.js> [files-substring-filter]
// Loads the feed files into the dashboard page, then runs `run()` defined in script.js inside the page and prints its JSON result.
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright');   // set PLAYWRIGHT_PATH to the playwright index.mjs if it is not installed next to this file
import { readFileSync, readdirSync } from 'fs';
import { gunzipSync } from 'zlib';
const [feed, page, script, filt] = process.argv.slice(2);
const names = readdirSync(feed).filter((f) => f.endsWith('.csv.gz') && (!filt || new RegExp(filt).test(f))).sort();
const items = names.map((n) => ({ name: n, path: 'x', size: 1, text: gunzipSync(readFileSync(feed + '/' + n)).toString('utf8') }));
const src = readFileSync(script, 'utf8');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 2000, height: 1000 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('file://' + page);
await p.evaluate(async (items) => { await loadSources(items); }, items);
const res = await p.evaluate(async (code) => { const fn = new Function('return (async () => { ' + code + '\n return await run(); })()'); return await fn(); }, src);
console.log(JSON.stringify(res, null, 1)); if (errs.length) console.log('PAGE ERRORS', errs); await b.close();
