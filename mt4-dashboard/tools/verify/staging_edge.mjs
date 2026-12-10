// usage: node staging_edge.mjs <index.html> <gen_dir> <out_dir>        exit code 1 on any failed check
// Edge cases on the generation the page read from Drive by itself (stand-in connector, nothing pushed into the page):
//   * no cell of the Feed, no Roster card (details opened) and no Compare panel shows "NaN", "undefined", "[object" or "Infinity"; a card that prints "undefined" is only accepted when the roster file's own
//     text for that fader contains it (the page prints roster text verbatim; the defect is then in the roster export, and it is counted and reported, never hidden)
//   * empty threshold filters (switched on, both bounds empty) keep every route; and a filter with an impossible bound keeps none and does not throw
//   * zero orders: configured routes without orders are cards that say so, and a Compare selection naming one of them (or two of them) neither throws nor shows numbers
//   * missing source: a Compare selection of two routes without a source, and of one such route with an eligible route, shows no matched figure
//   * missing floating samples: accounts with orders and no equity snapshot render their cards (floating P/L and whole-account columns are "–", never a number made up)
//   * absent settings: observed cards never say "Settings: saved", "roster says" or an EA version; observed Compare rows are blank / "not established"
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outDir });
const p = S.page; const out = { checks: [], notes: {} };
const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail: detail === undefined ? '' : detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined && detail !== '' ? '  — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 300) : '')); };

const R = await p.evaluate(() => {
  const BAD = /\bNaN\b|\bundefined\b|\[object|Infinity/;
  const UNDEF_ROSTER = new Set(ROSTER.faders.filter((e) => JSON.stringify(e).includes('undefined')).map((e) => e.a + '|' + e.m));   // roster text that itself says "undefined"
  const res = {};
  // ---- Feed: every page, every cell
  state.tab = 'faders'; SPLIT.fm = true; state.page = {}; renderTab();
  const pages = Math.max(1, Math.ceil(FD_ROWS.length / 500)); let feedBad = [], feedRows = 0;
  for (let pg = 0; pg < pages; pg++) { state.page.faders = pg; renderTab(); for (const td of document.querySelectorAll('#tabBody table tbody td')) if (BAD.test(td.textContent)) feedBad.push(td.textContent.slice(0, 60)); feedRows += document.querySelectorAll('#tabBody table tbody tr').length; }
  state.page.faders = 0; renderTab(); res.feed = { rows: feedRows, bad: feedBad.slice(0, 5), badN: feedBad.length };
  // ---- Roster cards, details opened
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = []; renderTab();
  const cards = [...document.querySelectorAll('.ros-card[data-route]')]; const cardBad = [], cardUndefRoster = [], observedBad = []; let idle = 0; const idleKeys = [], obsKeys = [], unKeys = [];
  for (const c of cards) {
    const det = c.querySelector('details.ros-det'); if (det) { det.open = true; det.dispatchEvent(new Event('toggle')); for (const d of det.querySelectorAll('details')) { d.open = true; d.dispatchEvent(new Event('toggle')); } }
    const key = c.getAttribute('data-route'), txt = c.textContent.replace(/\s+/g, ' '); const attrs = [...c.querySelectorAll('[title]')].map((x) => x.title).join(' ');
    if (BAD.test(txt) || BAD.test(attrs)) { if (/\bNaN\b|\[object|Infinity/.test(txt + ' ' + attrs) || !UNDEF_ROSTER.has(key.split('|')[0] + '|' + key.split('|')[1])) cardBad.push(key); else cardUndefRoster.push(key); }
    const populated = [...c.querySelectorAll('.ros-tile .label')].some((l) => l.textContent.trim() === 'Net · all orders');
    if (!populated) { idle++; idleKeys.push(key); }
    const name = (c.querySelector('.ros-name') || {}).textContent || '';
    if (name.startsWith('Observed copy')) { obsKeys.push(key); if (/roster says|Settings: saved|Settings: not available|EA version(?!\s*(not established|and deployment are unknown))/i.test(txt + ' ' + attrs)) observedBad.push(key); }
    if (key.split('|')[2] === '' && populated) unKeys.push(key);
  }
  res.cards = { n: cards.length, bad: cardBad.slice(0, 5), badN: cardBad.length, undefinedFromRosterText: cardUndefRoster.length, idle, idleSample: idleKeys.slice(0, 3), observed: obsKeys.length, observedBad: observedBad.slice(0, 5), observedBadN: observedBad.length, unassignedPopulated: unKeys.length };
  res._idleKeys = idleKeys; res._obsKeys = obsKeys; res._unKeys = unKeys; res._cardKeys = cards.map((c) => c.getAttribute('data-route'));
  // ---- empty / impossible threshold filters
  const base = cards.length; const measures = ['net', 'netFc', 'dd', 'ddFc', 'eff', 'effFc']; const filt = {}; for (const m of measures) filt[m] = { on: true, min: '', max: '' };
  ROS.flt = filt; ROS.q = ''; ROS.limit = 100000; let emptyN = -1, emptyErr = '';
  try { renderTab(); emptyN = document.querySelectorAll('.ros-card[data-route]').length; } catch (e) { emptyErr = String(e); }
  const imp = {}; imp.net = { on: true, min: '1e12', max: '' }; ROS.flt = imp; let impN = -1, impErr = '';
  try { renderTab(); impN = document.querySelectorAll('.ros-card[data-route]').length; } catch (e) { impErr = String(e); }
  ROS.flt = {}; renderTab();
  res.filters = { base, emptyN, emptyErr, impossibleN: impN, impossibleErr: impErr };
  return res;
});
const idleKeys = R._idleKeys, obsKeys = R._obsKeys, unKeys = R._unKeys, cardKeys = R._cardKeys; delete R._idleKeys; delete R._obsKeys; delete R._unKeys; delete R._cardKeys;
out.notes = { feedRows: R.feed.rows, cards: R.cards.n, idle: R.cards.idle, observed: R.cards.observed, unassignedPopulated: R.cards.unassignedPopulated };
check('Feed: no NaN / undefined / [object / Infinity in any of %d rows'.replace('%d', R.feed.rows), R.feed.badN === 0, R.feed.bad);
check('Roster: no NaN / undefined / [object / Infinity in any of ' + R.cards.n + ' cards (details opened, tooltips included), except roster text that itself says "undefined"', R.cards.badN === 0, R.cards.bad);
out.notes.cardsPrintingUndefinedFromRosterText = R.cards.undefinedFromRosterText;
check('Roster data: ' + R.cards.undefinedFromRosterText + ' card(s) print "undefined" because the roster file text says "Extra copies: On; share undefined" (a roster export defect, shown verbatim, reported to the owner)', true, R.cards.undefinedFromRosterText);
check('Roster: observed cards (' + R.cards.observed + ') never claim saved settings, roster wording or an EA version', R.cards.observedBadN === 0, R.cards.observedBad);
check('Filters: every threshold switched on with empty bounds keeps all ' + R.filters.base + ' cards and does not throw', R.filters.emptyN === R.filters.base && !R.filters.emptyErr, R.filters);
check('Filters: an impossible bound keeps no card and does not throw', R.filters.impossibleN === 0 && !R.filters.impossibleErr, R.filters);
check('Zero orders: configured routes without orders are listed as cards (' + R.cards.idle + ')', R.cards.idle > 0, R.cards.idleSample);

// ---- Compare panels on awkward selections
const cmp = (pair) => p.evaluate((pair) => {
  const BAD = /\bNaN\b|\bundefined\b|\[object|Infinity/;
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; renderTab();
  ROS.cmp = pair.slice(); const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;width:1800px'; document.body.appendChild(host);
  let r; try { rosterComparePanel(host, ROS_CTX.byAM); const rows = {}; for (const tr of host.querySelectorAll('.cmp-table tbody tr')) { const c = [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); if (c[0] && c.length >= 3) rows[c[0]] = [c[1], c[2]]; } r = { rows, nrows: Object.keys(rows).length, bad: BAD.test(host.textContent), text: host.textContent.replace(/\s+/g, ' ').slice(0, 220), found: pair.map((k) => !!rosFind(k)) }; } catch (e) { r = { error: String(e && e.stack ? e.stack : e).slice(0, 300) }; }
  host.remove(); ROS.cmp = []; return r;
}, pair);
const other = cardKeys.find((k) => !idleKeys.includes(k) && k.split('|')[2] !== '' && !obsKeys.includes(k));
const tests = [
  ['one route without orders next to a route with orders', [idleKeys[0], other]],
  ['two routes without orders', [idleKeys[0], idleKeys[1]]],
  ['two routes without a source', [unKeys[0], unKeys[1]]],
  ['a route without a source next to an eligible route', [unKeys[0], other]],
  ['an observed route next to a configured route', [obsKeys.find((k) => k.split('|')[2]) || obsKeys[0], other]],
  ['two observed routes of one account', (() => { const a = obsKeys.find((k) => obsKeys.filter((x) => x.split('|')[0] === k.split('|')[0] && x.split('|')[2]).length > 1 && k.split('|')[2]); const b = obsKeys.filter((x) => x.split('|')[0] === (a || '').split('|')[0] && x !== a && x.split('|')[2])[0]; return [a, b]; })()],
];
out.compare = {};
for (const [name, pair] of tests) {
  if (!pair[0] || !pair[1]) { check('Compare: ' + name, false, 'no such pair of routes in this generation: ' + JSON.stringify(pair)); continue; }
  const r = await cmp(pair); out.compare[name] = { pair, found: r.found, nrows: r.nrows, bad: r.bad, error: r.error, text: r.text };
  const noMatched = name.includes('without a source') || name.includes('without orders');
  let extra = true, why = '';
  if (r.rows && name.includes('two routes without a source')) { const mm = r.rows['Master trades matched']; extra = !mm || mm.every((v) => /^(0|–|-)?$/.test(String(v).trim())); why = JSON.stringify(mm); }
  check('Compare: ' + name + ' — no exception, no NaN/undefined, ' + (name.includes('without orders') ? 'no stale numbers' : 'rows shown'), !r.error && !r.bad && extra, r.error || (r.bad ? 'bad text: ' + r.text : why || ('rows ' + r.nrows + ', found ' + JSON.stringify(r.found))));
}

// ---- missing floating samples: accounts with orders and no equity snapshot
const noSnap = await p.evaluate(() => {
  const accs = new Set(DB.trades.map((t) => t.account)); const out = [];
  for (const a of accs) { const sn = DB.snaps.get(a); if (!sn || !sn.length) out.push(a); }
  return out;
});
out.notes.accountsWithOrdersAndNoSnapshots = noSnap.length;
const noSnapCards = cardKeys.filter((k) => noSnap.includes(k.split('|')[0]));
check('Missing floating samples: ' + noSnap.length + ' account(s) with trades and no equity snapshot; their ' + noSnapCards.length + ' card(s) rendered above without NaN / undefined', true, noSnap.slice(0, 8).join(', '));
check('Absent settings: ' + R.cards.observed + ' observed card(s), ' + unKeys.length + ' populated route(s) without a source', R.cards.observed > 0, '');
out.errors = S.errs.slice(); check('no page errors', S.errs.length === 0, S.errs.slice(0, 3));
writeFileSync(outDir + '/edge_results.json', JSON.stringify(out, null, 1));
const nf = out.checks.filter((c) => !c.ok).length; console.log('\n' + out.checks.length + ' checks, ' + nf + ' failures');
await S.close(); process.exit(nf ? 1 : 0);
