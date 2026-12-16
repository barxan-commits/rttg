// A small synthetic world for page-level tests: closed trades, a roster sidecar, a Drive-like listing and a copy of the page with a synthetic research roster.
// Everything is generated into a scratch folder given by the caller. Nothing real is read or written. Paths are relative to this file (works on Windows and Linux).
import { createRequire } from 'module';
import { gzipSync } from 'zlib';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..', '..');                 // the candidate folder
const require = createRequire(import.meta.url);
export const R = require(path.join(ROOT, 'engine', 'roster_engine.js'));
export const sample = JSON.parse(readFileSync(path.join(ROOT, 'engine', 'fixtures', 'Sample.snapshot.json'), 'utf8'));
export const owner = { machine_id: sample.machine_id, terminal: sample.terminal, server: sample.server, account: sample.account };
export const ACCOUNT = sample.account;                                    // 100001
export const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/* ---------- saved profile snapshots (same helpers as the audit harness, so that its cases can be ported one to one) ---------- */
export const stamp = (n) => new Date(Date.UTC(2026, 11, 16, 9, n, 0)).toISOString().replace('000Z', '0000000Z');
export const master = (magic = '101', extras = {}) => ({ ...sample.rows[0], magic, flags: [], ...extras });
export const fade = (m = '101', s = '1.0', extras = {}, more = {}) => ({ ...sample.rows[2], source_magics: [m], settings: { InpLotMultiplier: s, InpMasterMagicNumber: m, ...extras }, ...more });
export const blind = (kind = 'chart_unparsed') => ({ ...sample.rows[4], role: 'unknown', magic: '', flags: [kind] });
export function snap(minute, ...rows) {
  const s = { ...sample, observed_utc: stamp(minute), rows: rows.map((r) => ({ ...r, settings_hash: R.settingsHash(r.settings) })) };
  s.inventory_hash = R.inventoryHash(s); R.verifySnapshot(s); return s;
}
/* the sidecar of one generation: the index, the payload files and the manifest block that pins them */
export function sidecar(snaps, { generatedUtc = stamp(100), receipts = [] } = {}) {
  const files = new Map(), list = snaps.map((s) => { const b = new TextEncoder().encode(JSON.stringify(s)); const h = sha256(b); files.set('roster_' + h + '.json', b); return { ...owner, sha256: h, observed_utc: s.observed_utc }; });
  const index = { schema: R.INDEX, generatedUtc, enrolled: [owner], files: list, receipts };
  const ib = new TextEncoder().encode(JSON.stringify(index)); files.set('mt4dash_roster_index.json', ib);
  const newest = snaps.map((s) => s.observed_utc).sort().pop() || '';
  const block = { schema: 'mt4.roster.manifest.v1', index: 'mt4dash_roster_index.json', indexSha256: sha256(ib), files: snaps.length, streams: 1, observedStreams: snaps.length ? 1 : 0, newestObservedUtc: newest, newestScanUtc: '', rejected: 0, unenrolled: 0, generatedUtc };
  return { files, block, index, indexBytes: ib };
}

/* ---------- closed trades ---------- */
const mt = (ms) => new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, '').replace(/-/g, '.');
const HEAD = 'account,ticket,machine_label,terminal_label,campaign,account_currency,server,open_time,close_time,type,lots,symbol,digits,open_price,close_price,magic,comment,base_comment,exit_reason,profit,commission,swap,net_profit,duration_seconds';
export function tradeFile(rows) {
  const lines = [HEAD];
  for (const t of rows) {
    const o = { machine: 'LAB', terminal: 'Terminal_7', server: 'Example-Demo', type: 'BUY', lots: 0.1, symbol: 'XAUUSD', exit: 'Other', commission: 0, swap: 0, ...t };
    lines.push([o.account, o.ticket, o.machine, o.terminal, 'MT4_TERMINALS', 'USD', o.server, mt(o.openTime), mt(o.closeTime), o.type, o.lots, o.symbol, 2, '2000.00', '2001.00', o.magic, o.comment || '', o.comment || '', o.exit, o.net, o.commission, o.swap, o.net, Math.round((o.closeTime - o.openTime) / 1000)].join(','));
  }
  return gzipSync(Buffer.from(lines.join('\n') + '\n', 'utf8'));
}

/* ---------- open positions: open_now.csv.gz (the snapshot rows the build selected) and the build's own record of what it selected per account ---------- */
const OHEAD = 'account,ticket,machine_label,terminal_label,campaign,type,lots,symbol,open_time,open_price,last_sl,last_tp,magic,comment,base_comment,mfe_points,mae_points,last_seen,profit,swap,commission';
export function openFile(rows) {
  const lines = [OHEAD];
  for (const t of rows) {
    const o = { machine: 'LAB', terminal: 'Terminal_7', type: 'BUY', lots: 0.1, symbol: 'XAUUSD', profit: 0, swap: 0, commission: 0, comment: '', ...t };
    lines.push([o.account, o.ticket, o.machine, o.terminal, 'MT4_TERMINALS', o.type, o.lots, o.symbol, mt(o.openTime), '2000.00', '', '', o.magic, o.comment, o.comment, 0, 0, mt(o.lastSeen), o.profit, o.swap, o.commission].join(','));
  }
  return gzipSync(Buffer.from(lines.join('\n') + '\n', 'utf8'));
}
// a collector statement (QuantV205 DetailedStatementLive, source LIVE_TRACKER): the file a terminal that the sync never mapped would hand over for a recovery
const SHEAD = 'source,collector_version,machine_label,terminal_label,campaign,account,account_currency,server,ticket,open_time,close_time,type,lots,symbol,digits,point_size,open_price,close_price,initial_sl,initial_tp,last_seen_sl,last_seen_tp,final_sl,final_tp,initial_sl_points,initial_tp_points,flag_no_initial_tp,flag_wide_initial_sl,magic,comment,base_comment,exit_reason,exit_reason_source,profit,commission,swap,net_profit,duration_seconds,first_seen,first_spread_points,avg_spread_points,max_spread_points,mfe_price_move,mae_price_move,mfe_points,mae_points,seconds_to_mfe,seconds_to_mae,first_seen_balance,first_seen_equity,open_spread_cost_estimate_account_ccy,close_spread_points_observed,close_spread_cost_estimate_account_ccy,basket_id,basket_leg_seq,basket_anchor_close,basket_gap_seconds,recorded_at';
export function statementFile(rows, { terminal = 'Terminal_16', campaign = 'goldhunter' } = {}) {
  const lines = [SHEAD];
  for (const t of rows) {
    const o = { type: 'SELL', lots: 0.01, symbol: 'XAUUSD', ...t }, f = SHEAD.split(',').map(() => '');
    const set = (k, v) => { f[SHEAD.split(',').indexOf(k)] = String(v); };
    set('source', 'LIVE_TRACKER'); set('collector_version', '2.05'); set('machine_label', 'HOME'); set('terminal_label', terminal); set('campaign', campaign); set('account', o.account); set('account_currency', 'USD'); set('server', 'Example-Demo');
    set('ticket', o.ticket); set('open_time', mt(o.openTime)); set('close_time', mt(o.closeTime)); set('type', o.type); set('lots', o.lots); set('symbol', o.symbol); set('digits', 2); set('point_size', '0.0100000000');
    set('open_price', '2000.00'); set('close_price', '2001.00'); set('magic', o.magic); set('comment', o.comment || 'GH6[sl]'); set('base_comment', o.comment || 'GH6'); set('exit_reason', 'SL'); set('profit', o.net); set('commission', 0); set('swap', 0); set('net_profit', o.net); set('duration_seconds', Math.round((o.closeTime - o.openTime) / 1000));
    lines.push(f.join(','));
  }
  return Buffer.from(lines.join('\n') + '\n', 'utf8');
}
// what the staged builder writes into the manifest: one record per account for the snapshot it selected (a flat account has rows: 0)
export function openBlock(records, over = {}) {
  return { schema: 'mt4.open.selection.v1', accounts: records.length, flat: records.filter((r) => !r.rows).length, records: records.map((r) => ({ machine: 'LAB', terminal: 'Terminal_7', collector: '2.1', runId: 'run-' + r.account, trailer: true, status: r.rows ? 'positions' : 'flat', ...r })), ...over };
}

/* ---------- a Drive-like generation folder: connector_listing.json + files/ (what tools/verify/stage_drive.mjs serves) ---------- */
export function writeGen({ dir, folder = 'SYNTHETIC_FOLDER', generatedUtc, modified, trades, side = null, noRosterBlock = false, extra = {}, openRows = null, open = null }) {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(path.join(dir, 'files'), { recursive: true });
  const byAcc = new Map(); for (const t of trades) { const k = t.account; if (!byAcc.has(k)) byAcc.set(k, []); byAcc.get(k).push(t); }
  const names = [], put = (name, bytes) => { writeFileSync(path.join(dir, 'files', name), bytes); };
  for (const [acc, rows] of byAcc) { const n = 'trades_' + acc + '_2026-12.csv.gz'; put(n, tradeFile(rows)); names.push(n); }
  if (openRows) { put('open_now.csv.gz', openFile(openRows)); names.push('open_now.csv.gz'); }
  const manifest = { generatedAt: generatedUtc.replace('T', ' ').replace('Z', ''), generatedUtc, builder: 'synthetic', machine: 'LAB', projectRoot: 'synthetic', extraFolders: [], trades: trades.length, logDays: 3, sources: {}, files: names.slice(), ...extra };
  if (side && !noRosterBlock) manifest.roster = side.block;
  if (open) manifest.open = open;
  const mb = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
  const recs = [], order = [], rec = (title, bytes, mime, mtime) => { const id = 'SYN' + sha256(Buffer.from(title)).slice(0, 30); recs.push({ id, title, mimeType: mime, modifiedTime: mtime, fileSize: String(bytes.length), parentId: folder, trashed: false, owner: '(owner)', readOnly: false, capabilities: { canAddChildren: false, canEdit: false, canMoveItemWithinDrive: false, canTrash: false }, resourceUri: 'googledrive://file/' + id, etag: sha256(bytes).slice(0, 16) }); order.push(id); };
  for (const n of names) rec(n, readFileSync(path.join(dir, 'files', n)), 'application/x-gzip', modified);
  if (side) for (const [n, b] of side.files) { put(n, b); rec(n, b, 'application/json', modified); }
  put('mt4dash_manifest.json', mb); rec('mt4dash_manifest.json', mb, 'application/json', modified);
  writeFileSync(path.join(dir, 'connector_listing.json'), JSON.stringify({ folder, records: recs, order, pages: [order], note: 'synthetic generation' }));
  return { dir, manifest, names };
}

/* ---------- the page with a synthetic embedded research roster (everything else byte-identical) ---------- */
export function pageWithRoster(srcHtml, outHtml, roster) {
  const h = readFileSync(srcHtml, 'utf8'), re = /(<script[^>]*id="rosterData"[^>]*>)([\s\S]*?)(<\/script>)/, m = re.exec(h);
  if (!m) throw new Error('the page has no rosterData block');
  writeFileSync(outHtml, h.slice(0, m.index) + m[1] + JSON.stringify(roster).replace(/</g, '\\u003c') + m[3] + h.slice(m.index + m[0].length));
  return outHtml;
}
const e0 = { n: '', l: '', d: '', st: ['Saved settings', 'neutral'], nw: 0, p: [], k: [], rt: ['UNVERIFIED', null, null, false, false, 'HISTORICAL_SETTINGS', 'synthetic'] };
export const entryMaster = (m, fby = '', over = {}) => ({ ...e0, t: 'T7', a: ACCOUNT, r: 'MASTER', m, n: 'master ' + m, l: 'master ' + m, b: 'Example_Matrix_Master', src: '', fby, k: [['Account', ACCOUNT], ['EA version', 'Example_Matrix_Master']], mc: ['UNKNOWN', null, null, null], ...over });
export const entryFader = (m, src, over = {}) => ({ ...e0, t: 'T7', a: ACCOUNT, r: 'FADER', m, n: 'fader ' + m, l: 'fader ' + m, b: 'Example_Fader', src, fby: '', p: [['Size: 1× source', ''], ['Symbols: All', '']],
  k: [['Account', ACCOUNT], ['EA version', 'Example_Fader'], ['Close handling', 'Follow source close'], ['Daily guard', 'Off'], ['Extra copies', 'Off'], ['Entry age', '0–300 seconds']], sc: ['UNKNOWN', null, null, null], em: 0, pw: 0, cs: 'BASE_AND_ADD', fc: 0, fg: [false, null, 0, false, null, 0, 0, 300, ''], sz: [1, 0], ...over });
export const registry = (extra = {}) => ({ masters: [entryMaster('101', '200'), entryMaster('102', '')], faders: [entryFader('200', '101')], copiers: [], history: [], pretty: { T7: 'Terminal 7' }, fam: [], updated: '2026-12-06: synthetic', ...extra });
export { mt, existsSync };
