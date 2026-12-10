// usage: node staging_switch.mjs <index.html> <out_dir> <genA> <genB> [genC ...]
// Generation switch on ONE open page. The page opens on genA through the stand-in connector (its own Drive startup path), then the stand-in is pointed at the next
// generation and the page's own "Refresh from Drive" button is pressed, once per further generation. After every step the script records what each listing surface shows:
//   feed keys (all pages), Roster -> Faders card keys + names, the observed entries the page built (ROS_CTX.observed), the header provenance, and what a Compare selection
//   that was made BEFORE the switch does afterwards (a selection naming a route that no longer exists must not throw and must not show stale numbers).
// switch_check.py compares every step with the independent ledger of that generation: the route sets must be exactly the ledger's (observed rows of a route that has no
// orders in the new generation must be gone from Feed, Roster, Compare and the workbook).
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, outDir, ...gens] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen: gens[0], out: outDir });
const p = S.page;

const snapshot = (label) => p.evaluate((label) => {
  const res = { label, provenance: provenance(), manifestUtc: (SOURCE && SOURCE.manifest && SOURCE.manifest.generatedUtc) || '', complete: DB.gen.complete, trades: DB.trades.length, digest: DB.gen.digest };
  const saveTab = state.tab;
  state.tab = 'faders'; SPLIT.fm = true; state.page = {}; renderTab();
  const total = FD_ROWS.length, pages = Math.max(1, Math.ceil(total / 500)); const keys = []; let dup = 0; const seen = new Set();
  for (let pg = 0; pg < pages; pg++) {
    state.page.faders = pg; renderTab();
    const tbl = document.querySelector('#tabBody table'); const heads = [...tbl.querySelectorAll('thead th')].map((th) => th.childNodes[0] ? th.childNodes[0].textContent.trim() : th.textContent.trim());
    for (const tr of tbl.querySelectorAll('tbody tr')) {
      const cells = [...tr.children].map((td) => td.textContent.replace(/\s+/g, ' ').trim()); const o = {}; heads.forEach((h, i) => { o[h] = cells[i]; });
      const a = o['Receiver account'], m = o['Fader (magic)'], sa = o['Source account'], sm = o['Master magic']; if (!a || !m) continue;
      const k = a + '|' + m + '|' + (sa === 'unassigned' || sa === 'all routes' ? '' : sa) + '|' + (sm === '—' || sm === '' ? '' : sm); if (seen.has(k)) dup++; seen.add(k); keys.push(k);
    }
  }
  state.page.faders = 0; res.feed = { total, keys, dup };
  const cmpBefore = ROS.cmp ? ROS.cmp.slice() : [];
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; renderTab();
  const cards = [...document.querySelectorAll('.ros-card[data-route]')];
  res.cards = cards.map((c) => ({ key: c.getAttribute('data-route'), name: (c.querySelector('.ros-name') || {}).textContent || '', populated: !!c.querySelector('.ros-tile .label') && [...c.querySelectorAll('.ros-tile .label')].some((l) => l.textContent.trim() === 'Net · all orders') }));
  res.observed = ROS_CTX && ROS_CTX.observed ? [...ROS_CTX.observed.keys()] : [];
  res.cmpSelection = { before: cmpBefore, after: ROS.cmp ? ROS.cmp.slice() : [] };
  state.tab = saveTab;
  return res;
}, label);

// a Compare selection of an OBSERVED route and a route of the same account, made on the first generation
const pickPair = await p.evaluate(() => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; renderTab();
  const obs = ROS_CTX.observed ? [...ROS_CTX.observed.keys()] : [];
  const cards = [...document.querySelectorAll('.ros-card[data-route]')].map((c) => c.getAttribute('data-route'));
  for (const o of obs) { const a = o.split('|')[0]; const mine = cards.filter((k) => k.split('|')[0] === a && k.split('|')[2] && k.split('|')[1] !== o.split('|')[1] && rosFind(k)); const oc = cards.filter((k) => k.startsWith(o + '|') && k.split('|')[2] && rosFind(k)); if (oc.length && mine.length) return [oc[0], mine[0]]; }
  return null;
});
console.log('compare selection made on generation 1:', pickPair);
const steps = [];
const setCompare = async (pair) => p.evaluate((pair) => { ROS.cmp = pair.slice(); state.tab = 'roster'; renderTab(); }, pair);
const comparePanel = () => p.evaluate(() => {
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;width:1800px'; document.body.appendChild(host);
  let r; try { rosterComparePanel(host, ROS_CTX.byAM); r = { text: host.textContent.replace(/\s+/g, ' ').slice(0, 400), rows: host.querySelectorAll('.cmp-table tbody tr').length }; } catch (e) { r = { error: String(e && e.stack ? e.stack : e).slice(0, 300) }; }
  host.remove(); return r;
});
steps.push(Object.assign(await snapshot('generation 1 (' + gens[0].split('/').slice(-1)[0] + ')'), { gen: gens[0] }));
if (pickPair) { await setCompare(pickPair); steps[0].comparePanel = await comparePanel(); }

for (let i = 1; i < gens.length; i++) {
  S.switchGen(gens[i]);
  const before = await p.evaluate(() => (SOURCE && SOURCE.manifest && SOURCE.manifest.generatedUtc) || '');
  const t0 = Date.now();
  await p.click('#driveBtn');
  let ok = true;
  try {
    await p.waitForFunction((before) => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && DB.gen && DB.gen.complete === true && SOURCE && SOURCE.manifest && SOURCE.manifest.generatedUtc && SOURCE.manifest.generatedUtc !== before, before, { timeout: 900000, polling: 2000 });
  } catch (e) { ok = false; console.log('refresh did not complete:', String(e).slice(0, 160)); }
  const snap = await snapshot('generation ' + (i + 1) + ' (' + gens[i].split('/').slice(-1)[0] + ')');
  snap.gen = gens[i]; snap.refreshMs = Date.now() - t0; snap.refreshCompleted = ok;
  if (pickPair) snap.comparePanel = await comparePanel();
  steps.push(snap);
  console.log('step', i + 1, snap.provenance.generation, 'trades', snap.trades, 'feed', snap.feed.keys.length, 'cards', snap.cards.length, 'observed entries', snap.observed.length, 'refresh ms', snap.refreshMs, 'compare', JSON.stringify(snap.comparePanel || null).slice(0, 160));
}
// workbook of the LAST generation (the observed rows of a vanished route must not be in it)
await p.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = []; renderTab(); });
const xl = await S.excel(outDir + '/switch_last.xlsx');
writeFileSync(outDir + '/switch_surfaces.json', JSON.stringify({ pair: pickPair, steps, errors: S.errs.slice(), connectorErrors: S.calls.errors.slice(0, 5), xlsx: xl }));
console.log('page errors', S.errs.length, S.errs.slice(0, 3), '| connector errors', JSON.stringify(S.calls.errors.slice(0, 3)));
await S.close();
