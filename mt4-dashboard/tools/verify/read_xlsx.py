"""Read an .xlsx written by the dashboard back (no third-party library): returns {sheet name: [[cell, ...], ...]}"""
import re, sys, zipfile
import xml.etree.ElementTree as ET
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', 'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}

def col_idx(ref):
    letters = re.match(r'[A-Z]+', ref).group(0); n = 0
    for ch in letters: n = n * 26 + (ord(ch) - 64)
    return n - 1

def read(path):
    z = zipfile.ZipFile(path)
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
    target = {r.get('Id'): r.get('Target') for r in rels}
    out = {}
    for sh in wb.find('m:sheets', NS):
        rid = sh.get('{%s}id' % NS['r']); name = sh.get('name')
        root = ET.fromstring(z.read('xl/' + target[rid]))
        rows = []
        for row in root.find('m:sheetData', NS):
            vals = {}
            for c in row:
                ci = col_idx(c.get('r'))
                if c.get('t') == 'inlineStr':
                    vals[ci] = ''.join(t.text or '' for t in c.iter('{%s}t' % NS['m']))
                else:
                    v = c.find('m:v', NS)
                    vals[ci] = float(v.text) if v is not None else None
            n = (max(vals) + 1) if vals else 0
            rows.append([vals.get(i) for i in range(n)])
        out[name] = rows
    return out

if __name__ == '__main__':
    d = read(sys.argv[1])
    for k, v in d.items(): print(k, len(v), 'rows;', 'header cols', len(v[0]) if v else 0)
