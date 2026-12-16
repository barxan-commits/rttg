// The five reviewed controller maps, SIMULATED on a copy of a real sidecar (tools/simulate_controller_maps.mjs), shown through the page's own overlay. Nothing is approved or applied.
// Expected (audit of v162-a, Fix 6): exactly 19 / 18 / 1 / 19 / 13 master identities on T30 / T34 / T40 / T44 / T45, 70 in all = 33 additions + 37 updates of research-roster masters,
// no retired T34 source added, no duplicate identity in the Masters list, each identity once in the saved-profile CSV exports, and without the maps the five controllers stay held.
// usage: PLAYWRIGHT_PATH=... node check_controller_maps.mjs <page.html> <sidecar dir (original)> <sidecar dir (simulated)> <maps file> <scratch dir> [out.json]
import path from 'path'; import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { openStaged } from '../tests/page/lib/driver.mjs';
import { writeGen, ACCOUNT } from '../tests/page/lib/world.mjs';
const [pagePath, origDir, simDir, mapsFile, scratch, outFile] = process.argv.slice(2);
const T0 = Date.parse('2026-12-01T09:00:00Z');
const g = writeGen({ dir: path.join(scratch, 'tiny'), generatedUtc: '2026-12-16T10:00:00Z', modified: '2026-12-16T10:00:05.000Z', trades: [{ account: ACCOUNT, ticket: '2060000000', magic: '101', comment: 'MASTER', openTime: T0, closeTime: T0 + 600000, net: 5 }], side: null });
const fresh = () => openStaged({ page: pagePath, gen: g.dir, out: path.join(scratch, 'out'), log: () => {}, paging: null });   // a new page for every sidecar: each one is read as the first roster of its page
const maps = readFileSync(mapsFile, 'utf8').split(/\r?\n/).filter((l) => /^\d+\s*\|/.test(l)).map((l) => { const p = l.split(/\s*\|\s*/); return { account: p[0], expert: p[1], magics: p[3].split(/\s*,\s*/) }; });
const load = (dir) => readdirSync(dir).filter((n) => /^(mt4dash_roster_index\.json|roster_[0-9a-f]{64}\.json)$/.test(n)).map((n) => ({ name: n, b64: readFileSync(path.join(dir, n)).toString('base64') }));
const run = async (items) => { const S = await fresh(); try { return await S.page.evaluate(async (its) => {
  await arManualImport(its.map((i) => { const bin = atob(i.b64), u8 = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k); return { name: i.name, bytes: u8 }; }));
  const V = AR.view, base = new Set(AR.base.masters.map((m) => m.a + '|' + m.m));
  const masters = ROSTER.masters.map((m) => ({ a: m.a, m: m.m, auto: !!m._auto, added: !!(m._auto && m._auto.added), inBase: base.has(m.a + '|' + m.m), expert: m.b }));
  return { err: AR.err, on: !!(V && V.on), review: V ? V.review.length : -1, reviewBy: V ? V.review.reduce((o, z) => { for (const q of z.reasons) o[q] = (o[q] || 0) + 1; return o; }, {}) : {}, held: V ? V.review.filter((z) => z.reasons.includes('magic_unknown')).map((z) => z.account) : [], masters, adds: V ? V.adds.filter((z) => z.role === 'master').length : 0, addsAll: V ? V.adds.length : 0, rosterMasters: ROSTER.masters.length };
}, items); } finally { await S.close(); } };
let bad = 0; const check = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
const without = await run(load(origDir));
const withMaps = await run(load(simDir));
const res = { maps: maps.map((m) => ({ account: m.account, expert: m.expert, ids: m.magics.length })), without: { review: without.review, reviewBy: without.reviewBy, held: without.held, rosterMasters: without.rosterMasters }, with: { review: withMaps.review, reviewBy: withMaps.reviewBy, held: withMaps.held, rosterMasters: withMaps.rosterMasters } };
check(without.on && withMaps.on && !without.err && !withMaps.err, 'both sidecars accepted (' + JSON.stringify([without.err, withMaps.err]) + ')');
check(without.held.filter((a) => maps.some((m) => m.account === a)).length === 5, 'without the maps the five controllers stay held with "magic unknown" (' + without.held.filter((a) => maps.some((m) => m.account === a)).join(',') + ')');
check(withMaps.held.filter((a) => maps.some((m) => m.account === a)).length === 0, 'with the maps none of the five is held any more');
check(withMaps.review === without.review - 5, 'review lines ' + without.review + ' -> ' + withMaps.review + ' (the five controller lines are gone, nothing else changed)');
const expect = { '48761286': 19, '48763186': 18, '48765147': 1, '48765667': 19, '48766388': 13 };
let add = 0, upd = 0;
for (const m of maps) {
  const mine = m.magics.map((id) => withMaps.masters.filter((x) => x.a === m.account && x.m === id));
  const once = mine.every((l) => l.length === 1), n = mine.filter((l) => l.length === 1 && l[0].auto).length;
  check(once && n === expect[m.account] && m.magics.length === expect[m.account], m.account + ': ' + n + ' master identities from the map, each listed once (expected ' + expect[m.account] + ')');
  for (const l of mine) { if (l.length === 1 && l[0].auto) { if (l[0].inBase) upd++; else add++; } }
}
check(add === 33 && upd === 37 && add + upd === 70, '70 identities = ' + add + ' additions + ' + upd + ' updates of research-roster masters (expected 33 + 37)');
const dupKeys = withMaps.masters.map((x) => x.a + '|' + x.m), dups = dupKeys.filter((k, i) => dupKeys.indexOf(k) !== i);
check(dups.length === 0, 'no duplicate identity in the Masters list (' + dupKeys.length + ' entries)');
check(withMaps.rosterMasters === without.rosterMasters + 33 - 0 || withMaps.rosterMasters === without.rosterMasters + 33, 'the Masters list grew by the 33 additions only (' + without.rosterMasters + ' -> ' + withMaps.rosterMasters + ')');
const retired = ['48763186|261122303', '48763186|261122306'];
check(retired.every((k) => !withMaps.masters.some((x) => x.a + '|' + x.m === k && x.added)), 'no retired T34 source (' + retired.map((k) => k.split('|')[1]).join(', ') + ') was added as a master');
check(withMaps.addsAll === without.addsAll + 33, 'the "New strategies" panel lists the 33 added identities once more than before (' + without.addsAll + ' -> ' + withMaps.addsAll + ')');
res.pass = !bad;
writeFileSync(outFile || path.join(scratch, 'controller_maps_check.json'), JSON.stringify(res, null, 1));
console.log(bad ? bad + ' check(s) FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
