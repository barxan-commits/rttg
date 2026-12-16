// Opens the dashboard page the way claude.ai opens a Drive-connected artifact: nothing is pushed into the page. A stand-in for `claude.use('mcp')` answers the
// page's OWN Google Drive calls (search_files / download_file_content) from files that were downloaded through the real Google Drive connector, so the page runs its
// real startup path (manifest search -> folder listing -> pinned generation -> downloads -> validation -> load). `claude.use('downloads')` saves what the page saves.
//
//   const S = await openStaged({ page: '/path/index.html', gen: '/path/real_gen', out: '/path/out' });
//   S.page, S.meta (what the page says about the generation it read), S.calls (every connector call it made), await S.excel(path) (presses Export Excel)
//
// <gen>/connector_listing.json = { folder, records:[{id,title,mimeType,modifiedTime,fileSize,parentId,...}], order:[ids] }   <gen>/files/<title> = the bytes of each record.
// Limits (also stated in the report): this exercises the page's Drive loader code, not the claude.ai transport between the artifact and the connector.
import { loadPlaywright, launchOptions, fileUrl } from './env.mjs'; const { chromium } = await loadPlaywright();
import { readFileSync, writeFileSync, mkdirSync } from 'fs';

// paging = null: pages of `pageCap` records without repeats (what the stand-in always did). paging = { sizes:[5,69,100,86], then:100, repeats:[0,3,1], repeatThen:0, extraRepeats:{ 2:['title', …] } } models the REAL
// connector: pages of very different sizes and the last records of a page returned AGAIN at the start of the next ("Duplicate results can occur across page boundaries"; the real folder returned 260 records for
// 256 files). extraRepeats[k] = titles of records that are additionally returned at the start of page k. STAGE_PAGING=real selects the shape measured on the real folder.
// settle = true: wait for a finished read (complete or not) instead of a complete one, to look at what the page says about a read that must NOT be complete.
// paging = { recorded: true } (STAGE_PAGING=recorded) replays `plan.pages` of connector_listing.json: the pages exactly as the REAL search_files returned them (repeats included).
const REAL_PAGING = { sizes: [5, 69, 100, 86], then: 100, repeats: [0, 3, 1], repeatThen: 0 };
const ENV_PAGING = process.env.STAGE_PAGING === 'recorded' ? { recorded: true } : process.env.STAGE_PAGING === 'real' ? REAL_PAGING : null;
export async function openStaged({ page: pagePath, gen, out, pageCap = 20, maxHeapMb = 12000, viewport = { width: 2400, height: 1300 }, waitMs = 1500000, mutate = null, log = console.log, paging = ENV_PAGING, settle = false, deviceScaleFactor = 1, initScript = null, chromeArgs = [], noWait = false, latency = { search: 0, download: 0 } }) {
  mkdirSync(out, { recursive: true });
  let genDir = gen, plan = JSON.parse(readFileSync(gen + '/connector_listing.json', 'utf8'));
  let byId = new Map(plan.records.map((r) => [r.id, r]));
  // the stand-in can be pointed at another generation while the page stays open (S.switchGen): a Drive folder that has moved on to the next build
  const switchGen = (g2) => { genDir = g2; plan = JSON.parse(readFileSync(g2 + '/connector_listing.json', 'utf8')); byId = new Map(plan.records.map((r) => [r.id, r])); log('stand-in connector now serves ' + g2); };
  const calls = { search: [], download: [], errors: [] };
  const toolError = (m, code) => Object.assign(new Error(m), { code: code || 'tool_error' });
  const serve = (tool, input) => {
    if (mutate) { const r = mutate(tool, input, { plan, byId, calls }); if (r !== undefined) return r; }
    if (tool === 'search_files') {
      const q = String(input.query || '');
      calls.search.push({ query: q, token: input.pageToken ? 1 : 0, pageSize: input.pageSize });
      let m;
      if ((m = /^title = '([^']+)'$/.exec(q))) return { files: plan.records.filter((r) => r.title === m[1]) };
      if ((m = /^parentId = '([^']+)'$/.exec(q))) {
        if (m[1] !== plan.folder) return {};
        if (paging && paging.recorded && plan.pages) {
          const k = input.pageToken ? +String(input.pageToken).split(':')[1] : 0;
          const o = { files: (plan.pages[k] || []).map((id) => byId.get(id)) };
          if (k + 1 < plan.pages.length) o.nextPageToken = 'rec:' + (k + 1);
          return o;
        }
        if (paging) {
          const tk = input.pageToken ? String(input.pageToken).split(':') : ['tok', '0', '0'], start = +tk[1], k = +tk[2];
          const size = k < paging.sizes.length ? paging.sizes[k] : paging.then; const end = Math.min(start + size, plan.order.length);
          const recs = plan.order.slice(start, end).map((id) => byId.get(id));
          const extra = ((paging.extraRepeats || {})[k] || []).map((t) => plan.records.find((r) => r.title === t)).filter(Boolean);
          const o = { files: extra.concat(recs) };
          if (end < plan.order.length) { const rep = k + 1 < (paging.repeats || []).length ? paging.repeats[k + 1] : (paging.repeatThen || 0); o.nextPageToken = 'tok:' + (end - rep) + ':' + (k + 1); }
          return o;
        }
        const cap = Math.min(+input.pageSize || 100, pageCap), start = input.pageToken ? +String(input.pageToken).split(':')[1] : 0;
        const o = { files: plan.order.slice(start, start + cap).map((id) => byId.get(id)) };
        if (start + cap < plan.order.length) o.nextPageToken = 'tok:' + (start + cap);
        return o;
      }
      if (/^title contains 'last_build_'/.test(q)) return {};   // the status chip of "Build now" looks for last_build_<PC>.txt files in _DASHBOARD_BUILD: none are part of the data generation
      throw toolError('this stand-in does not answer the query ' + q);
    }
    if (tool === 'download_file_content') {
      const r = byId.get(String(input.fileId || '')); calls.download.push({ id: input.fileId, title: r ? r.title : null });
      if (!r) throw toolError('file not found: ' + input.fileId);
      return { id: r.id, title: r.title, mimeType: r.mimeType, content: readFileSync(genDir + '/' + (r.localPath || ('files/' + r.title))).toString('base64') };   // localPath: a record that stands for ANOTHER copy under the same name (a second Drive id)
    }
    throw toolError('this stand-in does not offer the tool ' + tool);
  };
  const browser = await chromium.launch(launchOptions({ args: ['--js-flags=--max-old-space-size=' + maxHeapMb, ...chromeArgs] }));   // chromeArgs: e.g. --enable-precise-memory-info for load benchmarks
  const ctx = await browser.newContext({ acceptDownloads: true, viewport, deviceScaleFactor });   // deviceScaleFactor: 2 for a screenshot a person will look at
  const page = await ctx.newPage(); const errs = [], consoleErrs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text().slice(0, 300)); });
  await page.exposeFunction('__driveCall', async (tool, inputJson) => {
    const lat = tool === 'download_file_content' ? latency.download : latency.search; if (lat) await new Promise((r) => setTimeout(r, lat));   // emulated Drive round trip (load benchmarks), 0 by default
    try { return { ok: true, payload: serve(tool, JSON.parse(inputJson || '{}')) }; }
    catch (e) { calls.errors.push({ tool, message: String(e && e.message) }); return { ok: false, code: e.code || 'tool_error', message: String(e && e.message), retryable: !!e.retryable }; }
  });
  const saved = []; const waiters = [];
  await page.exposeFunction('__saveFile', async (filename, b64) => { const rec = { filename, bytes: Buffer.from(b64, 'base64'), at: Date.now() }; saved.push(rec); const w = waiters.shift(); if (w) w(rec); });
  await ctx.addInitScript(() => {
    window.claude = {
      use: async (name) => {
        try { if (window.__perfHook) window.__perfHook(); } catch (e) { /* load benchmarks only */ }
        if (name === 'mcp') return {
          callTool: async (server, tool, input) => {
            if (server !== 'Google Drive') throw Object.assign(new Error('server_not_connected'), { code: 'server_not_connected' });
            const r = await window.__driveCall(tool, JSON.stringify(input || {}));
            if (!r.ok) throw Object.assign(new Error(r.message), { code: r.code, retryable: r.retryable });
            return { payload: r.payload };
          },
        };
        if (name === 'downloads') return {
          save: async ({ filename, data }) => { const u8 = new Uint8Array(await data.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); await window.__saveFile(filename, btoa(s)); },
        };
        return null;
      },
    };
  });
  const initEff = initScript || (process.env.STAGE_INIT_SCRIPT ? readFileSync(process.env.STAGE_INIT_SCRIPT, 'utf8') : null);   // STAGE_INIT_SCRIPT: a file whose text runs before the page's own scripts (e.g. the automatic-roster switch set to off)
  if (initEff) await ctx.addInitScript({ content: initEff });   // runs before the page's own scripts on every load of this context (load benchmarks: phase timers, long-task and heap sampling)
  const t0 = Date.now();
  await page.goto(fileUrl(pagePath));
  if (noWait) return { browser, ctx, page, calls, errs, saved, serve, getPlan: () => ({ plan, byId }), switchGen, close: () => browser.close() };   // the caller drives and times the loads itself
  // the page starts its own Drive read; wait until it has finished (not busy) with a complete generation on screen
  if (settle) await page.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && typeof DB !== 'undefined' && DB.gen && DB.gen.id > 0 && !DB.gen.partial && DB.trades.length > 0, null, { timeout: waitMs, polling: 2000 });
  else await page.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && typeof DB !== 'undefined' && DB.gen && DB.gen.complete === true && !DB.gen.partial && DB.trades.length > 0, null, { timeout: waitMs, polling: 2000 });
  const loadMs = Date.now() - t0;
  const meta = await page.evaluate(() => {
    const kinds = {}; for (const f of DB.files) kinds[f.kind + (f.arch ? '+archive' : '')] = (kinds[f.kind + (f.arch ? '+archive' : '')] || 0) + 1;
    const man = SOURCE && SOURCE.manifest || {};
    return {
      build: DASH_BUILD, title: document.title, source: SOURCE && SOURCE.kind, sourceLabel: srcLabel(), folder: SOURCE && SOURCE.folder,
      manifestGeneratedUtc: man.generatedUtc || '', manifestGeneratedAt: man.generatedAt || '', manifestTrades: man.trades, manifestFiles: Array.isArray(man.files) ? man.files.length : null, manifestMachine: man.machine || '',
      manifestDriveTime: SOURCE && SOURCE.manifestTime ? new Date(SOURCE.manifestTime).toISOString() : '',
      genId: DB.gen.id, genManifest: DB.gen.manifest, genDigest: DB.gen.digest, genOpenDigest: DB.gen.openDigest, archiveMode: DB.gen.archive, complete: DB.gen.complete, partial: !!DB.gen.partial,
      market: DB.gen.market, declared: DB.gen.declared, trades: DB.trades.length, accounts: DB.accounts.size, snapsAccounts: DB.snaps.size, archiveOnly: DB.gen.archiveOnly, archiveOnlyNet: DB.gen.archiveOnlyNet,
      archiveFiles: DB.gen.archiveFiles, conflicts: DB.gen.conflicts, orphans: SOURCE && SOURCE.orphans || [], unstable: !!(SOURCE && SOURCE.unstable), unstableWhy: SOURCE && SOURCE.unstableWhy || '',
      otherManifests: SOURCE && SOURCE.otherManifests || [], files: DB.files.length, kinds, failedFiles: DB.files.filter((f) => f.kind === 'failed').map((f) => f.name), skippedFiles: DB.files.filter((f) => f.kind === 'skipped').map((f) => f.name),
      problems: (DB.gen.problems || []).map((p) => p.level + ': ' + p.text), loadWarning: DB.loadWarning || '', staleWarning: DB.staleWarning || '', genNote: DB.genNote || '',
      provenance: provenance(), refresh: refreshText(), summary: (document.querySelector('#summary') || {}).textContent || '', openRows: DB.open.length, healthRows: DB.health.length,
      statusAccounts: DB.status.size, syncTerminals: DB.sync && DB.sync.terminals ? DB.sync.terminals.size : null,
      currentTradeFiles: DB.files.filter((f) => f.kind === 'trades' && !f.arch).length, fileRecords: DB.files.length, filesWithoutDriveId: DB.files.filter((f) => !f.id).length,
      listing: SOURCE && SOURCE.listing ? { returned: SOURCE.listing.returned, pages: SOURCE.listing.pages, distinct: SOURCE.listing.distinct, repeated: SOURCE.listing.repeats.map((x) => x.name + ' x' + x.times) } : null,
      nameClashes: ((SOURCE && SOURCE.nameClashes) || []).map((c) => ({ name: c.name, identical: c.identical, ids: c.ids.length })),
      filesTab: (() => { const tb = DB.files.filter((f) => f.kind === 'trades' && !f.arch).slice().sort((a, b) => a.name.localeCompare(b.name)); return tb.length ? { first: [tb[0].name, tb[0].id, tb[0].rows], last: [tb[tb.length - 1].name, tb[tb.length - 1].id, tb[tb.length - 1].rows] } : null; })(),
    };
  });
  meta.loadMs = loadMs; meta.pageErrors = errs.slice(); meta.consoleErrors = consoleErrs.slice(0, 10);
  const nextSave = () => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('the page saved no file within 10 minutes')), 600000); waiters.push((rec) => { clearTimeout(t); res(rec); }); });
  const excel = async (path, selector = '.controls .btn:has-text("Export Excel")') => { const w = nextSave(); await page.click(selector); const rec = await w; writeFileSync(path, rec.bytes); return rec.filename; };
  log('staged page ready in ' + (loadMs / 1000).toFixed(1) + ' s: ' + meta.provenance.generation + ' · complete ' + meta.complete + ' · ' + meta.trades + ' trades · ' + meta.files + ' files');
  return { browser, ctx, page, meta, calls, errs, saved, excel, switchGen, close: () => browser.close() };
}
