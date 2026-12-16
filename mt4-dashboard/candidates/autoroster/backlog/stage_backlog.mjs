// Stages the dated backlog (evidence of 2026-12-15 and the 2026-12-16 fleet dry run) as sanitized snapshots in the same files, names and
// folders the sync hook would publish, so the build's sidecar and the page treat them like any other observation (same validation, same version rules).
// Private staging only: reads evidence files given on the command line, writes into an output folder. Never talks to a terminal, Drive or the network.
//   node stage_backlog.mjs <evidence dir> <collector status text (status_all.txt)> <engine roster_engine.js> <output dir>
// Output: <out>/project/<collector terminal>/Roster/<bucket>.<ticks>.snapshot.json, <out>/ROSTER_ENROLLED.txt, <out>/held_ids.csv,
//         <out>/expected_overlay.json (what the evidence says the roster should show: used to cross-check the page), <out>/backlog_report.json
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const [EVID, STATUS, ENGINE, OUT] = process.argv.slice(2);
if (!EVID || !STATUS || !ENGINE || !OUT) { console.error('usage: stage_backlog.mjs <evidence dir> <status_all.txt> <roster_engine.js> <output dir>'); process.exit(2); }
const E = createRequire(import.meta.url)(path.resolve(ENGINE));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const LAYER1_UTC = '2026-12-15T23:59:00.0000000Z';          // the evidence is dated by day: the end of that day is the latest instant the observation can claim
const MACHINE = 'HOME';                                     // the stable alias of the computer that runs these terminals (the collector prints HOME or pc for the same installations)
const read = (f) => fs.readFileSync(path.join(EVID, f), 'utf8').replace(/^﻿/, '');
function csv(text) {                                        // RFC 4180 reader: quoted fields, doubled quotes, CRLF
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); out.push(row); row = []; f = ''; } else if (c !== '\r') f += c; }
  if (f !== '' || row.length) { row.push(f); out.push(row); }
  const h = out.shift(); return out.filter((r) => r.length > 1).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] === undefined ? '' : r[i]])));
}
// ---- the exporter's own allowlist and value rules (Export-SavedRoster.ps1): nothing else is ever released
const ALLOWED = ('flags EnableEntries AllowNewFlatRun InpEnableEntries TwinEnableEntries InpEnableDemoEntries ObserveOnly AllowNewEntries DemoOnly InpMasterMagicNumber InpMaxMasterAgeSeconds InpMinMasterAgeSeconds InpAllowMissingMasterTP InpFaderSLMultiplier InpFaderDisasterSLPips ' +
  'InpMinMasterLossOverN InpMinMasterLossUSD InpUseExposureLimits InpMaximumOpenPositions InpMaximumTotalLots InpFaderQuickTPPips InpPreWindowAddon InpPreWindowAddonBars InpLotMultiplier InpFixedLot InpCompensateForFees InpFeesOffStop InpSyncCloseWithMaster ' +
  'InpSpreadWaitMaxSeconds InpAddCopy InpAddAtStopShare InpAddTriggerPips InpAddLotShare InpAddMaxSpreadPips InpAddHoldAfterMasterClose InpMaxSpreadPrice InpSlippagePrice InpMaxEntryGapPrice InpFxMaxSpreadPips InpFxMaxEntryGapPips InpRolloverStart InpRolloverEnd ' +
  'InpRolloverPolicy InpUseDailyLossGuard InpDailyLossLimit InpFaderMaxFloatingLossUSD InpUseExtraMinimumLot InpExtraMinimumLot InpMaxHoldMinutes InpUseMasterGroupLossCap InpMasterGroupLossUSD InpStrictTrueMirror FixedLots FixedBaseLots MaximumLots MinimumLots ' +
  'MaximumOrderLots MaximumBasketLots MaximumOpenPositions SignalTimeframe ResearchMode LotMultiplier OriginalMasterMagic LotSizingMode IncludeFaderExtras RequireOriginalADD SkipExistingOnStartup MaximumLotPerTrade MaxLotPerTrade MaximumTotalLots MaxTotalLots ' +
  'StopLossATRMult TakeProfitATRMult TakeLossPoints TakeProfitPoints EnableTimedExit MaximumHoldMinutes InpUsePerOrderTP').split(' ');
const VALUE = /^(?:true|false|[+-]?\d{1,16}(?:\.\d{1,18})?(?:e[+-]?\d{1,3})?|\d\d?:\d\d(?::\d\d)?)$/i, SYMS = /^[A-Za-z0-9_.#+, -]{0,180}$/;
function filterInputs(inp) {
  const q = inp || {}, s = {}, dropped = [];
  for (const k of ALLOWED) { if (!(k in q)) continue; const v = String(q[k]).trim(); if (VALUE.test(v)) s[k] = v.toLowerCase(); else if (v) dropped.push(k); }
  for (const k of ['InpSymbols', 'ReceiverSymbol', 'SourceSymbol']) if (k in q && SYMS.test(String(q[k]).trim())) s[k] = String(q[k]).trim();
  return { settings: s, dropped, outside: Object.keys(q).filter((k) => !ALLOWED.includes(k) && !['InpSymbols', 'ReceiverSymbol', 'SourceSymbol'].includes(k)).length };
}
// ---- collector identity of each installation: the newest status block per account
const stat = new Map();
for (const b of fs.readFileSync(STATUS, 'utf8').split('#FILE: ').slice(1)) {
  const d = {}; for (const line of b.split('\n')) { const m = /^(Updated|Machine|Terminal|Account|Server): (.*)$/.exec(line.trim()); if (m) d[m[1]] = m[2].trim(); }
  if (d.Account && d.Terminal && d.Server && (!stat.has(d.Account) || d.Updated > stat.get(d.Account).Updated)) stat.set(d.Account, d);
}
const delta = csv(read('Dec15_Roster_delta.csv')), inputs = JSON.parse(read('Dec15_Selected_inputs.json')), queue = csv(read('Review_queue.csv')), dry = csv(read('Fleet_dry_run.csv')), ctrl = csv(read('Controller_candidates.csv'));
const inputOf = new Map(inputs.map((x) => [x.terminal + '|' + x.account + '|' + x.magic, x.selected_inputs]));
const dryAt = new Map(dry.map((r) => [r.account, r.observed_utc.replace(/(\.\d{1,7})?Z$/, (m, f) => (f || '.').padEnd(8, '0').slice(0, 8) + 'Z')]));
const queueKey = new Set(queue.filter((r) => r.magic).map((r) => r.terminal + '|' + r.account + '|' + r.magic));
const label = new Map();                                    // evidence label (T10) -> collector label (Terminal_10)
for (const r of delta.concat(queue)) { const s = stat.get(r.account); if (s) label.set(r.terminal, s.Terminal); }
// ---- rows
const held = [], expected = { adds: [], changes: [], review: [], holds: [] };
const rowOf = (chart, expert, host, minutes, role, magic, src, flags, settings) => {
  const settingsObj = settings || {};
  return { chart_id: sha('backlog|' + chart), expert, host_symbol: host, host_minutes: String(minutes), role, magic: magic || '', source_account: src ? src.account : '', source_server: src ? src.server : '', source_magics: src ? src.magics : [], settings: settingsObj, settings_hash: E.settingsHash(settingsObj), flags };
};
const layer1 = new Map();                                   // account -> rows
for (const d of delta) {
  const key = d.terminal + '|' + d.account + '|' + d.magic, st = stat.get(d.account);
  if (d.id_evidence === 'controller mapping') { const c = ctrl.find((x) => x.account === d.account); held.push({ terminal: d.terminal, account: d.account, magic: d.magic, role: d.profile_role, action: d.action, expert: d.expert, reason: 'controller_mapping_unreviewed', detail: 'candidate mapping only (Controller_candidates.csv); needs a reviewed map bound to the family, the input version and the on-disk build fingerprint' + (c ? ' ' + c.disk_ex4_sha256.slice(0, 12) : '') }); expected.holds.push({ account: d.account, magic: d.magic }); continue; }
  if (queueKey.has(key)) continue;                          // the dry run flagged this identity: it is staged only as a flagged row in layer 2
  if (!st) { held.push({ terminal: d.terminal, account: d.account, magic: d.magic, role: d.profile_role, action: d.action, expert: d.expert, reason: 'no_collector_identity', detail: 'the account has no collector status block: server unknown' }); continue; }
  if (d.profile_role !== 'master' && d.profile_role !== 'fader' && d.profile_role !== 'receiver') { held.push({ terminal: d.terminal, account: d.account, magic: d.magic, role: d.profile_role, action: d.action, expert: d.expert, reason: 'role_not_settled', detail: 'role ' + d.profile_role }); continue; }
  let src = null;
  if (d.profile_role !== 'master') {
    const ss = stat.get(d.source_account), mg = String(d.saved_source_magics).split(',').map((x) => x.trim()).filter(Boolean);
    if (!d.source_account || !mg.length || !ss) { held.push({ terminal: d.terminal, account: d.account, magic: d.magic, role: d.profile_role, action: d.action, expert: d.expert, reason: 'source_unknown', detail: 'source account/server or source magics not in the evidence' }); continue; }
    src = { account: d.source_account, server: ss.Server, magics: [...new Set(mg)].sort((a, b) => a - b) };
  }
  const f = filterInputs(inputOf.get(key));
  const r = rowOf(d.terminal + '|' + d.chart, d.expert, d.host_symbol, d.host_minutes, d.profile_role, d.magic, src, [], f.settings);
  if (!layer1.has(d.account)) layer1.set(d.account, []); layer1.get(d.account).push(r);
  (d.action === 'review_version' ? expected.changes : expected.adds).push({ account: d.account, magic: d.magic, role: d.profile_role, action: d.action, labelDiff: d.expert_label_diff === '1', sourceDiff: d.source_set_diff === '1', prior: d.prior_expert, expert: d.expert, src: src ? src.magics : [], srcAccount: src ? src.account : '' });
}
const layer2 = new Map();                                   // account -> flagged rows of the dry run
for (const q of queue) {
  const st = stat.get(q.account); if (!st) { held.push({ terminal: q.terminal, account: q.account, magic: q.magic, role: q.reported_role, action: 'review', expert: q.expert, reason: 'no_collector_identity', detail: '' }); continue; }
  const flags = q.flags.split('|').filter(Boolean);
  const role = ['master', 'fader', 'receiver', 'unknown'].includes(q.reported_role) ? q.reported_role : 'unknown';
  const r = rowOf(q.terminal + '|queue|' + q.expert, q.expert, q.host, q.minutes, role, q.magic, null, flags, {});
  if (!layer2.has(q.account)) layer2.set(q.account, []); layer2.get(q.account).push(r);
  expected.review.push({ account: q.account, magic: q.magic, flags });
}
// ---- snapshot files
const ticksOf = (utc) => (BigInt(Date.parse(utc.slice(0, 23) + 'Z')) * 10000n + 621355968000000000n + BigInt(utc.slice(23, 27))).toString();
const bucketOf = (m, t, s, a) => sha(m + '|' + t + '|' + s + '|' + a);
const marker = (acct) => ({ chart_id: sha('backlog|marker|' + acct), expert: 'PARTIAL_EVIDENCE', host_symbol: 'UNKNOWN', host_minutes: '1', role: 'unknown', magic: '', source_account: '', source_server: '', source_magics: [], settings: {}, settings_hash: E.settingsHash({}), flags: ['partial_evidence'] });
const files = [], enrol = [];
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(path.join(OUT, 'project'), { recursive: true });
for (const account of [...new Set([...layer1.keys(), ...layer2.keys()])].sort()) {
  const st = stat.get(account);
  const mk = (utc, rows, tag) => {
    const s = { schema: E.SNAPSHOT, machine_id: MACHINE, terminal: st.Terminal, account, server: st.Server, profile_id: sha('backlog|' + st.Terminal + '|' + account), observed_utc: utc, complete: true, inventory_hash: '', exporter: 'backlog-' + tag, rows: rows.concat([marker(account)]) };
    s.inventory_hash = E.inventoryHash(s); E.verifySnapshot(s);
    const o = { schema: s.schema, machine_id: s.machine_id, terminal: s.terminal, account: s.account, server: s.server, profile_id: s.profile_id, observed_utc: s.observed_utc, complete: true, inventory_hash: s.inventory_hash, exporter: s.exporter, rows: s.rows };
    const name = bucketOf(MACHINE, st.Terminal, st.Server, account) + '.' + ticksOf(utc) + '.snapshot.json', dir = path.join(OUT, 'project', st.Terminal, 'Roster');
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), JSON.stringify(o), 'utf8');
    files.push({ terminal: st.Terminal, account, name, utc, layer: tag, rows: rows.length }); return name;
  };
  if (layer1.has(account)) mk(LAYER1_UTC, layer1.get(account), 'dec15');
  if (layer2.has(account)) mk(dryAt.get(account) || '2026-12-16T08:08:50.0000000Z', layer2.get(account), 'dryrun-dec16');
}
// the whole evidence fleet is enrolled: an enrolled installation with no staged observation shows as "waiting", never as read
for (const s of dry.map((r) => r.account).sort()) { const st = stat.get(s); if (st) enrol.push(['HOME', s, st.Terminal, st.Server, MACHINE].join(' | ')); }
fs.writeFileSync(path.join(OUT, 'ROSTER_ENROLLED.txt'), '# staged backlog: ' + enrol.length + ' installations (evidence of 2026-12-15 and the 2026-12-16 fleet dry run)\r\n' + enrol.join('\r\n') + '\r\n', 'utf8');
const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
fs.writeFileSync(path.join(OUT, 'held_ids.csv'), '﻿terminal,account,magic,role,action,expert,reason,detail\r\n' + held.map((h) => [h.terminal, h.account, h.magic, h.role, h.action, h.expert, h.reason, h.detail].map(q).join(',')).join('\r\n') + '\r\n', 'utf8');
fs.writeFileSync(path.join(OUT, 'expected_overlay.json'), JSON.stringify(expected, null, 1));
const rep = { snapshots: files.length, layer1_rows: [...layer1.values()].reduce((n, l) => n + l.length, 0), layer2_rows: [...layer2.values()].reduce((n, l) => n + l.length, 0), held: held.length, enrolled: enrol.length, files, dropped_inputs_outside_allowlist: inputs.filter((x) => filterInputs(x.selected_inputs).outside).length };
fs.writeFileSync(path.join(OUT, 'backlog_report.json'), JSON.stringify(rep, null, 1));
console.log(JSON.stringify({ snapshots: rep.snapshots, layer1_rows: rep.layer1_rows, layer2_rows: rep.layer2_rows, held: rep.held, enrolled: rep.enrolled, adds: expected.adds.length, changes: expected.changes.length, review: expected.review.length }));
