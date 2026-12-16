// usage: node bench_magic_panel.mjs <index.html> <gen_dir> <out.json> [passes=2]
// What the By magic "Master and fader pairs" panel costs on a REAL generation read through the page's own Drive loader (stage_drive.mjs; headless Chromium, stand-in connector: replay timings, not browser timings):
//   mpCollect (the per-account collection), the panel drawn in the pairs view and in the all-strategies view, the account switch, the role filter and the two CSV exports, for accounts of very different size.
// Times are synchronous work of the page (performance.now around the calls), i.e. the time the page is frozen for; they do not include the browser's paint. Pass 1 = first time, pass 2 = the same again.
import { writeFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outFile, passes = '2'] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 } });
const res = await S.page.evaluate(async (passes) => {
  const out = [], sizes = {};
  for (const t of CUR) sizes[t.account] = (sizes[t.account] || 0) + 1;
  const pick = ['48753031', '48761286', '48761260', '48752374', '48765147', '7013972'].filter((a) => sizes[a]);
  const T = (name, fn) => { const t0 = performance.now(); let err = ''; try { fn(); } catch (e) { err = String(e && e.message || e).slice(0, 120); } out.push({ name, ms: Math.round(performance.now() - t0), err }); };
  for (let pass = 1; pass <= +passes; pass++) {
    for (const a of pick) {
      const tag = (n) => 'p' + pass + ' ' + a + ' (' + sizes[a] + ' orders) ' + n;
      T(tag('mpCollect'), () => mpCollect(CUR, a));
      T(tag('By magic tab, pairs view'), () => { mpState.account = a; mpState.view = 'pairs'; mpState.role = 'All'; state.tab = 'magic'; renderTab(); });
      T(tag('all strategies view'), () => { mpState.view = 'all'; renderTab(); });
      T(tag('role filter Fader'), () => { mpState.role = 'Fader'; renderTab(); });
      mpState.role = 'All';
    }
    T('p' + pass + ' By magic tab, default (no account chosen by the test)', () => { state.tab = 'overview'; renderTab(); state.tab = 'magic'; renderTab(); });
  }
  return out;
}, passes);
// the exports of the largest account (the page's own buttons)
const btn = async (label) => { const t0 = Date.now(); const b = S.page.locator('#magicPairs button:has-text("' + label + '")'); if (!(await b.count())) return { label, ms: null }; await b.first().click(); await S.page.waitForTimeout(200); return { label, ms: Date.now() - t0 }; };
await S.page.evaluate(() => { mpState.account = '48753031'; mpState.view = 'pairs'; mpState.role = 'All'; state.tab = 'magic'; renderTab(); });
const ex = [await btn('Export pairs CSV')];
await S.page.evaluate(() => { mpState.view = 'all'; renderTab(); }); ex.push(await btn('Export strategies CSV'));
const r = { page: pagePath, meta: S.meta && { generation: S.meta.generation || S.meta.manifest, trades: S.meta.trades }, timings: res, exports: ex, errs: S.errs.slice(0, 5) };
writeFileSync(outFile, JSON.stringify(r, null, 1));
for (const x of res) console.log(String(x.ms).padStart(7), 'ms  ', x.name, x.err ? ' ERR ' + x.err : '');
console.log('exports (click to file saved, ms):', JSON.stringify(ex)); console.log('page errors:', S.errs.length);
await S.close();
