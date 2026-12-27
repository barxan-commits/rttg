"""Adds the permanent "Paper experiments" tab to the dashboard page. usage: python3 -I apply.py <in index.html> <out index.html> "<build label>" """
import sys, re, hashlib
src, dst, build = sys.argv[1:4]
HERE = __import__('os').path.dirname(__import__('os').path.abspath(__file__))
h = open(src, encoding='utf-8').read()
js = open(HERE + '/paper_tab.js', encoding='utf-8').read().rstrip('\n') + '\n'
css = open(HERE + '/paper_tab.css', encoding='utf-8').read().rstrip('\n') + '\n'
def once(old, new):
    global h
    assert h.count(old) == 1, (old[:80], h.count(old))
    h = h.replace(old, new)
once("const DASH_BUILD = 'v162-f (2026-12-27)';", "const DASH_BUILD = '%s';" % build.replace("'", ''))
once("['roster', 'Roster'], ['comment', 'By comment']", "['roster', 'Roster'], ['paper', 'Paper experiments'], ['comment', 'By comment']")
once("\nfunction renderTabsNav() {\n", "\n" + js + "function renderTabsNav() {\n")
once("  const T = CUR; const id = state.tab;\n", "  const T = CUR; const id = state.tab;\n  if (id === 'paper') { PAPER.render(host); return; }\n")
once("  out.listing = { returned, pages, distinct: byId.size,", "  { const pf = [...byId.values()].filter((f) => PAPER.NAME.test(f.title || '')).sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || ''))); out.paper = pf[0] || null; out.paperCopies = pf.length; }   // the paper register is not part of the data generation: it is handed to its own tab\n  out.listing = { returned, pages, distinct: byId.size,")
once("    const all = await perfTime('listing', () => driveListFolder(folder));\n", "    const all = await perfTime('listing', () => driveListFolder(folder));\n    try { PAPER.onListing(all.paper, all.paperCopies); } catch (e) { /* the paper tab never blocks a data read */ }\n")
once("  const files = Array.from(fileList).filter((f) => isCandidate(f.name) || /\\.csv$/i.test(f.name));\n", "  { const all0 = Array.from(fileList), pf = all0.filter((f) => PAPER.NAME.test(f.name)).sort((a, b) => b.lastModified - a.lastModified); if (pf.length) PAPER.fromFile(pf[0]); if (pf.length && pf.length === all0.length) { showProgress('The paper experiments file was read. It is shown on the Paper experiments tab of the loaded dashboard data.'); return; } }\n  const files = Array.from(fileList).filter((f) => isCandidate(f.name) || /\\.csv$/i.test(f.name));\n")
once("for (const x of list) { if (!(isCandidate(x.name) || /\\.csv$/i.test(x.name))) continue;", "for (const x of list) { if (PAPER.NAME.test(x.name)) { PAPER.fromHandle(x.h); continue; } if (!(isCandidate(x.name) || /\\.csv$/i.test(x.name))) continue;")
once('<input id="fileInput" type="file" multiple accept=".csv,.txt" hidden>', '<input id="fileInput" type="file" multiple accept=".csv,.txt,.json,.html" hidden>')
once("</style>\n</head>", css + "</style>\n</head>")
open(dst, 'w', encoding='utf-8', newline='').write(h)
print('written', dst, len(h.encode('utf-8')), hashlib.sha256(h.encode('utf-8')).hexdigest())
