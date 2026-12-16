// Loads a replay generation through the page's own Drive loader, then compares what the roster overlay classified with what the dated evidence says.
// usage: PLAYWRIGHT_PATH=... node check_overlay.mjs <page.html> <gen dir> <expected_overlay.json> <out.json>
import { writeFileSync, readFileSync } from 'fs';
import { openStaged } from '/home/user/rttg/mt4-dashboard/tools/verify/stage_drive.mjs';
const [pagePath, gen, expectedFile, outFile] = process.argv.slice(2);
const expected = JSON.parse(readFileSync(expectedFile, 'utf8'));
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 2000, height: 1000 } });
const p = S.page;
const v = await p.evaluate(() => {
  const V = AR.view || {}; const out = { on: !!V.on, counts: V.counts, err: AR.err, warn: AR.warn };
  out.adds = (V.adds || []).map((z) => ({ account: z.e.a, magic: z.e.m, role: z.role, state: z.info.state, first: z.info.first, expert: z.info.expert, src: z.e.src || '', t: z.e.t }));
  out.changes = (V.changes || []).flatMap((z) => z.info.changes.map((c) => ({ account: z.e.a, magic: z.e.m, role: z.role, field: c.field, from: c.from, to: c.to })));
  out.review = (V.review || []).map((z) => ({ account: z.account, magic: z.magic, reasons: z.reasons, terminal: z.terminal }));
  out.absent = (V.absent || []).map((z) => ({ account: z.e.a, magic: z.e.m, role: z.role, state: z.info.state, registryOnly: !!z.info.registryOnly }));
  out.streams = (V.streams || []).map((s) => ({ terminal: s.terminal, account: s.account, status: s.status, snapshots: s.snapshots, last: s.last, partial: s.partial, blind: s.blind }));
  out.rosterCounts = { faders: ROSTER.faders.length, masters: ROSTER.masters.length, copiers: ROSTER.copiers.length, base: AR.base ? [AR.base.faders.length, AR.base.masters.length, AR.base.copiers.length] : null };
  return out;
});
const key = (a, m) => a + '|' + m;
const exAdds = new Set(expected.adds.map((x) => key(x.account, x.magic))), gotAdds = new Set(v.adds.map((x) => key(x.account, x.magic)));
const exChg = new Set(expected.changes.map((x) => key(x.account, x.magic)));
const gotChgIds = new Set(v.changes.map((x) => key(x.account, x.magic)));
const exRev = new Map(); for (const r of expected.review) { const k = key(r.account, r.magic || ''); exRev.set(k, (exRev.get(k) || 0) + 1); }
const gotRev = new Map(); for (const r of v.review) { const k = key(r.account, r.magic || ''); gotRev.set(k, (gotRev.get(k) || 0) + 1); }
const diffSet = (a, b) => [...a].filter((x) => !b.has(x));
const res = {
  loaded: v.on, counts: v.counts, err: v.err, warn: v.warn, rosterCounts: v.rosterCounts,
  adds: { expected: exAdds.size, got: gotAdds.size, missing: diffSet(exAdds, gotAdds), extra: diffSet(gotAdds, exAdds) },
  // an evidence 'review_version' row is a change only where the saved EA name or source list differs from the research roster (the evidence says which)
  changes: { expectedRows: expected.changes.length, gotIdentities: gotChgIds.size, labelDiffIds: expected.changes.filter((x) => x.labelDiff || x.sourceDiff).length, gotFields: Object.fromEntries(Object.entries(v.changes.reduce((m, c) => { m[c.field] = (m[c.field] || 0) + 1; return m; }, {}))), notInEvidence: diffSet(gotChgIds, exChg) },
  review: { expected: expected.review.length, got: v.review.length, missing: [...exRev].filter(([k, n]) => (gotRev.get(k) || 0) < n).map(([k]) => k), extra: [...gotRev].filter(([k, n]) => (exRev.get(k) || 0) < n).map(([k]) => k) },
  absent: { n: v.absent.length, byState: v.absent.reduce((m, z) => { const k = z.state + (z.registryOnly ? '/registry' : ''); m[k] = (m[k] || 0) + 1; return m; }, {}) },
  streams: v.streams.reduce((m, s) => { m[s.status] = (m[s.status] || 0) + 1; return m; }, {}),
  errors: S.errs.slice(0, 5),
};
writeFileSync(outFile, JSON.stringify({ res, detail: v }, null, 1));
console.log(JSON.stringify(res, null, 1));
await S.close();
