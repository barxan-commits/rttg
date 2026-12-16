#!/usr/bin/env python3
"""Patch 19 for candidate f: the age of the generation on screen, against the clock of the person reading it.

Why. "Drive data built ... (2 h ago)" says when the VPS last wrote the manifest. The build keeps running when the terminals behind it have stopped, so a whole stale feed could carry a fresh build time.
What it adds. The newest change of any DATA file of the generation (closed trades, account snapshots, open positions: Drive's own modified time, which is real UTC) is read against the clock
and counted in trading hours (Saturdays and Sundays UTC are left out, the same rule as the open-snapshot and alive-verdict ages): ok up to 1.5 trading hours, late up to 6, stopped beyond.
  header line       'newest data file changed X ago' with its own mark, next to the build mark
  Files tab         one row 'Generation age': build time, newest data change, page read time, verdict
  warning banner    only when the feed looks stopped (more than 6 trading hours); also added to the 'last complete generation is shown' warning
  Roster header     'Feed changed:' next to 'Last build:'
  every export      the CSV 'Refresh status' column and the workbook Info rows carry the age when the feed is late or stopped, and always when the newest refresh failed
  consistency box   one information line
A manual import has no Drive time: its age is shown as unknown, never as fresh."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])

# ---------------------------------------------------------------- helpers (after buildAgeMinutes)
P.rep(r"""function showProgress(t) { const p = $('#progress');""", r"""// ---------- how old the generation on screen is, against the clock of the person reading it ----------
// The build time alone can look fresh while the terminals behind it have stopped (the build keeps running and rewrites the manifest). So the newest change of any DATA file of the generation
// (closed trades, account snapshots, open positions; Drive's own modified time, real UTC) is read against the clock too, in trading hours: Saturdays and Sundays (UTC) are not counted.
const FEED_OK_H = 1.5, FEED_LATE_H = 6;   // trading hours: up to 1.5 current (the build runs every 30 minutes and takes up to 15), up to 6 late, beyond that the feed looks stopped
function genAgeInfo() {
  const now = Date.now(), bm = builtMillis(); let newest = -Infinity, name = '', n = 0;
  for (const f of DB.files) { if (f.arch || (f.kind !== 'trades' && f.kind !== 'snaps' && f.kind !== 'open')) continue; const t = Date.parse(f.mtime); if (!Number.isFinite(t)) continue; n++; if (t > newest) { newest = t; name = f.name; } }
  const o = { now, built: Number.isFinite(bm) ? bm : NaN, feed: n ? newest : NaN, feedFile: name, files: n, feedH: NaN, builtH: NaN, level: 'unknown' };
  if (Number.isFinite(o.feed)) { o.feedH = tradeHours(o.feed, now); o.level = o.feedH <= FEED_OK_H ? 'ok' : o.feedH <= FEED_LATE_H ? 'warn' : 'bad'; }
  if (Number.isFinite(o.built)) o.builtH = tradeHours(o.built, now);
  return o;
}
function genAgeText(A) {
  const ago = (t) => fmtDur((A.now - t) / 1000) + ' ago', bits = [];
  if (SOURCE && SOURCE.kind === 'manual') return 'unknown: a manual import has no Drive time, so the age of the data cannot be read against the clock';
  if (Number.isFinite(A.built)) bits.push('built ' + stampUtc(A.built) + ' (' + ago(A.built) + ')');
  if (Number.isFinite(A.feed)) bits.push('newest change of a data file ' + stampUtc(A.feed) + ' (' + ago(A.feed) + ' = ' + fmtDur(A.feedH * 3600) + ' of trading time; newest file ' + A.feedFile + ')');
  else bits.push('the data files carry no Drive time: the age of the feed is unknown');
  if (DB.gen && DB.gen.at) bits.push('this page read it ' + ago(DB.gen.at));
  bits.push(A.level === 'ok' ? 'current (at most ' + FEED_OK_H + ' trading hours since a data file changed)' : A.level === 'warn' ? 'LATE: more than ' + FEED_OK_H + ' and at most ' + FEED_LATE_H + ' trading hours since a data file changed' : A.level === 'bad' ? 'STOPPED?: more than ' + FEED_LATE_H + ' trading hours since any data file changed: the terminals or the sync may have stopped, nothing here is current' : 'age unknown');
  return bits.join(' · ');
}
// appended to the export provenance: nothing while the feed is current, the facts when it is late or stopped or when the newest refresh failed
function genAgeSuffix() {
  if (!SOURCE || SOURCE.kind === 'manual' || !DB.gen) return '';
  const A = genAgeInfo(); if (!Number.isFinite(A.feed) && !Number.isFinite(A.built)) return '';
  const fd = Number.isFinite(A.feed) ? 'newest data file changed ' + fmtDur((A.now - A.feed) / 1000) + ' ago' : '', bd = Number.isFinite(A.built) ? 'built ' + fmtDur((A.now - A.built) / 1000) + ' ago' : '';
  if (!REFRESH.ok) return ' · generation on screen: ' + [bd, fd].filter(Boolean).join(', ');
  return A.level === 'bad' ? ' · FEED STOPPED?: ' + fd : A.level === 'warn' ? ' · feed late: ' + fd : '';
}
function genAgeSentence() { const A = genAgeInfo(); return ' The generation on screen: ' + genAgeText(A) + '.'; }
function showProgress(t) { const p = $('#progress');""", name='age helpers')

# ---------------------------------------------------------------- header line
P.rep(r"""    const loadAge = (Date.now() - SUMMARY.loadedAt) / 60000;""", r"""    { const A = genAgeInfo(); if (Number.isFinite(A.feed)) { host.appendChild(document.createTextNode(' · newest data file changed ' + fmtDur((A.now - A.feed) / 1000) + ' ago')); host.appendChild(markSpan(A.level === 'unknown' ? 'warn' : A.level, genAgeText(A))); } }
    const loadAge = (Date.now() - SUMMARY.loadedAt) / 60000;""", name='header chip')

# ---------------------------------------------------------------- refresh status in every export, warnings
P.rep(r"""function refreshText() {
  if (SOURCE && SOURCE.kind === 'manual') return 'manual import: no automatic refresh';""", r"""function refreshText() { return refreshTextBase() + genAgeSuffix(); }
function refreshTextBase() {
  if (SOURCE && SOURCE.kind === 'manual') return 'manual import: no automatic refresh';""", name='refreshText')
P.rep(r"""  if (DB.genNote) msgs.push(DB.genNote);
  else if (DB.gen && DB.gen.problems""", r"""  if (DB.genNote) msgs.push(DB.genNote + genAgeSentence());
  else if (DB.gen && DB.gen.problems""", name='genNote age')
P.rep(r"""  if (DB.staleWarning) msgs.push(DB.staleWarning);
  if (DB.loadWarning)""", r"""  if (DB.staleWarning) msgs.push(DB.staleWarning);
  { const A = genAgeInfo(); if (A.level === 'bad') msgs.push('The newest data file of this generation changed ' + fmtDur((A.now - A.feed) / 1000) + ' ago (' + fmtDur(A.feedH * 3600) + ' of trading time): the terminals or the sync may have stopped. A recent build time does not make the data current; everything here is as of that change.'); }
  if (DB.loadWarning)""", name='stopped feed warning')

# ---------------------------------------------------------------- the offline data folder: the files carry their own modified time, so the age of the feed can be read there too
P.rep(r"""({ name: e.name, path: e.path, size: e.size, read: async () => { const b = await (await e.x.h.getFile()).arrayBuffer();""", r"""({ name: e.name, path: e.path, size: e.size, mtime: Number.isFinite(e.modified) ? new Date(e.modified).toISOString() : '', read: async () => { const b = await (await e.x.h.getFile()).arrayBuffer();""", name='folder file times')

# ---------------------------------------------------------------- Files tab, Roster header, workbook, consistency box
P.rep(r"""  kv('Last refresh', refreshText());""", r"""  kv('Last refresh', refreshText());
  { const A = genAgeInfo(), r = el('div', { class: 'gen-row' }); r.appendChild(el('span', { class: 'gen-k', title: 'How old the generation on screen is against the clock of the person reading it. The build time alone can look fresh while the terminals behind it have stopped, so the newest change of any data file is read too (Drive modified time, trading hours: Saturdays and Sundays UTC are not counted).' }, 'Generation age'));
    const v = el('span'); if (A.level !== 'unknown') v.appendChild(markSpan(A.level, genAgeText(A))); v.appendChild(document.createTextNode(' ' + genAgeText(A))); r.appendChild(v); box.appendChild(r); }""", name='files row')
P.rep(r"""  part('Browser refreshed:', SUMMARY ?""", r"""  { const A = genAgeInfo(); part('Feed changed:', Number.isFinite(A.feed) ? stampUtc(A.feed) + ' (' + fmtDur((A.now - A.feed) / 1000) + ' ago; ' + (A.level === 'ok' ? 'current' : A.level === 'warn' ? 'LATE' : 'STOPPED?') + ')' : 'unknown (no Drive time on the data files)'); }
  part('Browser refreshed:', SUMMARY ?""", name='roster header part')
P.rep(r"""['Manifest declared trades', man && man.trades !== undefined ? man.trades : ''],""", r"""['Generation age at export', genAgeText(genAgeInfo())], ['Manifest declared trades', man && man.trades !== undefined ? man.trades : ''],""", name='workbook info age')
P.rep(r"""    add('gen', 'info', 'Convention · closed drawdown and ordering',""", r"""    add('gen', 'info', 'Freshness · generation age against the clock', genAgeText(genAgeInfo()));
    add('gen', 'info', 'Convention · closed drawdown and ordering',""", name='consistency age')

P.save()
