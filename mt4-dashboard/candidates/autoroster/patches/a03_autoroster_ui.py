#!/usr/bin/env python3
"""a03 - screens and exports: the Roster "Saved profile" view, a state badge on cards, the Files-tab switch and status, and extra columns / Info rows in the roster workbook.
Every addition is empty or absent while the switch is off, so the screens and files are those of v161-f."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from pe import Patch
P = Patch(sys.argv[1])
P.rep("  const byAM = curByAM(T), byM = ROS.mode === 'history' ? groupBy(T, (t) => t.magic) : new Map(); const observed = ROS.mode === 'faders' ? observedFaderEntries(byAM) : new Map();",
      "  if (ROS.mode === 'auto' && !AUTOROSTER_ON) ROS.mode = 'families';\n  const byAM = curByAM(T), byM = ROS.mode === 'history' ? groupBy(T, (t) => t.magic) : new Map(); const observed = ROS.mode === 'faders' ? observedFaderEntries(byAM) : new Map();", name='roster: auto mode needs the switch')
P.rep("['history', 'History'], ['missing', 'Not in roster']];", "['history', 'History'], ['missing', 'Not in roster']].concat(AUTOROSTER_ON ? [['auto', 'Saved profile']] : []);", name='roster: mode button')
P.rep("v === 'missing' ? missing.length : (ROS.q || ROS.term)", "v === 'missing' ? missing.length : v === 'auto' ? arNewCount() : (ROS.q || ROS.term)", name='roster: mode count')
P.rep("  if (ROS.mode !== 'missing') rosterFreshness(host);\n", "  if (ROS.mode === 'auto') { arRenderAuto(host, byAM); return; }\n  if (ROS.mode !== 'missing') rosterFreshness(host);\n", name='roster: saved profile view')
P.rep("    if (e.nw) tr2.appendChild(el('span', { class: 'badge', title: 'The roster file carries this fixed note for the entry. It is not recalculated and says nothing about age or quality.' }, 'roster note: ' + String(e.nw).slice(0, 24))); }\n",
      "    if (e.nw) tr2.appendChild(el('span', { class: 'badge', title: 'The roster file carries this fixed note for the entry. It is not recalculated and says nothing about age or quality.' }, 'roster note: ' + String(e.nw).slice(0, 24))); }\n  if (e._auto) { const ab = arEntryBadge(e); if (ab) tr2.appendChild(ab); }\n", name='card: saved profile badge')
P.rep("  renderCoverage(host);\n  renderPerfBox(host);\n", "  arFilesPanel(host);\n  renderCoverage(host);\n  renderPerfBox(host);\n", name='files tab: switch and status')
P.rep("e._observed ? 'observed (not in the roster; settings unknown)' : 'configured', ...", "e._observed ? 'observed (not in the roster; settings unknown)' : e._auto ? 'configured · saved profile' + (e._auto.added ? ' (added by the automatic roster)' : '') : 'configured', ...", name='workbook: roster entry source')
P.rep("'Pending historical references (fader)', 'New route (first trade within 14 days of the newest data)', 'Result not verified because']);", "'Pending historical references (fader)', 'New route (first trade within 14 days of the newest data)', 'Result not verified because'].concat(arHeads()));", name='workbook: extra headings')
P.rep("(rosLabels(e, r.first, undefined, !r.n))]; });", "(rosLabels(e, r.first, undefined, !r.n)), ...arCells(e)]; });", name='workbook: extra cells')
P.rep("Several candidates and no unique close = unresolved, never guessed.'],\n  ];\n}", "Several candidates and no unique close = unresolved, never guessed.'],\n  ].concat(arInfoRows());\n}", name='workbook: Info rows')
P.save()
