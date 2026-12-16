// Drivers for the three ways the page is fed: the Drive stand-in (tools/verify/stage_drive.mjs), a fake File System Access folder, and hand-picked files.
// The page code under test is the real page. Only the sources of its data are replaced.
import { createRequire } from 'module';
import { readFileSync, readdirSync, statSync, mkdirSync, cpSync, rmSync, writeFileSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { ROOT } from './world.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const verifyDir = path.resolve(ROOT, '..', '..', 'tools', 'verify');   // the shared harness: .../mt4-dashboard/tools/verify (this candidate lives in .../mt4-dashboard/candidates/autoroster)
const env = await import(pathToFileURL(path.join(verifyDir, 'env.mjs')).href);   // PLAYWRIGHT_PATH, BROWSER_PATH and Windows file URLs are handled there
export const { chromium } = await env.loadPlaywright(); export const launchOptions = env.launchOptions; export const fileUrl = env.fileUrl;
const stageUrl = pathToFileURL(path.join(verifyDir, 'stage_drive.mjs')).href;
export const { openStaged } = await import(stageUrl);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const waitIdle = (page, ms = 120000) => page.waitForFunction(() => typeof DRIVE_BUSY !== 'undefined' && !DRIVE_BUSY && !FOLDER.busy && !(typeof MANUAL_BUSY !== 'undefined' && MANUAL_BUSY), null, { timeout: ms, polling: 50 });
// start a Drive read in the page and wait for it to end (complete or not)
export async function refresh(S, force = true) {
  const id0 = await S.page.evaluate(() => DB.gen.id);
  await S.page.evaluate((f) => { loadFromDrive(true, false, f); }, force);
  await sleep(50); await waitIdle(S.page);
  return { id0, id1: await S.page.evaluate(() => DB.gen.id) };
}
// what the page shows about the roster and where its data came from
export const state = (page) => page.evaluate(() => ({
  on: AUTOROSTER_ON, syncFix: typeof SYNC_FIX === 'undefined' ? null : SYNC_FIX, overlay: !!(AR.view && AR.view.on), faders: ROSTER.faders.length, masters: ROSTER.masters.length, copiers: ROSTER.copiers.length,
  base: AR.base ? [AR.base.faders.length, AR.base.masters.length, AR.base.copiers.length] : null, err: AR.err, shown: AR.shown ? { ...AR.shown } : null, forGen: AR.forGen === undefined ? null : AR.forGen, genKey: typeof arGenKey === 'function' ? arGenKey() : '', gen: DB.gen ? { id: DB.gen.id, manifest: DB.gen.manifest, complete: DB.gen.complete } : null,
  source: SOURCE && SOURCE.kind, refreshOk: REFRESH.ok, refreshReason: REFRESH.reason, info: arInfoRows().map((r) => r.join(' = ')), adds: AR.view && AR.view.on ? AR.view.adds.length : 0, changes: AR.view && AR.view.on ? AR.view.changes.length : 0,
  faderIds: ROSTER.faders.map((f) => f.a + '|' + f.m + '|' + (f.src || '') + '|' + (f.sz ? f.sz[0] : '')), fby: ROSTER.masters.map((m) => m.m + ':' + (m.fby || '')),
}));

/* ---------- a fake File System Access folder (Chrome/Edge "Open data folder"), backed by a real directory on this machine ---------- */
export const FAKE_FS_INIT = `(() => {
  const toBuf = (b64) => { const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8.buffer; };
  const mkFile = (p, name) => ({ kind: 'file', name, async getFile() { const st = await window.__fsStat(p); if (!st) throw new DOMException('gone', 'NotFoundError'); return { name, size: st.size, lastModified: st.mtime, async arrayBuffer() { return toBuf(await window.__fsRead(p)); }, async text() { return new TextDecoder().decode(await this.arrayBuffer()); } }; } });
  const mkDir = (p, name) => ({ kind: 'directory', name, async *entries() { const l = await window.__fsList(p); for (const e of l) yield [e.name, e.kind === 'directory' ? mkDir(p + '/' + e.name, e.name) : mkFile(p + '/' + e.name, e.name)]; }, async queryPermission() { return 'granted'; }, async requestPermission() { return 'granted'; } });
  window.showDirectoryPicker = async () => mkDir('', 'SYNTH_DASHBOARD');
})();`;
export async function openFolder({ page: pagePath, dir, viewport = { width: 1600, height: 1000 }, wait = true }) {
  const browser = await chromium.launch(launchOptions({ args: ['--js-flags=--max-old-space-size=4000'] }));
  const ctx = await browser.newContext({ viewport, acceptDownloads: true }), page = await ctx.newPage(), errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const abs = (p) => path.join(dir, p.replace(/^\/+/, ''));
  await page.exposeFunction('__fsList', (p) => { try { return readdirSync(abs(p), { withFileTypes: true }).map((d) => ({ name: d.name, kind: d.isDirectory() ? 'directory' : 'file' })); } catch (e) { return []; } });
  await page.exposeFunction('__fsStat', (p) => { try { const s = statSync(abs(p)); return { size: s.size, mtime: Math.round(s.mtimeMs) }; } catch (e) { return null; } });
  await page.exposeFunction('__fsRead', (p) => readFileSync(abs(p)).toString('base64'));
  await ctx.addInitScript({ content: FAKE_FS_INIT });
  await page.goto(pathToFileURL(pagePath).href);
  await page.waitForFunction(() => document.querySelector('#folderBtn') && !document.querySelector('#folderBtn').hidden, null, { timeout: 30000 });
  await page.click('#folderBtn');
  if (wait) await page.waitForFunction(() => typeof FOLDER !== 'undefined' && FOLDER.handle && !FOLDER.busy && DB.gen && DB.gen.id > 0 && DB.trades.length > 0, null, { timeout: 120000, polling: 100 });
  return { browser, ctx, page, errs, close: () => browser.close() };
}
export async function folderRefresh(F) {
  await F.page.evaluate(() => { loadFromFolder(true); }); await sleep(50);
  await F.page.waitForFunction(() => !FOLDER.busy, null, { timeout: 120000, polling: 50 });
}
// the same page with no Drive and no folder: files are handed over like the browser's file picker does
export async function openManual({ page: pagePath, viewport = { width: 1600, height: 1000 } }) {
  const browser = await chromium.launch(launchOptions({ args: ['--js-flags=--max-old-space-size=4000'] }));
  const ctx = await browser.newContext({ viewport, acceptDownloads: true }), page = await ctx.newPage(), errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(pathToFileURL(pagePath).href); await page.waitForFunction(() => typeof DB !== 'undefined' && typeof loadFiles === 'function', null, { timeout: 30000 });
  return { browser, ctx, page, errs, close: () => browser.close() };
}
export async function chooseFiles(M, dir, names) {
  const paths = names.map((n) => path.join(dir, 'files', n));
  await M.page.setInputFiles('#fileInput', paths); await sleep(100); await waitIdle(M.page);
}
export const filesOf = (dir) => readdirSync(path.join(dir, 'files'));
export function copyDir(from, to) { rmSync(to, { recursive: true, force: true }); mkdirSync(path.dirname(to), { recursive: true }); cpSync(path.join(from, 'files'), to, { recursive: true }); }
