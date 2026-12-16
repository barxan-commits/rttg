// Can changing today's configuration rewrite historical results? On a REAL generation the page attributes every closed copy order to its source trade (account, ticket, magic) with the roster switch ON
// (saved profile overlay: new settings, new source lists) and OFF (research roster only). This dumps the attribution of every copy order and the route totals; compare_history.mjs compares two dumps.
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node check_history_immutable.mjs <page.html> <gen dir> <out.json> [--switch-off]
import { writeFileSync, mkdirSync } from 'fs';
import { createHash } from 'crypto';
import { openStaged } from '../../../tools/verify/stage_drive.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
const OFF = process.argv.includes('--switch-off');
mkdirSync(outFile + '.work', { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 }, initScript: OFF ? "try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) {}" : undefined });
const dump = await S.page.evaluate(() => {
  const lines = [], byRoute = new Map();
  for (const t of DB.trades) {
    const s = srcOf(t); if (!s) continue;
    lines.push(t.account + '|' + t.ticket + '|' + t.openTime + ' -> ' + s.account + '|' + s.ticket + '|' + s.magic);
    const k = t.account + '|' + t.magic + ' <- ' + s.account + '|' + s.magic; let o = byRoute.get(k); if (!o) byRoute.set(k, o = { n: 0, net: 0 }); o.n++; o.net += t.net;
  }
  lines.sort();
  const firstObs = (typeof AR !== 'undefined' && AR.srcTL) ? (() => { let m = Infinity; for (const v of AR.srcTL.values ? AR.srcTL.values() : []) for (const e of (Array.isArray(v) ? v : [])) if (e && Number.isFinite(e.from) && e.from > -Infinity && e.from < m) m = e.from; return Number.isFinite(m) ? m : null; })() : null;
  const srcChanges = (AR && AR.view && AR.view.changes ? AR.view.changes : []).flatMap((z) => (z.info && z.info.changes ? z.info.changes : []).filter((c) => /source/i.test(c.field)).map((c) => ({ role: z.role, m: z.e && z.e.m, a: z.e && z.e.a, field: c.field, from: c.from, to: c.to })));
  return { n: DB.trades.length, copies: lines.length, lines, routes: [...byRoute].sort((a, b) => (a[0] < b[0] ? -1 : 1)), on: AUTOROSTER_ON, overlay: !!(AR.view && AR.view.on), firstObsMs: firstObs, srcChanges, gen: DB.gen && DB.gen.manifest };
});
const sha = createHash('sha256').update(dump.lines.join('\n')).digest('hex');
writeFileSync(outFile, JSON.stringify({ ...dump, attributionSha256: sha }));
console.log('switch', dump.on ? 'ON' : 'OFF', 'overlay', dump.overlay, '· trades', dump.n, '· attributed copy orders', dump.copies, '· routes', dump.routes.length, '· attribution sha256', sha.slice(0, 16), '· source-list changes', dump.srcChanges.length);
console.log(JSON.stringify(dump.srcChanges.slice(0, 8)));
await S.close();
