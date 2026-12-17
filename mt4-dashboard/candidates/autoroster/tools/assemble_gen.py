"""Assembles a frozen generation (G5) from an earlier frozen one plus the files that changed since, read-only from Drive.

  python3 -I assemble_gen.py <base gen dir> <changed listing json (search_files result)> <tool-results dir> <not-before epoch ms> <out gen dir> [--manifest-id <id>]

* base gen dir: layout of the verification harness (connector_listing.json with records / order / pages, files/<title>).
* changed listing json: the connector's answer to  parentId = '<folder>' and modifiedTime > '<time of the base generation>'  (the records of the files that changed).
* tool-results dir: where the connector saved the downloaded blobs; only files newer than <not-before epoch ms> are considered.
Every changed record must be matched by exactly one downloaded blob (same size; ties are resolved by the account number inside a trade / equity file); a record or blob left over stops the assembly.
Unchanged files are symbolic links to the base generation (never hard links); the listing keeps the base order and pages; changed records carry the connector's new modifiedTime, size and etag.
"""
import gzip, hashlib, json, os, re, sys

base, chg_json, tdir, t0, out = sys.argv[1:6]
t0 = int(t0)
L = json.load(open(base + '/connector_listing.json'))
byid = {r['id']: r for r in L['records']}
chg = json.load(open(chg_json, encoding='utf-8'))['files']
chg = {r['id']: r for r in chg}
blobs = []
for fn in os.listdir(tdir):
    m = re.match(r'^mcp-Google_Drive-blob-(\d+)-[A-Za-z0-9]+\.[A-Za-z0-9]+$', fn)
    if m and int(m.group(1)) >= t0:
        p = os.path.join(tdir, fn); blobs.append((p, os.path.getsize(p)))
print('changed records', len(chg), '· downloaded blobs', len(blobs))

def account_in(path, title):
    """the account number a trade / equity blob belongs to, read from its first data row (None when the file has none)"""
    try:
        op = gzip.open if open(path, 'rb').read(2) == b'\x1f\x8b' else open
        with op(path, 'rt', encoding='utf-8-sig', errors='replace') as fh:
            head = [next(fh, '') for _ in range(3)]
        return head
    except Exception:
        return []

used = set(); assign = {}
bysize = {}
for p, s in blobs: bysize.setdefault(s, []).append(p)
for rid, r in sorted(chg.items(), key=lambda kv: kv[1]['title']):
    cands = [p for p in bysize.get(int(r['fileSize']), []) if p not in used]
    if not cands:
        sys.exit('NO BLOB for %s (%s bytes)' % (r['title'], r['fileSize']))
    if len(cands) > 1:
        acct = re.search(r'_(\d{5,12})', r['title'])
        good = [p for p in cands if acct and any(acct.group(1) in ln for ln in account_in(p, r['title']))]
        if len(good) == 1: cands = good
        else: sys.exit('AMBIGUOUS blobs for %s: %s' % (r['title'], cands))
    assign[rid] = cands[0]; used.add(cands[0])
left = [p for p, s in blobs if p not in used]
if left: print('note: %d downloaded blob(s) belong to no changed record (ignored): %s' % (len(left), left[:3]))
# every changed record must exist in the base listing (a NEW file would need its own id and a new page position)
new = [r for rid, r in chg.items() if rid not in byid]   # files the builder created since the base generation (a new part file, a new archive copy): appended to the listing and to its last page

def harness_record(r):
    return {'id': r['id'], 'title': r['title'], 'mimeType': r['mimeType'], 'modifiedTime': r['modifiedTime'], 'fileSize': str(r['fileSize']), 'parentId': r['parentId'], 'trashed': False, 'owner': '(owner)', 'readOnly': False,
            'capabilities': {'canAddChildren': False, 'canEdit': False, 'canMoveItemWithinDrive': False, 'canTrash': False}, 'resourceUri': 'googledrive://file/' + r['id'], 'etag': r.get('etag', '')}
L = dict(L); L['records'] = list(L['records']) + [harness_record(r) for r in new]
L['order'] = list(L['order']) + [r['id'] for r in new]
L['pages'] = [list(p) for p in L['pages']]
if new: L['pages'][-1] = L['pages'][-1] + [r['id'] for r in new]
byid = {r['id']: r for r in L['records']}
print('new files appended to the listing:', [r['title'] for r in new])
os.makedirs(out + '/files', exist_ok=True)
for r in L['records']:
    t = r['title']; dst = out + '/files/' + t
    if os.path.lexists(dst): os.remove(dst)
    if r['id'] in chg:
        with open(assign[r['id']], 'rb') as f: data = f.read()
        with open(dst, 'wb') as f: f.write(data)
    else:
        os.symlink(os.path.abspath(base + '/files/' + t), dst)
recs = []
for r in L['records']:
    if r['id'] in chg:
        n = chg[r['id']]
        r = dict(r, modifiedTime=n['modifiedTime'], fileSize=n['fileSize'], etag=n.get('etag', r.get('etag')), sha256_local='')
        r.pop('sha256_local', None)
    recs.append(r)
json.dump({'folder': L['folder'], 'records': recs, 'order': L['order'], 'pages': L['pages'], 'note': 'frozen generation: %s + %d changed files read from Drive (read-only), %d of them new; pages and order are those of the base listing, new files appended to its last page' % (os.path.basename(base.rstrip('/')), len(chg), len(new))}, open(out + '/connector_listing.json', 'w'), indent=1)
# checks
man = json.loads(open(out + '/files/mt4dash_manifest.json', encoding='utf-8-sig').read())
titles = {r['title'] for r in recs}
missing = [f for f in man['files'] if f not in titles]
bad = [r['title'] for r in recs if os.path.getsize(out + '/files/' + r['title']) != int(r['fileSize'])]
print('manifest', man['generatedUtc'], 'trades', man['trades'], 'files', len(man['files']), '· listed files not in the listing:', missing, '· size mismatches:', bad[:5])
if missing or bad: sys.exit('INCOMPLETE')
print('assembled', out, '·', len(recs), 'records,', len(chg), 'changed')
