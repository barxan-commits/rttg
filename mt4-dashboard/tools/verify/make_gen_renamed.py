"""Post-switch state of the generation-specific naming scheme: the generation <src> in which the trades files that changed against <prev> are stored under generation-specific names,
with a manifest that lists THOSE names (the original names are gone). The page must read this generation completely.
usage: python3 -I make_gen_renamed.py <prev_gen_dir> <src_gen_dir> <dst_dir> <suffix|prefix> <tag>"""
import json, os, sys
prev, src, dst, naming, tag = sys.argv[1:6]
os.makedirs(dst + '/files', exist_ok=True)
Lp = json.load(open(prev + '/connector_listing.json')); Ls = json.load(open(src + '/connector_listing.json'))
pb = {r['title']: r for r in Lp['records']}
changed = [r['title'] for r in Ls['records'] if r['title'].startswith('trades_') and r['title'] in pb and (r['modifiedTime'], r['fileSize']) != (pb[r['title']]['modifiedTime'], pb[r['title']]['fileSize'])]
newname = {t: (t[:-len('.csv.gz')] + '.' + tag + '.csv.gz') if naming == 'suffix' else (tag + '_' + t) for t in changed}
man = json.loads(open(src + '/files/mt4dash_manifest.json', encoding='utf-8-sig').read())
man['files'] = [newname.get(f, f) for f in man['files']]
body = json.dumps(man, indent=4).encode('utf-8'); open(dst + '/files/mt4dash_manifest.json', 'wb').write(body)
recs = []
for r in Ls['records']:
    r = dict(r)
    if r['title'] == 'mt4dash_manifest.json': r['fileSize'] = str(len(body)); r['sha256_local'] = ''
    elif r['title'] in newname: r['title'] = newname[r['title']]
    recs.append(r)
for r in recs:
    t = r['title']
    if t == 'mt4dash_manifest.json': continue
    orig = next((o for o, n in newname.items() if n == t), t)
    p = dst + '/files/' + t
    if os.path.lexists(p): os.remove(p)
    os.symlink(os.path.abspath(src + '/files/' + orig), p)
json.dump({'folder': Ls['folder'], 'records': recs, 'order': Ls['order'], 'note': 'post-switch: %d trades files under %s generation names' % (len(changed), naming)}, open(dst + '/connector_listing.json', 'w'), indent=1)
print(len(changed), 'files renamed', list(newname.values())[:2])
