// Screenshots of roster cards for new / changed / flagged strategies. usage: PLAYWRIGHT_PATH=... node shots_cards.mjs <page.html> <gen dir> <out dir>
import { mkdirSync } from 'fs';
import { openStaged } from '/home/user/rttg/mt4-dashboard/tools/verify/stage_drive.mjs';
const [pagePath, gen, outDir] = process.argv.slice(2); mkdirSync(outDir, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: outDir + '/work', paging: { recorded: true }, log: () => {}, viewport: { width: 1500, height: 1100 } });
const p = S.page;
await p.click('#tabs button:text-is("Roster")'); await p.waitForTimeout(500);
const cases = [['new_fader_T36', 'faders', '4103940'], ['changed_sources_T30', 'faders', '261122606'], ['new_master_T36', 'masters', '3103940'], ['new_receiver_FTMO', 'copiers', '261213819'], ['held_T7_controller', 'masters', '50871'], ['t10_open_only', 'faders', '261203783']];
for (const [name, mode, q] of cases) {
  await p.evaluate(([m, q]) => { ROS.mode = m; ROS.q = q; ROS.limit = 48; renderTab(); }, [mode, q]); await p.waitForTimeout(700);
  const n = await p.evaluate(() => document.querySelectorAll('#tabBody .ros-card, #tabBody .card, #tabBody [class*="ros"]').length);
  const ok = await p.evaluate(() => { const c = document.querySelector('#tabBody .ros-card'); if (!c) return false; c.scrollIntoView({ block: 'start' }); window.scrollBy(0, -120); return true; });
  await p.waitForTimeout(200); await p.screenshot({ path: outDir + '/' + name + '.png' }); console.log(name, 'card', ok);
}
await S.close();
