"""Pictures of the real sheets for /tools/pl-dashboard/. Usage: python3 shots.py property-dashboard.xlsx outdir   (needs LibreOffice, poppler, Pillow)"""
import sys, subprocess, tempfile, os
import openpyxl
from openpyxl.worksheet.properties import PageSetupProperties
from PIL import Image, ImageChops
src, out = sys.argv[1:3]
SHOTS = {'overview': ('🏠 Overview', 'A1:I27', 1600), 'overview-phone': ('🏠 Overview', 'A3:D18', 900), 'rent': ('💵 Rent Tracker', 'A1:X25', 1500), 'bills': ('🧾 Bills', 'A1:S21', 1500), 'budget': ('🎯 Budget', 'A1:H23', 1500), 'bronx': ('🏙️ Bronx Comparison', 'A1:G23', 1500),
 # phones: fewer columns, so the text can be read
 'rent-phone': ('💵 Rent Tracker', 'A5:X25', 900), 'bills-phone': ('🧾 Bills', 'A5:R21', 900), 'budget-phone': ('🎯 Budget', 'A5:H23', 900), 'bronx-phone': ('🏙️ Bronx Comparison', 'A11:G21', 900)}
HIDE = {'rent': 'EFGHMNOPQRS', 'bills': 'CFGHIJKL', 'rent-phone': 'CDEFGHIJMNOPQRSTU', 'bills-phone': 'CDEFGHIJKLMNO', 'budget-phone': 'BCFG', 'bronx-phone': 'BEF'}
def shot(name):
    sheet, area, width = SHOTS[name]; d = tempfile.mkdtemp(); wb = openpyxl.load_workbook(src)
    for ws in wb:
        ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True); ws.page_setup.fitToHeight = ws.page_setup.fitToWidth = 1; ws.print_area = 'A1:A2'   # one page for each sheet
    ws = wb[sheet]; n = str(wb.sheetnames.index(sheet) + 1); ws.print_area = area
    for c in HIDE.get(name, ''): ws.column_dimensions[c].hidden = True   # part of the sheet, so the picture stays readable
    p = os.path.join(d, 'a.xlsx'); wb.save(p)
    subprocess.run(['soffice', f'-env:UserInstallation=file://{d}/p', '--headless', '--convert-to', 'pdf', '--outdir', d, p], check=True, capture_output=True)
    subprocess.run(['pdftoppm', '-r', '260', '-f', n, '-l', n, '-png', os.path.join(d, 'a.pdf'), os.path.join(d, 'a')], check=True)
    im = Image.open(next(os.path.join(d, f) for f in sorted(os.listdir(d)) if f.endswith('.png'))).convert('RGB')
    im = im.crop(ImageChops.difference(im, Image.new('RGB', im.size, 'white')).getbbox())
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS); im.save(os.path.join(out, f'pl-{name}.webp'), quality=82, method=6); print(name, im.size)
    if name == 'overview':   # the picture shown when the page is shared
        og = Image.new('RGB', (1200, 630), '#EBF3FD'); im.thumbnail((1120, 550)); og.paste(im, ((1200 - im.width) // 2, (630 - im.height) // 2)); og.save(os.path.join(out, 'pl-share.jpg'), quality=86)
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(3) as ex: list(ex.map(shot, SHOTS))
