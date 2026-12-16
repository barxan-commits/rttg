// Viewport screenshots of each section of the saved-profile screen. usage: PLAYWRIGHT_PATH=... node shots_sections.mjs <page.html> <gen dir> <out dir>
import { mkdirSync } from 'fs';
import { openStaged } from '/home/user/rttg/mt4-dashboard/tools/verify/stage_drive.mjs';
const [pagePath, gen, outDir] = process.argv.slice(2); mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outDir + '/work', paging: { recorded: true }, log: () => {}, viewport: { width: 1500, height: 900 } });
const p = S.page;
await p.click('#tabs button:text-is("Roster")'); await p.waitForTimeout(600);
await p.evaluate(() => { ROS.mode = 'auto'; ROS.limit = 48; renderTab(); }); await p.waitForTimeout(500);
await p.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); }); await p.waitForTimeout(300);
const names = ['Needs review', 'New strategies', 'Changed sets', 'Detachments', 'Research-roster entries', 'Installations'];
let i = 0;
for (const n of names) {
  const ok = await p.evaluate((n) => { const s = [...document.querySelectorAll('summary')].find((x) => x.textContent.startsWith(n)); if (!s) return false; s.scrollIntoView({ block: 'start' }); window.scrollBy(0, -40); return true; }, n);
  await p.waitForTimeout(300); if (ok) await p.screenshot({ path: outDir + '/s' + (++i) + '_' + n.replace(/\W+/g, '_') + '.png' }); console.log(n, ok);
}
await S.close();
