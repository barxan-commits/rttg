// usage: node bench_ui.mjs <index.html> <gen_dir> <out.json> [passes=2]
// Interaction timings on a REAL generation read through the page's own Drive loader (stage_drive.mjs): what a click costs once the data is loaded.
// The same sequence runs `passes` times in one page (pass 1 = first time each view is drawn, pass 2 = the same clicks again). Times are synchronous work of the page (performance.now
// around renderTab() / render()), i.e. the time the page is frozen for; they do not include the browser's paint. Works with every build that has renderTab / SPLIT / ROS.
import { writeFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outFile, passes = '2'] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 } });
const loadMs = S.meta && S.meta.ms;
const res = await S.page.evaluate(async (passes) => {
  const out = []; const T = (name, fn) => { const t0 = performance.now(); let err = ''; try { fn(); } catch (e) { err = String(e && e.message || e).slice(0, 120); } out.push({ name, ms: Math.round(performance.now() - t0), err }); };
  const hasRoster = typeof ROS !== 'undefined' && typeof renderRoster === 'function';
  for (let pass = 1; pass <= +passes; pass++) {
    const tag = (n) => 'p' + pass + ' ' + n;
    T(tag('Faders tab, one row per fader (open tab)'), () => { state.tab = 'faders'; SPLIT.fm = false; state.page = {}; state.sort.faders = undefined; renderTab(); });
    T(tag('Faders tab: switch to one row per route'), () => { SPLIT.fm = true; renderTab(); });
    T(tag('Faders tab: switch back to one row per fader'), () => { SPLIT.fm = false; renderTab(); });
    T(tag('Faders tab: sort by orders'), () => { state.sort.faders = { key: 'n', dir: 'desc' }; renderTab(); });
    T(tag('Faders tab: next page'), () => { state.page.faders = 1; renderTab(); });
    if (hasRoster) {
      T(tag('Roster Faders, one card per fader (open)'), () => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = false; ROS.q = ''; ROS.only = ''; ROS.term = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = []; renderTab(); });
      T(tag('Roster: switch to one card per route'), () => { ROS.fpm = true; renderTab(); });
      T(tag('Roster: Show only faders in profit'), () => { ROS.only = 'win'; renderTab(); });
      T(tag('Roster: change the sort'), () => { ROS.sort = 'lossAll'; renderTab(); });
      T(tag('Roster: search one magic'), () => { ROS.q = '7713'; renderTab(); });
      T(tag('Roster: clear search and Show'), () => { ROS.q = ''; ROS.only = ''; ROS.sort = 'effFc'; ROS.fpm = false; renderTab(); });
    }
    T(tag('Global filter: one symbol (render, By magic tab)'), () => { state.tab = 'magic'; state.symbol = 'EURUSD'; if (typeof syncFilterInputs === 'function') syncFilterInputs(); render(); });
    T(tag('Global filter: all symbols again'), () => { state.symbol = ''; if (typeof syncFilterInputs === 'function') syncFilterInputs(); render(); });
    T(tag('Global filter: one account (render, By magic tab)'), () => { state.account = '48754085'; if (typeof syncFilterInputs === 'function') syncFilterInputs(); render(); });
    T(tag('Global filter: all accounts again'), () => { state.account = ''; if (typeof syncFilterInputs === 'function') syncFilterInputs(); render(); });
    await new Promise((r) => setTimeout(r, 200));
  }
  return out;
}, passes);
const rep = { page: pagePath.split('/').slice(-3).join('/'), build: await S.page.evaluate(() => (typeof DASH_BUILD !== 'undefined' ? DASH_BUILD : '')), loadReadyMs: loadMs, steps: res };
writeFileSync(outFile, JSON.stringify(rep, null, 1));
console.log('build', rep.build); for (const r of res) console.log(String(r.ms).padStart(7) + ' ms  ' + r.name + (r.err ? '   ERROR ' + r.err : ''));
await S.close();
