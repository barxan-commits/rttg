// Screenshots of the saved-profile screens for a visual review. usage: PLAYWRIGHT_PATH=... node shots_overlay.mjs <page.html> <gen dir> <out dir>
import { mkdirSync } from 'fs';
import { openStaged } from '/home/user/rttg/mt4-dashboard/tools/verify/stage_drive.mjs';
const [pagePath, gen, outDir] = process.argv.slice(2); mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outDir + '/work', paging: { recorded: true }, log: () => {}, viewport: { width: 1500, height: 1000 } });
const p = S.page;
const shot = async (name, full) => { await p.waitForTimeout(500); await p.screenshot({ path: outDir + '/' + name + '.png', fullPage: !!full }); console.log('shot', name); };
await p.click('#tabs button:text-is("Roster")'); await p.waitForTimeout(600);
await p.evaluate(() => { ROS.mode = 'auto'; ROS.limit = 48; renderTab(); }); await shot('01_auto_top');
await p.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); }); await p.waitForTimeout(300);
await p.evaluate(() => window.scrollTo(0, 0)); await shot('02_auto_open', true);
// a new fader card: Roster -> faders, filtered by account of a new T36 fader
await p.evaluate(() => { ROS.mode = 'faders'; ROS.limit = 48; renderTab(); }); await shot('03_faders_top');
await p.click('#tabs button:text-is("Files")').catch(() => {}); await p.waitForTimeout(600); await shot('04_files', true);
await S.close();
