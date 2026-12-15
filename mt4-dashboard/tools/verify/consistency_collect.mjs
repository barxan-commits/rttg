// usage: node consistency_collect.mjs <index.html> <gen_dir> <out_dir> [pending_counts.csv] [reference_ledger.csv]
//   a reference ledger (account, ticket) is loaded BEFORE the optional counts file: the pending references are then recomputed for the generation and the counts file is used only where it matches
// The permanent consistency collection (candidate f and later). Opens the page the way claude.ai opens a Drive-connected artifact (stage_drive.mjs: the page reads the real
// generation by itself) and writes, for BOTH grouping modes (one row per fader / one row per route):
//   feed_<mode>     the rows the Faders table is built from, with every field a surface shows (population, orders, net, closed DD, matched tickets, coverage, all-source-ticket coverage, open
//                   inventory, activity dates, masters, pending references)
//   roster_<mode>   the Roster -> Faders cards (tile texts and tooltips), read from the DOM exactly as drawn
//   workbook_<mode>.xlsx   the file 'Export Excel' saves for that view (read back by consistency_check.py)
//   compare         the Compare panel for sample pairs (one row per fader view; includes an observed fader and a pair of two accounts)
//   page_check      the in-page full consistency check (consistencyRun) with its rows
//   meta            build label, script fingerprint, generation, digest, population
// Nothing is published; the page reads only the generation folder you give it. Needs Node 18+ and Playwright (PLAYWRIGHT_PATH).
import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outDir, pendingCsv, ledgerCsv] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outDir + '/stage' });
const p = S.page; const errs = []; p.on('pageerror', (e) => errs.push(e.message));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const meta = await p.evaluate(async () => {
  const fp = typeof pageFingerprints === 'function' ? await pageFingerprints() : null;
  const byAM = curByAM(CUR), pop = faderPopulation(byAM);
  return { build: DASH_BUILD, fingerprint: fp, generation: DB.gen.manifest, digest: DB.gen.digest, openDigest: DB.gen.openDigest, archive: archLabel(), complete: DB.gen.complete, trades: DB.trades.length, pop: { cfgWith: pop.cfgWith, obsWith: pop.obsWith, cfgNone: pop.cfgNone, cfgNoCopy: pop.cfgNoCopy, withCloses: pop.withCloses }, open: DB.open.length, pageSha: null };
});
log('loaded', meta.build, meta.generation, meta.digest, 'trades', meta.trades, 'population', JSON.stringify(meta.pop));
if (ledgerCsv) { const text = readFileSync(ledgerCsv, 'utf8'); const r = await p.evaluate((t) => { LEDGER = parseLedger(t, 'reference_ledger.csv'); LC = null; COV = null; const lc = ledgerCheck(); return { n: LEDGER.n, absent: lc.absent, present: lc.present }; }, text); log('reference ledger loaded', JSON.stringify(r)); }
if (pendingCsv) { const text = readFileSync(pendingCsv, 'utf8'); const r = await p.evaluate((t) => { PENDING = parsePending(t, 'pending_counts.csv'); COV = null; const M = pendingModel(); return { state: M.state, used: M.used, unused: M.unused, tied: M.tied, current: M.current }; }, text); log('pending references loaded', JSON.stringify(r)); }
// optional selection: CONS_FILTER='{"symbol":"EURUSD","from":"2026-12-01","account":"48754085"}' (the same filter inputs a person uses); the checks then run on THAT selection
if (process.env.CONS_FILTER) {
  const f = JSON.parse(process.env.CONS_FILTER);
  await p.evaluate((f) => { if (f.symbol) state.symbol = f.symbol; if (f.account) state.account = f.account; if (f.magic) state.magic = f.magic; if (f.from) { $('#fFrom').value = f.from; $('#fFrom').dispatchEvent(new Event('change')); } if (f.to) { $('#fTo').value = f.to; $('#fTo').dispatchEvent(new Event('change')); } syncFilterInputs(); render(); }, f);
  log('selection', JSON.stringify(f), 'CUR', await p.evaluate(() => CUR.length));
}
const out = { meta, errors: errs, filter: process.env.CONS_FILTER || '' }; let t0 = Date.now();
const FEED_FIELDS = `({ key: x.key, a: x.account, m: String(x.magic), sa: x.sa, sm: x.sm, pop: x.pop, lnew: x.lnew, lunv: x.lunv, n: x.n, net: x.arr.reduce((s, t) => s + t.net, 0), ddA: Number.isFinite(x.cddA) ? -x.cddA : null, ddM: Number.isFinite(x.cdd) ? -x.cdd : null,
  ctk: x.ctk, cmn: x.cmn, cfn: x.cfn, ccovn: x.ccovn, ccovd: x.ccovd, cbroad: x.cbroad, cbcov: x.cbcov, copen: x.copen, copnl: x.copnl, copsn: x.copsn, lrt: x.lrt, lrtS: Number.isFinite(x.lrt) ? fmtTimeS(x.lrt) : null, lfad: x.lfad, lfadS: Number.isFinite(x.lfad) ? fmtTimeS(x.lfad) : null, lopen: x.lopen, last: x.last, cmasn: x.cmasn, cmas: x.cmas, cpend: x.cpend })`;
for (const mode of ['grouped', 'split']) {
  const split = mode === 'split'; t0 = Date.now();
  out['feed_' + mode] = await p.evaluate(({ split, FEED_FIELDS }) => {
    const fn = new Function('x', 'return ' + FEED_FIELDS);
    state.tab = 'faders'; SPLIT.fm = split; SPLIT.pop = ''; state.page = {}; renderTab();
    return FD_ROWS.map((x) => { const o = fn(x); for (const k of Object.keys(o)) if (typeof o[k] === 'number' && !Number.isFinite(o[k])) o[k] = null; return o; });
  }, { split, FEED_FIELDS });
  log(mode, 'feed rows', out['feed_' + mode].length, 'ms', Date.now() - t0); t0 = Date.now();
  out['roster_' + mode] = await p.evaluate((split) => {
    state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = split; ROS.q = ''; ROS.only = ''; ROS.term = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = []; renderTab();
    const cards = {};
    for (const c of document.querySelectorAll('.ros-card[data-route]')) {
      const o = { tiles: {}, tips: {}, name: ((c.querySelector('.ros-name') || {}).textContent || ''), badge: [...c.querySelectorAll('.ros-topr .badge')].map((b) => b.textContent).join('|'), masters: ((c.querySelector('.ros-pairs[title^="Masters"]') || {}).textContent || '') };
      for (const t of c.querySelectorAll('.ros-tile')) { const l = (t.querySelector('.label') || {}).textContent; if (!l) continue; o.tiles[l.trim()] = ((t.querySelector('.value') || {}).textContent || '').trim(); o.tips[l.trim()] = t.title || ''; const nt = t.querySelector('.ros-note'); if (nt) o.tiles[l.trim() + ' ·note'] = nt.textContent.trim(); }
      cards[c.getAttribute('data-route')] = o;
    }
    return cards;
  }, split);
  log(mode, 'roster cards', Object.keys(out['roster_' + mode]).length, 'ms', Date.now() - t0); t0 = Date.now();
  await S.excel(outDir + '/workbook_' + mode + '.xlsx'); log(mode, 'workbook saved ms', Date.now() - t0);
}
// Compare in the one-row-per-fader view: pairs of the same receiver account (largest first), an observed fader pair, and two accounts
t0 = Date.now();
out.compare = await p.evaluate(() => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = false; ROS.q = '48761286'; ROS.limit = 10; renderTab();   // builds ROS_CTX (the panel needs it)
  SPLIT.fm = false; const h = document.createElement('div'); document.body.appendChild(h); renderFaders(h, CUR, {}); h.remove();
  const by = new Map(); for (const r of FD_ROWS) { if (!(r.n > 0)) continue; let a = by.get(r.account); if (!a) by.set(r.account, a = []); a.push(r); }
  const pairs = []; for (const [acc, rs] of by) { rs.sort((x, y) => y.n - x.n); if (rs.length >= 2) pairs.push([rs[0].key, rs[1].key]); }
  const obs = FD_ROWS.filter((r) => r.pop === 'observed' && r.n > 0).sort((x, y) => y.n - x.n); if (obs.length >= 2) pairs.push([obs[0].key, obs[1].key]); if (obs.length && FD_ROWS.length) pairs.push([obs[0].key, FD_ROWS.find((r) => r.pop === 'configured' && r.n > 50).key]);
  const res = {};
  for (const [k1, k2] of pairs.slice(0, 60)) {
    ROS.cmp = [k1, k2]; const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;width:1800px'; document.body.appendChild(host);
    try { rosterComparePanel(host, ROS_CTX.byAM); } catch (e) { res[k1 + '~' + k2] = { keys: [k1, k2], error: String(e && e.stack ? e.stack : e).slice(0, 400) }; host.remove(); continue; }
    const rows = {}; for (const tr of host.querySelectorAll('.cmp-table tbody tr')) { const c = [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); if (c[0] && c.length >= 3) rows[c[0]] = [c[1], c[2]]; }
    res[k1 + '~' + k2] = { keys: [k1, k2], rows }; host.remove();
  }
  ROS.cmp = []; return res;
});
log('compare pairs', Object.keys(out.compare).length, 'ms', Date.now() - t0); t0 = Date.now();
out.page_check = await p.evaluate(() => { const C = consistencyRun(); return { sig: C.sig, ms: C.ms, pass: C.pass, fail: C.fail, info: C.info, expected: C.expected, grouped: C.grouped, routes: C.routes, rows: C.rows }; });
log('in-page full check', out.page_check.pass, 'pass', out.page_check.fail, 'fail', out.page_check.info, 'info ms', out.page_check.ms);
out.errors = errs; writeFileSync(outDir + '/surfaces.json', JSON.stringify(out)); log('page errors', errs.length, errs.slice(0, 3));
await S.close();
