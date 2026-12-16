/* ---------------- automatic saved roster (private staging) ----------------
   A terminal's SAVED profile (the charts MT4 wrote to disk) is read by the sync, published as immutable hash-pinned snapshots and pinned by the build manifest.
   This block turns those snapshots into entries of the roster WITHOUT touching the research roster that is embedded above: the embedded arrays stay as they are
   (AR.base) and the visible ones (ROSTER.faders / masters / copiers) are rebuilt from them on every change. Switch OFF = the embedded arrays, nothing else.
   What it does:  a strategy attached on an enrolled terminal appears from its first saved observation, before its first closed trade;
                  a changed source list updates the entry and keeps the earlier version;  a strategy that disappears from two consecutive scans is shown as detached,
                  after one scan only as "pending";  anything the saved profile cannot settle (unknown role, duplicate magic, remote or controller routes, unreadable chart)
                  goes to a short review list and never becomes a route.  A saved profile is evidence of what was SAVED, never of what ran or of what it copied.
   What it never does: create a trade, assign a ticket to a master, mark a route verified, or change a number computed from closed trades. */
/*@@ENGINE@@*/
const AR_KEY = 'mt4dash-autoroster';
let AUTOROSTER_ON = (() => { try { return localStorage.getItem(AR_KEY) !== 'off'; } catch (e) { return true; } })();
// The sync-health corrections (a04: reports ordered by the time they were written, a failure never hidden by a clock comparison, order-independent unmapped list) are NOT part of the roster switch:
// they stay on whatever the roster switch says. 'legacy' (set only in the Files tab) brings back the v161-f reading of the sync reports, for a comparison with the earlier build.
const SYNC_KEY = 'mt4dash-synchealth';
let SYNC_FIX = (() => { try { return localStorage.getItem(SYNC_KEY) !== 'legacy'; } catch (e) { return true; } })();
const AR_NAME = /^(?:mt4dash_roster_index\.json|roster_[0-9a-f]{64}\.json)$/i;
const AR = { base: ROSTER ? { masters: ROSTER.masters, faders: ROSTER.faders, copiers: ROSTER.copiers, pretty: ROSTER.pretty } : null, stage: null, index: null, cache: new Map(), warn: [], err: '', at: 0, view: null, source: '', shown: null, forGen: '', pendingStamp: false, srcTL: null, pendingOn: false };
const arBytes = async (f) => (f.bytes instanceof Uint8Array ? f.bytes : f.readBytes ? await f.readBytes() : new TextEncoder().encode(f.text !== undefined && f.text !== null ? f.text : await f.read()));
// the data generation a roster stage belongs to: the id of the load and the build time of its manifest (a roster read for another generation is never shown with this one)
const arGenKey = () => (typeof DB !== 'undefined' && DB.gen ? DB.gen.id + '|' + (DB.gen.manifest || '') : '');
const arStamp = () => { if (AR.pendingStamp) { AR.forGen = arGenKey(); AR.pendingStamp = false; } };   // only a sidecar accepted by THIS load is attached to this generation
// a generation that was read with the switch off carries no roster: nothing of an older generation stays attached to it
const arDrop = () => { AR.stage = null; AR.index = null; AR.shown = null; AR.forGen = ''; AR.pendingStamp = false; AR.err = ''; AR.warn = []; AR.srcTL = null; };
const arBusy = () => !!(SOURCE && ((SOURCE.kind === 'drive' && DRIVE_BUSY) || (SOURCE.kind === 'folder' && FOLDER.busy)));
function arReload() {   // the managed source or the chosen files are read again (the sidecar is part of the read); false when there is nothing to read
  if (!SOURCE) return false;
  if (SOURCE.kind === 'drive') { loadFromDrive(true, false, true); return true; }
  if (SOURCE.kind === 'folder') { loadFromFolder(true); return true; }
  if (SOURCE.kind === 'manual' && LOCAL_FILES) { loadFiles(LOCAL_FILES); return true; }
  return false;
}
function arRefreshViews() { try { buildFilterOptions(); } catch (e) { /* the filters are rebuilt by the next load */ } render(); }
async function arReloadWhenIdle() {   // the switch was turned on while a read was running: that read has no sidecar, so the next one is started as soon as it ends
  for (let i = 0; i < 480 && arBusy(); i++) await new Promise((r) => setTimeout(r, 500));
  AR.pendingOn = false;
  if (!AUTOROSTER_ON || (AR.stage && AR.forGen === arGenKey())) return;
  if (!arReload()) { arApply(); arRefreshViews(); }
}
// The switch only decides whether the saved-profile overlay is applied. OFF is immediate on every path (managed Drive, offline folder, chosen files, a failed or interrupted refresh): the visible roster is the
// embedded research roster again, with its indexes and caches rebuilt, and nothing is read. ON uses the sidecar of the displayed generation when it is still in memory, otherwise the source is read again.
function arSetEnabled(on) {
  on = !!on; const was = AUTOROSTER_ON; AUTOROSTER_ON = on;
  try { localStorage.setItem(AR_KEY, on ? 'on' : 'off'); } catch (e) { /* storage unavailable: the choice lasts for this view only */ }
  if (was === on) return;
  AR.pendingOn = false;
  if (!on) { arApply(); arRefreshViews(); return; }
  if (AR.stage && AR.forGen === arGenKey()) { arApply(); arRefreshViews(); return; }
  if (!(DB.trades.length || DB.open.length || DB.snaps.size)) { arApply(); arRefreshViews(); return; }   // nothing is loaded yet: the first read brings the sidecar
  if (arBusy()) { AR.pendingOn = true; arApply(); arRefreshViews(); arReloadWhenIdle(); return; }
  arApply(); arRefreshViews(); arReload();
}
// the legacy sync-health reading is read when the sync reports are read: a change reads the source again
function arSetSyncFix(on) {
  on = !!on; if (on === SYNC_FIX) return; SYNC_FIX = on;
  try { localStorage.setItem(SYNC_KEY, on ? 'on' : 'legacy'); } catch (e) { /* this view only */ }
  if (!arReload()) render();
}
// keep / restore together with the data generation (a refresh that fails brings the earlier generation back with the roster it was shown with)
const arSnapshot = () => ({ stage: AR.stage, index: AR.index, warn: AR.warn, err: AR.err, at: AR.at, source: AR.source, shown: AR.shown, forGen: AR.forGen });
function arRestore(s) { if (!s) return; AR.stage = s.stage; AR.index = s.index; AR.warn = s.warn; AR.err = s.err; AR.at = s.at; AR.source = s.source; AR.shown = s.shown || null; AR.forGen = s.forGen || ''; AR.pendingStamp = false; }
/* ---- read the sidecar of one generation: items = the roster files the loader presented (index + payloads) ---- */
async function arIngest(items, opts) {
  opts = opts || {}; const t0 = perfNow(), man = opts.manual ? null : (SOURCE && SOURCE.manifest && SOURCE.manifest.roster);
  try {
    if (!AUTOROSTER_ON) return;
    if (man && man.error) { AR.err = 'the build could not write the roster sidecar: ' + man.error; AR.warn = []; return; }
    const idx = items.find((f) => /^mt4dash_roster_index\.json$/i.test(f.name));
    if (!idx) { if (man) AR.err = 'the manifest lists a roster index that was not found next to the data files (still syncing?): the earlier roster stays'; else if (!opts.manual) { arDrop(); } return; }   // no roster block in this generation = no roster in it
    const ib = await arBytes(idx), ibSha = RosterEngine.sha256(ib);
    if (man && man.indexSha256 && ibSha !== man.indexSha256) throw new Error('the roster index is not the one the manifest pins (a build is still being written): the earlier roster stays');
    const index = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(ib)); const bytesByHash = new Map();
    for (const f of items) { const m = /^roster_([0-9a-f]{64})\.json$/i.exec(f.name); if (m) bytesByHash.set(m[1].toLowerCase(), await arBytes(f)); }
    const readUtc = man && man.generatedUtc ? man.generatedUtc : new Date().toISOString();   // the generation clock: what was saved after the build started cannot be part of it
    const res = RosterEngine.stage({ roster: index, bytesByHash, readUtc, previous: AR.stage ? AR.stage.state : null, cache: AR.cache });
    if (opts.expectGen && opts.expectGen !== arGenKey()) { AR.err = 'the data were replaced while these files were read: they were not applied'; return; }   // nothing is committed against another generation
    AR.warn = res.warnings || []; AR.err = res.accepted ? '' : (res.warnings[0] || 'roster update held');
    // ONE commit: the stage, its index and the label that says where it came from change together (a failure above leaves all three as they were)
    if (res.accepted) { AR.stage = res; AR.index = index; AR.at = Date.now(); AR.source = opts.source || (SOURCE && SOURCE.kind) || ''; AR.shown = { origin: man ? 'manifest' : 'manual', indexSha256: ibSha, generatedUtc: index.generatedUtc || '', readUtc, source: AR.source, at: AR.at }; AR.pendingStamp = true; }
    perfAdd('roster', perfNow() - t0); perfCount('rosterFiles', bytesByHash.size);
  } catch (e) { AR.err = 'roster sidecar not read: ' + ((e && e.message) || e) + ' (the earlier roster stays)'; }
}
/* ---- build the visible roster from the embedded one plus the newest saved version of every identity ---- */
const arKV = (S, k, f) => (S[k] === undefined ? 'not in the saved subset' : f ? f(S[k]) : S[k]);
const arB = (v) => String(v) === 'true';
const arN = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
const arSrc = (r) => [...new Set(r.source_magics)].sort((a, b) => a - b).join(',');
const arTf = (m) => { m = +m; return m === 1 ? 'M1' : m === 5 ? 'M5' : m === 15 ? 'M15' : m === 30 ? 'M30' : m === 60 ? 'H1' : m === 240 ? 'H4' : m === 1440 ? 'D1' : 'M' + m; };
function arTerm(account, snapTerminal, tmap, machine) { const known = tmap.get(account); if (known) return known; const m = machine === 'HOME' && /^Terminal_([1-9][0-9]{0,2})$/.exec(snapTerminal); return m ? 'T' + m[1] : snapTerminal; }   // a terminal the roster has never seen is named as the roster names its siblings (T36, as T10), only on the PC the roster's T-codes come from
function arTermMap(B) {
  const c = new Map();   // the terminal code the roster already uses for an account, as the earlier import did (a renamed local terminal must not split a terminal in two)
  for (const l of [B.masters, B.faders, B.copiers]) for (const e of l) { let o = c.get(e.a); if (!o) c.set(e.a, o = new Map()); o.set(e.t, (o.get(e.t) || 0) + 1); }
  const out = new Map(); for (const [a, o] of c) { const all = [...o].sort((x, y) => y[1] - x[1]); const pref = all.filter(([t]) => !/^Terminal_|^Phase4-/.test(t)); out.set(a, (pref[0] || all[0])[0]); } return out;
}
function arInfo(x, H, now) {
  const st = H.streams.get(x.stream), r = x.row;
  return { key: x.key, state: x.presence, first: x.firstSeen, since: x.observed_from, ended: x.superseded_at, expert: r.expert, host: r.host_symbol + ' ' + arTf(r.host_minutes), stream: x.stream, terminal: x.terminal, machine: x.machine_id,
    versions: 1, uncertain: x.uncertainNow ? x.uncertainNow.reasons : null, rebaselines: x.rebaselines.length, binary: r.binary_sha256 || '', lastScan: st ? st.lastScan : '', ageMin: st ? st.ageMinutes : NaN, streamStatus: st ? st.status : '', confirmedVia: x.confirmedVia || '', changes: [] };
}
function arFaderEntry(x, t, info) {
  const r = x.row, S = r.settings, lot = arN(S.InpLotMultiplier), fix = arN(S.InpFixedLot), cap = arB(S.InpUseMasterGroupLossCap), fl = arN(S.InpFaderMaxFloatingLossUSD), dg = arB(S.InpUseDailyLossGuard), add = arN(S.InpAddCopy);
  const kv = [['Account', x.account], ['EA version', r.expert], ['Configuration', 'Saved profile, observed ' + x.observed_from.slice(0, 16).replace('T', ' ') + ' UTC (automatic)'], ['Deployment check', 'Saved settings; runtime not inferred'],
    ['Trade selection', 'not in the saved subset'], ['Close handling', arKV(S, 'InpSyncCloseWithMaster', (v) => (arB(v) ? 'Follow source close' : 'Does not follow source close'))], ['Wait on close', arKV(S, 'InpSpreadWaitMaxSeconds', (v) => arN(v) + ' seconds maximum')],
    ['Source protection', arKV(S, 'InpAllowMissingMasterTP', (v) => (arB(v) ? 'May copy missing TP using fallback' : 'Both source SL and TP required'))], ['Daily guard', arKV(S, 'InpUseDailyLossGuard', (v) => (arB(v) ? 'On' : 'Off'))],
    ['Extra copies', S.InpAddCopy === undefined ? 'not in the saved subset' : add > 0 ? 'On; share undefined' : 'Off'], ['Entry age', S.InpMaxMasterAgeSeconds === undefined ? 'not in the saved subset' : (arN(S.InpMinMasterAgeSeconds) || 0) + '–' + arN(S.InpMaxMasterAgeSeconds) + ' seconds'],
    ['Rollover', S.InpRolloverStart === undefined ? 'not in the saved subset' : S.InpRolloverStart + '–' + S.InpRolloverEnd + ' broker time']];
  const p = [[fix > 0 ? 'Size: fixed ' + fix + ' lots' : lot !== null ? 'Size: ' + lot + '× source' : 'Size: not in the saved subset', ''], ['Symbols: ' + (S.InpSymbols || 'not in the saved subset'), '']]; if (dg) p.push(['Daily guard on', 'amber']); if (add > 0) p.push(['Extra copies', 'amber']);
  return { t, a: x.account, r: 'FADER', m: x.magic, n: info.host + ' · ' + (cap ? '$' + arN(S.InpMasterGroupLossUSD) + ' source loss cap' : fl > 0 ? '$' + fl + ' loss cap' : S.InpUseMasterGroupLossCap === undefined ? 'cap not in the saved subset' : 'no money cap'), l: arNice(r.expert),
    d: 'Saved profile, automatic. ' + (S.InpSyncCloseWithMaster === undefined ? '' : arB(S.InpSyncCloseWithMaster) ? 'Follows source closes. ' : 'Does not follow source closes. ') + (arN(S.InpFaderDisasterSLPips) > 0 ? 'Separate stop ceiling: ' + arN(S.InpFaderDisasterSLPips) + ' pips. ' : '') + (S.InpAddCopy === undefined ? '' : add > 0 ? 'Extra orders enabled.' : 'No extra orders.'),
    st: ['Saved profile (auto)', 'neutral'], nw: 0, b: r.expert, src: arSrc(r), fby: '', p, k: kv, rt: ['UNVERIFIED', null, null, false, true, 'AUTO_SAVED_PROFILE', 'Automatic saved-profile observation ' + x.observed_from.slice(0, 16).replace('T', ' ') + ' UTC; not verified by trades'],
    sc: ['UNKNOWN', null, null, null], em: add > 0 ? Math.round(add) : 0, pw: arB(S.InpPreWindowAddon) ? 1 : 0, cs: 'UNKNOWN', fc: 0,
    fg: [cap, cap ? arN(S.InpMasterGroupLossUSD) : null, fl || 0, dg, dg ? arN(S.InpDailyLossLimit) : null, arN(S.InpFaderDisasterSLPips) || 0, arN(S.InpFaderSLMultiplier) || 0, arN(S.InpMaxMasterAgeSeconds) || 0, ''], sz: [lot === null ? 1.0 : lot, fix || 0.0] };
}
function arMasterEntry(x, t, info) {
  const r = x.row, S = r.settings, p = []; if (S.SignalTimeframe !== undefined) p.push(['Signal: ' + S.SignalTimeframe, '']); if (S.StopLossATRMult !== undefined) p.push(['Stop: ' + S.StopLossATRMult + ' ATR', '']); const om = S.MaximumOrderLots || S.MaxLotPerTrade || S.MaximumLots; if (om !== undefined) p.push(['Order max: ' + om + ' lots', '']);
  return { t, a: x.account, r: 'MASTER', m: x.magic, n: arNice(r.expert) + ' · ' + info.host, l: arNice(r.expert), d: 'Saved profile, automatic: attached on ' + info.host + '. Nothing about its trading is inferred from the saved profile.', st: ['Saved profile (auto)', 'neutral'], nw: 0, b: r.expert, src: '', fby: '', p,
    k: [['Account', x.account], ['EA version', r.expert], ['Configuration', 'Saved profile, observed ' + x.observed_from.slice(0, 16).replace('T', ' ') + ' UTC (automatic)'], ['Deployment check', 'Saved settings; runtime not inferred']], rt: ['UNVERIFIED', null, null, false, true, 'AUTO_SAVED_PROFILE', 'Automatic saved-profile observation ' + x.observed_from.slice(0, 16).replace('T', ' ') + ' UTC; not verified by trades'], mc: ['UNKNOWN', null, null, null] };
}
function arCopierEntry(x, t, info) {
  const r = x.row, S = r.settings;
  return { t, a: x.account, r: 'COPIER', m: x.magic, n: arNice(r.expert) + ' receiver', l: arNice(r.expert) + ' receiver', d: 'Same-direction receiver (saved profile, automatic): source account ' + r.source_account + ' (' + r.source_server + ') fader ' + r.source_magics.join(',') + '. ' + (S.LotMultiplier !== undefined ? 'Lot multiplier ' + S.LotMultiplier + '. ' : '') + (S.ObserveOnly === 'true' ? 'Observation only. ' : ''), st: ['Saved profile (auto)', 'neutral'], nw: 0, b: r.expert, src: arSrc(r), fby: '', p: [],
    k: [['Account', x.account], ['EA version', r.expert], ['Configuration', 'Saved profile, observed ' + x.observed_from.slice(0, 16).replace('T', ' ') + ' UTC (automatic)'], ['Deployment check', 'Saved settings; runtime not inferred']], rt: ['UNVERIFIED', null, null, false, true, 'AUTO_SAVED_PROFILE', 'Automatic saved-profile observation; source account ' + r.source_account], _pa: r.source_account };
}
const arCsvSafe = (v) => (typeof v === 'string' && (/^[=+@\t\r]/.test(v) || /^-(?![\d.])/.test(v)) ? "'" + v : v);   // text from a saved profile that a spreadsheet would read as a formula is shown and saved with a leading apostrophe
const arNice = (s) => String(s).replace(/_/g, ' ');   // an expert name has no space to wrap at: shown with spaces, matched with the original
const arStateText = (s) => ({ present: 'saved profile · attached', uncertain: 'saved profile · uncertain', detach_pending: 'saved profile · detachment pending (one scan)', detached: 'saved profile · detached (two scans)', absent_pending: 'not in the saved profile (one scan)', absent: 'not in the saved profile (two scans)', held: 'saved profile lists it but it needs review', blind: 'cannot tell (a chart could not be read)', partial: 'cannot tell (this observation lists only new or changed strategies)', controller: 'cannot tell (a controller can hide methods)' }[s] || s);

/* ---- settings of an entry: what the research roster shows against what the saved chart says, input by input ----
   Only an input that the saved subset really holds is compared (a missing one is "not in the saved subset", never "changed"). A difference is listed with BOTH values, the card then shows the saved value
   (the research value stays in the change list), and nothing here says the setting is what the terminal RAN: a saved profile is evidence of what was saved. */
const arHas = (S, k) => S[k] !== undefined;
function arSavedFacts(S) {
  const n = (k) => (arHas(S, k) ? arN(S[k]) : undefined), b = (k) => (arHas(S, k) ? arB(S[k]) : undefined), cap = b('InpUseMasterGroupLossCap'), dg = b('InpUseDailyLossGuard'), z = (v) => (v === null ? 0 : v);
  return { lot: n('InpLotMultiplier'), fix: arHas(S, 'InpFixedLot') ? z(n('InpFixedLot')) : undefined, cap, capUsd: arHas(S, 'InpMasterGroupLossUSD') && cap !== undefined ? (cap ? n('InpMasterGroupLossUSD') : null) : undefined,
    fl: arHas(S, 'InpFaderMaxFloatingLossUSD') ? z(n('InpFaderMaxFloatingLossUSD')) : undefined, dg, dgUsd: arHas(S, 'InpDailyLossLimit') && dg !== undefined ? (dg ? n('InpDailyLossLimit') : null) : undefined,
    dsl: arHas(S, 'InpFaderDisasterSLPips') ? z(n('InpFaderDisasterSLPips')) : undefined, slm: arHas(S, 'InpFaderSLMultiplier') ? z(n('InpFaderSLMultiplier')) : undefined,
    ageMax: arHas(S, 'InpMaxMasterAgeSeconds') ? z(n('InpMaxMasterAgeSeconds')) : undefined, add: arHas(S, 'InpAddCopy') ? z(n('InpAddCopy')) : undefined, pwa: b('InpPreWindowAddon'),
    close: arHas(S, 'InpSyncCloseWithMaster') ? (arB(S.InpSyncCloseWithMaster) ? 'Follow source close' : 'Does not follow source close') : undefined,
    wait: arHas(S, 'InpSpreadWaitMaxSeconds') ? arN(S.InpSpreadWaitMaxSeconds) + ' seconds maximum' : undefined,
    tp: arHas(S, 'InpAllowMissingMasterTP') ? (arB(S.InpAllowMissingMasterTP) ? 'May copy missing TP using fallback' : 'Both source SL and TP required') : undefined,
    age: arHas(S, 'InpMaxMasterAgeSeconds') ? (arN(S.InpMinMasterAgeSeconds) || 0) + '–' + arN(S.InpMaxMasterAgeSeconds) + ' seconds' : undefined,
    roll: arHas(S, 'InpRolloverStart') ? S.InpRolloverStart + '–' + S.InpRolloverEnd + ' broker time' : undefined, sym: arHas(S, 'InpSymbols') ? String(S.InpSymbols) : undefined };
}
function arEntryFacts(e) {
  const kv = (k) => { const r = (e.k || []).find((q) => q[0] === k); return r ? String(r[1]) : undefined; }, sz = e.sz, fg = e.fg, sy = (e.p || []).find((q) => /^Symbols: /.test(q[0]));
  return { lot: sz ? sz[0] : undefined, fix: sz ? sz[1] : undefined, cap: fg ? fg[0] : undefined, capUsd: fg ? fg[1] : undefined, fl: fg ? fg[2] : undefined, dg: fg ? fg[3] : undefined, dgUsd: fg ? fg[4] : undefined, dsl: fg ? fg[5] : undefined, slm: fg ? fg[6] : undefined,
    ageMax: fg ? fg[7] : undefined, add: e.em, pwa: e.pw === undefined ? undefined : !!e.pw, close: kv('Close handling'), wait: kv('Wait on close'), tp: kv('Source protection'), age: kv('Entry age'), roll: kv('Rollover'), sym: sy ? sy[0].replace(/^Symbols: /, '') : undefined };
}
const arShow = (v) => (v === null || v === undefined ? '(none)' : v === true ? 'on' : v === false ? 'off' : String(v));
// [key, what is listed, the other keys that must follow it]
const AR_FIELDS = [['lot', 'lot multiplier'], ['fix', 'fixed lot'], ['add', 'extra copies (mode)'], ['pwa', 'pre-window add-on'], ['cap', 'source loss cap'], ['capUsd', 'source loss cap amount (USD)'], ['fl', 'floating loss cap (USD)'], ['dg', 'daily loss guard'], ['dgUsd', 'daily loss limit (USD)'],
  ['dsl', 'stop ceiling (pips)'], ['slm', 'stop multiplier'], ['age', 'entry age window'], ['close', 'close handling'], ['wait', 'wait on close'], ['tp', 'source protection (TP)'], ['roll', 'rollover window'], ['sym', 'symbols']];
const arSame = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b);
function arDiffFacts(have, saved) { const out = []; for (const [k, label] of AR_FIELDS) { if (saved[k] === undefined || have[k] === undefined) continue; if (!arSame(have[k], saved[k])) out.push({ k, field: label, from: arShow(have[k]), to: arShow(saved[k]), fromRaw: have[k], toRaw: saved[k] }); } return out; }
// the entry carries the saved value of every compared input that differs; the research value is kept in the change list. The text fields of the card are rebuilt from the same formulas as a new entry.
function arPatchEntry(e, saved, diffs) {
  const ks = new Set(diffs.map((d) => d.k)); const sz = (e.sz || [1, 0]).slice(), fg = (e.fg || [false, null, 0, false, null, 0, 0, 0, '']).slice();
  if (ks.has('lot')) sz[0] = saved.lot; if (ks.has('fix')) sz[1] = saved.fix; if (ks.has('cap')) fg[0] = saved.cap; if (ks.has('capUsd')) fg[1] = saved.capUsd; if (ks.has('fl')) fg[2] = saved.fl; if (ks.has('dg')) fg[3] = saved.dg; if (ks.has('dgUsd')) fg[4] = saved.dgUsd;
  if (ks.has('dsl')) fg[5] = saved.dsl; if (ks.has('slm')) fg[6] = saved.slm; if (ks.has('age') && saved.ageMax !== undefined) fg[7] = saved.ageMax;
  if (ks.has('lot') || ks.has('fix')) e.sz = sz; if (['cap', 'capUsd', 'fl', 'dg', 'dgUsd', 'dsl', 'slm', 'age'].some((k) => ks.has(k))) e.fg = fg; if (ks.has('add')) e.em = saved.add > 0 ? Math.round(saved.add) : 0; if (ks.has('pwa')) e.pw = saved.pwa ? 1 : 0;
  const rows = { close: 'Close handling', wait: 'Wait on close', tp: 'Source protection', age: 'Entry age', roll: 'Rollover' }; let k2 = (e.k || []).map((q) => q.slice());
  for (const [id, name] of Object.entries(rows)) if (ks.has(id)) { const r = k2.find((q) => q[0] === name); if (r) r[1] = saved[id]; else k2.push([name, saved[id]]); }
  if (ks.has('dg')) { const r = k2.find((q) => q[0] === 'Daily guard'); if (r) r[1] = saved.dg ? 'On' : 'Off'; }
  if (ks.has('add')) { const r = k2.find((q) => q[0] === 'Extra copies'); if (r) r[1] = saved.add > 0 ? 'On; share undefined' : 'Off'; }
  e.k = k2;
  let p = (e.p || []).map((q) => q.slice());   // pills: size, symbols and the two amber flags follow the saved values
  if (ks.has('lot') || ks.has('fix')) { const fx = sz[1], lt = sz[0], txt = fx > 0 ? 'Size: fixed ' + fx + ' lots' : lt !== null && lt !== undefined ? 'Size: ' + lt + '× source' : 'Size: not in the saved subset'; const i = p.findIndex((q) => /^Size: /.test(q[0])); if (i >= 0) p[i][0] = txt; else p.unshift([txt, '']); }
  if (ks.has('sym')) { const i = p.findIndex((q) => /^Symbols: /.test(q[0])); const txt = 'Symbols: ' + saved.sym; if (i >= 0) p[i][0] = txt; else p.push([txt, '']); }
  if (ks.has('dg')) { p = p.filter((q) => q[0] !== 'Daily guard on'); if (saved.dg) p.push(['Daily guard on', 'amber']); }
  if (ks.has('add')) { p = p.filter((q) => q[0] !== 'Extra copies'); if (saved.add > 0) p.push(['Extra copies', 'amber']); }
  e.p = p; return e;
}
const arSetKV = (e, name, value) => { const k = (e.k || []).map((q) => q.slice()); const r = k.find((q) => q[0] === name); if (r) r[1] = value; else k.push([name, value]); e.k = k; };
const arShort = (h) => (h ? String(h).slice(0, 12) + '…' : '(not recorded)');

/* ---- what the CLOSED TRADES say about a strategy the saved profile cannot classify (evidence only: nothing here assigns a role, a source or a route) ----
   For the accounts of the review lines: own orders (no copy comment) and copy orders by source account and master magic (the page's own ticket resolver), and the other accounts whose copies name these accounts' tickets. */
let AR_OBS = null, AR_OBS_KEY = '';
function arObsIndex(accounts) {
  const key = GEN_KEY() + '|' + [...accounts].sort().join(','); if (AR_OBS && AR_OBS_KEY === key) return AR_OBS;
  const want = new Set(accounts), own = new Map(), kids = new Map(), ix = ticketIndex();
  for (const t of DB.trades) {
    const f = faderOf(t);
    if (want.has(t.account)) {
      const k = t.account + '|' + t.magic; let o = own.get(k); if (!o) own.set(k, o = { n: 0, plain: 0, copies: 0, first: Infinity, last: -Infinity, src: new Map(), unresolved: 0 });
      o.n++; if (t.closeTime < o.first) o.first = t.closeTime; if (t.closeTime > o.last) o.last = t.closeTime;
      if (!f.is) o.plain++; else { o.copies++; if (f.master) { const s = srcOf(t); if (s) { const sk = s.account + '|' + s.magic; o.src.set(sk, (o.src.get(sk) || 0) + 1); } else o.unresolved++; } else o.unresolved++; }
    }
    if (f.is && f.master) { const v = ix.closed.get(f.master); if (v && (Array.isArray(v) ? v.some((c) => want.has(c.account)) : want.has(v.account))) { const s = srcOf(t); if (s && want.has(s.account)) { const k = s.account + '|' + s.magic; let m = kids.get(k); if (!m) kids.set(k, m = new Map()); const ck = t.account + '|' + t.magic; m.set(ck, (m.get(ck) || 0) + 1); } } }
  }
  AR_OBS = { own, kids }; AR_OBS_KEY = key; return AR_OBS;
}
function arObsText(idx, account, magics) {
  const rows = (magics && magics.length ? magics : [...idx.own.keys()].filter((k) => k.startsWith(account + '|')).map((k) => k.slice(account.length + 1))).map((m) => idx.own.get(account + '|' + m)).filter(Boolean);
  if (!rows.length) return 'no closed order of this magic in the loaded data';
  const sum = (f) => rows.reduce((a, o) => a + f(o), 0), n = sum((o) => o.n), plain = sum((o) => o.plain), copies = sum((o) => o.copies), un = sum((o) => o.unresolved), bits = [];
  const src = new Map(); for (const o of rows) for (const [k, v] of o.src) { const a = k.split('|')[0]; let q = src.get(a); if (!q) src.set(a, q = { n: 0, masters: new Set() }); q.n += v; q.masters.add(k.split('|')[1]); }
  if (plain) bits.push(plain.toLocaleString('en-US') + ' own order' + (plain === 1 ? '' : 's') + ' (no copy comment)');
  if (copies) bits.push(copies.toLocaleString('en-US') + ' copy order' + (copies === 1 ? '' : 's') + (src.size ? ' from ' + [...src].map(([a, q]) => 'account ' + a + ' (' + q.masters.size + ' master' + (q.masters.size === 1 ? '' : 's') + ', ' + q.n.toLocaleString('en-US') + ')').join(', ') : '') + (un ? ', ' + un.toLocaleString('en-US') + ' without a usable master' : ''));
  const ch = new Map(); for (const m of (magics && magics.length ? magics : [...idx.own.keys()].filter((k) => k.startsWith(account + '|')).map((k) => k.slice(account.length + 1)))) { const km = idx.kids.get(account + '|' + m); if (km) for (const [ck, v] of km) ch.set(ck.split('|')[0], (ch.get(ck.split('|')[0]) || 0) + v); }
  if (ch.size) bits.push('copied by ' + [...ch].map(([a, v]) => 'account ' + a + ' (' + v.toLocaleString('en-US') + ')').join(', '));
  const first = Math.min(...rows.map((o) => o.first)), last = Math.max(...rows.map((o) => o.last));
  return bits.join('; ') + ' · ' + fmtDate(first) + ' – ' + fmtDate(last) + ' · ' + n.toLocaleString('en-US') + ' closed orders in all';
}
function arApply() {
  if (!ROSTER || !AR.base) return;
  const B = AR.base, view = { on: false, adds: [], changes: [], absent: [], notes: [], review: [], streams: [], counts: {}, pretty: B.pretty };
  let F = B.faders, M = B.masters, C = B.copiers, P = B.pretty;
  const stg = AUTOROSTER_ON && AR.stage && AR.stage.state;
  if (stg && stg.history) {
    const H = stg.history, now = new Date().toISOString(), tmapAll = arTermMap(B);
    RosterEngine.presence(H, stg.receipts, now); view.on = true; view.index = AR.index; view.streams = [...H.streams.values()];
    const idx = (l) => { const m = new Map(); for (const e of l) m.set(e.a + '|' + e.m, e); return m; }, iF = idx(B.faders), iM = idx(B.masters), iC = idx(B.copiers), tmap = tmapAll;
    const addF = [], addM = [], addC = [], repF = new Map(), repM = new Map(), repC = new Map(), pretty = Object.assign({}, B.pretty);
    const termLabel = (account, snapT, machine) => { const c = arTerm(account, snapT, tmapAll, machine); return pretty[c] || (/^T([1-9][0-9]{0,2})$/.test(c) ? 'Terminal ' + c.slice(1) : c); };
    const latest = new Map(); for (const x of H.versions) { const o = latest.get(x.key); if (!o || x.observed_from > o.observed_from) latest.set(x.key, x); }
    const verCount = new Map(); for (const x of H.versions) verCount.set(x.key, (verCount.get(x.key) || 0) + 1);
    const byKeyAll = new Map(); for (const x of H.versions) { let a = byKeyAll.get(x.key); if (!a) byKeyAll.set(x.key, a = []); a.push(x); }
    for (const a of byKeyAll.values()) a.sort((p, q) => (p.observed_from < q.observed_from ? -1 : p.observed_from > q.observed_from ? 1 : 0));
    // Declared source masters over time. The research roster's list is what the dashboard has always used for the orders it covers; every SAVED version is valid from the moment it was first observed.
    // A closed order is matched with the list that was valid when it was placed (see rosSrcMagics): a later edit of a source list never re-assigns an earlier order.
    const tl = new Map(), droppedFollow = new Set();
    for (const x of H.versions) { if (x.role !== 'fader') continue; const k = x.account + '|' + x.magic; let a = tl.get(k); if (!a) tl.set(k, a = []); a.push({ from: Date.parse(x.observed_from), set: new Set(x.row.source_magics.map(String)), kind: 'saved', at: x.observed_from }); }
    for (const [k, a] of tl) { a.sort((p, q) => p.from - q.from); const b = iF.get(k); if (b && b.src) a.unshift({ from: -Infinity, set: new Set(String(b.src).split(',').map((q) => q.trim()).filter(Boolean)), kind: 'research', at: '' }); }
    { const roleBy = new Map();   // the same magic number on one account used by more than one role over the saved history: closed orders carry the magic only
      for (const x of H.versions) { if (x.role !== 'fader' && x.role !== 'master' && x.role !== 'receiver') continue; const k = x.account + '|' + x.magic; let m = roleBy.get(k); if (!m) roleBy.set(k, m = new Map()); const o = m.get(x.role); if (!o || x.observed_from > o.observed_from) m.set(x.role, x); }
      for (const m of roleBy.values()) if (m.size > 1) for (const x of m.values()) view.review.push({ account: x.account, magic: x.magic, terminal: termLabel(x.account, x.terminal, x.machine_id), expert: x.row.expert, host: x.row.host_symbol + ' ' + arTf(x.row.host_minutes), reasons: ['magic_reused_across_roles'], at: x.observed_from, stream: x.stream }); }
    const followers = new Map();
    for (const x of latest.values()) if (x.role === 'fader' && x.presence !== 'detached') for (const m of x.row.source_magics) { if (x.row.source_account !== x.account) continue; const k = x.account + '|' + m; let s = followers.get(k); if (!s) followers.set(k, s = new Set()); s.add(x.magic); }
    const seen = new Set(), srvOf = new Map(), clash = new Set();
    for (const x of latest.values()) { const o = srvOf.get(x.account); if (o === undefined) srvOf.set(x.account, x.server); else if (o !== x.server) clash.add(x.account); }
    for (const x of latest.values()) {
      if (x.role !== 'fader' && x.role !== 'master' && x.role !== 'receiver') continue;
      if (clash.has(x.account)) { view.review.push({ account: x.account, magic: x.magic, terminal: termLabel(x.account, x.terminal, x.machine_id), expert: x.row.expert, host: x.row.host_symbol + ' ' + arTf(x.row.host_minutes), reasons: ['server_collision'], at: x.observed_from, stream: x.stream }); continue; }
      const k = x.account + '|' + x.magic, set = x.role === 'fader' ? [iF, repF, addF] : x.role === 'master' ? [iM, repM, addM] : [iC, repC, addC];
      const other = x.role === 'fader' ? (iM.get(k) || iC.get(k)) : x.role === 'master' ? (iF.get(k) || iC.get(k)) : (iF.get(k) || iM.get(k));
      const base = set[0].get(k), info = arInfo(x, H, now); info.versions = verCount.get(x.key) || 1; seen.add(x.role + '|' + k);
      if (!base && other) { view.notes.push('Magic ' + x.magic + ' on account ' + x.account + ' is a ' + x.role + ' in the saved profile but the roster lists it as ' + other.r.toLowerCase() + ': nothing was added or changed (role conflict, review).'); view.review.push({ account: x.account, magic: x.magic, terminal: (B.pretty[other.t] || other.t), expert: x.row.expert, host: info.host, reasons: ['role_differs_from_roster'], at: x.observed_from, stream: x.stream }); continue; }
      const t = arTerm(x.account, x.terminal, tmap, x.machine_id); if (!pretty[t]) pretty[t] = /^T([1-9][0-9]{0,2})$/.test(t) ? 'Terminal ' + t.slice(1) : t;
      if (!base) {
        const e = x.role === 'fader' ? arFaderEntry(x, t, info) : x.role === 'master' ? arMasterEntry(x, t, info) : arCopierEntry(x, t, info); info.added = true; e._auto = info; set[2].push(e);
        view.adds.push({ e, info, role: x.role });
      } else {
        const e = Object.assign({}, base); info.added = false;
        const live = x.presence !== 'detached' && x.presence !== 'detach_pending', all = byKeyAll.get(x.key) || [], pv = all.length > 1 ? all[all.length - 2] : null, obs = arDate(x.observed_from);
        const win = pv ? 'after the scan of ' + arDate(pv.lastSeen) + ' and by ' + obs + ' UTC' : 'after the research roster of ' + String(ROSTER.updated).slice(0, 10) + ' and by ' + obs + ' UTC';
        const note = (field, from, to) => info.changes.push({ field, from, to, observed: x.observed_from, window: win, basis: pv ? 'earlier saved version' : 'research roster' });
        if (live) {   // a detached or pending strategy keeps what the research roster says: the saved profile no longer shows it
          if (x.role === 'fader') {
            const ns = arSrc(x.row), os = String(base.src || '').split(',').map((q) => q.trim()).filter(Boolean).sort((a, b) => a - b).join(',');
            if (ns && ns !== os) { note('source masters', os || '(none)', ns); e.src = ns; for (const m0 of os.split(',').filter(Boolean)) if (!ns.split(',').includes(m0)) droppedFollow.add(x.account + '|' + m0 + '|' + x.magic); }
            const saved = arSavedFacts(x.row.settings), diffs = arDiffFacts(arEntryFacts(base), saved);
            if (diffs.length) { arPatchEntry(e, saved, diffs); for (const d of diffs) note(d.field, d.from, d.to); }
          }
          if (base.b && base.b !== 'UNKNOWN') { if (base.b !== x.row.expert) { note('EA name', base.b, x.row.expert); e.b = x.row.expert; arSetKV(e, 'EA version', x.row.expert); } }   // the card shows the saved name; the research name stays in the change list
          else if (x.row.expert) { note('EA name', '(not recorded in the roster)', x.row.expert); e.b = x.row.expert; }
          if (pv) {   // what changed between two SAVED versions that the research roster cannot show: a rebuilt program (same name or not) and inputs outside the stored subset (their values are not known)
            const b0 = pv.row.binary_sha256, b1 = x.row.binary_sha256, binDiff = !!(b0 && b1 && b0 !== b1);
            if (binDiff) note(pv.row.expert === x.row.expert ? 'compiled build (same EA name)' : 'compiled build', arShort(b0), arShort(b1));
            const kn = arDiffFacts(arSavedFacts(pv.row.settings), arSavedFacts(x.row.settings));
            if (!binDiff && !kn.length && arSrc(pv.row) === arSrc(x.row) && pv.row.expert === x.row.expert && pv.row.settings_hash !== x.row.settings_hash) note('saved inputs outside the stored subset', 'earlier values not recorded', 'changed (value unknown)');
          }
        }
        e._auto = info; set[1].set(k, e); if (info.changes.length) view.changes.push({ e, info, role: x.role });
      }
      if (x.presence === 'detach_pending' || x.presence === 'detached') view.absent.push({ e: (set[1].get(k) || set[2].find((z) => z.a === x.account && z.m === x.magic)), info, role: x.role });
    }
    // identities of the registry that no saved version mentions: state them (never "detached": nothing was seen attached), unless the saved profile cannot settle it
    const flaggedBy = new Map(), ctrl = new Set();
    for (const x of H.exceptions) { const a = H.streams.get(x.stream) ? H.streams.get(x.stream).account : ''; flaggedBy.set(a + '|' + x.magic, x); if (x.reasons.some((z) => /controller_methods|magic_unknown|method_unverified/.test(z))) ctrl.add(a); }
    const okAcc = new Map(); for (const s of H.streams.values()) if (s.status === 'ok' && s.snapshots) okAcc.set(s.account, s);
    const mark = (list, rep, role) => { for (const e of list) {
      if (!okAcc.has(e.a) || seen.has(role + '|' + e.a + '|' + e.m)) continue; const s = okAcc.get(e.a), fb = flaggedBy.get(e.a + '|' + e.m);
      const state = fb ? 'held' : s.partial ? 'partial' : s.blind ? 'blind' : role === 'master' && ctrl.has(e.a) ? 'controller' : (s.snapshots >= 2 || s.confirmedAt ? 'absent' : 'absent_pending');
      const c = Object.assign({}, e); c._auto = { state, first: '', since: s.last, ended: '', expert: '', host: '', stream: s.key, terminal: s.terminal, machine: s.machine_id, versions: 0, uncertain: fb ? fb.reasons : null, rebaselines: 0, binary: '', lastScan: s.lastScan, ageMin: s.ageMinutes, streamStatus: s.status, confirmedVia: '', changes: [], added: false, registryOnly: true };
      rep.set(e.a + '|' + e.m, rep.get(e.a + '|' + e.m) || c); if (state === 'absent' || state === 'absent_pending') view.absent.push({ e: c, info: c._auto, role }); } };
    mark(B.faders, repF, 'fader'); mark(B.masters, repM, 'master'); mark(B.copiers, repC, 'receiver');
    // masters: followers named by the saved source lists
    // reciprocal: a master is followed by the faders whose newest saved source list names it, and no longer by a fader whose newest list dropped it
    const dropFor = new Map(); for (const d of droppedFollow) { const [a, m, f] = d.split('|'); const k = a + '|' + m; let q = dropFor.get(k); if (!q) dropFor.set(k, q = new Set()); q.add(f); }
    for (const k of new Set([...followers.keys(), ...dropFor.keys()])) { const [a, m] = k.split('|'); const cur = repM.get(k) || addM.find((z) => z.a === a && z.m === m) || iM.get(k); if (!cur) continue; const have = new Set(String(cur.fby || '').split(',').map((q) => q.trim()).filter(Boolean)), was = [...have].sort((x, y) => x - y).join(',');
      for (const f of (dropFor.get(k) || [])) have.delete(f); for (const f of (followers.get(k) || [])) have.add(f);
      const fby = [...have].sort((x, y) => x - y).join(','); if (fby === was) continue; if (repM.has(k)) repM.get(k).fby = fby; else if (iM.has(k)) repM.set(k, Object.assign({}, iM.get(k), { fby })); else cur.fby = fby; }
    F = B.faders.map((e) => repF.get(e.a + '|' + e.m) || e).concat(addF); M = B.masters.map((e) => repM.get(e.a + '|' + e.m) || e).concat(addM); C = B.copiers.map((e) => repC.get(e.a + '|' + e.m) || e).concat(addC); P = pretty;
    for (const x of H.exceptions) { const s = H.streams.get(x.stream); view.review.push({ account: s ? s.account : '', magic: x.magic, terminal: s ? termLabel(s.account, s.terminal, s.machine_id) : '', expert: x.expert, host: x.host_symbol + ' ' + arTf(x.host_minutes), reasons: x.reasons, at: x.time, stream: x.stream }); }
    { const byKey = new Map(); for (const x of H.versions) { let a = byKey.get(x.key); if (!a) byKey.set(x.key, a = []); a.push(x); }
      view.history = []; let n = 0;
      for (const list of byKey.values()) { if (list.length < 2) continue; n++; list.sort((a, b) => (a.observed_from < b.observed_from ? -1 : a.observed_from > b.observed_from ? 1 : 0));
        list.forEach((v, i) => view.history.push({ terminal: termLabel(v.account, v.terminal, v.machine_id), account: v.account, role: v.role, magic: v.magic, n: i + 1, of: list.length, from: v.observed_from, until: v.superseded_at || '',
          how: v.superseded_at ? (v.reason === 'settings changed' ? 'replaced by a changed version' : v.reason === 'absent in later saved profile' ? 'absent in a later saved profile (' + (v.presence === 'detached' ? 'confirmed' : 'pending') + ')' : v.reason || '') : (v.presence === 'uncertain' ? 'in force (uncertain)' : 'in force'),
          expert: v.row.expert, host: v.row.host_symbol + ' ' + arTf(v.row.host_minutes), src: arSrc(v.row), notes: v.rebaselines.map((z) => z.why).join(' | ') })); }
      view.historyStrategies = n; }
    view.srcTL = tl;
    view.counts = { newFaders: addF.length, newMasters: addM.length, newReceivers: addC.length, changed: view.changes.length, pending: view.absent.filter((z) => !z.info.registryOnly && z.info.state === 'detach_pending').length, detached: view.absent.filter((z) => !z.info.registryOnly && z.info.state === 'detached').length, notListed: view.absent.filter((z) => z.info.registryOnly).length, review: view.review.length, history: view.historyStrategies || 0,
      streams: view.streams.length, ok: view.streams.filter((s) => s.status === 'ok').length, held: view.streams.filter((s) => s.status === 'held').length, awaiting: view.streams.filter((s) => s.status === 'awaiting').length, snapshots: H.inventory.length, versions: H.versions.length };
  }
  ROSTER.faders = F; ROSTER.masters = M; ROSTER.copiers = C; ROSTER.pretty = P; AR.view = view; AR.srcTL = view.on ? view.srcTL : null; AR_REV++;
  ROS_SRC = null; ROS_IDX = null; ROS_FIDX = null; ROS_FIDX_N = -1; ROS_FIRST = null; MC_CACHE = null; MC_DB = null; FS_CACHE = null; MO_CACHE = null; COV = null; UNA = null; CB_CACHE = null; FD_CACHE = null; CONS_POP = null; ROSC = { sig: '', byAM: null, map: new Map() }; ROS_ALLAM = null; ROS_MT = null; ROS_MA = null;
}
/* ---- screens ---- */
const AR_WHY = {
  controller_methods: ['Controller: methods listed in the saved inputs', 'The chart is a controller whose methods carry their own magic numbers. Held until a reviewed method map exists for this exact build (name + input version + file fingerprint).'],
  method_unverified: ['Controller: a method switch is unreadable', 'An EnableMethod / MagicMethod pair could not be read: its methods are not listed.'],
  magic_unknown: ['Controller: magic numbers not in the saved inputs', 'The controller hides its method magics. Its masters stay as the roster has them; nothing is added.'],
  magic_conflict: ['Two magic inputs disagree', 'The chart carries more than one different magic number input: none was picked.'],
  role_conflict: ['Strict-mirror identity conflict', 'The EA name says strict true mirror but no role could be settled.'], role_unknown: ['Role not recognised', 'The expert is not a known family: it is not guessed.'],
  remote_unresolved: ['Remote fader: source account not in the saved inputs', 'A remote fader names no source account. The route stays as the roster has it; no route is created.'], source_unknown: ['Source magic or account missing', 'The saved inputs do not name where this strategy copies from.'], receiver_unresolved: ['Receiver: source not complete', 'A receiver needs source account, server and fader magic.'],
  duplicate_magic: ['Duplicate magic number', 'Two charts on one account use the same magic: neither is picked.'], self_source: ['A fader lists its own magic as its source', 'Held: a copy of itself.'], chart_unparsed: ['A chart could not be read', 'The snapshot shows what it could read; it proves no absence.'], partial_evidence: ['Partial observation', 'This observation lists only some strategies, so it proves no absence.'], inputs_unavailable: ['Inputs not available', 'The chart holds no readable inputs.'], setting_unparsed: ['A saved value is not a plain number or flag', 'The value was left out; the strategy stays as it was.'], server_collision: ['The account number is saved on two broker servers', 'The roster keys entries by account and magic: nothing is merged, added or changed for this account.'], role_differs_from_roster: ['Role differs from the roster', 'The roster lists this magic with another role. Nothing was changed.'],
  controller_map_stale: ['Controller: the reviewed map is for another build', 'A reviewed method map exists for this controller on this account, but the compiled program on the terminal is not the build it names (or could not be fingerprinted): it is never applied to another build.'],
  controller_map_conflict: ['Controller: two different reviewed maps for one build', 'Nothing is expanded until the owner keeps one.'],
  role_map_stale: ['Role: the reviewed map does not cover this chart', 'A reviewed role map names this expert on this account, but not this build, chart symbol, chart period or magic: it is not applied.'],
  role_map_conflict: ['Role: two reviewed lines for one chart', 'Nothing is applied until the owner keeps one.'],
  magic_reused_across_roles: ['Same magic number used by two roles on this account', 'The saved profile shows this magic as more than one role over time (for example a fader replaced by a master). Closed orders carry the magic only, so they cannot be told apart by it: the entries stay separate, nothing is re-assigned.'] };
const arWhy = (c) => (AR_WHY[c] || [c.replace(/^unparsed_/, 'unreadable chart: '), ''])[0];
const arAge = (m) => (Number.isFinite(m) ? (m < 1 ? 'just now' : fmtDur(m * 60) + ' ago') : '–');
function arEntryBadge(e) {
  const a = e._auto; if (!a) return null; const bad = a.state === 'detached' || a.state === 'absent' || a.state === 'held', warn = a.state === 'detach_pending' || a.state === 'absent_pending' || a.state === 'uncertain' || a.state === 'blind' || a.state === 'partial' || a.state === 'controller';
  const t = el('span', { class: 'badge' + (bad || warn ? ' stale' : ''), title: arStateText(a.state) + (a.since ? ' · version since ' + String(a.since).slice(0, 16).replace('T', ' ') + ' UTC' : '') + (a.added ? ' · added by the automatic roster (not in the research roster of ' + ROSTER.updated + ')' : '') + (a.changes.length ? ' · changed: ' + a.changes.map((c) => c.field + ' ' + c.from + ' → ' + c.to).join('; ') : '') + (a.lastScan ? ' · last scan ' + String(a.lastScan).slice(0, 16).replace('T', ' ') + ' UTC (' + arAge(a.ageMin) + ')' : '') + '. A saved profile is evidence of what was saved, not of what ran.' }, (a.added ? 'auto-added · ' : '') + arStateText(a.state).replace('saved profile · ', 'saved · '));
  return t;
}
function arNewCount() { return AR.view && AR.view.on ? AR.view.review.length + AR.view.adds.length : 0; }
function arAdapt() { return AUTOROSTER_ON; }
const arDate = (s) => (s ? String(s).slice(0, 16).replace('T', ' ') : '–');
function arRenderAuto(host, byAM) {
  const V = AR.view; host.appendChild(el('h2', null, 'Saved profile (automatic roster)'));
  host.appendChild(el('p', { class: 'sub' }, 'What the terminals SAVED, read by the sync and pinned by the build manifest. It shows new strategies from their first saved observation, before any closed trade, keeps every earlier version, and lists what it could not settle. It never creates a trade, a route or a verified result.'));
  if (!V || !V.on) { host.appendChild(el('p', { class: 'muted' }, AR.err || (AUTOROSTER_ON ? 'This generation has no roster sidecar yet: the build has not written one (see the installation steps) or the files are still syncing. The research roster of ' + ROSTER.updated + ' is shown unchanged.' : 'The automatic roster is switched off: the research roster is shown exactly as before.'))); return; }
  const c = V.counts, ix = V.index || {}, s = V.streams;
  const newest = s.reduce((m, z) => (Number.isFinite(z.ageMinutes) && (!(z.ageMinutes >= 0) || z.ageMinutes < m) ? z.ageMinutes : m), Infinity), oldest = s.filter((z) => z.status === 'ok').reduce((m, z) => (Number.isFinite(z.ageMinutes) && z.ageMinutes > m ? z.ageMinutes : m), -1);
  const sum = el('p', { class: 'ros-sum' }, c.ok + ' of ' + c.streams + ' installations read' + (c.held ? ' · ' + c.held + ' held at their last good snapshot' : '') + (c.awaiting ? ' · ' + c.awaiting + ' waiting for the first scan' : '') + ' · ' + c.snapshots + ' snapshots · newest scan ' + arAge(Number.isFinite(newest) ? newest : NaN) + ' · oldest installation scan ' + arAge(oldest >= 0 ? oldest : NaN) + ' · index built ' + arDate(ix.generatedUtc) + ' UTC');
  host.appendChild(sum);
  host.appendChild(el('p', { class: 'ros-sum' }, 'New: ' + c.newFaders + ' faders, ' + c.newMasters + ' masters, ' + c.newReceivers + ' receivers · changed sets ' + c.changed + ' · strategies with earlier versions ' + (c.history || 0) + ' · detachments pending ' + c.pending + ', confirmed ' + c.detached + ' · research-roster entries not in the saved profile ' + c.notListed + ' · needs review ' + c.review));
  host.appendChild(el('p', { class: 'hint' }, 'Freshness is kept apart: this panel is the age of the SAVED PROFILE scans. The age of closed trades, open positions and the sync is on the Files and Health tabs and is not changed by a roster update.'));
  if (AR.err) host.appendChild(el('p', { class: 'warn' }, AR.err));
  for (const w of AR.warn.slice(0, 6)) host.appendChild(el('p', { class: 'warn' }, '⚠ ' + w));
  const tn = (e) => (ROSTER.pretty[e.t] || e.t);
  const rows = (list, fn) => list.map((z, i) => { const o = fn(z); for (const k of Object.keys(o)) o[k] = arCsvSafe(o[k]); return Object.assign({ key: String(i) }, o); });
  const cnt = (e) => { const a = byAM && byAM.get(e.a + '|' + e.m); return a ? a.length : 0; };
  const sect = (title, n, build) => { const d = el('details'); d.open = n > 0 && n <= 60; d.appendChild(el('summary', null, title + ' (' + n + ')')); build(d); host.appendChild(d); };
  sect('Needs review', V.review.length, (d) => {
    d.appendChild(el('p', { class: 'hint' }, 'Nothing here was added, and no route was created from it. One line per terminal, expert and reason; the research roster entry, if there is one, is unchanged. Every line is listed below.'));
    const groups = new Map();
    for (const z of V.review) { const why = z.reasons.map(arWhy).join('; '), k = z.account + '|' + z.expert + '|' + why; let g = groups.get(k); if (!g) groups.set(k, g = { terminal: z.terminal, account: z.account, expert: z.expert, host: z.host, why, n: 0, magics: [], at: z.at }); g.n++; if (z.magic) g.magics.push(z.magic); if (z.at > g.at) g.at = z.at; }
    const gl = [...groups.values()], obsIdx = arObsIndex(new Set(V.review.map((z) => z.account).filter(Boolean)));
    d.appendChild(el('p', { class: 'hint' }, '"Observed in closed trades" is evidence from the loaded trades, nothing more: it assigns no role, no source and no route. A line is settled only by a reviewed map (build fingerprint) or by a change of the saved profile itself.'));
    table(d, [{ key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'expert', label: 'Expert' }, { key: 'host', label: 'Chart' }, { key: 'why', label: 'Why' }, { key: 'n', label: 'Lines', num: true }, { key: 'magics', label: 'Magics' }, { key: 'obs', label: 'Observed in closed trades' }, { key: 'at', label: 'Saved profile of (UTC)' }],
      rows(gl, (g) => ({ terminal: g.terminal, account: g.account, expert: g.expert, host: g.host, why: g.why, n: g.n, magics: g.magics.length ? g.magics.slice(0, 8).join(', ') + (g.magics.length > 8 ? ' … +' + (g.magics.length - 8) : '') : '(none visible)', obs: g.magics.length ? arObsText(obsIdx, g.account, g.magics) : 'blank magic: nothing can be looked up', at: arDate(g.at) })), { tabId: 'auto-review-groups', defKey: 'terminal', defDir: 'asc', exportName: 'roster_review_groups', exportLabel: 'Save the short list (CSV)' });
    const all = el('details'); all.appendChild(el('summary', null, 'All ' + V.review.length + ' lines'));
    table(all, [{ key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'magic', label: 'Magic' }, { key: 'expert', label: 'Expert' }, { key: 'host', label: 'Chart' }, { key: 'why', label: 'Why' }, { key: 'obs', label: 'Observed in closed trades' }, { key: 'at', label: 'Saved profile of (UTC)' }],
      rows(V.review, (z) => ({ terminal: z.terminal, account: z.account, magic: z.magic || '(none visible)', expert: z.expert, host: z.host, why: z.reasons.map(arWhy).join('; '), obs: z.magic ? arObsText(obsIdx, z.account, [z.magic]) : 'blank magic: nothing can be looked up', at: arDate(z.at) })), { tabId: 'auto-review', defKey: 'why', defDir: 'asc', exportName: 'roster_review_list', exportLabel: 'Save all lines (CSV)' });
    d.appendChild(all); });
  sect('New strategies since the research roster (' + ROSTER.updated.slice(0, 10) + ')', V.adds.length, (d) => { d.appendChild(el('p', { class: 'hint' }, 'In the Roster lists from their first saved observation. "Closed orders" is for the dates selected above: zero is expected before the first trade.'));
    table(d, [{ key: 'role', label: 'Role' }, { key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'magic', label: 'Magic' }, { key: 'first', label: 'First saved (UTC)' }, { key: 'n', label: 'Closed orders (selection)', num: true }, { key: 'state', label: 'State' }, { key: 'expert', label: 'Expert' }, { key: 'host', label: 'Chart' }, { key: 'src', label: 'Declared source masters' }],
      rows(V.adds, (z) => ({ role: z.role, terminal: tn(z.e), account: z.e.a, magic: z.e.m, expert: z.info.expert, host: z.info.host, src: z.e.src || '', first: arDate(z.info.first), n: cnt(z.e), state: arStateText(z.info.state) })), { tabId: 'auto-new', defKey: 'first', defDir: 'desc', exportName: 'roster_new_strategies', exportLabel: 'Save the list (CSV)' }); });
  sect('Changed sets (earlier version kept)', V.changes.length, (d) => { d.appendChild(el('p', { class: 'hint' }, 'One row per changed input. DECLARED is what the research roster (or the earlier saved version) shows; OBSERVED is the first saved observation of the new value; the time it took effect is NOT known: it lies in the window shown. The card shows the saved value, the earlier value stays here and in the version history. Inputs outside the stored subset are listed as changed with the value unknown. A saved profile is evidence of what was saved, not of what ran.'));
    table(d, [{ key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'magic', label: 'Magic' }, { key: 'field', label: 'What changed' }, { key: 'from', label: 'Declared (roster / earlier version)' }, { key: 'to', label: 'Saved profile now' }, { key: 'since', label: 'Observed (UTC)' }, { key: 'window', label: 'Effective: between' }, { key: 'basis', label: 'Compared with' }, { key: 'v', label: 'Versions', num: true }],
    V.changes.flatMap((z, i) => z.info.changes.map((ch, j) => ({ key: i + ':' + j, terminal: tn(z.e), account: z.e.a, magic: z.e.m, field: ch.field, from: ch.from, to: ch.to, since: arDate(ch.observed || z.info.since), window: ch.window || '', basis: ch.basis || '', v: z.info.versions }))), { tabId: 'auto-changed', defKey: 'since', defDir: 'desc', exportName: 'roster_changed_sets', exportLabel: 'Save the list (CSV)' }); });
  sect('Version history (strategies saved with more than one version)', (c.history || 0), (d) => { d.appendChild(el('p', { class: 'hint' }, 'Every saved version is kept, with the time it was first observed and why it ended. A version is evidence of what was SAVED from that time: it does not say what the terminal ran, and the time is the observation, not the moment the setting took effect.'));
    table(d, [{ key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'role', label: 'Role' }, { key: 'magic', label: 'Magic' }, { key: 'v', label: 'Version' }, { key: 'from', label: 'First observed (UTC)' }, { key: 'until', label: 'Replaced / absent from (UTC)' }, { key: 'how', label: 'How it ended' }, { key: 'src', label: 'Source masters' }, { key: 'expert', label: 'Expert' }, { key: 'notes', label: 'Notes' }],
      rows(V.history || [], (h) => ({ terminal: h.terminal, account: h.account, role: h.role, magic: h.magic, v: h.n + ' of ' + h.of, from: arDate(h.from), until: arDate(h.until), how: h.how, src: h.src, expert: h.expert, notes: h.notes })), { tabId: 'auto-history', defKey: 'from', defDir: 'desc', exportName: 'roster_version_history', exportLabel: 'Save the history (CSV)' }); });
  const det = V.absent.filter((z) => !z.info.registryOnly);
  sect('Detachments seen by the saved profile', det.length, (d) => { d.appendChild(el('p', { class: 'hint' }, 'Pending = missing from ONE scan (MT4 may not have saved yet). Detached = missing from two consecutive scans. The entry and its history stay in the roster.'));
    table(d, [{ key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'magic', label: 'Magic' }, { key: 'role', label: 'Role' }, { key: 'state', label: 'State' }, { key: 'since', label: 'Missing since (UTC)' }, { key: 'via', label: 'Confirmed by' }],
      rows(det, (z) => ({ terminal: tn(z.e), account: z.e.a, magic: z.e.m, role: z.role, state: arStateText(z.info.state), since: arDate(z.info.ended), via: z.info.confirmedVia || '–' })), { tabId: 'auto-detached', defKey: 'since', defDir: 'desc', exportName: 'roster_detachments', exportLabel: 'Save the list (CSV)' }); });
  const reg = V.absent.filter((z) => z.info.registryOnly);
  sect('Research-roster entries on enrolled terminals that the saved profile does not list', reg.length, (d) => { d.appendChild(el('p', { class: 'hint' }, 'Mostly retired strategies. Their cards say "not in the saved profile"; nothing is removed. Controllers that can hide methods, unreadable charts and partial observations are not listed here (the saved profile cannot settle them).'));
    table(d, [{ key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'magic', label: 'Magic' }, { key: 'role', label: 'Role' }, { key: 'state', label: 'State' }, { key: 'scan', label: 'Saved profile of (UTC)' }],
      rows(reg, (z) => ({ terminal: tn(z.e), account: z.e.a, magic: z.e.m, role: z.role, state: arStateText(z.info.state), scan: arDate(z.info.since) })), { tabId: 'auto-registry', defKey: 'terminal', defDir: 'asc', exportName: 'roster_not_in_saved_profile', exportLabel: 'Save the list (CSV)' }); });
  sect('Installations', V.streams.length, (d) => { table(d, [{ key: 'status', label: 'Read' }, { key: 'terminal', label: 'Terminal' }, { key: 'account', label: 'Account' }, { key: 'machine', label: 'Machine alias' }, { key: 'snaps', label: 'Snapshots', num: true }, { key: 'last', label: 'Newest snapshot (UTC)' }, { key: 'scan', label: 'Last good scan (UTC)' }, { key: 'age', label: 'Scan age', num: true, f: (v) => (Number.isFinite(v) ? arAge(v) : '–') }, { key: 'res', label: 'Last scan result' }, { key: 'why', label: 'Held / note' }],
    V.streams.map((z) => ({ key: z.key, status: z.status, terminal: ROSTER.pretty[z.terminal] || z.terminal, account: z.account, machine: z.machine_id, snaps: z.snapshots, last: arDate(z.last), scan: arDate(z.lastScan), age: z.ageMinutes, res: z.lastScanStatus ? z.lastScanStatus + (z.lastScanReason ? ': ' + z.lastScanReason : '') + (z.failedAfter ? ' (' + arDate(z.failedAfter) + ')' : '') : (z.status === 'awaiting' ? 'no scan received yet' : '–'), why: [z.partial ? 'partial observation: lists only new, changed or flagged strategies, so it proves no absence' : z.blind ? 'a chart could not be read: it proves no absence' : '', z.heldReason, ...(z.notes || [])].filter(Boolean).join('; ') })), { tabId: 'auto-streams', defKey: 'status', defDir: 'asc', exportName: 'roster_installations', exportLabel: 'Save the list (CSV)' }); });
  const rej = (ix.rejected || []), un = (ix.unenrolled || []);
  if (rej.length || un.length || V.notes.length) sect('Files refused, not enrolled, and other notes', rej.length + un.length + V.notes.length, (d) => { const ul = el('ul'); for (const r of rej.slice(0, 40)) ul.appendChild(el('li', null, 'refused ' + r.path + ': ' + r.code)); for (const u of un) ul.appendChild(el('li', null, 'not enrolled, ignored: ' + u.machine_id + ' / ' + u.terminal + ' / ' + u.account + ' (' + u.files + ' file(s))')); for (const n of V.notes) ul.appendChild(el('li', null, n)); d.appendChild(ul); });
}
function arFilesPanel(host) {
  const box = el('div', { class: 'gen-box' }); box.appendChild(el('h2', null, 'Automatic roster (private staging)'));
  const kv = (k, v) => { const r = el('div', { class: 'gen-row' }); r.appendChild(el('span', { class: 'gen-k' }, k)); r.appendChild(el('span', null, v)); box.appendChild(r); };
  const sw = el('div', { class: 'gen-row' }); sw.appendChild(el('span', { class: 'gen-k' }, 'Switch'));
  sw.appendChild(toggleBtn('Automatic roster from the saved profiles', AUTOROSTER_ON, (v) => arSetEnabled(v), 'On: strategies attached on enrolled terminals appear from their first saved observation, changed source lists update, detachments and conflicts are listed. Off: the roster is the embedded research roster again at once (nothing is read, nothing is added). The sync-health reading below is not part of this switch.')); box.appendChild(sw);
  { const r = el('div', { class: 'gen-row' }); r.appendChild(el('span', { class: 'gen-k' }, 'Sync health'));
    r.appendChild(toggleBtn('Corrected sync-health reading (v162)', SYNC_FIX, (v) => arSetSyncFix(v), 'On (default, independent of the roster switch): sync reports are ordered by the time they were written, a failure is never hidden by a clock comparison and the unmapped list does not depend on file order. Off = the v161-f reading, only to compare with the earlier build: the data are read again.')); box.appendChild(r); }
  if (!AUTOROSTER_ON) { kv('State', 'off: the research roster of ' + ROSTER.updated + ' is shown exactly as in v161-f'); host.appendChild(box); return; }
  const man = SOURCE && SOURCE.manifest && SOURCE.manifest.roster, V = AR.view;
  kv('Manifest', man ? (man.error ? 'the build reports: ' + man.error : man.files + ' snapshot files · ' + man.streams + ' enrolled installations (' + man.observedStreams + ' reporting) · newest observation ' + arDate(man.newestObservedUtc) + ' · newest scan ' + arDate(man.newestScanUtc) + ' UTC · index ' + String(man.indexSha256).slice(0, 12) + '…') : 'the manifest of this generation has no roster block (the build is not writing the sidecar)');
  if (V && V.on) kv('Result', V.counts.ok + ' of ' + V.counts.streams + ' installations read · ' + V.counts.snapshots + ' snapshots · ' + V.counts.versions + ' versions · ' + V.adds.length + ' new entries · ' + V.changes.length + ' changed sets · ' + V.review.length + ' to review');
  if (V && V.on && AR.shown) kv('Shown', 'index built ' + arDate(AR.shown.generatedUtc) + ' UTC · ' + arPinText() + (AR.forGen && AR.forGen !== arGenKey() ? ' · NOT the sidecar of the data shown' : ''));
  if (AR.err) kv('Held', AR.err);
  { const r = el('div', { class: 'gen-row' }); r.appendChild(el('span', { class: 'gen-k' }, 'Test files'));
    const inp = el('input', { type: 'file', multiple: 'multiple', accept: '.json', style: 'display:none' }); inp.addEventListener('change', async () => { const fs = [...inp.files]; inp.value = ''; if (!fs.length) return; await arManualImport(fs.map((f) => ({ name: f.name, readBytes: async () => new Uint8Array(await f.arrayBuffer()) }))); });
    const b = el('button', { type: 'button', class: 'btn small', title: 'Private test: pick mt4dash_roster_index.json and the roster_<hash>.json files of a staged sidecar. They are read in this browser only, never uploaded, and replace the roster of the generation until the next refresh. They are labelled as not pinned to a build manifest.' }, 'Load a staged sidecar from files…'); b.addEventListener('click', () => inp.click()); r.appendChild(b); r.appendChild(inp); box.appendChild(r); }
  host.appendChild(box);
}
// hand-picked sidecar files: one commit, never while a read is running (its own commit would overtake or be overtaken by the read)
async function arManualImport(items) {
  if (!AUTOROSTER_ON) { AR.err = 'the automatic roster is switched off: nothing was read'; render(); return; }
  if (arBusy()) { AR.err = 'a data read is running: load the test files after it has finished (nothing was changed)'; render(); return; }
  await arIngest(items, { source: 'test files', manual: true, expectGen: arGenKey() });
  arApply(); arStamp(); arRefreshViews();
}
// what the workbook and the Files tab say about the roster that is ON SCREEN: where it came from, whether the build manifest pins it, and whether the newest read was refused
const arPinText = () => { const sh = AR.shown; if (!sh) return 'no sidecar is shown'; const h = String(sh.indexSha256 || '').slice(0, 12) + '…'; return sh.origin === 'manifest' ? 'pinned by the manifest (' + h + ')' : 'not pinned (test files loaded by hand, not read from a build manifest; index ' + h + ')'; };
function arInfoRows() {
  if (!AUTOROSTER_ON) return [['Automatic roster', 'off: the research roster of ' + ROSTER.updated + ' is shown unchanged']];
  const V = AR.view;
  const rows = [['Automatic roster', V && V.on ? 'on · ' + V.counts.ok + ' of ' + V.counts.streams + ' installations read · ' + V.adds.length + ' entries added to the research roster of ' + ROSTER.updated + ', ' + V.changes.length + ' changed sets, ' + V.review.length + ' lines for review (saved-profile evidence only: never trades, routes or verified results)' : 'on, no sidecar shown (' + (AR.err || 'the build is not writing one') + ')']];
  if (V && V.on && V.index) rows.push(['Automatic roster generation', 'index built ' + V.index.generatedUtc + ' · ' + arPinText() + (AR.forGen && AR.forGen !== arGenKey() ? ' · NOT the sidecar of the data shown' : '')]);
  if (AR.err) rows.push(['Automatic roster: newest read', 'not accepted (' + AR.err + ')' + (V && V.on ? ' · the roster above is still the one shown' : '')]);
  return rows;
}
function arHeads() { return AUTOROSTER_ON && AR.view && AR.view.on ? ['Saved profile state', 'Saved profile version since (UTC)', 'Saved profile review reasons'] : []; }
function arCells(e) { if (!(AUTOROSTER_ON && AR.view && AR.view.on)) return []; const a = e._auto; return [a ? arStateText(a.state) + (a.added ? ' (added by the automatic roster)' : '') : '', a ? arDate(a.since) : '', a && a.uncertain ? a.uncertain.map(arWhy).join('; ') : '']; }
/* ---- Drive: the index changes with every build, a payload is immutable and named by its own SHA-256, so it is downloaded once per browser ---- */
async function arDriveBytes(f) {
  const m = /^roster_([0-9a-f]{64})\.json$/i.exec(f.title || ''), ck = m ? 'roster:' + m[1].toLowerCase() : '';
  const hit = await idb.get(ck || f.id); if (hit && hit.bytes && (ck || hit.modifiedTime === f.modifiedTime)) { perfCount('cacheHit'); return hit.bytes; }
  perfCount('cacheMiss'); const p = await driveCall('download_file_content', { fileId: f.id });
  if (!p || typeof p.content !== 'string') throw new Error('unexpected download result');
  const bytes = b64ToBytes(p.content); perfCount('downloads'); perfCount('bytes', bytes.length);
  if (!m || RosterEngine.sha256(bytes) === m[1].toLowerCase()) idb.put(ck || f.id, ck ? { bytes } : { modifiedTime: f.modifiedTime, bytes });   // only a payload that matches its own name is remembered
  return bytes;
}
async function arDownload(list, out) {
  const queue = list.slice();
  const worker = async () => { while (queue.length) { const f = queue.shift(); const item = { name: f.title, path: 'Google Drive/_DASHBOARD/' + f.title, size: +f.fileSize || 0, bytes: null, id: f.id || '', mtime: f.modifiedTime || '', listed: f.listed || 1 };
    for (let attempt = 1; attempt <= 3 && !item.bytes; attempt++) { try { item.bytes = await arDriveBytes(f); } catch (e) { if (e && ['needs_reauth', 'server_not_connected', 'selection_required', 'not_in_manifest', 'consent_required', 'blocked_by_policy', 'approval_required'].includes(e.code)) throw e; perfCount('fileRetry'); if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 2500)); } }
    if (item.bytes) out.push(item); } };
  await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
}
// two manifests describe the same closed-trade data: same count and the same file list (the build time and the roster block may differ)
const arSameData = (a, b) => !!a && !!b && a.trades === b.trades && JSON.stringify((a.files || []).map((x) => (typeof x === 'string' ? x : x && x.name)).sort()) === JSON.stringify((b.files || []).map((x) => (typeof x === 'string' ? x : x && x.name)).sort());
