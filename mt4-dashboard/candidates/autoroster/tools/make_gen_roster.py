"""Derive a replay generation R from a real frozen generation: the same trade files (symlinks), plus the roster sidecar files the builder wrote, plus a new manifest that carries the
"roster" block. Nothing of the source generation is modified. Replay only: the roster files are added to the listing under synthetic Drive ids.
usage: python3 -I make_gen_roster.py <src_gen_dir> <dst_gen_dir> <sidecar_dir> <roster_block.json> <manifest_modifiedTime> [--no-block] [--generated <utc>]
--no-block writes the roster files into the listing but leaves the manifest without a roster block (what an old builder next to new files looks like).
--generated <utc> gives the manifest a new generatedUtc / generatedAt (a real build stamps every run, also a run that found no new trades)."""
import hashlib, json, os, shutil, sys
src, dst, side, blockf, mtime = sys.argv[1:6]
noblock = '--no-block' in sys.argv
os.makedirs(dst + '/files', exist_ok=True)
L = json.load(open(src + '/connector_listing.json'))
man_rec = next(r for r in L['records'] if r['title'] == 'mt4dash_manifest.json')
man = json.loads(open(src + '/files/mt4dash_manifest.json', encoding='utf-8-sig').read())
block = json.load(open(blockf, encoding='utf-8-sig'))
if not noblock: man['roster'] = block
if '--generated' in sys.argv:
    from datetime import datetime, timedelta
    g = sys.argv[sys.argv.index('--generated') + 1]
    man['generatedUtc'] = g; man['generatedAt'] = (datetime.strptime(g, '%Y-%m-%dT%H:%M:%SZ') + timedelta(hours=1)).strftime('%Y-%m-%d %H:%M:%S')
body = json.dumps(man, indent=4).encode('utf-8')
open(dst + '/files/mt4dash_manifest.json', 'wb').write(body)
for r in L['records']:
    t = r['title']
    if t == 'mt4dash_manifest.json': continue
    p = dst + '/files/' + t
    if os.path.lexists(p): os.remove(p)
    os.symlink(os.path.abspath(src + '/files/' + t), p)
recs = []; order = list(L['order']); pages = [list(p) for p in L['pages']]
for r in L['records']:
    if r['title'] == 'mt4dash_manifest.json': r = dict(r, modifiedTime=mtime, fileSize=str(len(body)), sha256_local='')
    recs.append(r)
tmpl = next(r for r in L['records'] if r['title'] == 'status_all.txt')
added = []
for name in sorted(os.listdir(side)):
    data = open(side + '/' + name, 'rb').read()
    shutil.copyfile(side + '/' + name, dst + '/files/' + name)
    rid = 'RST' + hashlib.sha256(name.encode()).hexdigest()[:30]            # synthetic Drive id (33 characters from the Drive alphabet)
    rec = dict(tmpl, id=rid, title=name, mimeType='application/json', fileSize=str(len(data)), modifiedTime=mtime.replace('Z', '').rsplit('.', 1)[0] + '.000Z', resourceUri='googledrive://file/' + rid)
    rec.pop('sha256_local', None); recs.append(rec); order.append(rid); pages[-1].append(rid); added.append(name)
json.dump({'folder': L['folder'], 'records': recs, 'order': order, 'pages': pages, 'note': 'replay generation: %s + %d roster sidecar files%s (synthetic ids; replay is not the claude.ai transport)' % (os.path.basename(src.rstrip('/')), len(added), ' (manifest WITHOUT roster block)' if noblock else '')}, open(dst + '/connector_listing.json', 'w'), indent=1)
for f in ('keys.json', 'integrity.json'):
    if os.path.exists(src + '/' + f): shutil.copyfile(src + '/' + f, dst + '/' + f)
print('roster files added', len(added), '· records', len(recs), '· manifest bytes', len(body), '· roster block', 'omitted' if noblock else 'present')
