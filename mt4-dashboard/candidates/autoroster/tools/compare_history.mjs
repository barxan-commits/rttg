// Compares two dumps of check_history_immutable.mjs (switch ON and switch OFF on the same generation): the attribution of every historical copy order must be identical.
// An order opened AFTER the first saved-profile observation may differ only on a route whose saved source list changed; everything else is a failure.
// usage: node compare_history.mjs <on.json> <off.json>
import { readFileSync } from 'fs';
const [onF, offF] = process.argv.slice(2);
const on = JSON.parse(readFileSync(onF, 'utf8')), off = JSON.parse(readFileSync(offF, 'utf8'));
let bad = 0; const check = (ok, msg) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + msg); };
check(on.overlay === true && off.overlay === false && on.on === true && off.on === false, `the two runs are ON with an overlay and OFF without one (on=${on.on}/${on.overlay}, off=${off.on}/${off.overlay})`);
check(on.n === off.n && on.copies === off.copies, `the same trades and the same number of attributed copy orders (${on.n}/${off.n} trades, ${on.copies}/${off.copies} copy orders)`);
const mapOf = (d) => { const m = new Map(); for (const l of d.lines) { const [a, b] = l.split(' -> '); m.set(a, b); } return m; };
const A = mapOf(on), B = mapOf(off), diff = [];
for (const [k, v] of A) if (B.get(k) !== v) diff.push([k, v, B.get(k) || '(none)']);
for (const [k, v] of B) if (!A.has(k)) diff.push([k, '(none)', v]);
const first = on.firstObsMs;
const openOf = (k) => +k.split('|')[2];
const before = diff.filter(([k]) => !(first && openOf(k) >= first)), after = diff.filter(([k]) => first && openOf(k) >= first);
check(before.length === 0, `no historical order opened before the first saved-profile observation changed its source (${before.length} of ${A.size} differ)${before.length ? ': ' + before.slice(0, 3).map((x) => x.join(' | ')).join(' ; ') : ''}`);
const changedRoutes = new Set(on.srcChanges.map((c) => `${c.a}|${c.m}`));
const unexplained = after.filter(([k]) => { const acc = k.split('|')[0]; return ![...changedRoutes].some((r) => r.startsWith(acc + '|')); });
check(unexplained.length === 0, `orders opened after that observation differ only on accounts whose saved source list changed (${after.length} differ, ${unexplained.length} unexplained)`);
const rOn = new Map(on.routes), rOff = new Map(off.routes); let routeDiff = 0; for (const [k, v] of rOn) { const w = rOff.get(k); if (!w || w.n !== v.n || Math.abs(w.net - v.net) > 0.005) routeDiff++; } for (const k of rOff.keys()) if (!rOn.has(k)) routeDiff++;
console.log(`info: ${on.routes.length} routes ON, ${off.routes.length} OFF, ${routeDiff} routes with a different order count or net, ${diff.length} orders attributed differently, first saved-profile observation ${first ? new Date(first).toISOString() : '(none)'}`);
console.log('attribution sha256 ON', on.attributionSha256.slice(0, 16), 'OFF', off.attributionSha256.slice(0, 16), on.attributionSha256 === off.attributionSha256 ? '(identical)' : '(different: see the checks above)');
process.exit(bad ? 1 : 0);
