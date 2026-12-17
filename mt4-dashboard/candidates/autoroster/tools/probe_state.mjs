// What the page shows, separately, on one generation: ACTIVITY (accounts and routes with a recent closed trade), COVERAGE, CURRENT FLOATING P/L (only snapshots that are current or behind), UNRESOLVED tickets, HELD saved-profile streams,
// the open-positions evidence per account, and the exceptions the export lists. Read-only; one browser job.
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node probe_state.mjs <page.html> <gen dir> <out.json> [--switch-off]
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from '../../../tools/verify/stage_drive.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
const OFF = process.argv.includes('--switch-off');
mkdirSync(outFile + '.work', { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 }, initScript: OFF ? "try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) {}" : undefined });
const r = await S.page.evaluate(() => {
  const out = { build: DASH_BUILD, gen: DB.gen && DB.gen.manifest, switch: AUTOROSTER_ON ? 'on' : 'off' };
  const ref = Math.max(...DB.trades.slice(-2000).map((t) => t.closeTime).filter(Number.isFinite));
  const last = new Map(); for (const t of DB.trades) { if (!(t.closeTime <= last.get(t.account))) last.set(t.account, t.closeTime); }
  const h = (ms) => (ref - ms) / 3600000;
  out.activity = { accounts: DB.accounts.size, closedTrades: DB.trades.length, newestClose: new Date(ref).toISOString().slice(0, 19), accountsWithTradeLast24h: [...last].filter(([, ms]) => h(ms) <= 24).length, accountsWithTradeLast7d: [...last].filter(([, ms]) => h(ms) <= 168).length, accountsQuietOver7d: [...last].filter(([, ms]) => h(ms) > 168).length };
  const ev = openEvidence(), st = {}, fl = { behind: 0, stale: 0 }; for (const x of ev.accounts.values()) { st[x.state] = (st[x.state] || 0) + 1; if (x.stale) fl.stale++; else if (x.behind) fl.behind++; }
  out.openEvidence = { fileReceived: ev.fileReceived, fileRows: ev.fileRows, recordsFromBuild: ev.selection.present, accountsByState: st, flags: fl };
  const snaps = { current: 0, behind: 0, stale: 0, unknown: 0 }; for (const a of DB.accounts.keys()) snaps[rosOpenSnap(a).state]++;
  let shownPnl = 0, shownN = 0, hiddenN = 0; const openBy = new Map(); for (const o of DB.open) { const k = rosOpenSnap(o.account).state; if (k === 'current' || k === 'behind') { shownN++; if (Number.isFinite(o.pnl)) shownPnl += o.pnl; } else hiddenN++; }
  out.currentFloating = { snapshotStatesOfAccounts: snaps, positionsShown: shownN, floatingPnLOfShown: Math.round(shownPnl * 100) / 100, positionsInStaleOrUnknownSnapshots: hiddenN, note: 'snapshot floating P/L only; it is not a route drawdown (no figure is inferred from closed results)' };
  out.closedTicketsInOpenInventory = { excludedRows: DB.openGhost || 0, accounts: [...new Set((DB.openGhostRows || []).map((g) => g.account))].length };
  let unassigned = 0, copies = 0, noRef = 0; for (const t of DB.trades) { if (/#[A-Za-z]*\d{6,}\s*(\[(sl|tp|so)\])?$/i.test(t.comment || '')) { copies++; if (!srcOf(t)) unassigned++; } else if (/MP|#/.test(t.comment || '') && /#\s*$/.test(t.comment || '')) noRef++; }
  const q = typeof pendingModel === 'function' ? pendingModel() : null;
  out.unresolved = { copyOrdersWithNoMasterTicketInTheData: unassigned, copyOrders: copies, pendingHistoricalReferences: q && q.Q ? q.Q.total : null, pendingState: q ? q.state : null };
  const V = AR.view; out.heldStreams = V && V.on ? { installations: V.counts.streams, read: V.counts.ok, held: (V.streams || []).filter((s) => s.status === 'held').length, waiting: (V.streams || []).filter((s) => /wait/i.test(s.status || '')).length, reviewLines: V.review.length, newStrategies: V.adds.length, changedSets: V.changes.length, detachments: (V.absent || []).length } : null;
  COV = null; const csv = exceptionsCsv().split(/\r?\n/).filter(Boolean).slice(1).map((l) => l.split(',')[0]); const c = {}; for (const t of csv) c[t] = (c[t] || 0) + 1; out.exceptionsExport = Object.fromEntries(Object.entries(c).sort());
  return out;
});
writeFileSync(outFile, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
console.log('page errors:', S.errs.length, S.errs.slice(0, 2));
await S.close();
