// Memory and mass-expansion behaviour of the page on a REAL generation (read through the page's own Drive loader, stage_drive.mjs):
//   1. memory after the load (JS heap, DOM elements, renderer process memory),
//   2. the Roster, one card per route: render time, then the details of every card opened in chunks (time per chunk, DOM elements, heap, renderer memory),
//   3. everything closed again, another tab, a forced garbage collection: what stays (a leak shows here),
//   4. the same-session switch of the automatic roster (off, then on again) with the Roster open: time of each step (builds that have no switch skip this).
// A guard stops the expansion when the renderer passes --guard-mb (default 7000), so that the machine is never pushed into a kill: the step then says how far it got.
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node bench_expand.mjs <page.html> <gen dir> <out.json> [--switch-off] [--guard-mb 7000] [--chunk 100]
// Process memory is read from /proc (Linux) through the browser's own process list; on another system those fields are null and the JS heap figures are still reported.
import { writeFileSync, readFileSync, mkdirSync } from 'fs';
import { openStaged } from '../../../tools/verify/stage_drive.mjs';
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const [pagePath, gen, outFile] = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && /^--(guard-mb|chunk)$/.test(argv[i - 1])));
const OFF = argv.includes('--switch-off'), GUARD = +flag('--guard-mb', 7000), CHUNK = +flag('--chunk', 100);
mkdirSync(outFile + '.work', { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 }, chromeArgs: ['--enable-precise-memory-info'],
  initScript: OFF ? "try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) {}" : undefined });
const p = S.page;
const bs = await S.browser.newBrowserCDPSession(), cs = await S.ctx.newCDPSession(p);
const rssMb = (pid) => { try { const m = /VmRSS:\s+(\d+) kB/.exec(readFileSync('/proc/' + pid + '/status', 'utf8')); return m ? +m[1] / 1024 : 0; } catch (e) { return null; } };
async function mem(label) {
  let renderer = null, all = null;
  try { const { processInfo } = await bs.send('SystemInfo.getProcessInfo'); const r = processInfo.filter((x) => x.type === 'renderer').map((x) => rssMb(x.id)).filter((x) => x !== null); renderer = r.length ? Math.max(...r) : null; all = processInfo.map((x) => rssMb(x.id)).filter((x) => x !== null).reduce((a, b) => a + b, 0) || null; } catch (e) { /* not available */ }
  const m = await p.evaluate(() => ({ used: performance.memory ? performance.memory.usedJSHeapSize : null, total: performance.memory ? performance.memory.totalJSHeapSize : null, nodes: document.getElementsByTagName('*').length }));
  return { label, rendererMb: renderer === null ? null : Math.round(renderer), allProcessesMb: all === null ? null : Math.round(all), jsHeapUsedMb: m.used === null ? null : Math.round(m.used / 1048576), jsHeapTotalMb: m.total === null ? null : Math.round(m.total / 1048576), domElements: m.nodes };
}
const gc = async () => { try { await cs.send('HeapProfiler.collectGarbage'); } catch (e) { /* courtesy */ } };
const out = { build: await p.evaluate(() => DASH_BUILD), switch: await p.evaluate(() => (typeof AUTOROSTER_ON !== 'undefined' ? (AUTOROSTER_ON ? 'on' : 'off') : 'n/a')), trades: S.meta.trades, loadReadyMs: S.meta.loadMs, guardMb: GUARD, chunk: CHUNK, memory: [], steps: [], expansion: [] };
await gc(); out.memory.push(await mem('after the load (garbage collected)'));
// 2. Roster, one card per route
const r1 = await p.evaluate(() => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = [];
  const t0 = performance.now(); renderTab(); const ms = performance.now() - t0;
  return { ms: Math.round(ms), cards: document.querySelectorAll('.ros-card[data-route]').length };
});
out.steps.push({ name: 'Roster, one card per route: render', ms: r1.ms, cards: r1.cards }); out.memory.push(await mem('Roster drawn: ' + r1.cards + ' cards, all closed'));
let opened = 0, stopped = '';
for (let from = 0; from < r1.cards; from += CHUNK) {
  const c = await p.evaluate(({ from, n }) => {
    const cards = [...document.querySelectorAll('.ros-card[data-route]')].slice(from, from + n); const t0 = performance.now();
    for (const card of cards) { const det = card.querySelector('details.ros-det'); if (det) { det.open = true; det.dispatchEvent(new Event('toggle')); } }
    return { ms: Math.round(performance.now() - t0), opened: cards.length };
  }, { from, n: CHUNK });
  opened += c.opened; const m = await mem('cards ' + (from + 1) + '..' + (from + c.opened) + ' opened'); out.expansion.push({ from: from + 1, to: from + c.opened, ms: c.ms, ...m });
  if (m.rendererMb !== null && m.rendererMb > GUARD) { stopped = 'stopped by the guard at ' + m.rendererMb + ' MB (limit ' + GUARD + ' MB) after ' + opened + ' of ' + r1.cards + ' cards'; break; }
}
out.opened = opened; out.stopped = stopped; out.expansionTotalMs = out.expansion.reduce((a, b) => a + b.ms, 0);
out.memory.push(await mem('details of ' + opened + ' cards open'));
// 3. closed again, another tab, garbage collected
await p.evaluate(() => { for (const d of document.querySelectorAll('details.ros-det[open]')) d.open = false; });
const t3 = await p.evaluate(() => { state.tab = 'faders'; const t0 = performance.now(); renderTab(); return Math.round(performance.now() - t0); });
out.steps.push({ name: 'close all details, open the Faders tab', ms: t3 }); await gc(); out.memory.push(await mem('closed, Faders tab, garbage collected'));
// 4. same-session switch of the automatic roster, Roster open
if (await p.evaluate(() => typeof arSetEnabled === 'function')) {
  await p.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = false; ROS.limit = 100000; renderTab(); });
  const sw = await p.evaluate(async () => {
    const t = {}; const was = AUTOROSTER_ON;
    let t0 = performance.now(); arSetEnabled(!was); t.firstMs = Math.round(performance.now() - t0);
    await new Promise((r) => setTimeout(r, 300)); t0 = performance.now(); arSetEnabled(was); t.backMs = Math.round(performance.now() - t0);
    await new Promise((r) => setTimeout(r, 300)); return { ...t, was, now: AUTOROSTER_ON };
  });
  out.steps.push({ name: 'switch the automatic roster ' + (sw.was ? 'off' : 'on') + ' (Roster open): synchronous work', ms: sw.firstMs }); out.steps.push({ name: 'switch it back ' + (sw.was ? 'on' : 'off'), ms: sw.backMs });
  await gc(); out.memory.push(await mem('after the two switches, garbage collected'));
}
out.pageErrors = S.errs.slice();
writeFileSync(outFile, JSON.stringify(out, null, 1));
console.log('build', out.build, '| switch', out.switch, '| trades', out.trades, '| ready after', Math.round(out.loadReadyMs / 1000), 's');
for (const m of out.memory) console.log(('renderer ' + m.rendererMb + ' MB').padEnd(20), ('heap ' + m.jsHeapUsedMb + '/' + m.jsHeapTotalMb + ' MB').padEnd(22), ('dom ' + m.domElements).padEnd(12), m.label);
for (const s of out.steps) console.log(String(s.ms).padStart(7) + ' ms  ' + s.name);
console.log('cards opened', opened, 'of', r1.cards, 'in', out.expansionTotalMs, 'ms' + (stopped ? ' · ' + stopped : ''), '| page errors', out.pageErrors.length);
await S.close();
