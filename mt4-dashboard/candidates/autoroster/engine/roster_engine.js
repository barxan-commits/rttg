/* Automatic saved-roster engine (private staging). Pure: no I/O, no clock, no DOM.
   The same text runs in the tests (Node) and inside the dashboard page, so what is tested is what ships.
   It replays immutable, hash-pinned saved-profile snapshots into dated versions per strategy identity
   [broker server, account, role, magic]. A snapshot is evidence of what a terminal SAVED, never of what ran.
   Differences from the reference consumer (each has a test in test_engine.mjs):
     - a problem in one stream (bad file, missing file, clock ahead, conflicting label) holds ONLY that stream at its last good
       snapshot; every other stream keeps updating (the reference rejected the whole fleet);
     - the expert-name character set equals the exporter's (brackets were rejected, freezing every stream);
     - a chart missing from ONE scan is "detachment pending"; a later snapshot or a later successful scan of the same inventory
       (receipt) confirms it; one scan never does;
     - a transient duplicate or flagged row makes the identity "uncertain" and does not end its version;
     - a key rotation of the opaque revision is a labelled rebaseline, not a settings change;
     - the review list is the state of the latest snapshot per stream, not every snapshot ever stored;
     - a snapshot that arrives late is merged in time order (deterministic replay) and noted. */
const RosterEngine = (() => {
  'use strict';
  const ENGINE = 'autoroster-engine-1';
  const SNAPSHOT = 'mt4.roster.snapshot.v1', INDEX = 'mt4.roster.index.v1', RECEIPT = 'mt4.roster.receipt.v1';
  const hashRE = /^[0-9a-f]{64}$/, keyIdRE = /^[0-9a-f]{16}$/;
  const nameRE = /^[A-Za-z0-9_. -]{1,120}$/;                       // machine alias, terminal label, broker server
  const expertRE = /^[A-Za-z0-9_][A-Za-z0-9_. ()-]{0,119}$/;       // identical to the exporter
  const symbolRE = /^[A-Za-z0-9_.#+-]{1,32}$/, minutesRE = /^[1-9]\d{0,6}$/;
  const accountRE = /^[1-9]\d{0,11}$/;
  const utcRE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}Z$/;
  const flagRE = /^[a-z0-9_-]+$/i;
  const secretRE = /password|secret|credential|token|license|^constructor$|prototype|__proto__/i;
  const ROLES = new Set(['master', 'fader', 'receiver', 'observer', 'sender', 'unknown']);
  const SCAN = new Set(['changed', 'unchanged', 'failed', 'pending']);
  const SKEW_MS = 10 * 60 * 1000;          // a producer clock may run this far ahead of the generation clock (noted, accepted)
  const CONFIRM_GAP_MS = 60 * 1000;        // a confirming scan must be later than the snapshot it confirms by at least this
  const magicOK = (x) => typeof x === 'string' && /^[1-9]\d{0,9}$/.test(x) && Number(x) <= 2147483647;
  class Problem extends Error { constructor(code, text) { super(text); this.code = code; } }
  const valid = (ok, code, text) => { if (!ok) throw new Problem(code, text); };
  const keys = (v) => JSON.stringify(v);

  /* ---------------- SHA-256 (synchronous, pure JS; checked against Node crypto in the tests) ---------------- */
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const utf8 = (s) => new TextEncoder().encode(s);
  function sha256(data) {
    const bytes = typeof data === 'string' ? utf8(data) : data, n = bytes.length;
    const total = ((n + 9 + 63) >> 6) << 6, buf = new Uint8Array(total); buf.set(bytes); buf[n] = 0x80;
    const dv = new DataView(buf.buffer); dv.setUint32(total - 8, Math.floor((n * 8) / 4294967296)); dv.setUint32(total - 4, (n * 8) >>> 0);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = W[i - 15], b = W[i - 2];
        W[i] = (W[i - 16] + (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + W[i - 7] + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10))) | 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    let out = ''; for (let i = 0; i < 8; i++) out += H[i].toString(16).padStart(8, '0'); return out;
  }
  const settingsHash = (settings) => sha256(Object.keys(settings).sort().map((k) => k + '=' + settings[k]).join('\n'));
  const canonicalRow = (r) => [r.chart_id, r.expert, r.host_symbol, r.host_minutes, r.role, r.magic, r.source_account, r.source_server, r.source_magics.join(','), r.settings_hash, r.flags.join(',')].join('|');
  const inventoryHash = (s) => sha256([s.schema, s.machine_id, s.terminal, s.account, s.server, s.profile_id, ...s.rows.map(canonicalRow)].join('\n'));
  const streamOf = (s) => keys([s.machine_id, s.terminal, s.server, s.account]);
  const identityOf = (s) => keys([s.server, s.account]);
  const parseUtc = (t) => (typeof t === 'string' && utcRE.test(t) ? Date.parse(t.slice(0, 23) + 'Z') : NaN);

  /* ---------------- validation of one snapshot (throws Problem) ---------------- */
  const TOP_KEYS = new Set(['schema', 'machine_id', 'terminal', 'account', 'server', 'profile_id', 'observed_utc', 'complete', 'inventory_hash', 'semantic_hash', 'key_id', 'exporter', 'rows']);
  const ROW_KEYS = new Set(['chart_id', 'expert', 'host_symbol', 'host_minutes', 'role', 'magic', 'source_account', 'source_server', 'source_magics', 'settings', 'settings_hash', 'flags', 'binary_sha256']);
  function verifySnapshot(s) {
    valid(s && typeof s === 'object' && s.schema === SNAPSHOT && s.complete === true && Array.isArray(s.rows), 'incomplete', 'incomplete inventory');
    valid(Object.keys(s).every((k) => TOP_KEYS.has(k)), 'fields', 'unexpected field in the snapshot');   // the same allowlist the build applies: nothing that was not designed in
    valid([s.machine_id, s.terminal, s.server].every((v) => typeof v === 'string' && nameRE.test(v)) && typeof s.account === 'string' && accountRE.test(s.account) && hashRE.test(s.profile_id), 'origin', 'invalid origin');
    valid(Number.isFinite(parseUtc(s.observed_utc)) && new Date(parseUtc(s.observed_utc)).toISOString().slice(0, 23) === s.observed_utc.slice(0, 23), 'time', 'invalid time');
    valid(s.key_id === undefined || (typeof s.key_id === 'string' && keyIdRE.test(s.key_id)), 'key', 'invalid key id');
    valid(s.semantic_hash === undefined || (typeof s.semantic_hash === 'string' && hashRE.test(s.semantic_hash)), 'semantic', 'invalid semantic hash');
    valid(s.exporter === undefined || (typeof s.exporter === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(s.exporter)), 'exporter', 'invalid exporter label');
    for (const r of s.rows) {
      valid(r && typeof r === 'object' && Object.keys(r).every((k) => ROW_KEYS.has(k)), 'fields', 'unexpected field in a chart row');
      valid(r && typeof r === 'object' && ROLES.has(r.role) && hashRE.test(r.chart_id) && expertRE.test(r.expert) && symbolRE.test(r.host_symbol) && minutesRE.test(r.host_minutes), 'chart', 'invalid chart');
      valid((r.magic === '' || magicOK(r.magic)) && (r.source_account === '' || (typeof r.source_account === 'string' && accountRE.test(r.source_account))) && (r.source_server === '' || nameRE.test(r.source_server))
        && Array.isArray(r.source_magics) && r.source_magics.every(magicOK) && Array.isArray(r.flags) && r.flags.every((v) => typeof v === 'string' && flagRE.test(v))
        && (r.binary_sha256 === undefined || r.binary_sha256 === '' || hashRE.test(r.binary_sha256)), 'ids', 'invalid IDs or flags');
      valid(r.settings && Object.getPrototypeOf(r.settings) === Object.prototype && Object.entries(r.settings).every(([k, v]) => /^[A-Za-z][A-Za-z0-9_]{0,80}$/.test(k) && !secretRE.test(k) && typeof v === 'string' && !/[|\r\n]/.test(v) && v.length <= 180)
        && (r.settings.extra_revision === undefined || hashRE.test(r.settings.extra_revision)), 'settings', 'invalid settings');
      valid(settingsHash(r.settings) === r.settings_hash, 'settings_hash', 'settings hash mismatch');
    }
    valid(inventoryHash(s) === s.inventory_hash, 'inventory_hash', 'inventory hash mismatch');
  }
  function verifyReceipt(r) {
    valid(r && typeof r === 'object' && r.schema === RECEIPT && [r.machine_id, r.terminal, r.server].every((v) => typeof v === 'string' && nameRE.test(v)) && typeof r.account === 'string' && accountRE.test(r.account)
      && utcRE.test(r.scan_utc || '') && SCAN.has(r.status) && (r.inventory_hash === '' || hashRE.test(r.inventory_hash || '')) && (r.semantic_hash === undefined || r.semantic_hash === '' || hashRE.test(r.semantic_hash))
      && (r.reason === undefined || /^[A-Za-z0-9_ .:-]{0,120}$/.test(r.reason)) && (r.exporter === undefined || (typeof r.exporter === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(r.exporter))), 'receipt', 'invalid scan receipt');
  }

  /* ---------------- classification of one row ----------------
     'infrastructure' (sender / observer: not a strategy), 'review' (identity or route not safe to publish), 'saved'.
     Reasons are explicit; nothing is guessed. */
  function classifyRow(s, r, counts) {
    if (r.role === 'sender' || r.role === 'observer') return { kind: 'infrastructure', reasons: [] };
    if (r.flags.includes('partial_evidence')) return { kind: 'infrastructure', reasons: [] };   // marker of an observation that lists only some strategies (a dated backlog): it proves no absence
    if (r.flags.includes('chart_unparsed')) return { kind: 'review', reasons: [...new Set(r.flags)] };   // a chart the exporter could not read: only its reason is known
    const why = [];
    if (counts && r.magic && counts.get(r.magic) > 1) why.push('duplicate_magic');
    // A controller whose ENABLED methods name their magic numbers in the saved inputs is read from those inputs (the exporter lists only an enabled method with a valid magic; an unreadable switch is
    // 'method_unverified' and a controller with no magic input is 'magic_unknown'): the flag then only says where the magic came from, it holds nothing. Only the blank-magic controller needs a reviewed map.
    const fromMethods = r.flags.includes('controller_methods') && !!r.magic && !r.flags.includes('method_unverified') && !r.flags.includes('magic_unknown');
    for (const f of r.flags) { if (f === 'controller_methods' && fromMethods) continue; why.push(f); }
    if (r.role === 'unknown') why.push('role_unknown');
    if (!r.magic) why.push('magic_unknown');
    if (r.role === 'fader' || r.role === 'receiver') {
      if (!r.source_account || !r.source_server || !r.source_magics.length) why.push('source_unknown');
      else if (s.server === r.source_server && s.account === r.source_account && r.source_magics.includes(r.magic)) why.push('self_source');
    }
    const reasons = [...new Set(why)];
    return { kind: reasons.length ? 'review' : 'saved', reasons };
  }
  // what makes two observations of one identity the same version: chart_id, order, flags and observation time never do
  const visibleSettings = (st) => { const o = {}; for (const k of Object.keys(st)) if (k !== 'extra_revision') o[k] = st[k]; return o; };
  const materialVisible = (r, binary) => keys([r.expert, r.host_symbol, String(r.host_minutes), r.role, r.magic, r.source_server, r.source_account, [...new Set(r.source_magics)].sort(), settingsHash(visibleSettings(r.settings)), binary === undefined ? (r.binary_sha256 || '') : binary]);
  const identityFacts = (r) => keys([r.expert, r.host_symbol, String(r.host_minutes), r.role, r.magic, r.source_server, r.source_account, [...new Set(r.source_magics)].sort()]);
  const msOf = (t) => Date.parse(t.slice(0, 23) + 'Z');
  // a dated partial observation may be completed in place only when every value it DID record is unchanged: a recorded value that differs is a real settings change
  const recordedKept = (a, b) => { const sa = visibleSettings(a.settings); return Object.keys(sa).every((k) => b.settings[k] === sa[k]); };

  /* ---------------- merge ----------------
     input: snapshots (verified here unless opts.verified); expectedStreams: enrolled stream keys; opts:
       strict   throw at the first problem instead of holding the stream (reference behaviour, used by tests)
       missing  Map(stream -> earliest observed_utc of a file the index lists but whose bytes are unusable)
       readUtc  generation clock; a snapshot more than SKEW_MS ahead of it holds the stream, a smaller lead is accepted and noted
     returns { versions, exceptions, inventory, streams: Map, held: [problem], identities: Map } */
  function mergeHistory(input, expectedStreams, opts) {
    opts = opts || {};
    const strict = !!opts.strict, allowed = new Set(expectedStreams); valid(allowed.size > 0, 'none', 'no enrolled streams');
    const problems = [], per = new Map(), readMs = opts.readUtc ? Date.parse(opts.readUtc) : NaN, seen = new Set();
    const problem = (stream, time, code, text) => { if (strict) throw new Problem(code, text); problems.push({ stream, time: time || '', code, text }); };
    for (const s of input) {
      let stream = '';
      try {
        valid(s && typeof s === 'object', 'incomplete', 'incomplete inventory');
        if (!opts.verified) verifySnapshot(s);
        stream = streamOf(s);
        valid(allowed.has(stream), 'unmapped', 'unmapped stream');
      } catch (e) { problem(stream, s && s.observed_utc, e.code || 'invalid', e.message); continue; }
      const dedupe = stream + '|' + s.observed_utc + '|' + s.inventory_hash;
      if (seen.has(dedupe)) continue; seen.add(dedupe);
      if (!per.has(stream)) per.set(stream, new Map());
      const times = per.get(stream);
      if (times.has(s.observed_utc)) { problem(stream, s.observed_utc, 'timestamp', 'conflicting timestamp'); times.conflict = (times.conflict && times.conflict < s.observed_utc) ? times.conflict : s.observed_utc; continue; }
      times.set(s.observed_utc, s);
    }
    // one enrolled installation per broker server + account; two reporting the same identity is never guessed
    const owners = new Map();
    for (const [stream, times] of per) { const id = identityOf(times.values().next().value); if (!owners.has(id)) owners.set(id, new Set()); owners.get(id).add(stream); }
    const dupStreams = new Set();
    for (const [, set] of owners) if (set.size > 1) { for (const x of set) dupStreams.add(x); problem([...set].sort().join(' + '), '', 'multiple', 'multiple installations for one account'); }
    if (strict) for (const x of allowed) if (!per.has(x)) throw new Problem('missing', 'missing stream');
    const versions = [], exceptions = [], inventory = [], streams = new Map(), identities = new Map();
    for (const stream of [...allowed].sort()) {
      const st = { key: stream, machine_id: '', terminal: '', server: '', account: '', status: 'awaiting', snapshots: 0, first: '', last: '', lastInventory: '', lastSemantic: '', blind: false, partial: false, heldReason: '', heldAt: '', notes: [], keyId: '', late: 0 };
      try { [st.machine_id, st.terminal, st.server, st.account] = JSON.parse(stream); } catch (e) { /* keep empty */ }
      streams.set(stream, st);
      const times = per.get(stream), missAt = opts.missing && opts.missing.get(stream);
      if (dupStreams.has(stream)) { st.status = 'held'; st.heldReason = 'two installations report this broker server and account'; continue; }
      const order = times ? [...times.keys()].sort() : [];
      // the stream is usable up to (not including) its first problem: an unusable or missing snapshot, a conflicting time, or a clock too far ahead
      let stop = '';
      for (const t of order) {
        if (times.conflict && t >= times.conflict) { stop = t; st.heldReason = 'two different snapshots carry the same time'; break; }
        if (missAt && t >= missAt) { stop = t; st.heldReason = 'a snapshot listed for this stream is not available or not valid'; break; }
        if (Number.isFinite(readMs) && msOf(t) > readMs + SKEW_MS) { stop = t; st.heldReason = 'snapshot time is more than ' + (SKEW_MS / 60000) + ' minutes ahead of the generation clock'; break; }
      }
      if (!stop && missAt) { st.status = 'held'; st.heldAt = missAt; st.heldReason = 'a snapshot listed for this stream is not available or not valid'; }
      if (!stop && times && times.conflict) { st.status = 'held'; st.heldReason = 'two different snapshots carry the same time'; }
      const use = stop ? order.filter((t) => t < stop) : order;
      if (stop) { st.status = 'held'; st.heldAt = stop; }
      if (!use.length) continue;
      let previous = new Map(), lastFlagged = [];
      const pendingAbsent = [], everFirst = new Map();   // everFirst: identity -> its very first saved observation, kept across an absence (a strategy that returns is not new)
      for (let i = 0; i < use.length; i++) {
        const time = use[i], s = times.get(time), current = new Map(), counts = new Map(), flagged = [];
        for (const r of s.rows) if (r.magic) counts.set(r.magic, 1 + (counts.get(r.magic) || 0));
        const partialSnap = s.rows.some((r) => r.flags.includes('partial_evidence'));
        inventory.push({ stream, time, inventory_hash: s.inventory_hash });
        if (Number.isFinite(readMs) && msOf(time) > readMs) st.notes.push('observation ' + Math.round((msOf(time) - readMs) / 1000) + ' s ahead of the generation clock at ' + time);
        for (const r of s.rows) {
          const c = classifyRow(s, r, counts);
          if (c.kind === 'infrastructure') continue;
          const key = r.role !== 'unknown' && r.magic ? keys([s.server, s.account, r.role, r.magic]) : '', old = key ? previous.get(key) : undefined;
          if (c.kind !== 'saved') {
            flagged.push({ stream, time, chart_id: r.chart_id, role: r.role, magic: r.magic, expert: r.expert, host_symbol: r.host_symbol, host_minutes: r.host_minutes, reasons: c.reasons, key, flags: r.flags.slice() });
            // an identity saved before stays open but UNCERTAIN: a transient duplicate or a flagged edit neither ends nor changes it
            if (old && !current.has(key)) { current.set(key, old); (old.uncertain = old.uncertain || []).push({ at: time, reasons: c.reasons }); old.uncertainNow = { at: time, reasons: c.reasons }; }
            continue;
          }
          if (old && !current.has(key)) {
            const sameEpoch = old.key_id === s.key_id, exNew = r.settings.extra_revision || '', hadBin = !!old.row.binary_sha256, first = !old.key_id && !old.extra;   // first: the earlier observation came from the dated backlog (no opaque revision, no key)
            const changed = materialVisible(old.row, hadBin ? undefined : '') !== materialVisible(r, hadBin ? undefined : '') || (sameEpoch && old.extra !== exNew);
            if (changed && old.partial && !partialSnap && identityFacts(old.row) === identityFacts(r) && recordedKept(old.row, r)) {   // the first complete observation after a dated partial one: the saved values are now recorded in full (the earlier list was a subset), which is not a settings change
              old.rebaselines.push({ at: time, why: 'first complete observation after a dated partial one: the saved values were recorded in full (the earlier list was a subset), not a settings change' });
              old.rowPartial = old.row; old.completeFrom = time;   // what the dated partial observation recorded stays what it recorded: savedAt() returns it for the instants before this complete one
              old.row = r; old.extra = exNew; old.key_id = s.key_id; old.partial = false; old.uncertainNow = null; old.lastSeen = time; current.set(key, old); continue;
            }
            if (!changed) {
              if (!partialSnap) old.partial = false;
              if (!sameEpoch) { if (old.extra !== exNew) old.rebaselines.push({ at: time, why: first ? 'first observation by the exporter: the opaque revision was recorded for the first time (the earlier dated observation had none), not a settings change' : 'the exporter key changed (cache lost or exporter reinstalled): the opaque revision was re-based, not a settings change' }); old.extra = exNew; old.key_id = s.key_id; }
              if (!hadBin && r.binary_sha256) { old.row = Object.assign({}, old.row, { binary_sha256: r.binary_sha256 }); old.rebaselines.push({ at: time, why: 'the program fingerprint was recorded for the first time: added evidence, not a settings change' }); }
              old.uncertainNow = null; old.lastSeen = time; current.set(key, old); continue;
            }
            old.uncertainNow = null;
          }
          if (current.has(key)) continue;   // the same identity twice in one snapshot is flagged above; never reached for a saved row
          const item = { key, stream, role: r.role, magic: r.magic, server: s.server, account: s.account, terminal: s.terminal, machine_id: s.machine_id, observed_from: time, superseded_at: null, reason: null, state: 'saved only',
            row: r, extra: r.settings.extra_revision || '', key_id: s.key_id, partial: partialSnap, lastSeen: time, rebaselines: [], uncertain: null, uncertainNow: null, absence: null,
            declared_sources: r.source_magics.map((m) => keys([r.source_server, r.source_account, m])), firstSeen: old ? old.firstSeen : (everFirst.get(key) || time), previous: old ? old.observed_from : null };
          if (!everFirst.has(key)) everFirst.set(key, item.firstSeen);
          versions.push(item); current.set(key, item);
        }
        // only a COMPLETE, fully readable scan can prove an absence: a chart the exporter could not read, or a dated partial list, proves none
        const unparsedSnap = s.rows.some((r) => r.flags.includes('chart_unparsed')), proves = !unparsedSnap && !partialSnap;
        const seenKeys = new Set(current.keys()); for (const x of flagged) if (x.key) seenKeys.add(x.key);   // an identity seen in ANY form (saved, or flagged for review) is not absent
        for (const [key, v] of previous) {
          if (current.get(key) === v) continue;
          if (current.has(key)) { v.superseded_at = time; v.reason = 'settings changed'; continue; }   // a valid change is recorded even when another chart of the scan was unreadable: exactly one version stays open
          if (!proves) {
            if (partialSnap) { current.set(key, v); continue; }   // lists only some strategies: the others keep the state of their own last observation, neither ended nor re-confirmed
            const why = ['chart_unparsed']; current.set(key, v); (v.uncertain = v.uncertain || []).push({ at: time, reasons: why }); v.uncertainNow = { at: time, reasons: why }; continue;
          }
          v.superseded_at = time; v.reason = 'absent in later saved profile';
          v.absence = { at: time, confirmed: false, via: '', inventory: s.inventory_hash, semantic: s.semantic_hash || '', cancelled: null }; pendingAbsent.push(v);
        }
        // an absence still true in a LATER complete scan has been seen by two independent scans; a return cancels it; an identity found but flagged for review neither confirms nor cancels it
        for (let j = pendingAbsent.length - 1; j >= 0; j--) {
          const v = pendingAbsent[j];
          if (current.has(v.key)) { v.absence.cancelled = { at: time }; pendingAbsent.splice(j, 1); }
          else if (seenKeys.has(v.key)) { /* found, flagged: stays pending */ }
          else if (proves && v.absence.at !== time) { v.absence.confirmed = true; v.absence.via = 'a later snapshot'; pendingAbsent.splice(j, 1); }
        }
        previous = current; lastFlagged = flagged;
      }
      const last = times.get(use[use.length - 1]);
      st.blind = last.rows.some((r) => r.flags.includes('chart_unparsed') || r.flags.includes('partial_evidence')); st.partial = last.rows.some((r) => r.flags.includes('partial_evidence'));
      st.snapshots = use.length; st.first = use[0]; st.last = use[use.length - 1]; st.lastInventory = last.inventory_hash; st.lastSemantic = last.semantic_hash || ''; st.keyId = last.key_id || ''; st.machine_id = last.machine_id; st.terminal = last.terminal;
      if (st.status !== 'held') st.status = 'ok';
      for (const x of lastFlagged) exceptions.push(x);
      for (const v of previous.values()) identities.set(v.key, v);
    }
    return { versions, exceptions, inventory, streams, held: problems, identities };
  }

  /* ---------------- scans (receipts) ----------------
     receipts: Map(stream -> {scan_utc, status, reason, inventory_hash}); sets, in place, per stream: the newest scan, its result, when the newest
     snapshot was confirmed by a later scan of the same inventory and the age of the evidence; per version: present | uncertain | detach_pending | detached | superseded. */
  function presence(history, receipts, nowUtc) {
    const nowMs = nowUtc ? Date.parse(nowUtc) : NaN;
    for (const [stream, st] of history.streams) {
      const rc = (receipts && receipts.get(stream)) || null;
      st.lastScan = st.last || ''; st.lastScanStatus = ''; st.lastScanReason = ''; st.confirmedAt = ''; st.failedAfter = ''; st.receiptNote = '';
      if (rc && utcRE.test(rc.scan_utc || '')) {
        // a receipt is evidence only for the installation it names (the map key), for the inventory it describes, in time order and inside the generation cutoff
        const future = Number.isFinite(nowMs) && parseUtc(rc.scan_utc) > nowMs + SKEW_MS, older = !!st.last && rc.scan_utc < st.last;
        const same = st.lastSemantic && rc.semantic_hash ? rc.semantic_hash === st.lastSemantic : !!st.lastInventory && rc.inventory_hash === st.lastInventory;
        const ok = rc.status === 'unchanged' || rc.status === 'changed';
        if (future) st.receiptNote = 'a scan receipt is dated after the generation clock: ignored';
        else if (older) st.receiptNote = 'a scan receipt older than the newest snapshot: ignored';
        else {
          st.lastScanStatus = rc.status || ''; st.lastScanReason = rc.reason || '';
          // the age of the evidence is the newest SUCCESSFUL scan of the inventory the roster shows: a failed or pending scan is shown, dated, but never refreshes it, and neither does a scan of another inventory
          if (ok && same) { if (rc.scan_utc > st.lastScan) st.lastScan = rc.scan_utc; if (parseUtc(rc.scan_utc) - parseUtc(st.last) >= CONFIRM_GAP_MS) st.confirmedAt = rc.scan_utc; }
          else if (ok) st.receiptNote = 'a successful scan receipt describes another inventory than the newest snapshot: it neither refreshes nor confirms it';
          if ((rc.status === 'failed' || rc.status === 'pending') && (!st.last || rc.scan_utc > st.last)) st.failedAfter = rc.scan_utc;
        }
      }
      st.ageMinutes = Number.isFinite(nowMs) && st.lastScan ? Math.max(0, (nowMs - parseUtc(st.lastScan)) / 60000) : NaN;
    }
    for (const v of history.versions) {   // recomputed on every call from the snapshots and the receipts given: nothing from an earlier call is kept
      const st = history.streams.get(v.stream);
      if (v.superseded_at === null) { v.presence = v.uncertainNow ? 'uncertain' : 'present'; v.confirmedVia = ''; }
      else if (v.reason === 'absent in later saved profile') {
        // a later successful scan confirms an absence only if the snapshot that SHOWED the absence is still the newest state of the stream and the scan describes that very inventory
        const showing = (v.absence.semantic && st.lastSemantic) ? v.absence.semantic === st.lastSemantic : !!v.absence.inventory && v.absence.inventory === st.lastInventory;
        const byScan = !v.absence.confirmed && showing && st.confirmedAt && st.confirmedAt > v.absence.at;
        v.confirmedVia = v.absence.confirmed ? v.absence.via : byScan ? 'a later successful scan' : '';
        v.presence = v.absence.confirmed || byScan ? 'detached' : 'detach_pending';
      } else { v.presence = 'superseded'; v.confirmedVia = ''; }
    }
    return history;
  }

  /* ---------------- a saved version in force at a UTC instant: evidence of the last observation only ---------------- */
  function savedAt(history, key, utc) {
    valid(utcRE.test(utc) && Number.isFinite(parseUtc(utc)), 'utc', 'need UTC with seven fractional digits');
    const v = history.versions.find((x) => x.key === key && utc >= x.observed_from && (!x.superseded_at || utc < x.superseded_at)) || null;
    return v && v.rowPartial && v.completeFrom && utc < v.completeFrom ? Object.assign({}, v, { row: v.rowPartial }) : v;   // before its first complete observation a version shows only what the dated partial observation recorded
  }

  /* ---------------- the roster of one generation ----------------
     req.roster: the index {schema:'mt4.roster.index.v1', files:[sha256 | {sha256, machine_id, terminal, server, account, observed_utc}], enrolled:[{machine_id, terminal, server, account}], receipts:[...]}
     req.bytesByHash: Map(sha256 -> Uint8Array) (a file whose bytes are not there yet holds its own stream only when the index entry names the stream)
     req.cache: Map(sha256 -> verified snapshot), filled here: immutable files are verified once
     Never throws. { accepted, state, warnings, held } ; a problem that cannot be attributed to a stream (unknown index, bad clock) keeps req.previous. */
  function stage(req) {
    const { roster, bytesByHash, readUtc, previous = null, cache = new Map() } = req;
    const held = [], missing = new Map();
    const markMissing = (meta, code, text) => {
      const stream = meta && meta.machine_id ? keys([meta.machine_id, meta.terminal, meta.server, meta.account]) : '';
      held.push({ stream, time: (meta && meta.observed_utc) || '', code, text });
      if (stream && (!missing.has(stream) || meta.observed_utc < missing.get(stream))) missing.set(stream, meta.observed_utc || '');
      return stream;
    };
    try {
      valid(roster && roster.schema === INDEX && Array.isArray(roster.files), 'index', 'unknown index');
      valid(typeof readUtc === 'string' && Number.isFinite(Date.parse(readUtc)) && /Z$/.test(readUtc), 'clock', 'bad generation clock');
      const expected = (Array.isArray(req.expectedStreams) && req.expectedStreams.length ? req.expectedStreams
        : (roster.enrolled || []).map((e) => keys([e.machine_id, e.terminal, e.server, e.account])));
      valid(expected.length > 0, 'none', 'no enrolled streams');
      const snapshots = [], seen = new Set(), fileMeta = new Map();
      for (const f of roster.files) {
        const sha = typeof f === 'string' ? f : f && f.sha256;
        valid(hashRE.test(sha || '') && !seen.has(sha), 'file', 'bad file key'); seen.add(sha);
        const meta = typeof f === 'string' ? null : f;
        if (meta && meta.machine_id) fileMeta.set(sha, { stream: keys([meta.machine_id, meta.terminal, meta.server, meta.account]), time: meta.observed_utc || '' });
        let s = cache.get(sha);
        if (!s) {
          const bytes = bytesByHash.get(sha);
          if (!(bytes instanceof Uint8Array) || sha256(bytes) !== sha) {
            if (!meta || !meta.machine_id) valid(false, 'payload', 'missing or changed roster payload');
            markMissing(meta, 'payload', (bytes instanceof Uint8Array ? 'changed bytes' : 'missing payload') + ' for a listed snapshot'); continue;
          }
          try { s = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); verifySnapshot(s); }
          catch (e) { if (!meta || !meta.machine_id) valid(false, 'payload', 'unreadable roster payload: ' + e.message); markMissing(meta, e.code || 'invalid', 'listed snapshot is not valid: ' + e.message); continue; }
          cache.set(sha, s);
        }
        if (meta && meta.machine_id && (streamOf(s) !== keys([meta.machine_id, meta.terminal, meta.server, meta.account]) || (meta.observed_utc && meta.observed_utc !== s.observed_utc))) { markMissing(meta, 'index_mismatch', 'file content does not match its index entry'); continue; }
        snapshots.push(s);
      }
      // append-only: a file the previous state used must still be listed, or its stream is held at that point
      const lostFiles = [], lostMeta = new Map();
      if (previous && Array.isArray(previous.files)) for (const sha of previous.files) {
        if (seen.has(sha)) continue;
        const meta = previous.fileMeta && previous.fileMeta.get(sha);
        valid(meta && meta.stream, 'history', 'lost roster history');   // a file that cannot be tied to a stream cannot be held per stream: the previous roster stays
        held.push({ stream: meta.stream, time: meta.time, code: 'history', text: 'a roster file used before is no longer listed' });
        if (!missing.has(meta.stream) || meta.time < missing.get(meta.stream)) missing.set(meta.stream, meta.time);
        lostFiles.push(sha); lostMeta.set(sha, meta);   // carried into the next generation: a lost file is lost until it is listed again
      }
      const history = mergeHistory(snapshots, expected, { readUtc, verified: true, missing });
      for (const p of history.held) held.push(p);
      const receipts = new Map(), rwarn = [];
      for (const r of (roster.receipts || [])) { try { verifyReceipt(r); const k = keys([r.machine_id, r.terminal, r.server, r.account]), o = receipts.get(k); if (!o || r.scan_utc >= o.scan_utc) receipts.set(k, r); } catch (e) { rwarn.push({ stream: '', time: '', code: 'receipt', text: e.message }); } }
      for (const p of rwarn) held.push(p);
      presence(history, receipts, readUtc);
      for (const [stream, st] of history.streams) if (st.receiptNote) held.push({ stream, time: st.last || '', code: 'receipt', text: (st.terminal || stream) + ': ' + st.receiptNote });
      for (const [sha, m] of lostMeta) fileMeta.set(sha, m);
      const state = { files: [...seen, ...lostFiles], fileMeta, lost: lostFiles, history, receipts, readUtc, held, enrolled: expected, indexTime: roster.generatedUtc || '' };
      return { accepted: true, state, warnings: held.map((h) => h.text), held };
    } catch (e) {
      return { accepted: false, state: previous, warnings: ['Roster update held. ' + e.message], held: [{ stream: '', time: '', code: e.code || 'error', text: e.message }] };
    }
  }

  return { ENGINE, SNAPSHOT, INDEX, RECEIPT, Problem, sha256, settingsHash, inventoryHash, canonicalRow, streamOf, identityOf, parseUtc, verifySnapshot, verifyReceipt, classifyRow, mergeHistory, presence, savedAt, stage, magicOK, utcRE, hashRE, SKEW_MS, CONFIRM_GAP_MS, materialVisible };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RosterEngine;
if (typeof globalThis !== 'undefined') globalThis.RosterEngine = RosterEngine;
