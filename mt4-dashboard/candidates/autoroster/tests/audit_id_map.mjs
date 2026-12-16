// Prints, for each of the auditor's 27 assertions, the tests of this candidate that carry it and their verdicts, from the output of the two ported suites.
// usage: node audit_id_map.mjs <engine test_audit output .txt> <page_audit results .json>      exit code 1 when a mapped test is missing or failed (the documented deviation is listed, not hidden)
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const [engOut, pageJson] = process.argv.slice(2);
const map = JSON.parse(readFileSync(path.join(HERE, 'audit_id_map.json'), 'utf8')).map;
const eng = new Map(); for (const l of readFileSync(engOut, 'utf8').split(/\r?\n/)) { const m = /^(PASS|FAIL) (\S+)/.exec(l); if (m) eng.set(m[2], m[1]); }
const page = new Map(); for (const r of JSON.parse(readFileSync(pageJson, 'utf8')).reports) page.set(r.id, r.verdict);
let bad = 0;
for (const m of map) {
  const parts = [...(m.engine || []).map((i) => ['engine', i, eng.get(i)]), ...(m.page || []).map((i) => ['page', i, page.get(i)])];
  const ok = parts.every((p) => p[2] === 'PASS'); if (!ok) bad++;
  console.log((ok ? 'PASS ' : 'FAIL ') + m.audit.padEnd(44) + parts.map((p) => `${p[0]}:${p[1]}=${p[2] || 'MISSING'}`).join(' ') + (m.deviation ? '   [documented deviation]' : ''));
}
console.log(bad ? `${bad} of ${map.length} audit assertions are not carried by a passing test` : `all ${map.length} audit assertions are carried by passing tests`);
process.exit(bad ? 1 : 0);
