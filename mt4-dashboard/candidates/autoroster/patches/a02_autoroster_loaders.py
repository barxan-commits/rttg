#!/usr/bin/env python3
"""a02 - loaders: roster files are recognised and kept apart from the closed-trade generation (never counted in its checks), read hash-pinned, and restored with the generation they belong to.
Everything is guarded by AUTOROSTER_ON: with the switch off no roster name is listed, downloaded or read, and the generation signature is the one of v161-f."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from pe import Patch
P = Patch(sys.argv[1])
# the roster generation travels with the data generation
P.rep("function snapshotDB() { return { db: Object.assign({}, DB), source: SOURCE, summary: SUMMARY, snapLB: new Set(SNAP_LB), conflicts: CONFLICTS, conflictN: CONFLICT_N }; }",
      "function snapshotDB() { return { db: Object.assign({}, DB), source: SOURCE, summary: SUMMARY, snapLB: new Set(SNAP_LB), conflicts: CONFLICTS, conflictN: CONFLICT_N, ar: arSnapshot() }; }", name='snapshot carries the roster state')
P.rep("function restoreDB(sn) { Object.assign(DB, sn.db); SOURCE = sn.source; SUMMARY = sn.summary; SNAP_LB.clear(); for (const a of sn.snapLB) SNAP_LB.add(a); CONFLICTS = sn.conflicts || []; CONFLICT_N = sn.conflictN || 0; }",
      "function restoreDB(sn) { Object.assign(DB, sn.db); SOURCE = sn.source; SUMMARY = sn.summary; SNAP_LB.clear(); for (const a of sn.snapLB) SNAP_LB.add(a); CONFLICTS = sn.conflicts || []; CONFLICT_N = sn.conflictN || 0; if (sn.ar) { arRestore(sn.ar); arApply(); } }", name='restore brings the roster state back')
# file roles / candidates / Drive listing
P.rep("  if (/^mt4dash_manifest\\.json$/i.test(name)) return 'manifest';\n  if (/^archive_/i.test(name)) return ARCH_MODE === 'history' ? 'archive' : 'skip-archive';",
      "  if (/^mt4dash_manifest\\.json$/i.test(name)) return 'manifest';\n  if (AUTOROSTER_ON && AR_NAME.test(name)) return 'roster';   // the saved-roster sidecar is its own generation part: never counted in the closed-trade checks\n  if (/^archive_/i.test(name)) return ARCH_MODE === 'history' ? 'archive' : 'skip-archive';", name='genRole: roster files')
P.rep("    || /^_sync_status.*\\.txt$|^_terminal_identity_map.*\\.txt$/.test(n);\n}",
      "    || /^_sync_status.*\\.txt$|^_terminal_identity_map.*\\.txt$/.test(n)\n    || (AUTOROSTER_ON && AR_NAME.test(name));\n}", name='isCandidate: roster files')
P.rep(".filter((f) => DATA_FILE_RE.test(f.title || '') || /^mt4dash_manifest\\.json$/i.test(f.title || ''));",
      ".filter((f) => DATA_FILE_RE.test(f.title || '') || /^mt4dash_manifest\\.json$/i.test(f.title || '') || (AUTOROSTER_ON && AR_NAME.test(f.title || '')));", name='Drive listing keeps roster files')
# loadSourcesRun: keep the roster files out of the trade loop, read them after it, apply before the first view
P.rep("  opts = opts || {}; const fallback = opts.fallback || null;\n  showProgress('Reading ' + files.length + ' files…');",
      "  opts = opts || {}; const fallback = opts.fallback || null;\n  let rosterItems = []; if (AUTOROSTER_ON) { rosterItems = files.filter((f) => AR_NAME.test(f.name)); if (rosterItems.length) files = files.filter((f) => !AR_NAME.test(f.name)); }   // roster files are not trade files: not counted, not listed, not part of the generation checks\n  showProgress('Reading ' + files.length + ' files…');", name='loadSourcesRun: roster files set apart')
P.rep("  TKX = null; ROS_SRC = null; MC_CACHE = null; MC_DB = null; FS_CACHE = null; MO_CACHE = null; LC = null; COV = null; UNA = null;   // lookups built on the old data must not keep it alive\n",
      "  TKX = null; ROS_SRC = null; MC_CACHE = null; MC_DB = null; FS_CACHE = null; MO_CACHE = null; LC = null; COV = null; UNA = null;   // lookups built on the old data must not keep it alive\n  if (AUTOROSTER_ON) { await arIngest(rosterItems, { source: SOURCE && SOURCE.kind }); arApply(); }   // saved-profile evidence: separate from every number computed from closed trades\n  else { arDrop(); arApply(); }   // a generation read with the switch off carries no roster: the embedded research roster, its indexes and caches rebuilt\n", name='loadSourcesRun: read and apply the roster')
P.rep("  perfSync('derive', () => computeActivity());\n  hideProgress();\n  if (!DB.trades.length && !DB.open.length && !DB.snaps.size)",
      "  perfSync('derive', () => computeActivity());\n  arStamp();   // the sidecar this read accepted now belongs to the generation that was just committed\n  hideProgress();\n  if (!DB.trades.length && !DB.open.length && !DB.snaps.size)", name='loadSourcesRun: stamp the roster with its generation')
# Drive: the sidecar files of the generation, a signature that includes them, a path for "only the manifest and the roster changed"
P.rep("    const wanted = all.filter((f) => (role(f) === 'current' || role(f) === 'archive') && live(f));",
      "    const wanted = all.filter((f) => (role(f) === 'current' || role(f) === 'archive') && live(f));\n    const rosterWanted = AUTOROSTER_ON ? all.filter((f) => role(f) === 'roster' && live(f)) : [];", name='Drive: roster files wanted')
P.rep("    const sig = driveSig(wanted) + '|' + driveSig([manFile]) + '|' + ARCH_MODE;",
      "    const sig = driveSig(wanted) + '|' + driveSig([manFile]) + '|' + ARCH_MODE + (rosterWanted.length ? '|' + driveSig(rosterWanted) : '');\n    const dsig = driveSig(wanted) + '|' + ARCH_MODE;\n"
      "    // only the manifest (a new build time) and the roster changed, the closed-trade files are the very same revisions: read the roster again, do not read 700,000 trades again\n"
      "    if (AUTOROSTER_ON && sig !== DRIVE_SIG && dsig === DRIVE_DSIG && DRIVE_MAN && manifest && arSameData(manifest, DRIVE_MAN) && DB.trades.length && DB.gen.complete && !DB.gen.partial) {\n"
      "      const ri = []; showProgress('Reading the saved roster…'); if (rosterWanted.length) await perfTime('rosterDownload', () => arDownload(rosterWanted, ri));\n"
      "      await arIngest(ri, { source: 'drive' }); DB.gen.manifest = manifest.generatedUtc || manifest.generatedAt || DB.gen.manifest; if (buildAgeMinutes() <= STALE_BUILD_MIN) DB.staleWarning = '';\n"
      "      arApply(); arStamp(); DRIVE_SIG = sig; DRIVE_MAN = manifest; GEN_TRIES = 0; REFRESH = { ok: true, at: Date.now(), reason: '', attempted: '' }; perfResult = 'complete: only the manifest and the roster changed, the closed trades were not read again';\n"
      "      hideProgress(); renderSummary(); render(); return;\n    }", name='Drive: signature and the roster-only path')
P.rep("    const items = await perfTime('downloadWall', () => download(wanted));",
      "    const items = await perfTime('downloadWall', () => download(wanted));\n    const rosterItems = []; if (rosterWanted.length) await perfTime('rosterDownload', () => arDownload(rosterWanted, rosterItems));", name='Drive: roster downloads')
P.rep("    const ok = await loadSources(sortItems(items), { fallback: prev, what: 'Google Drive', attempted });",
      "    const ok = await loadSources(sortItems(items).concat(rosterItems), { fallback: prev, what: 'Google Drive', attempted });", name='Drive: roster items travel with the generation')
P.rep("    if (committed) { DRIVE_SIG = sig; GEN_TRIES = 0; } else { DRIVE_SIG = ''; genRetryLater(again); }",
      "    if (committed) { DRIVE_SIG = sig; DRIVE_DSIG = dsig; DRIVE_MAN = manifest; GEN_TRIES = 0; } else { DRIVE_SIG = ''; DRIVE_DSIG = ''; DRIVE_MAN = null; genRetryLater(again); }", name='Drive: remember the data signature and the manifest')
P.rep("let DRIVE_BUSY = false, DRIVE_FOLDER = '', GEN_TRIES = 0,", "let DRIVE_DSIG = '', DRIVE_MAN = null;\nlet DRIVE_BUSY = false, DRIVE_FOLDER = '', GEN_TRIES = 0,", name='Drive: new state variables')
# offline folder: the same files, read as bytes
P.rep("read: async () => { const b = await (await e.x.h.getFile()).arrayBuffer(); return /\\.gz$/i.test(e.name) ? gunzipText(new Uint8Array(b)) : decodeBuffer(b); } }));",
      "readBytes: async () => new Uint8Array(await (await e.x.h.getFile()).arrayBuffer()), read: async () => { const b = await (await e.x.h.getFile()).arrayBuffer(); return /\\.gz$/i.test(e.name) ? gunzipText(new Uint8Array(b)) : decodeBuffer(b); } }));", name='folder: bytes for roster files')
# a hand-picked selection never runs next to another read (two reads would share the same tables)
P.rep("async function loadFiles(fileList) {\n  const files = Array.from(fileList).filter((f) => isCandidate(f.name) || /\\.csv$/i.test(f.name));",
      "let MANUAL_BUSY = false;\nasync function loadFiles(fileList) {\n  if (MANUAL_BUSY || DRIVE_BUSY || FOLDER.busy) { showProgress('A data read is running. Choose the files again when it has finished: nothing was changed.'); return; }\n  const files = Array.from(fileList).filter((f) => isCandidate(f.name) || /\\.csv$/i.test(f.name));", name='loadFiles: no second read next to a running one')
P.rep("  try {\n    return await loadSources(files.map((f) => ({\n      name: f.name, path: f.webkitRelativePath || f._path || f.name, size: f.size,",
      "  MANUAL_BUSY = true;\n  try {\n    return await loadSources(files.map((f) => ({\n      name: f.name, path: f.webkitRelativePath || f._path || f.name, size: f.size,", name='loadFiles: busy on')
P.rep("  } finally { perfEnd(DB.gen && DB.gen.complete ? 'complete' : 'incomplete'); }\n}\nlet SOURCE = { kind: 'none' };",
      "  } finally { MANUAL_BUSY = false; perfEnd(DB.gen && DB.gen.complete ? 'complete' : 'incomplete'); }\n}\nlet SOURCE = { kind: 'none' };", name='loadFiles: busy off')
# the browser EMPTIES the live FileList when the input is cleared (the page does that right after the call): a manual import could never be read again by Refresh, the archive switch or the roster switch
P.rep("  SOURCE = { kind: 'manual' }; LOCAL_FILES = fileList; if (GEN_TIMER)", "  SOURCE = { kind: 'manual' }; LOCAL_FILES = Array.from(fileList); if (GEN_TIMER)", name='loadFiles: keep a copy of the chosen files')
P.save()
