"""Adds the permanent "Paper experiments" tab to the dashboard page.

usage: python3 -I apply.py <in index.html> <out index.html> "<build label>" [--reference REFERENCE.json --reference-sha256 HEX]
                           [--test-skip-reference-check]

--reference           the reviewed reference list of the paper experiments (made with make_reference.py, read by the owner) that this release carries. --reference-sha256 must be
                      given with it: the SHA-256 of the file the owner reviewed; the build stops if the file is another one. Without --reference the page carries no list, and then the
                      tab shows no register at all ("Expected baseline unavailable") - the safe state.
--test-skip-reference-check
                      for the test builds only: leaves the reference check out so that the other layers of the tab can be tested on their own. The build label says so; never publish such a build.
"""
import sys, re, hashlib, json, argparse, os

ap = argparse.ArgumentParser(add_help=False)
ap.add_argument('src'); ap.add_argument('dst'); ap.add_argument('build')
ap.add_argument('--reference'); ap.add_argument('--reference-sha256')
ap.add_argument('--test-skip-reference-check', action='store_true')
a = ap.parse_args()
src, dst, build = a.src, a.dst, a.build
HERE = os.path.dirname(os.path.abspath(__file__))
h = open(src, encoding='utf-8').read()
js = open(HERE + '/paper_tab.js', encoding='utf-8').read().rstrip('\n') + '\n'
css = open(HERE + '/paper_tab.css', encoding='utf-8').read().rstrip('\n') + '\n'


def once(old, new):
    global h
    assert h.count(old) == 1, (old[:80], h.count(old))
    h = h.replace(old, new)


def reference_problems(ref):
    """the reference must agree with itself before a page may carry it"""
    bad = []
    ids = ref['identities']
    if ref.get('schema') != 1 or not ids or not ref.get('currency'):
        bad.append('schema, identities or currency missing')
    derived = {i: [] for i in ids}
    for i, v in ids.items():
        for k in ('comparison', 'role', 'group', 'title', 'account', 'source', 'chart', 'file', 'rule', 'rule_sha256'):
            if not isinstance(v.get(k), str):
                bad.append('%s: %s is not text' % (i, k))
        if hashlib.sha256(v.get('rule', '').encode('utf-8')).hexdigest() != v.get('rule_sha256'):
            bad.append('%s: the rule text does not match its SHA-256' % i)
        if v.get('comparison') and v['comparison'] not in ids:
            bad.append('%s compares with %s, which is not in the reference' % (i, v['comparison']))
        elif v.get('comparison'):
            derived[v['comparison']].append(i)
    for i, v in ids.items():
        if sorted(v.get('partners', [])) != sorted(derived[i]):
            bad.append('%s: the partner list does not match the comparisons of the reference' % i)
    if len(set(ref['coverage'])) != len(ref['coverage']) or any(c not in ids for c in ref['coverage']):
        bad.append('the feed-check IDs repeat or name an ID that is not in the reference')
    if ref['readers'] and sum(c[1] for c in ref['readers']) != len(ids):
        bad.append('the reader groups cover %d IDs, the reference has %d' % (sum(c[1] for c in ref['readers']), len(ids)))
    if any(s[2] and s[2] not in ids for s in ref['scenarios']):
        bad.append('a portfolio case names an ID that is not in the reference')
    return bad


if a.reference:
    if not a.reference_sha256:
        sys.exit('--reference needs --reference-sha256 (the SHA-256 of the file the owner reviewed)')
    data = open(a.reference, 'rb').read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != a.reference_sha256.lower():
        sys.exit('the reference file is not the reviewed one: SHA-256 %s, expected %s' % (digest, a.reference_sha256))
    ref = json.loads(data.decode('utf-8'))
    problems = reference_problems(ref)
    if problems:
        sys.exit('the reference does not agree with itself:\n  ' + '\n  '.join(problems[:10]))
    # a JSON text inside a JS string: no "</script", no "<!--", nothing that could end the script early; read back with JSON.parse (an object literal would treat a "__proto__" key specially)
    literal = json.dumps(json.dumps(ref, ensure_ascii=True, separators=(',', ':'))).replace('<', '\\u003c')
    consts = ("/* The reference list of the paper experiments of this release: reviewed by the owner, built in here, never read from Google Drive or from the browser and never made from a register that is being checked. */\n"
              "const PAPER_TRUSTED = JSON.parse(%s);\nconst PAPER_TRUSTED_DIGEST = '%s';\n") % (literal, digest)
    print('reference %s · %d experiments, %d feed-check IDs, %d reader groups, %d portfolio cases · approval label %s' % (digest[:12], len(ref['identities']), len(ref['coverage']), len(ref['readers']), len(ref['scenarios']), ref.get('approval')))
else:
    consts = "const PAPER_TRUSTED = null;   // no reference list in this build: the tab shows no register\nconst PAPER_TRUSTED_DIGEST = '';\n"
    print('NO reference list in this build: the tab will refuse every register')

MARK = "    requirePaperReference(raw);   // REFERENCE-CHECK\n"
assert js.count(MARK) == 1
if a.test_skip_reference_check:
    js = js.replace(MARK, "    // the reference check is left out of this test build\n")
    build = build + ' · TEST BUILD, reference check off'

once("const DASH_BUILD = 'v162-f (2026-12-27)';", "const DASH_BUILD = '%s';" % build.replace("'", ''))
once("['roster', 'Roster'], ['comment', 'By comment']", "['roster', 'Roster'], ['paper', 'Paper experiments'], ['comment', 'By comment']")
once("\nfunction renderTabsNav() {\n", "\n" + consts + js + "function renderTabsNav() {\n")
once("  const T = CUR; const id = state.tab;\n", "  const T = CUR; const id = state.tab;\n  if (id === 'paper') { PAPER.render(host); return; }\n")
once("  out.listing = { returned, pages, distinct: byId.size,", "  { const pf = [...byId.values()].filter((f) => PAPER.NAME.test(f.title || '')).sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || ''))); out.paper = pf[0] || null; out.paperCopies = pf.length; }   // the paper register is not part of the data generation: it is handed to its own tab\n  out.listing = { returned, pages, distinct: byId.size,")
once("    const all = await perfTime('listing', () => driveListFolder(folder));\n", "    const all = await perfTime('listing', () => driveListFolder(folder));\n    try { PAPER.onListing(all.paper, all.paperCopies); } catch (e) { /* the paper tab never blocks a data read */ }\n")
once("  const files = Array.from(fileList).filter((f) => isCandidate(f.name) || /\\.csv$/i.test(f.name));\n", "  { const all0 = Array.from(fileList), pf = all0.filter((f) => PAPER.NAME.test(f.name)).sort((a, b) => b.lastModified - a.lastModified); if (pf.length) PAPER.fromFile(pf[0]); if (pf.length && pf.length === all0.length) { showProgress('The paper experiments file was read. It is shown on the Paper experiments tab of the loaded dashboard data.'); return; } }\n  const files = Array.from(fileList).filter((f) => isCandidate(f.name) || /\\.csv$/i.test(f.name));\n")
once("for (const x of list) { if (!(isCandidate(x.name) || /\\.csv$/i.test(x.name))) continue;", "for (const x of list) { if (PAPER.NAME.test(x.name)) { PAPER.fromHandle(x.h); continue; } if (!(isCandidate(x.name) || /\\.csv$/i.test(x.name))) continue;")
once('<input id="fileInput" type="file" multiple accept=".csv,.txt" hidden>', '<input id="fileInput" type="file" multiple accept=".csv,.txt,.json,.html" hidden>')
once("</style>\n</head>", css + "</style>\n</head>")
open(dst, 'w', encoding='utf-8', newline='').write(h)
print('written', dst, len(h.encode('utf-8')), hashlib.sha256(h.encode('utf-8')).hexdigest())
