// open-position totals of one generation, like for like with the reviewer's route_scope.csv columns (private staging, read only):
//   populated routes (one row per route with closed orders): positions attributed ONCE to the route their own comment names, split by snapshot state (shown / not shown), raw P/L underneath
//   the same positions repeated on every route of a fader (the old magic-level figure)
//   faders with open positions and no closed order in the selection
import { writeFileSync } from 'fs';
import { openStaged } from '/home/user/rttg/mt4-dashboard/tools/verify/stage_drive.mjs';
const [page, gen, out] = process.argv.slice(2);
const S = await openStaged({ page, gen, out: out + '.stage', paging: { recorded: true }, log: () => {}, viewport: { width: 1700, height: 1100 } });
const r = await S.page.evaluate(() => {
  const money2 = (v) => Math.round(v * 100) / 100;
  SPLIT.fm = true; SPLIT.pop = ''; state.tab = 'faders'; renderTab();
  const rows = FD_ROWS.filter((x) => x.n > 0), OIX = rosOpenIndex(); const pass = (l) => l.filter(openPass);
  const acc = { routes: rows.length, withPositions: 0, n: 0, pnl: 0, noPnl: 0, shownN: 0, shownPnl: 0, hiddenN: 0, hiddenPnl: 0, byState: { current: { n: 0, pnl: 0, routes: 0 }, behind: { n: 0, pnl: 0, routes: 0 }, stale: { n: 0, pnl: 0, routes: 0 }, unknown: { n: 0, pnl: 0, routes: 0 } }, repeatedN: 0, repeatedPnl: 0, shownRoutes: 0 };
  const seenTk = new Set(); let dupTk = 0;
  for (const x of rows) {
    const e = x.e, b = OIX.get(e.a + '|' + e.m); if (!b) continue;
    const mine = !rosIsRoute(e) ? pass(b.all) : e._unassigned ? pass(b.un) : pass(b.routes.get(e._pa + '|' + e._pm) || []);
    const whole = pass(b.all); acc.repeatedN += whole.length; for (const o of whole) if (Number.isFinite(o.pnl)) acc.repeatedPnl += o.pnl;
    if (!mine.length) continue; acc.withPositions++;
    const st = rosOpenSnap(e.a).state; let p = 0, nn = 0; for (const o of mine) { if (Number.isFinite(o.pnl)) p += o.pnl; else nn++; const k = o.account + '|' + o.ticket; if (seenTk.has(k)) dupTk++; seenTk.add(k); }
    acc.n += mine.length; acc.pnl += p; acc.noPnl += nn; acc.byState[st].n += mine.length; acc.byState[st].pnl += p; acc.byState[st].routes++;
    if (st === 'current' || st === 'behind') { acc.shownN += mine.length; acc.shownPnl += p; acc.shownRoutes++; } else { acc.hiddenN += mine.length; acc.hiddenPnl += p; }
  }
  // faders with positions and no closed order in the selection
  const expected = new Set(); for (const t of CUR) expected.add(t.account + '|' + t.magic); const cfg = new Set(ROSTER ? ROSTER.faders.map((e) => e.a + '|' + e.m) : []);
  const oo = { faders: [], n: 0, pnl: 0, noPnl: 0, byState: { current: 0, behind: 0, stale: 0, unknown: 0 }, shownN: 0, shownPnl: 0 };
  for (const [k, b] of OIX) if (!expected.has(k) && (cfg.has(k) || b.all.some((o) => faderOf(o).is))) { const pos = pass(b.all); oo.faders.push(k + ' (' + pos.length + ')'); for (const o of pos) { oo.n++; if (Number.isFinite(o.pnl)) oo.pnl += o.pnl; else oo.noPnl++; const st = rosOpenSnap(o.account).state; oo.byState[st]++; if ((st === 'current' || st === 'behind') && Number.isFinite(o.pnl)) { oo.shownN++; oo.shownPnl += o.pnl; } } }
  for (const o of [acc, oo]) for (const k of Object.keys(o)) if (typeof o[k] === 'number') o[k] = money2(o[k]);
  for (const s of Object.values(acc.byState)) s.pnl = money2(s.pnl);
  const cv = covModel(); const gaps = { counts: cv.counts, unmapped: DB.sync.unmapped.map((u) => u.account + (u.profile ? ' (' + u.profile + ')' : '')), notSyncing: cv.hr.filter((r) => r.syncBad).map((r) => r.account + ' ' + r.terminal + ': ' + r.sync), noTrades: [...cv.acc.values()].filter((o) => o.reasons.some((r) => r.kind === 'notrades')).map((o) => o.account) };
  const fresh = (() => { const A = genAgeInfo(); return { level: A.level, built: A.built, feed: A.feed, feedH: A.feedH, text: genAgeText(A) }; })();
  const unmapped2 = null;
  return { gaps, fresh, populated: acc, repeatedFigure: { n: acc.repeatedN, pnl: acc.repeatedPnl }, duplicateTicketsAcrossRoutes: dupTk, openOnly: oo, broader: { n: acc.n + oo.n, pnl: money2(acc.pnl + oo.pnl) }, dbOpen: DB.open.length, openDigest: DB.gen.openDigest };
});
r.errs = S.errs.slice(0, 5); writeFileSync(out, JSON.stringify(r, null, 1)); console.log(JSON.stringify(r, null, 1)); await S.close();
