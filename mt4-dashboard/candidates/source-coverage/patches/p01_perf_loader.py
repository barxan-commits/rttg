#!/usr/bin/env python3
"""Patch 01 for candidate e (from build d):
 - build identity: begin / end markers, new label, "Check the served file" (SHA-256 of the dashboard file as served)
 - load timings measured by the page itself (phases, cache hits, retries, stalls, heap), shown in the Files tab and saved as CSV
 - one pass on every load: no preview pass, no partial ranking; downloads start at once; a progress summary instead
 - Refresh from Drive finds nothing new -> says so and does not rebuild (Shift+click reads everything again)
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

# ---------------------------------------------------------------- markers and label
P.rep('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">',
      '<!doctype html>\n<!--MT4DASH-BEGIN-->\n<html lang="en">\n<head>\n<meta charset="utf-8">', name='begin marker')
P.rep('</body>\n</html>\n\n</body></html>', '</body>\n</html>\n\n</body></html><!--MT4DASH-END-->', name='end marker')
P.rep("const DASH_BUILD = 'v158 (2026-12-10)';", "const DASH_BUILD = 'v159-e (2026-12-13)';", name='label')
P.rep("<script>\n'use strict';\n", "<script id=\"mt4main\">\n'use strict';\n", name='id of the main script (for the fingerprints)')

# ---------------------------------------------------------------- PERF block (before loadSources)
PERF_BLOCK = r'''/* ---------------- load timings: this page measures its own loads ----------------
   Every load (first open, Refresh, timer check, archive switch, manual import) is timed in phases, so a slow open can be explained and compared on the real
   private connector, not only on a local replay. Nothing here changes what is loaded or shown. The table is in the Files tab and can be saved as CSV. */
const PERF = { runs: [], cur: null, longTasks: null, lt: [], obs: null };
const perfNow = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
function perfBegin(kind) { PERF.cur = { kind, at: Date.now(), t0: perfNow(), ph: {}, n: {}, marks: {}, stall: 0, stalls: 0, result: '', total: NaN, heap: NaN, build: DASH_BUILD }; return PERF.cur; }
function perfAdd(name, ms) { const c = PERF.cur; if (c) c.ph[name] = (c.ph[name] || 0) + ms; }
function perfCount(name, k) { const c = PERF.cur; if (c) c.n[name] = (c.n[name] || 0) + (k === undefined ? 1 : k); }
function perfMark(name) { const c = PERF.cur; if (c && c.marks[name] === undefined) c.marks[name] = perfNow() - c.t0; }
async function perfTime(name, fn) { const t = perfNow(); try { return await fn(); } finally { perfAdd(name, perfNow() - t); } }
function perfSync(name, fn) { const t = perfNow(); try { return fn(); } finally { perfAdd(name, perfNow() - t); } }
function perfEnd(result) {
  const c = PERF.cur; if (!c) return; PERF.cur = null;
  c.result = result; c.total = perfNow() - c.t0;
  try { c.heap = performance.memory && performance.memory.usedJSHeapSize ? Math.round(performance.memory.usedJSHeapSize / 1048576) : NaN; } catch (e) { c.heap = NaN; }
  c.idbErrors = idb.errors; c.idbOff = idb.off;
  PERF.runs.push(c); if (PERF.runs.length > 12) PERF.runs.shift();
  try { if (state.tab === 'files' && DB.trades.length) renderTab(); } catch (e) { /* display only */ }
}
try {   // long tasks (a frozen page) are only reported by Chromium-based browsers, and only AFTER the long task has ended: they are kept with their start time and given to a load afterwards
  if (typeof PerformanceObserver !== 'undefined' && (PerformanceObserver.supportedEntryTypes || []).includes('longtask')) {
    PERF.obs = new PerformanceObserver((list) => { for (const e of list.getEntries()) { PERF.lt.push([e.startTime, e.duration]); if (PERF.lt.length > 4000) PERF.lt.shift(); } });
    PERF.obs.observe({ type: 'longtask' });
    PERF.longTasks = true;
  } else PERF.longTasks = false;
} catch (e) { PERF.longTasks = false; }
// the longest stall and the stalls over 0.1 s inside the time window of one load
function perfStalls(c) {
  if (PERF.obs) { try { for (const e of PERF.obs.takeRecords()) PERF.lt.push([e.startTime, e.duration]); } catch (e) { /* none pending */ } }
  let mx = 0, n = 0; const a = c.t0 - 1, b = c.t0 + (Number.isFinite(c.total) ? c.total : perfNow() - c.t0) + 50;
  for (const [s, d] of PERF.lt) if (s >= a && s <= b) { if (d > mx) mx = d; if (d > 100) n++; }
  return { stall: mx, stalls: n };
}
// the one-line progress summary while a load is running: files, where they came from, bytes, elapsed time
function perfLine() {
  const c = PERF.cur; if (!c) return '';
  const hit = c.n.cacheHit || 0, dl = c.n.downloads || 0, mb = (c.n.bytes || 0) / 1048576;
  return hit + ' from this browser\'s cache · ' + dl + ' downloaded (' + mb.toFixed(1) + ' MB) · ' + Math.round((perfNow() - c.t0) / 1000) + ' s';
}
'''
P.rep('async function loadSources(files, opts) {\n  opts = opts || {};',
      PERF_BLOCK + 'async function loadSources(files, opts) {\n  opts = opts || {};', name='PERF block')

# ---------------------------------------------------------------- loadSourcesRun: phases
P.rep('''        const rows = parseCSV(text);
        if (!rows.length) { report.note = 'empty'; }
        else {
          kind = kind || classify(f.name, rows[0]);
          report.kind = kind || 'ignored';
          if (kind === 'trades') ingestTrades(rows, f, report);
          else if (kind === 'snaps') ingestSnaps(rows, f, report);
          else if (kind === 'open') ingestOpen(rows, f, report);
          else if (kind === 'health') ingestHealth(rows, report);
        }''', '''        const tp = perfNow(), rows = parseCSV(text); perfAdd('parse', perfNow() - tp);
        if (!rows.length) { report.note = 'empty'; }
        else {
          kind = kind || classify(f.name, rows[0]);
          report.kind = kind || 'ignored';
          const ti = perfNow();
          if (kind === 'trades') ingestTrades(rows, f, report);
          else if (kind === 'snaps') ingestSnaps(rows, f, report);
          else if (kind === 'open') ingestOpen(rows, f, report);
          else if (kind === 'health') ingestHealth(rows, report);
          perfAdd('ingest', perfNow() - ti);
        }''', name='parse/ingest timing')
P.rep("if (done % 5 === 0) { showProgress('Reading files… ' + done + ' / ' + files.length); await new Promise((r) => setTimeout(r, 0)); }",
      "if (done % 5 === 0) { showProgress('Reading files… ' + done + ' / ' + files.length + ' · ' + TRADE_MAP.size.toLocaleString('en-US') + ' closed trades so far (nothing is ranked or exported until every file is read)'); await new Promise((r) => setTimeout(r, 0)); }",
      name='progress summary while reading')
P.rep('''  DB.trades = Array.from(TRADE_MAP.values()).sort((a, b) => a.closeTime - b.closeTime || (a.ticket < b.ticket ? -1 : 1));
  TRADE_MAP = new Map();
  fixBrokerComments();
  finalizeSnaps(); finalizeOpen(); computeDerived(); stampGeneration(files);
  { const chk = genCheck(files.map((f) => f.name));''', '''  perfSync('sort', () => { DB.trades = Array.from(TRADE_MAP.values()).sort((a, b) => a.closeTime - b.closeTime || (a.ticket < b.ticket ? -1 : 1)); });
  TRADE_MAP = new Map();
  perfSync('derive', () => { fixBrokerComments(); finalizeSnaps(); finalizeOpen(); computeDerived(); stampGeneration(files); });
  { const chk = perfSync('check', () => genCheck(files.map((f) => f.name)));''', name='sort/derive/check timing')
P.rep('''  computeActivity();
  hideProgress();
  if (!DB.trades.length && !DB.open.length && !DB.snaps.size)''', '''  perfSync('derive', () => computeActivity());
  hideProgress();
  if (!DB.trades.length && !DB.open.length && !DB.snaps.size)''', name='activity timing')
P.rep('''  buildFilterOptions();
  render();
}
// header line: build time, page load time and newest closed trade''', '''  buildFilterOptions();
  perfSync('render', () => render());
  perfMark('firstView'); if (DB.gen.complete && !PARTIAL_LOAD) perfMark('verified');
}
// header line: build time, page load time and newest closed trade''', name='render timing')

# ---------------------------------------------------------------- idb counters, driveCall, driveText
P.rep('''const idb = {
  db: null,
  async open() {
    if (this.db !== null) return this.db;
    this.db = await new Promise((res) => {
      try { const rq = indexedDB.open('mt4dash', 1); rq.onupgradeneeded = () => rq.result.createObjectStore('files'); rq.onsuccess = () => res(rq.result); rq.onerror = () => res(false); }
      catch (e) { res(false); }
    });
    return this.db;
  },
  async get(k) { const db = await this.open(); if (!db) return null; return new Promise((res) => { try { const rq = db.transaction('files').objectStore('files').get(k); rq.onsuccess = () => res(rq.result || null); rq.onerror = () => res(null); } catch (e) { res(null); } }); },''',
'''const idb = {
  db: null, errors: 0, off: false,   // errors / off: counted for the load timings (a disabled or failing browser cache is visible, not silent)
  async open() {
    if (this.db !== null) return this.db;
    this.db = await new Promise((res) => {
      try { const rq = indexedDB.open('mt4dash', 1); rq.onupgradeneeded = () => rq.result.createObjectStore('files'); rq.onsuccess = () => res(rq.result); rq.onerror = () => res(false); }
      catch (e) { res(false); }
    });
    if (!this.db) this.off = true;
    return this.db;
  },
  async get(k) { const db = await this.open(); if (!db) return null; return new Promise((res) => { try { const rq = db.transaction('files').objectStore('files').get(k); rq.onsuccess = () => res(rq.result || null); rq.onerror = () => { idb.errors++; res(null); }; } catch (e) { idb.errors++; res(null); } }); },''',
      name='idb counters')
P.rep('''async function driveCall(tool, input) {
  try { return asObj((await MCP.callTool(DRIVE, tool, input, { cache: false })).payload); }
  catch (e) {
    if (e && e.retryable) { // one retry for reads, after the suggested wait
      await new Promise((r) => setTimeout(r, Math.min(e.retryAfterMs || 1500 + Math.random() * 1500, 60000)));
      return asObj((await MCP.callTool(DRIVE, tool, input, { cache: false })).payload);
    }
    throw e;
  }
}''', '''async function driveCall(tool, input) {
  const t0 = perfNow();
  try { return asObj((await MCP.callTool(DRIVE, tool, input, { cache: false })).payload); }
  catch (e) {
    if (e && e.retryable) { // one retry for reads, after the suggested wait
      perfCount('callRetry');
      await new Promise((r) => setTimeout(r, Math.min(e.retryAfterMs || 1500 + Math.random() * 1500, 60000)));
      return asObj((await MCP.callTool(DRIVE, tool, input, { cache: false })).payload);
    }
    throw e;
  } finally { perfCount('calls_' + tool); if (tool === 'download_file_content') perfAdd('downloadSum', perfNow() - t0); else perfAdd('callOther', perfNow() - t0); }
}''', name='driveCall timing')
P.rep('''async function driveText(f) {
  const hit = await idb.get(f.id);
  if (hit && hit.modifiedTime === f.modifiedTime) return hit.text;
  const p = await driveCall('download_file_content', { fileId: f.id });
  if (!p || typeof p.content !== 'string') throw new Error('unexpected download result');
  const bytes = b64ToBytes(p.content);
  const text = /\\.gz$/i.test(f.title) ? await gunzipText(bytes) : decodeBuffer(bytes.buffer);
  idb.put(f.id, { modifiedTime: f.modifiedTime, text });
  return text;
}''', '''async function driveText(f) {
  const t0 = perfNow(), hit = await idb.get(f.id); perfAdd('idb', perfNow() - t0);
  if (hit && hit.modifiedTime === f.modifiedTime) { perfCount('cacheHit'); return hit.text; }
  perfCount('cacheMiss');
  const p = await driveCall('download_file_content', { fileId: f.id });
  if (!p || typeof p.content !== 'string') throw new Error('unexpected download result');
  const t1 = perfNow(), bytes = b64ToBytes(p.content);
  const text = /\\.gz$/i.test(f.title) ? await gunzipText(bytes) : decodeBuffer(bytes.buffer);
  perfAdd('decode', perfNow() - t1); perfCount('downloads'); perfCount('bytes', bytes.length);
  idb.put(f.id, { modifiedTime: f.modifiedTime, text });
  return text;
}''', name='driveText timing')

# ---------------------------------------------------------------- loadFromDrive
P.rep('''async function loadFromDrive(keepFilters, auto) {
  if (!MCP || DRIVE_BUSY) return;
  DRIVE_BUSY = true; $('#driveBtn').disabled = true; if (GEN_TIMER) { clearTimeout(GEN_TIMER); GEN_TIMER = null; }''',
'''async function loadFromDrive(keepFilters, auto, force) {
  if (!MCP || DRIVE_BUSY) return;
  DRIVE_BUSY = true; $('#driveBtn').disabled = true; if (GEN_TIMER) { clearTimeout(GEN_TIMER); GEN_TIMER = null; }
  perfBegin(auto ? 'timer check' : force ? 'forced re-read' : !DB.trades.length && !PERF.runs.length ? 'first open' : 'refresh'); let perfResult = 'stopped';''', name='loadFromDrive start')
P.rep('''    const found = await driveCall('search_files', { query: "title = 'mt4dash_manifest.json'", pageSize: 10, excludeContentSnippets: true });''',
      '''    const found = await perfTime('discovery', () => driveCall('search_files', { query: "title = 'mt4dash_manifest.json'", pageSize: 10, excludeContentSnippets: true }));''', name='discovery timing')
P.rep("    const all = await driveListFolder(folder);\n    const manFile =", "    const all = await perfTime('listing', () => driveListFolder(folder));\n    const manFile =", name='listing timing')

NEW_MIDDLE = r'''    // nothing changed since the last COMPLETE read: do not read and rebuild everything again. The timer stays silent; the Refresh button says what it found; Shift+click reads everything again.
    if (sig === DRIVE_SIG && DB.trades.length && DB.gen.complete && !DB.gen.partial && (auto || !force)) {
      if (prev) SOURCE = prev.source;
      perfResult = 'checked: nothing changed, no rebuild'; REFRESH.at = Date.now();
      if (auto) hideProgress();
      else { const tok = ++QUICK_TOK; showProgress('Checked Drive at ' + new Date().toLocaleTimeString('en-GB') + ': nothing changed since the build ' + (DB.gen.manifest || '?') + ' (' + wanted.length + ' files, same revisions). The data on screen is that generation. Shift+click on Refresh reads everything again.'); setTimeout(() => { if (tok === QUICK_TOK && !DRIVE_BUSY) hideProgress(); }, 9000); }
      return;
    }
    // one pass: every file of the generation is downloaded at once (six at a time, files in this browser's cache cost nothing), then read ONCE. There is no preview of the newest months:
    // a partial read is never ranked, shown as a result or exported; the page shows a progress summary until the whole generation is in and checked.
    let done = 0; const total = wanted.length; perfCount('files', total);
    const download = async (list) => {
      const items = []; const queue = list.slice();
      const worker = async () => {
        while (queue.length) {
          const f = queue.shift();
          const item = { name: f.title, path: 'Google Drive/_DASHBOARD/' + f.title, size: +f.fileSize || 0, text: null, id: f.id || '', mtime: f.modifiedTime || '', listed: f.listed || 1 };
          // a busy Drive connector sometimes fails one file (tool_error): try it up to 3 times, with a short wait, before giving up on it
          for (let attempt = 1; attempt <= 3; attempt++) {
            try { item.text = await driveText(f); item.note = ''; break; }
            catch (e) {
              if (e && ['needs_reauth', 'server_not_connected', 'selection_required', 'not_in_manifest', 'consent_required', 'blocked_by_policy', 'approval_required'].includes(e.code)) throw e;
              item.note = 'download failed' + (attempt > 1 ? ' after ' + attempt + ' tries' : '') + ': ' + ((e && (e.code || e.message)) || 'error');
              perfCount('fileRetry');
              if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 2500));
            }
          }
          items.push(item); done++;
          showProgress('Downloading from Google Drive… ' + done + ' / ' + total + ' files · ' + perfLine());
        }
      };
      await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
      return items;
    };
    const sortItems = (a) => a.sort((x, y) => x.name.localeCompare(y.name));
    const items = await perfTime('downloadWall', () => download(wanted));
    KEEP_FILTERS = !!keepFilters;
'''
P.between("    // nothing changed since the last COMPLETE read (the 15-minute timer): do not read and rebuild everything again",
          "    // 2. did the folder change while it was read?", NEW_MIDDLE, name='single pass loader')
P.rep("      const after = await driveListFolder(folder); const manAfter =", "      const after = await perfTime('stability', () => driveListFolder(folder)); const manAfter =", name='stability timing')
P.rep("const ok = await loadSources(sortItems(itemsRecent.concat(itemsOlder)), { fallback: prev, what: 'Google Drive', attempted });",
      "const ok = await loadSources(sortItems(items), { fallback: prev, what: 'Google Drive', attempted });", name='final load call')
P.rep("    committed = ok !== false && DB.gen.complete;\n    if (committed) { DRIVE_SIG = sig; GEN_TRIES = 0; } else { DRIVE_SIG = ''; genRetryLater(again); }",
      "    committed = ok !== false && DB.gen.complete; perfResult = committed ? 'complete' : 'incomplete: the last complete generation is kept';\n    if (committed) { DRIVE_SIG = sig; GEN_TRIES = 0; } else { DRIVE_SIG = ''; genRetryLater(again); }", name='perf result')
P.rep("    showProgress(msg); if (!committed) genRetryLater(again);\n  } finally {\n    DRIVE_BUSY = false; $('#driveBtn').disabled = false;\n  }",
      "    perfResult = 'error: ' + String(msg).slice(0, 120); showProgress(msg); if (!committed) genRetryLater(again);\n  } finally {\n    DRIVE_BUSY = false; $('#driveBtn').disabled = false; perfEnd(perfResult);\n  }", name='perf end')
P.rep("let DRIVE_BUSY = false, DRIVE_FOLDER = '', GEN_TRIES = 0, GEN_TIMER = null, GEN_RETRY_MS = 60000;",
      "let DRIVE_BUSY = false, DRIVE_FOLDER = '', GEN_TRIES = 0, GEN_TIMER = null, GEN_RETRY_MS = 60000, QUICK_TOK = 0;", name='QUICK_TOK')
P.rep("  $('#driveBtn').addEventListener('click', () => loadFromDrive(true));",
      "  $('#driveBtn').addEventListener('click', (ev) => loadFromDrive(true, false, !!(ev && ev.shiftKey)));", name='Refresh button')

# manual import
P.rep('''  SOURCE = { kind: 'manual' }; LOCAL_FILES = fileList; if (GEN_TIMER) { clearTimeout(GEN_TIMER); GEN_TIMER = null; }   /* files the user picked by hand: its own, labelled mode (no manifest to pin to, no automatic refresh) */
  return loadSources(files.map((f) => ({
    name: f.name, path: f.webkitRelativePath || f._path || f.name, size: f.size,
    read: async () => { const buf = await f.arrayBuffer(); return /\\.gz$/i.test(f.name) ? gunzipText(new Uint8Array(buf)) : decodeBuffer(buf); },
  })));
}''', '''  SOURCE = { kind: 'manual' }; LOCAL_FILES = fileList; if (GEN_TIMER) { clearTimeout(GEN_TIMER); GEN_TIMER = null; }   /* files the user picked by hand: its own, labelled mode (no manifest to pin to, no automatic refresh) */
  perfBegin('manual import'); perfCount('files', files.length);
  try {
    return await loadSources(files.map((f) => ({
      name: f.name, path: f.webkitRelativePath || f._path || f.name, size: f.size,
      read: async () => { const buf = await f.arrayBuffer(); return /\\.gz$/i.test(f.name) ? gunzipText(new Uint8Array(buf)) : decodeBuffer(buf); },
    })));
  } finally { perfEnd(DB.gen && DB.gen.complete ? 'complete' : 'incomplete'); }
}''', name='manual import timing')

# ---------------------------------------------------------------- Files tab: build identity + load timings
FILES_FUNCS = r'''/* ---------------- Files tab: which build is this, and how long did the loads take ---------------- */
// The dashboard file begins with <!doctype html> + a begin marker and ends with an end marker. "Check the served file" reads this page again from where it is served and shows
// the SHA-256 of that file (first line to last), so it can be compared with the hash of the file that was approved. The markers are written in two pieces here so they appear once in the file.
const BUILD_MARK_A = '<!--MT4DASH-' + 'BEGIN-->', BUILD_MARK_B = '<!--MT4DASH-' + 'END-->';
let SERVED_CHECK = null, PERF_OPEN = false;
async function sha256Hex(bytes) { const d = await crypto.subtle.digest('SHA-256', bytes); return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join(''); }
async function servedBuildCheck() {
  try {
    if (!(window.crypto && crypto.subtle)) throw new Error('SHA-256 is not available in this view');
    const res = await fetch(location.href, { cache: 'no-store' });
    if (!res.ok) throw new Error('the page could not be read again (HTTP ' + res.status + ')');
    const buf = new Uint8Array(await res.arrayBuffer()), text = new TextDecoder('utf-8').decode(buf), whole = await sha256Hex(buf);
    const a = text.indexOf(BUILD_MARK_A), b = text.lastIndexOf(BUILD_MARK_B);
    if (a < 0 || b < a) return { ok: false, whole, wholeBytes: buf.length, why: 'the served page does not contain the markers of this dashboard build (another build, or the host rewrote the page)' };
    const from = text.slice(Math.max(0, a - 16), a) === '<!doctype html>\n' ? a - 16 : a;
    let region = text.slice(from, b + BUILD_MARK_B.length), shim = false;
    const ins = '<scr' + 'ipt src="/shim.js"></scr' + 'ipt>'; if (region.includes(ins)) { region = region.replace(ins, ''); shim = true; }   // the offline copy adds its connector tag after <head>
    const rb = new TextEncoder().encode(region);
    return { ok: true, hash: await sha256Hex(rb), bytes: rb.length, shim, whole, wholeBytes: buf.length, label: DASH_BUILD };
  } catch (e) { return { ok: false, why: (e && e.message) || String(e) }; }
}
// fingerprints that need no fetch: SHA-256 of the text of the main script element and of the roster data element, as this page holds them (tools/verify/fingerprint_page.py prints the same for a file)
let PAGE_FP = null;
async function pageFingerprints() {
  const enc = new TextEncoder(), out = {};
  for (const [k, id] of [['script', 'mt4main'], ['roster', 'rosterData']]) {
    const e = document.getElementById(id); if (!e) { out[k] = null; continue; }
    const t = e.textContent, b = enc.encode(t); out[k] = { hash: await sha256Hex(b), chars: t.length, bytes: b.length };
  }
  return out;
}
const fpText = (f) => ['script', 'roster'].map((k) => (k === 'script' ? 'main script' : 'roster data') + ' SHA-256 ' + (f[k] ? f[k].hash + ' (' + f[k].bytes.toLocaleString('en-US') + ' bytes)' : 'not found')).join(' · ');
const servedText = (c) => (c.ok ? 'dashboard file SHA-256 ' + c.hash + ' (' + c.bytes.toLocaleString('en-US') + ' bytes' + (c.shim ? '; the offline connector tag was taken out before hashing' : '') + ') · label ' + c.label
  : 'could not be confirmed: ' + c.why + (c.whole ? ' · whole served text SHA-256 ' + c.whole + ' (' + c.wholeBytes.toLocaleString('en-US') + ' bytes)' : ''));
const perfSec = (ms) => (Number.isFinite(ms) ? ms / 1000 : NaN), perfF = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');
function perfTableRows() {
  return PERF.runs.slice().reverse().map((c) => {
    const p = (k) => perfSec(c.ph[k] || 0), m = (k) => (c.marks[k] === undefined ? NaN : perfSec(c.marks[k]));
    return { key: String(c.at), at: new Date(c.at).toISOString().replace('T', ' ').slice(0, 19), kind: c.kind, result: c.result, build: c.build, total: perfSec(c.total), first: m('firstView'), verified: m('verified'),
      discovery: p('discovery'), listing: p('listing'), dlWall: p('downloadWall'), dlSum: p('downloadSum'), decode: p('decode'), idb: p('idb'), parse: p('parse'), ingest: p('ingest'), sort: p('sort'), derive: p('derive'), check: p('check'),
      render: p('render'), stability: p('stability'), files: c.n.files || 0, hits: c.n.cacheHit || 0, dls: c.n.downloads || 0, mb: (c.n.bytes || 0) / 1048576, retries: (c.n.fileRetry || 0) + (c.n.callRetry || 0),
      stall: PERF.longTasks ? perfSec(perfStalls(c).stall) : NaN, stalls: PERF.longTasks ? perfStalls(c).stalls : NaN, heap: c.heap, idbErr: (c.idbErrors || 0) + (c.idbOff ? 1000 : 0) };
  });
}
function renderPerfBox(host) {
  const runs = perfTableRows(), d = el('details', { class: 'perf-box' }); d.open = PERF_OPEN; d.addEventListener('toggle', () => { PERF_OPEN = d.open; });
  const last = runs[0];
  d.appendChild(el('summary', null, 'Load timings (this page, ' + runs.length + ' load' + (runs.length === 1 ? '' : 's') + ')' + (last ? ' · last: ' + last.kind + ', ' + perfF(last.total) + ' s, ' + last.result : '')));
  d.appendChild(el('p', { class: 'sub' }, 'Seconds. Discovery = finding the manifest · Listing = the folder listings · Download wall = first to last file (six at a time) · Download sum = every download added up · Decode = base64 + gunzip · Parse / Ingest = CSV to trades · Derive = the preparation after the files are read · Check = the generation check · Render = drawing the first view · Stability = the final folder listing · First view / Verified view = from the click to the moment the screen showed the data / showed the complete, checked generation (one pass: the same moment). '
    + 'Longest stall and stalls over 0.1 s are reported by Chromium-based browsers only' + (PERF.longTasks ? '.' : ' (this browser does not report them: shown as –).') + ' Heap is JavaScript memory after the load (Chromium only). Cache errors: 1000 = the browser cache is switched off here.'));
  if (!runs.length) d.appendChild(el('p', { class: 'muted' }, 'No load has finished in this page yet.'));
  else {
    const T = (key, label, extra) => Object.assign({ key, label, num: true, f: perfF }, extra || {});
    table(d, [{ key: 'at', label: 'Started (UTC)' }, { key: 'kind', label: 'What' }, { key: 'result', label: 'Result' }, T('total', 'Total'), T('first', 'First view'), T('verified', 'Verified view'), T('discovery', 'Discovery'), T('listing', 'Listing'),
      T('dlWall', 'Download wall'), T('dlSum', 'Download sum'), T('decode', 'Decode'), T('idb', 'Cache lookups'), T('parse', 'Parse'), T('ingest', 'Ingest'), T('sort', 'Sort'), T('derive', 'Derive'), T('check', 'Check'), T('render', 'Render'), T('stability', 'Stability'),
      T('files', 'Files', { f: (v) => String(v) }), T('hits', 'From cache', { f: (v) => String(v) }), T('dls', 'Downloaded', { f: (v) => String(v) }), T('mb', 'MB downloaded'), T('retries', 'Retries', { f: (v) => String(v) }),
      T('stall', 'Longest stall'), T('stalls', 'Stalls > 0.1 s', { f: (v) => (Number.isFinite(v) ? String(v) : '–') }), T('heap', 'Heap MB', { f: (v) => (Number.isFinite(v) ? String(v) : '–') }), T('idbErr', 'Cache errors', { f: (v) => String(v) }), { key: 'build', label: 'Dashboard build' }],
    runs, { tabId: 'perf', defKey: 'at', defDir: 'desc', exportName: 'mt4_load_timings', exportLabel: 'Save the load timings (CSV)' });
  }
  host.appendChild(d);
}
'''
P.rep("function renderFiles(host) {\n  const g = DB.gen,", FILES_FUNCS + "function renderFiles(host) {\n  const g = DB.gen,", name='Files helpers')
P.rep("  kv('Dashboard build', DASH_BUILD + ' (online and offline copies report the same build)');\n",
      '''  kv('Dashboard build', DASH_BUILD + ' (online and offline copies report the same build)');
  { const r = el('div', { class: 'gen-row' }); r.appendChild(el('span', { class: 'gen-k' }, 'Served file'));
    const out = el('span', null, SERVED_CHECK ? servedText(SERVED_CHECK) : 'not checked in this view yet');
    const b = el('button', { type: 'button', class: 'btn small', title: 'Reads this page again from where it is served and shows the SHA-256 of the dashboard file itself (first line to last line), so it can be compared with the hash of the file that was approved. Nothing is sent anywhere.' }, 'Check the served file');
    b.addEventListener('click', async () => { b.disabled = true; out.textContent = 'checking…'; SERVED_CHECK = await servedBuildCheck(); out.textContent = servedText(SERVED_CHECK); b.disabled = false; });
    r.appendChild(out); r.appendChild(b); box.appendChild(r); }
  { const r = el('div', { class: 'gen-row' }); r.appendChild(el('span', { class: 'gen-k' }, 'Fingerprints'));
    const out = el('span', { title: 'SHA-256 of the text of the dashboard main script element and of its roster data element, as this page holds them (no read of the served file needed). tools/verify/fingerprint_page.py prints the same values for an index.html file.' }, PAGE_FP ? fpText(PAGE_FP) : 'computing…');
    r.appendChild(out); box.appendChild(r);
    if (!PAGE_FP) pageFingerprints().then((f) => { PAGE_FP = f; out.textContent = fpText(f); }).catch((e) => { out.textContent = 'could not be computed: ' + ((e && e.message) || e); }); }
''', name='served file row')
P.rep("  host.appendChild(box);\n  if (DB.genNote) host.appendChild(el('p', { class: 'warn' }, DB.genNote));",
      "  host.appendChild(box);\n  renderPerfBox(host);\n  if (DB.genNote) host.appendChild(el('p', { class: 'warn' }, DB.genNote));", name='perf box in Files tab')

# the result of the early returns is recorded too
P.rep("      showProgress('No dashboard data found in Google Drive. Run Build-DashboardData.ps1 once on the VPS (see README), wait for Drive to sync, then press Refresh from Drive.');\n      return;",
      "      perfResult = 'no dashboard data found'; showProgress('No dashboard data found in Google Drive. Run Build-DashboardData.ps1 once on the VPS (see README), wait for Drive to sync, then press Refresh from Drive.');\n      return;", name='perf result: no data')
P.rep("keepLastGood(prev, 'the manifest could not be read or is not valid (' + manifestError + ')', attempted, 'Google Drive'); genRetryLater(again); return;",
      "perfResult = 'manifest unreadable: the last complete generation is kept'; keepLastGood(prev, 'the manifest could not be read or is not valid (' + manifestError + ')', attempted, 'Google Drive'); genRetryLater(again); return;", name='perf result: manifest')

P.save()
