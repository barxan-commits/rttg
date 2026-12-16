// Read-only evidence for the classification cases of the saved-profile roster (audit of v162-a, Fix 6), taken from the closed trades of ONE generation through the page's own link resolver.
// For each case it lists what the TRADES show (orders, comment kinds, source accounts and magics of the copies, copies of its tickets by other accounts). It decides nothing and writes nothing but a JSON file.
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node classification_evidence.mjs <page.html> <gen dir> <out.json>
import { writeFileSync, mkdirSync } from 'fs';
import { openStaged } from '../tests/page/lib/driver.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
mkdirSync(outFile + '.work', { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1600, height: 900 } });
const cases = {
  T99: { account: '48750213', magics: Array.from({ length: 12 }, (_, i) => String(19033501 + i)) },
  T3: { account: '48735541', magics: ['1781072'] },
  T36: { account: '48765100', magics: ['4104063', '4104064'] },
  T33: { account: '48763182', magics: null },
  T15: { account: '48753031', magics: ['7667'] },
};
const res = await S.page.evaluate((cases) => {
  const out = {};
  const closed = DB.trades;
  const byAM = new Map(); for (const t of closed) { const k = t.account + '|' + t.magic; let a = byAM.get(k); if (!a) byAM.set(k, a = []); a.push(t); }
  const kinds = (arr) => { const o = { copies: 0, extra: 0, pw: 0, plain: 0 }; for (const t of arr) { const f = faderOf(t); if (!f.is) o.plain++; else if (f.extra) o.extra++; else if (f.pw) o.pw++; else o.copies++; } return o; };
  const srcAccounts = (arr) => { const m = {}; let unresolved = 0; for (const t of arr) { const f = faderOf(t); if (!f.is || !f.master) continue; const s = srcOf(t); if (!s) { unresolved++; continue; } const k = s.account + '|' + s.magic; m[k] = (m[k] || 0) + 1; } return { bySource: m, unresolved }; };
  // copies of this account's tickets by OTHER accounts (a master with observed children)
  const children = (account, magics) => { const set = new Set(); const mine = new Set(); for (const t of closed) if (t.account === account && (!magics || magics.includes(t.magic))) mine.add(t.ticket); const byAcc = {}; for (const t of closed) { if (t.account === account) continue; const f = faderOf(t); if (!f.is || !f.master) continue; if (mine.has(f.master)) { const s = srcOf(t); if (s && s.account === account) { const k = t.account + '|' + t.magic; byAcc[k] = (byAcc[k] || 0) + 1; } } } return byAcc; };
  for (const [name, c] of Object.entries(cases)) {
    const mags = c.magics || [...new Set(closed.filter((t) => t.account === c.account).map((t) => t.magic))];
    const per = {}; for (const m of mags) { const arr = byAM.get(c.account + '|' + m) || []; per[m] = { n: arr.length, first: arr.length ? Math.min(...arr.map((t) => t.closeTime)) : null, last: arr.length ? Math.max(...arr.map((t) => t.closeTime)) : null, kinds: kinds(arr), links: srcAccounts(arr) }; }
    out[name] = { account: c.account, magics: per, ownTicketsCopiedBy: children(c.account, c.magics), open: DB.open.filter((o) => o.account === c.account && (!c.magics || c.magics.includes(o.magic))).length };
  }
  return out;
}, cases);
writeFileSync(outFile, JSON.stringify({ generated: await S.page.evaluate(() => DB.gen.manifest), cases: res }, null, 1));
console.log(JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { orders: Object.values(v.magics).reduce((n, m) => n + m.n, 0), childrenAccounts: Object.keys(v.ownTicketsCopiedBy).length }])), null, 0));
await S.close();
