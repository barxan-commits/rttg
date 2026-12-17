// usage: node staging_release.mjs <index.html> <gen_dir> <out_dir> [cutoffDate cutoffTime] [fromDate]
// Four-surface collection on the generation the page itself read from Google Drive (see stage_drive.mjs): the page is opened with NO data pushed into it.
//   feed    = Feed / Faders tab, one row per route                      roster  = Roster -> Faders -> one row per fader <-> master: card tiles + opened sections
//   compare = Roster Compare panel for pairs of routes of one receiver account (every eligible route is in at least one pair)
//   xlsx    = the workbook Export Excel saves for EVERY route (workbook.xlsx; above 150,000 child orders the page leaves out the Tickets sheet by design) and, to read the
//             tickets behind every route back as well, one workbook per receiver account (workbook_<account>.xlsx, each below that limit)
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outDir, cutDate, cutTime, fromDate] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outDir });
const p = S.page;
const applyFilter = async (p) => {
  if (!(cutDate || fromDate)) return;
  await p.evaluate(({ f, t, tt }) => { if (f) $('#fFrom').value = f; if (t) $('#fTo').value = t; if (tt && $('#fToTime')) $('#fToTime').value = tt; $('#fFrom').dispatchEvent(new Event('change')); $('#fTo').dispatchEvent(new Event('change')); if ($('#fToTime')) $('#fToTime').dispatchEvent(new Event('change')); }, { f: fromDate || '', t: cutDate || '', tt: cutTime || '' });
  await p.waitForTimeout(800);
};
await applyFilter(p);
const out = { meta: S.meta, state: await p.evaluate(() => ({ from: state.from, to: state.to, toTime: state.toTime || '' })), feed: {}, roster: {}, compare: {}, errors: [], timings: {} };
const tick = (k, t0) => { out.timings[k] = Date.now() - t0; console.log(k, 'ms', out.timings[k]); };

// ---------------- A. Feed / Faders
let t0 = Date.now();
out.feed = await p.evaluate(() => {
  state.tab = 'faders'; SPLIT.fm = true; state.page = {}; renderTab();
  const total = FD_ROWS.length, pages = Math.max(1, Math.ceil(total / 500));   // the table shows 500 rows per page: read every page
  let heads = [], tips = {}; const rows = {}; let dupKeys = 0, shown = 0;
  for (let pg = 0; pg < pages; pg++) {
    state.page.faders = pg; renderTab();
    const tbl = document.querySelector('#tabBody table'); const hth = [...tbl.querySelectorAll('thead th')];
    heads = hth.map((th) => th.childNodes[0] ? th.childNodes[0].textContent.trim() : th.textContent.trim()); heads.forEach((h, i) => { if (hth[i] && hth[i].title) tips[h] = hth[i].title; });
    for (const tr of tbl.querySelectorAll('tbody tr')) {
      const cells = [...tr.children].map((td) => td.textContent.replace(/\s+/g, ' ').trim()); const o = {}; heads.forEach((h, i) => { o[h] = cells[i]; });
      const a = o['Receiver account'], m = o['Fader (magic)'], sa = o['Source account'], sm = o['Master magic'];
      if (!a || !m) continue; shown++;
      const key = a + '|' + m + '|' + (sa === 'unassigned' || sa === 'all routes' ? '' : sa) + '|' + (sm === '—' || sm === '' ? '' : sm);
      if (rows[key]) dupKeys++; rows[key] = o;
    }
  }
  state.page.faders = 0; renderTab();
  return { heads, rows, tips, total, pages, shown, dupKeys };
});
console.log('feed rows', Object.keys(out.feed.rows).length, 'of', out.feed.total, 'in', out.feed.pages, 'pages · duplicate keys', out.feed.dupKeys); tick('feed', t0);

// ---------------- B. Roster -> Faders (one row per fader <-> master)
// Every card is read, and so is the card COUNT and any route key that appears on more than one card (the dictionary below would hide a duplicate): release_table.py fails a duplicate.
t0 = Date.now();
const ros = await p.evaluate(() => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = []; renderTab();
  const cards = {}; const dups = []; const want = /^(Loss captured|Matched trades|Missing copies)/; const all = [...document.querySelectorAll('.ros-card[data-route]')];
  const txt = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  for (const c of all) {
    const o = { tiles: {}, tips: {}, cls: {}, rows: [], name: txt(c.querySelector('.ros-name')), chips: [...c.querySelectorAll('.ros-chip')].map(txt) };
    for (const t of c.querySelectorAll('.ros-tile')) { const l = t.querySelector('.label').textContent.trim(); o.tiles[l] = t.querySelector('.value').textContent.trim(); o.tips[l] = t.title || ''; o.cls[l] = t.className + ' | ' + t.querySelector('.value').className; }
    const det = c.querySelector('details.ros-det');
    if (det) { det.open = true; det.dispatchEvent(new Event('toggle')); for (const d of det.querySelectorAll('details')) { const sm = d.querySelector('summary'); if (sm && want.test(sm.textContent)) { d.open = true; d.dispatchEvent(new Event('toggle')); } } }
    for (const tr of c.querySelectorAll('details.ros-det tr')) { const cells = [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); if (cells.length >= 2 && cells[0]) o.rows.push([cells[0], cells.slice(1)]); }
    const k = c.getAttribute('data-route'); if (cards[k]) dups.push(k); cards[k] = o;
  }
  return { cards, meta: { count: all.length, unique: Object.keys(cards).length, dups } };
});
out.roster = ros.cards; out.rosterMeta = ros.meta;
console.log('roster cards', ros.meta.count, 'unique', ros.meta.unique, 'duplicates', ros.meta.dups.length); tick('roster', t0);

// ---------------- C. Compare: pairs of routes of the same receiver account
t0 = Date.now();
const pairs = await p.evaluate(() => {
  const by = new Map();
  for (const r of FD_ROWS) { if (!r.sa || r.sa === 'unassigned' || r.sa === 'all routes' || !(r.n > 0) || !rosFind(r.key)) continue; const k = r.account; let a = by.get(k); if (!a) by.set(k, a = []); a.push(r); }
  const pr = [];
  for (const [acc, rs] of by) { rs.sort((x, y) => y.n - x.n || (x.key < y.key ? -1 : 1)); for (let i = 0; i < rs.length; i += 2) { const a = rs[i], bb = rs[i + 1] || rs[0]; if (a.key !== bb.key) pr.push([a.key, bb.key]); } }
  // routes WITHOUT a source (the missing-source rows): not eligible for the comparison rules, but the panel can still be opened on them (the Compare button is on every card), so every one of
  // them is put side by side with another route of its account (an eligible one when there is one) and must show its own numbers and no matched figure
  const un = new Map();
  for (const r of FD_ROWS) { if (r.sa !== 'unassigned' || !(r.n > 0) || !rosFind(r.key)) continue; let a = un.get(r.account); if (!a) un.set(r.account, a = []); a.push(r); }
  for (const [acc, rs] of un) { rs.sort((x, y) => y.n - x.n || (x.key < y.key ? -1 : 1)); const elig = (by.get(acc) || [])[0]; for (let i = 0; i < rs.length; i += 2) { const a = rs[i], bb = rs[i + 1] || elig; if (bb && a.key !== bb.key) pr.push([a.key, bb.key]); } }
  return pr;
});
console.log('compare pairs to build', pairs.length);
const first = pairs.length ? pairs[0][0].split('|')[1] : '';
await p.evaluate((q) => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = q; ROS.limit = 10; renderTab(); }, first);   // builds ROS_CTX.byAM (the panel needs it)
const cmp = {}; const CH = 40;
for (let i = 0; i < pairs.length; i += CH) {
  Object.assign(cmp, await p.evaluate((pairs) => {
    const res = {};
    for (const [k1, k2] of pairs) {
      ROS.cmp = [k1, k2]; const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;width:1800px'; document.body.appendChild(host);
      try { rosterComparePanel(host, ROS_CTX.byAM); } catch (e) { res[k1 + '~' + k2] = { keys: [k1, k2], error: String(e && e.stack ? e.stack : e).slice(0, 400) }; host.remove(); continue; }
      const heads = [...host.querySelectorAll('.cmp-table thead th')].map((th) => th.textContent.trim().slice(0, 80));
      const rows = {}; for (const tr of host.querySelectorAll('.cmp-table tbody tr')) { const c = [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); if (c[0] && c.length >= 3) rows[c[0]] = [c[1], c[2]]; }
      res[k1 + '~' + k2] = { keys: [k1, k2], heads, rows }; host.remove();
    }
    ROS.cmp = []; return res;
  }, pairs.slice(i, i + CH)));
  if ((i / CH) % 5 === 0) console.log('  compare', Math.min(i + CH, pairs.length), '/', pairs.length);
}
out.compare = cmp;
console.log('compare pairs', Object.keys(out.compare).length, 'thrown', Object.values(out.compare).filter((x) => x.error).length); tick('compare', t0);

// ---------------- D. saved Excel: every route, then one workbook per receiver account (the Tickets sheet is only written below 150,000 child orders)
// The renderer that built 1,151 roster cards, the compare tables and the opened sections is released first and the Excel files are saved from a FRESH page on the same generation (STAGE_ONE_PAGE=1 keeps the
// old single-page behaviour): on the real generations the first page alone reaches 8-12 GB and the browser was killed for memory between two per-account workbooks. A garbage collection runs before every save.
const errs1 = S.errs.slice(), cerr1 = S.calls.errors.slice(), calls1 = { search: S.calls.search.length, download: S.calls.download.length };
let X = S, pX = p;
if (process.env.STAGE_ONE_PAGE !== '1') {
  writeFileSync(outDir + '/surfaces.partial.json', JSON.stringify({ ...out, errors: errs1 }));
  await S.close();
  X = await openStaged({ page: pagePath, gen, out: outDir }); pX = X.page; await applyFilter(pX);
  out.freshPageForExcel = true; console.log('fresh page for the Excel files:', X.meta.provenance.generation, X.meta.trades, 'trades');
}
const gc = async () => { try { const c = await X.ctx.newCDPSession(pX); await c.send('HeapProfiler.collectGarbage'); await c.detach(); } catch (e) { /* GC is a courtesy */ } };
t0 = Date.now();
await pX.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = []; renderTab(); });
await gc();
out.xlsxName = await X.excel(outDir + '/workbook.xlsx');
console.log('saved', out.xlsxName); tick('xlsx all routes', t0);
t0 = Date.now();
const accts = [...new Set(Object.keys(out.roster).map((k) => k.split('|')[0]))].sort();
out.chunks = {};
for (const a of accts) {
  await pX.evaluate((a) => { ROS.q = a; ROS.limit = 100000; renderTab(); }, a);
  const shown = await pX.evaluate(() => [...document.querySelectorAll('.ros-card[data-route]')].map((c) => c.getAttribute('data-route')));
  out.chunks[a] = { file: 'workbook_' + a + '.xlsx', routes: shown.length, foreign: shown.filter((k) => k.split('|')[0] !== a).length };
  await gc();
  await X.excel(outDir + '/workbook_' + a + '.xlsx');
}
tick('xlsx per account (' + accts.length + ')', t0);
out.errors = errs1.concat(X === S ? [] : X.errs.slice());
const connErr = cerr1.concat(X === S ? [] : X.calls.errors);
writeFileSync(outDir + '/surfaces.json', JSON.stringify(out));
console.log('page errors', out.errors.length, out.errors.slice(0, 3), '| connector errors', JSON.stringify(connErr.slice(0, 3)));
await X.close();
