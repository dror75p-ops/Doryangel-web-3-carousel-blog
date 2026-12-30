"""Writes calculated values into the file, so previews that do not calculate still show numbers.
Usage: python3 cache_values.py built.xlsx out.xlsx   (needs LibreOffice)"""
import sys, subprocess, tempfile, zipfile, os, re, datetime
from lxml import etree
import openpyxl
src, out = sys.argv[1:3]; d = tempfile.mkdtemp()
subprocess.run(['soffice', '--headless', '--convert-to', 'xlsx', '--outdir', d, src], check=True, capture_output=True)
vals = openpyxl.load_workbook(os.path.join(d, os.path.basename(src)), data_only=True)
names = openpyxl.load_workbook(src, read_only=True).sheetnames
ns = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'; n = 0; bad = []
zi = zipfile.ZipFile(src); zo = zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED)
for it in zi.namelist():
    data = zi.read(it); m = re.fullmatch(r'xl/worksheets/sheet(\d+)\.xml', it)
    if m:
        ws = vals[names[int(m[1])-1]]; root = etree.fromstring(data)
        for c in root.iter(ns + 'c'):
            if c.find(ns + 'f') is None: continue
            v = ws[c.get('r')].value; e = c.find(ns + 'v')
            if e is None: e = etree.SubElement(c, ns + 'v')
            c.attrib.pop('t', None)
            if v is None: v = ''
            if isinstance(v, (datetime.date, datetime.datetime)): v = (v - datetime.datetime(1899, 12, 30)).days
            if isinstance(v, str):
                if v.startswith('#'): bad.append((ws.title, c.get('r'), v))
                c.set('t', 'str')
            e.text = str(v); n += 1
        data = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
    zo.writestr(it, data)
zo.close(); print('cached', n, 'errors', bad)
