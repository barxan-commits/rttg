// Machine-readable accepted / changed / held / missing / retired identity keys of the saved-profile roster of ONE sidecar generation (the same engine text the page runs; no browser).
// An identity key is [broker server, account, role, magic]; a stream is [machine alias, terminal label, broker server, account]. Nothing here is a trade, a route or a verified result.
// usage: node roster_keys.mjs <roster_engine.js> <sidecar dir: mt4dash_roster_index.json + roster_<sha256>.json> <read time UTC e.g. 2026-12-16T15:42:04.0000000Z> <out.json>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const [ENGINE, DIR, READ, OUT] = process.argv.slice(2);
const E = createRequire(import.meta.url)(path.resolve(ENGINE));
const index = JSON.parse(fs.readFileSync(path.join(DIR, 'mt4dash_roster_index.json'), 'utf8'));
const bytesByHash = new Map();
for (const f of fs.readdirSync(DIR)) if (/^roster_[0-9a-f]{64}\.json$/.test(f)) bytesByHash.set(f.slice(7, 71), new Uint8Array(fs.readFileSync(path.join(DIR, f))));
const res = E.stage({ roster: index, bytesByHash, readUtc: READ });
if (!res.accepted) { console.error('the roster update was held:', res.warnings); process.exit(2); }
const H = res.state.history;
const parse = (k) => { try { return JSON.parse(k); } catch (e) { return []; } };
const idOf = (v) => ({ server: v.server, account: v.account, role: v.role, magic: v.magic });
const strOf = (v) => ({ machine: v.machine_id, terminal: v.terminal });
const byKey = new Map(); for (const v of H.versions) { if (!byKey.has(v.key)) byKey.set(v.key, []); byKey.get(v.key).push(v); }
const accepted = [], changed = [], retired = [], missing = [], held = [];
for (const [key, all] of byKey) {   // the newest version of every identity ever saved decides its state (an identity absent from the newest scans has no entry in H.identities)
  const cur = all[all.length - 1];
  const base = { key: idOf(cur), stream: strOf(cur), expert: cur.row.expert, since: cur.observed_from, firstObserved: cur.firstSeen, versions: all.length, sources: cur.declared_sources.map((s) => parse(s)[2] ? { server: parse(s)[0], account: parse(s)[1], magic: parse(s)[2] } : s) };
  if (cur.presence === 'detached') retired.push({ ...base, endedAt: cur.absence && cur.absence.at, confirmedVia: cur.confirmedVia || (cur.absence && cur.absence.via) || '' });
  else {
    accepted.push({ ...base, presence: cur.presence, uncertain: !!(cur.uncertainNow), partialEvidence: !!cur.partial });
    if (cur.presence === 'detach_pending') missing.push({ ...base, why: 'absent from one scan: detachment pending (nothing is ended)', since: cur.absence && cur.absence.at });
  }
  if (all.length > 1 || (cur.rebaselines && cur.rebaselines.length === 0 && cur.previous)) changed.push({ ...base, previousVersionFrom: cur.previous, reasonEarlierEnded: (all[all.length - 2] || {}).reason || '' });
}
for (const s of H.streams.values()) {
  const base = { stream: { machine: s.machine_id, terminal: s.terminal, server: s.server, account: s.account }, snapshots: s.snapshots, lastGood: s.last, lastScan: s.lastScan || '' };
  if (s.status === 'held') held.push({ ...base, why: s.heldReason, heldAt: s.heldAt });
  else if (s.status === 'awaiting') missing.push({ ...base, why: 'enrolled, no snapshot yet (waiting for the first scan)' });
}
for (const x of H.exceptions) held.push({ stream: parse(x.stream).slice(0, 2).join(' / '), key: x.key ? idOf({ server: parse(x.key)[0], account: parse(x.key)[1], role: parse(x.key)[2], magic: parse(x.key)[3] }) : { account: parse(x.stream)[3], magic: x.magic || '' }, expert: x.expert, reasons: x.reasons, observedAt: x.time, kind: 'review line (saved profile cannot settle it; nothing added)' });
const out = { schema: 'mt4.roster.keys.v1', readUtc: READ, index: { generatedUtc: index.generatedUtc || index.generated || '', files: res.state.files.length, enrolled: res.state.enrolled.length }, counts: { accepted: accepted.length, changed: changed.length, held: held.length, missing: missing.length, retired: retired.length }, accepted, changed, held, missing, retired };
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.counts), '->', OUT);
