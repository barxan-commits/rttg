// Self-test of the headline / chart / grouping-tab checker (tools/tabs_collect.mjs + tools/tabs_check.py): a PASS of the checker must mean something.
// 1. a small synthetic generation is read by the page and collected; the checker must pass every check.
// 2. four seeded defects are put into copies of the collected data (a changed headline net, a changed group figure, a moved chart point, one row too few in the Trades table);
//    the checker must report at least one failure for each of them.
// usage: PLAYWRIGHT_PATH=... node tabs_selftest.mjs <page.html> <work dir>      (Python 3 must be on the path as python3 or python)
import { writeFileSync, readFileSync, mkdirSync, rmSync } from 'fs';
import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { writeGen } from './lib/world.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), TOOLS = path.resolve(HERE, '..', '..', 'tools');
const [page, work] = process.argv.slice(2); if (!page || !work) { console.error('usage: node tabs_selftest.mjs <page.html> <work dir>'); process.exit(2); }
rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true });
let bad = 0; const check = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
// deterministic trades: 3 accounts, 3 symbols, 4 magics, plain and tagged comments, wins and losses, a few ties on the close second
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const T0 = Date.UTC(2026, 10, 2, 8, 0, 0), trades = [];
for (let i = 0; i < 600; i++) {
  const account = String(100001 + (i % 3)), open = T0 + i * 3600000 * 0.9, close = open + (600 + Math.floor(rnd() * 20000)) * 1000;
  trades.push({ account, ticket: String(5000000 + i), openTime: open, closeTime: i % 50 === 0 ? trades.length && trades[trades.length - 1].closeTime : close, magic: String(1001 + (i % 4)), symbol: ['XAUUSD', 'EURUSD', 'GBPUSD'][i % 3], type: i % 2 ? 'BUY' : 'SELL',
    lots: 0.1, net: Math.round((rnd() - 0.46) * 4000) / 100, comment: i % 5 === 0 ? 'GH6[sl]' : 'GH6', exit: ['SL', 'TP', 'Other'][i % 3] });
}
const gen = path.join(work, 'gen'); writeGen({ dir: gen, generatedUtc: '2026-12-16T10:00:00Z', modified: '2026-12-16T10:00:05.000Z', trades });
const env = { ...process.env, STAGE_PAGING: 'recorded' };
const py = ['python3', 'python'].find((p) => spawnSync(p, ['-I', '-c', 'print(1)']).status === 0) || 'python3';
const col = spawnSync(process.execPath, [path.join(TOOLS, 'tabs_collect.mjs'), page, gen, path.join(work, 'tabs.json'), '--quick'], { env, encoding: 'utf8', timeout: 600000 });
check(col.status === 0, 'the synthetic generation is collected by the page (exit ' + col.status + ')');
if (col.status !== 0) { console.log((col.stderr || col.stdout || '').slice(-1500)); process.exit(1); }
const run = (json) => { const r = spawnSync(py, ['-I', path.join(TOOLS, 'tabs_check.py'), json, path.join(gen, 'files')], { encoding: 'utf8', timeout: 300000 }); const m = /SUMMARY pass (\d+) fail (\d+)/.exec(r.stdout || ''); return m ? { pass: +m[1], fail: +m[2], out: r.stdout } : { pass: -1, fail: -1, out: (r.stdout || '') + (r.stderr || '') }; };
const base = run(path.join(work, 'tabs.json'));
check(base.fail === 0 && base.pass > 50, 'the unseeded collection passes every check (' + base.pass + ' pass, ' + base.fail + ' fail)');
const mutate = (name, fn) => { const d = JSON.parse(readFileSync(path.join(work, 'tabs.json'), 'utf8')); fn(d); const p = path.join(work, 'seed_' + name + '.json'); writeFileSync(p, JSON.stringify(d)); const r = run(p); check(r.fail > 0, 'seeded defect "' + name + '" is detected (' + r.fail + ' failing checks)'); };
const table = (d, tab) => { const t = d.selections[0].tabs[tab]; return t.tables[0]; };
mutate('headline net changed by 1.00', (d) => { d.selections[0].stats.net += 1; });
mutate('a group figure of By symbol changed by 1.00', (d) => { const t = table(d, 'By symbol'); const r = (t.rows || t.data)[0]; r.net = (+r.net) + 1; });
mutate('a point of the cumulative-net chart moved', (d) => { const p = d.selections[0].charts.cumChart.series[0].pts; p[p.length - 1][1] += 5; });
mutate('the Trades table has one row too few', (d) => { table(d, 'Trades').n -= 1; });
console.log(bad ? bad + ' check(s) failed' : 'All checks passed'); process.exit(bad ? 1 : 0);
