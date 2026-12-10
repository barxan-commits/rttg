// usage: node staging_cross.mjs <index.html> <gen_dir> <out_dir> [accountA:accountB | routeKeyA~routeKeyB ...]
// Cross-account Compare on the generation the page itself read from Google Drive (stage_drive.mjs). Every named pair puts the largest eligible route (roster fader with
// orders and an assigned master) of each account side by side in the Roster Compare panel; without arguments a spread of pairs is chosen from the data: the T15 account
// (48753031) against the account with the earliest first data, the latest first data, the earliest last data and the most orders, plus pairs between those, and one pair
// with NO common window when one exists. (All 1,378 pairs would need one independent ledger run each.)
// The panel counts the orders of both inside the COMMON window of the two accounts; this script saves the rows it shows, the window the dashboard used and its text.
// cross_compare_check.py derives the common window from the data files (snapshots first..last widened by the trades) and checks every number against the ledger of that window.
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outDir, ...named] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outDir });
const p = S.page;
const out = await p.evaluate((named) => {
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = ''; ROS.only = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = []; renderTab();
  state.tab = 'faders'; SPLIT.fm = true; renderTab();   // builds FD_ROWS (the route table of the Faders tab)
  const by = new Map();
  for (const r of FD_ROWS) { if (!r.sa || r.sa === 'unassigned' || r.sa === 'all routes' || !(r.n > 0) || !rosFind(r.key)) continue; let a = by.get(r.account); if (!a) by.set(r.account, a = []); a.push(r); }
  const accs = [...by.keys()].sort(); const top = (a) => by.get(a).slice().sort((x, y) => y.n - x.n || (x.key < y.key ? -1 : 1))[0];
  const cov = {}; for (const a of accs) cov[a] = rosCoverage([a]);
  let pairsA = []; const explicit = [];
  if (named.length) { for (const s of named) { if (s.includes('~')) explicit.push(s.split('~')); else pairsA.push(s.split(':')); } }   // 'accountA:accountB' = the largest route of each; 'keyA~keyB' = those two routes
  else {
    const T15 = '48753031'; const ok = accs.filter((a) => cov[a]);
    const pick = (f) => ok.slice().sort(f)[0];
    const earliestLo = pick((x, y) => cov[x].lo - cov[y].lo), latestLo = pick((x, y) => cov[y].lo - cov[x].lo), earliestHi = pick((x, y) => cov[x].hi - cov[y].hi), mostOrders = pick((x, y) => by.get(y).reduce((s, r) => s + r.n, 0) - by.get(x).reduce((s, r) => s + r.n, 0));
    const mid = ok[Math.floor(ok.length / 3)], mid2 = ok[Math.floor(ok.length * 2 / 3)];
    const cand = [[T15, earliestLo], [T15, latestLo], [T15, earliestHi], [T15, mostOrders], [earliestLo, latestLo], [earliestHi, mostOrders], [mid, mid2]];
    let none = null; for (const a of ok) { for (const b of ok) if (a < b && !rosCoverage([a, b])) { none = [a, b]; break; } if (none) break; }
    if (none) cand.push(none);
    const seen = new Set(); for (const [a, b] of cand) { if (!a || !b || a === b || !by.has(a) || !by.has(b)) continue; const k = [a, b].sort().join(':'); if (!seen.has(k)) { seen.add(k); pairsA.push([a, b]); } }
  }
  const pairs = pairsA.filter(([a, b]) => by.has(a) && by.has(b)).map(([a, b]) => [top(a).key, top(b).key]).concat(explicit.filter(([k1, k2]) => rosFind(k1) && rosFind(k2)));
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = pairs.length ? pairs[0][0].split('|')[1] : ''; ROS.limit = 10; ROS.flt = {}; renderTab();   // builds ROS_CTX.byAM
  const res = [];
  for (const [k1, k2] of pairs) {
    const a1 = k1.split('|')[0], a2 = k2.split('|')[0]; const w = rosWindow([a1, a2]);
    const rec = { keys: [k1, k2], accounts: [a1, a2], win: w.win, cov: w.cov, own: [rosCoverage([a1]), rosCoverage([a2])] };
    ROS.cmp = [k1, k2]; const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;width:1800px'; document.body.appendChild(host);
    try {
      rosterComparePanel(host, ROS_CTX.byAM); const rows = {};
      for (const tr of host.querySelectorAll('.cmp-table tbody tr')) { const c = [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); if (c[0] && c.length >= 3) rows[c[0]] = [c[1], c[2]]; }
      rec.rows = rows; rec.text = (host.querySelector('.cmp-table') || host).textContent.replace(/\s+/g, ' ').slice(0, 0);
    } catch (e) { rec.error = String(e && e.stack ? e.stack : e).slice(0, 400); }
    host.remove(); res.push(rec);
  }
  ROS.cmp = []; return { sample: !named.length || true, accountsWithEligibleRoutes: accs.length, pairs: res };
}, named);
out.errors = S.errs.slice(); out.meta = S.meta;
writeFileSync(outDir + '/cross_surfaces.json', JSON.stringify(out));
console.log('cross pairs', out.pairs.length, 'thrown', out.pairs.filter((x) => x.error).length, 'page errors', S.errs.length, S.errs.slice(0, 2));
for (const r of out.pairs) console.log(' ', r.keys.join(' ~ '), r.win ? new Date(r.win[0]).toISOString() + ' -> ' + new Date(r.win[1]).toISOString() : 'no common window');
await S.close();
