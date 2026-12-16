// usage: node probe_state.mjs <page> <gen_dir> <seconds>   — opens the page on a stand-in generation, waits, and reports what the page says even when it never becomes complete
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();
import { readFileSync } from 'fs';
const [pagePath, gen, secs] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(gen + '/connector_listing.json', 'utf8')); const byId = new Map(plan.records.map((r) => [r.id, r]));
const b = await chromium.launch(launchOptions({ args: ['--js-flags=--max-old-space-size=12000'] })); const ctx = await b.newContext({ viewport: { width: 1800, height: 1000 } }); const page = await ctx.newPage(); const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.exposeFunction('__driveCall', async (tool, inputJson) => {
  const input = JSON.parse(inputJson || '{}');
  try {
    if (tool === 'search_files') { const q = String(input.query || ''); let m;
      if ((m = /^title = '([^']+)'$/.exec(q))) return { ok: true, payload: { files: plan.records.filter((r) => r.title === m[1]) } };
      if ((m = /^parentId = '([^']+)'$/.exec(q))) { const cap = Math.min(+input.pageSize || 100, 20), start = input.pageToken ? +String(input.pageToken).split(':')[1] : 0; const o = { files: plan.order.slice(start, start + cap).map((id) => byId.get(id)) }; if (start + cap < plan.order.length) o.nextPageToken = 'tok:' + (start + cap); return { ok: true, payload: o }; }
      return { ok: true, payload: {} }; }
    if (tool === 'download_file_content') { const r = byId.get(String(input.fileId)); return { ok: true, payload: { id: r.id, title: r.title, mimeType: r.mimeType, content: readFileSync(gen + '/files/' + r.title).toString('base64') } }; }
  } catch (e) { return { ok: false, code: 'tool_error', message: String(e) }; }
  return { ok: false, code: 'tool_error', message: 'unsupported ' + tool };
});
await ctx.addInitScript(() => { window.claude = { use: async (n) => n === 'mcp' ? { callTool: async (s, t, i) => { const r = await window.__driveCall(t, JSON.stringify(i || {})); if (!r.ok) throw Object.assign(new Error(r.message), { code: r.code }); return { payload: r.payload }; } } : null }; });
await page.goto(fileUrl(pagePath));
await page.waitForTimeout(+secs * 1000);
const r = await page.evaluate(() => ({ busy: typeof DRIVE_BUSY !== 'undefined' ? DRIVE_BUSY : null, genComplete: DB && DB.gen ? DB.gen.complete : null, partial: DB && DB.gen ? !!DB.gen.partial : null, provenance: typeof provenance === 'function' ? provenance() : null, trades: DB ? DB.trades.length : null, problems: DB && DB.gen && DB.gen.problems ? DB.gen.problems.map((p) => p.level + ': ' + p.text) : [], loadWarning: DB.loadWarning || '', genNote: DB.genNote || '', orphans: SOURCE && SOURCE.orphans || [], skipped: DB.files.filter((f) => f.kind === 'skipped').map((f) => f.name), failed: DB.files.filter((f) => f.kind === 'failed').map((f) => f.name), kinds: DB.files.reduce((a, f) => (a[f.kind] = (a[f.kind] || 0) + 1, a), {}), summary: (document.querySelector('#summary') || {}).textContent, banner: ((document.querySelector('#banner, .banner, #loadBanner') || {}).textContent || '').slice(0, 300), market: DB.gen ? DB.gen.market : null, declared: DB.gen ? DB.gen.declared : null }));
console.log(JSON.stringify(r, null, 1)); console.log('page errors', errs.slice(0, 3));
await b.close();
