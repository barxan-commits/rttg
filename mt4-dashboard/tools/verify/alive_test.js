async function run() {
  const out = {};
  const fad = ROSTER.faders.filter((e) => DB.accounts.has(e.a));
  const cnt = {}; for (const e of fad) { const st = rosStatus(e); cnt[st.label] = (cnt[st.label] || 0) + 1; }
  out.rosterFadersOnLoadedAccounts = fad.length; out.heartbeatLabels = cnt;
  const how = { inputs: 0, ticket: 0 }; for (const e of fad) { const st = rosStatus(e); if (st.hbHow) how[st.hbHow]++; } out.heartbeatHow = how;
  const withOrder = fad.filter((e) => Number.isFinite(rosStatus(e).order)).length; out.fadersWithLastOrderLine = withOrder;
  // masters too
  const mas = ROSTER.masters.filter((e) => DB.accounts.has(e.a)); const mc = {}; for (const e of mas) { const st = rosStatus(e); mc[st.label] = (mc[st.label] || 0) + 1; } out.masterLabels = mc;
  // verdicts of faders that have trades
  const lv = { ok: 0, warn: 0, bad: 0, none: 0 }; const ex = [];
  for (const e of fad) { const L = rosLive(e.a, e.m); lv[L.level]++; if (L.level !== 'none' && ex.length < 8) ex.push([e.a + '/' + e.m, L.word, fmtAgo(L.calMs), +L.ageH.toFixed(1), Number.isFinite(L.gapH) ? +L.gapH.toFixed(2) : null]); }
  out.verdicts = lv; out.examples = ex;
  // the card
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = true; ROS.q = '261122206'; ROS.limit = 99999; ROS.only = ''; ROS.sort = ''; renderTab();
  const c = document.querySelector('.ros-card[data-route="48761286|261122206|48761286|261122162"]');
  const tiles = [...c.querySelectorAll('.ros-tile.ros-live')].map((t) => [t.querySelector('.label').textContent, t.querySelector('.value').textContent, t.querySelector('.ros-note').textContent, t.className, t.title.slice(0, 200)]);
  out.t30card = tiles; out.t30chips = [...c.querySelectorAll('.ros-chip')].map((x) => x.textContent);
  out.summaryLine = [...document.querySelectorAll('.ros-sum')].map((x) => x.textContent).filter((x) => /Last trade/.test(x));
  // sort + filter
  ROS.q = ''; ROS.sort = 'lastOld'; ROS.only = 'quiet'; renderTab();
  out.quietFilterCards = document.querySelectorAll('.ros-card').length; out.firstQuiet = [...document.querySelectorAll('.ros-card')].slice(0, 3).map((x) => x.getAttribute('data-route') + ' ' + (x.querySelector('.ros-live .value') || {}).textContent);
  ROS.only = 'nolast'; renderTab(); out.noLastCards = document.querySelectorAll('.ros-card').length;
  ROS.only = ''; ROS.sort = ''; 
  return out;
}
