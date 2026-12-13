// usage: node digest_compare.mjs <index.html> <gen_dir> <out.json>
// Loads the real generation through the page's own Drive loader and writes what the load produced, so two builds can be compared with `diff`:
// the generation digest and counts, the per-file report (rows / new trades / duplicates / non-market rows of EVERY file), money per account and per account+magic, the Feed totals
// (stats of the unfiltered trades) and the conflicts. A loader change must not move any of these.
import { writeFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {} });
const r = await S.page.evaluate(() => {
  const r2 = (v) => Math.round(v * 100) / 100, acc = {}, am = {};
  for (const t of DB.trades) { const a = acc[t.account] || (acc[t.account] = { n: 0, net: 0 }); a.n++; a.net += t.net; const k = t.account + '|' + t.magic; const b = am[k] || (am[k] = { n: 0, net: 0 }); b.n++; b.net += t.net; }
  for (const o of [acc, am]) for (const k of Object.keys(o)) o[k].net = r2(o[k].net);
  const st = stats(DB.trades);
  return {
    gen: { digest: DB.gen.digest, openDigest: DB.gen.openDigest, trades: DB.gen.trades, open: DB.gen.open, files: DB.gen.files, manifest: DB.gen.manifest, archive: DB.gen.archive, complete: DB.gen.complete, market: DB.gen.market, declared: DB.gen.declared,
      archiveOnly: DB.gen.archiveOnly, archiveOnlyNet: r2(DB.gen.archiveOnlyNet), archiveFiles: DB.gen.archiveFiles, conflicts: DB.gen.conflicts, orphans: DB.gen.orphans, problems: (DB.gen.problems || []).map((p) => p.level + ': ' + p.text) },
    files: DB.files.map((f) => [f.name, f.id, f.kind, f.rows, f.added, f.dups, f.other, f.listed, !!f.arch, f.note || '']).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    accounts: Object.fromEntries(Object.entries(acc).sort()), accountMagic: Object.fromEntries(Object.entries(am).sort()),
    stats: { n: st.n, net: r2(st.net), wins: st.wins, losses: st.losses, maxDD: r2(st.maxDD), pf: st.pf }, other: DB.other, fixedComments: DB.fixedComments, conflicts: CONFLICTS.slice(0, 50), conflictN: CONFLICT_N,
    snaps: [...DB.snaps].map(([a, l]) => [a, l.length]).sort(), open: DB.open.length, status: DB.status.size, sync: { terminals: DB.sync.terminals.size, unmapped: DB.sync.unmapped.map((u) => u.account + '/' + u.profile).sort() }, accountsMap: DB.accounts.size,
  };
});
writeFileSync(outFile, JSON.stringify(r, null, 1));
// candidate builds only: what the coverage panel counts for this generation (kept out of the file above, which must be identical between builds)
const cov = await S.page.evaluate(() => (typeof covModel !== 'function' ? null : (() => { const c = covModel(); return { counts: c.counts, unmapped: DB.sync.unmapped.map((u) => u.account + '/' + u.profile), notSyncing: c.hr.filter((x) => x.syncBad).map((x) => x.terminal + ' ' + x.account + ': ' + x.sync), flagged: [...c.acc.values()].map((o) => o.account + ': ' + o.reasons.map((x) => x.kind).join('+')), cutoff: fmtTimeS(c.cutoff), manifest: DB.gen.manifest }; })()));
if (cov) { writeFileSync(outFile + '.coverage.json', JSON.stringify(cov, null, 1)); console.log('coverage', JSON.stringify(cov.counts), 'unmapped', cov.unmapped.join(',')); }
console.log('digest', r.gen.digest, 'trades', r.gen.trades, 'files', r.files.length, 'accounts', Object.keys(r.accounts).length, 'complete', r.gen.complete);
await S.close();
