"""Builds assets/tools/property-dashboard.xlsx (version 3) from version 1.
Usage: python3 build.py v1.xlsx out.xlsx   (v1 = git show 38e3eaa3:assets/tools/property-dashboard.xlsx)
Then run cache_values.py, so phone and mail previews show numbers.
Bronx figures: NYC Rent Guidelines Board, 2026 Income and Expense Study, Appendix 1 and 2 (2024 costs)."""
import sys, datetime as dt
from copy import copy
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.chart import BarChart, Reference
from openpyxl.worksheet.properties import PageSetupProperties

wb = openpyxl.load_workbook(sys.argv[1])
HOW, SET, WO, TD, TX, AN, PD, MO, INV, MI = [wb[n] for n in wb.sheetnames]
S, T, W, R, L, O = (f"'{n}'!" for n in ('⚙️ Setup', '📝 Transactions', '🔧 Work Orders', '💵 Rent Tracker', '🧾 Bills', '🏠 Overview'))
YEAR = S + '$B$5'
NAVY, BLUE, TEAL, PALE, YEL = 'FF1B2A4A', 'FF2D5BE3', 'FF1A7A6E', 'FFD6E4F0', 'FFFFFDE7'
thin = Side(style='thin', color='FFD0D7E2'); BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
fill = lambda c: PatternFill('solid', fgColor=c)
def put(ws, ref, v, size=10, bold=False, color='FF000000', bg=None, fmt=None, h=None, wrap=False, box=False, italic=False):
    c = ws[ref]; c.value = v; c.font = Font(name='Arial', size=size, bold=bold, color=color, italic=italic)
    c.fill = fill(bg) if bg else PatternFill()
    c.alignment = Alignment(horizontal=h, vertical='center', wrap_text=wrap)
    if fmt: c.number_format = fmt
    if box: c.border = BOX
    return c
def like(dst, src):
    dst.font, dst.fill, dst.border, dst.alignment, dst.number_format = map(copy, (src.font, src.fill, src.border, src.alignment, src.number_format))
def dropdown(ws, rng, f, strict=True):
    d = DataValidation(type='list', formula1=f, allow_blank=True, showErrorMessage=strict); ws.add_data_validation(d); d.add(rng)

# ---------- Setup ----------
SET.column_dimensions['A'].width = 18
SET['B4'] = 'My Rental Business'
SET['A5'] = 'Year to show'; like(SET['B5'], SET['B6']); SET['B5'] = 2026
SET['C5'] = '← All dashboards use this year'; SET['C5'].font = Font(name='Arial', size=9, italic=True, color='FF555555')
for r in (6, 7):
    for c in 'AB': SET[f'{c}{r}'].value = None; SET[f'{c}{r}'].fill = PatternFill(); SET[f'{c}{r}'].border = Border()
PROPS = [('Sample Building A - Bronx', 'Residential', 12, 'Sample. Type over it.'), ('Sample House B - Bronx', 'Residential', 2, 'Sample. Type over it.'), ('Sample Building C - Bronx', 'Residential', 4, 'Sample. Type over it.')]
for i, p in enumerate(PROPS):
    for c, v in zip('BCDE', p): SET[f'{c}{11+i}'] = v
for c in 'ABCDE': SET[f'{c}61'].value = None; SET[f'{c}61'].fill = PatternFill(); SET[f'{c}61'].border = Border()
EXP = ['Mortgage Interest', 'Property Tax', 'Insurance', 'Heating Fuel', 'Water & Sewer', 'Electricity & Gas', 'Repairs & Maintenance', 'Cleaning & Landscaping', 'Super & Payroll', 'Management Fees', 'Legal & Accounting', 'Advertising', 'HOA / Common Charges', 'Travel & Mileage', 'Other Expense']
for i, e in enumerate(EXP): SET[f'G{22+i}'] = e
for r, src in ((38, 20), (39, 21), (40, 22), (41, 22)):
    for c in 'GHI': like(SET[f'{c}{r}'], SET[f'{c}{src}'])
    SET.merge_cells(f'G{r}:I{r}')
SET['G38'] = 'CASH OUT, NOT AN EXPENSE'; SET['G39'] = 'Category'; SET['G40'] = 'Mortgage Principal'; SET['G41'] = 'Capital Improvements'
SET.merge_cells('G42:I45')
put(SET, 'G42', 'Use Type "Principal/Capital" for these two. Paying down the loan and big upgrades take cash, but they are not yearly expenses. Your lender\'s statement splits each payment into interest and principal.', 9, italic=True, color='FF555555', wrap=True)
SET.column_dimensions['K'].width = 3; SET.column_dimensions['L'].width = 26; SET.column_dimensions['M'].width = 3; SET.column_dimensions['N'].width = 14; SET.column_dimensions['O'].width = 12
put(SET, 'L9', 'DROPDOWN LIST', 10, True, 'FFFFFFFF', TEAL, h='center'); put(SET, 'L10', 'Automatic, do not edit', 9, True, 'FFFFFFFF', TEAL, h='center')
for i, r in enumerate(list(range(11, 19)) + list(range(22, 37)) + [40, 41]):
    put(SET, f'L{11+i}', f'=IF(G{r}="","",G{r})', color='FF555555', bg='FFF2F4F7', box=True)
SET.merge_cells('N9:O9'); put(SET, 'N9', 'IRS MILEAGE RATES', 10, True, 'FFFFFFFF', TEAL, h='center')
put(SET, 'N10', 'From date', 9, True, 'FFFFFFFF', TEAL, h='center'); put(SET, 'O10', '$ per mile', 9, True, 'FFFFFFFF', TEAL, h='center')
RATES = [(dt.date(2025, 1, 1), .70), (dt.date(2026, 1, 1), .725), (dt.date(2026, 7, 1), .76), (dt.date(2027, 1, 1), .765)]
for i in range(10):
    d, v = RATES[i] if i < len(RATES) else (None, None)
    put(SET, f'N{11+i}', d, color='FF0000CC', bg=YEL, fmt='yyyy-mm-dd', box=True); put(SET, f'O{11+i}', v, color='FF0000CC', bg=YEL, fmt='$0.000', box=True)
SET.merge_cells('N21:O23'); put(SET, 'N21', 'Add a row when the IRS sets a new rate.', 9, italic=True, color='FF555555', wrap=True)

# ---------- Transactions ----------
TX.data_validations.dataValidation = []
dropdown(TX, 'B3:B1002', '"Income,Expense,Principal/Capital"'); dropdown(TX, 'C3:C1002', S + '$B$11:$B$60'); dropdown(TX, 'D3:D1002', S + '$L$11:$L$35')
A, B, C = (p[0] for p in PROPS)
rows = []
add = lambda m, d, ty, p, cat, desc, amt: rows.append((dt.date(2026, m, d), ty, p, cat, desc, amt, None))
MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
# Rent roll samples: (property, unit, tenant, rent, from, last day, lease ends). Names are invented.
D = dt.date
TEN = [(A, '1A', 'Tenant 1', 1350, D(2025, 3, 1), None, D(2027, 2, 28)), (A, '1B', 'Tenant 2', 1400, D(2024, 7, 1), None, D(2027, 6, 30)), (A, '1C', 'Tenant 3', 1450, D(2025, 10, 1), None, D(2027, 9, 30)),
 (A, '2A', 'Tenant 4', 1350, D(2025, 6, 1), D(2026, 5, 31), D(2026, 5, 31)), (A, '2A', 'Tenant 4', 1400, D(2026, 6, 1), None, D(2027, 5, 31)), (A, '2B', 'Tenant 5', 1400, D(2023, 9, 1), None, D(2027, 8, 31)), (A, '2C', 'Tenant 6', 1425, D(2025, 2, 1), None, D(2027, 1, 31)),
 (A, '3A', 'Tenant 7', 1375, D(2024, 5, 1), None, D(2027, 4, 30)), (A, '3B', 'Tenant 8', 1400, D(2025, 12, 1), None, D(2026, 11, 30)), (A, '3C', 'Tenant 9', 1450, D(2025, 8, 1), None, D(2027, 7, 31)),
 (A, '4A', 'Tenant 10', 1400, D(2024, 11, 1), None, D(2027, 10, 31)), (A, '4B', 'Tenant 11', 1375, D(2025, 4, 1), None, D(2027, 3, 31)), (A, '4C', 'Tenant 12', 1425, D(2025, 9, 1), None, D(2027, 8, 31)),
 (B, '1', 'Tenant 13', 2300, D(2024, 8, 1), None, D(2027, 7, 31)), (B, '2', 'Tenant 14', 2100, D(2025, 5, 1), None, D(2027, 4, 30)),
 (C, '1', 'Tenant 15', 1900, D(2024, 2, 1), None, D(2027, 1, 31)), (C, '2', 'Tenant 16', 1850, D(2025, 7, 1), None, D(2027, 6, 30)), (C, '3', 'Tenant 17', 1950, D(2023, 10, 1), None, D(2027, 9, 30)), (C, '4', 'Tenant 18', 1900, D(2024, 9, 1), D(2026, 8, 31), D(2026, 8, 31)), (C, '4', None, None, None, None, None)]
SHORT = {(A, '3C', 11): 700, (A, '3C', 12): 0, (A, '4B', 12): 0, (C, '2', 12): 1000}   # what was really paid
for p, u, t, rent, frm, last_, end in TEN:
    for m in range(1, 13):
        if rent and frm <= D(2026, m, 1) and (last_ is None or last_ >= D(2026, m, 1)):
            got = SHORT.get((p, u, m), rent)
            if got: rows.append((D(2026, m, 1), 'Income', p, 'Rental Income', f'{MN[m-1]} rent', got, u))
for m in range(1, 13):
    q = f'{MN[m-1]} '
    add(m, 1, 'Expense', A, 'Mortgage Interest', q + 'payment', 2600); add(m, 1, 'Principal/Capital', A, 'Mortgage Principal', q + 'payment', 900)
    add(m, 1, 'Expense', C, 'Mortgage Interest', q + 'payment', 1500); add(m, 1, 'Principal/Capital', C, 'Mortgage Principal', q + 'payment', 500)
    add(m, 25, 'Expense', A, 'Electricity & Gas', q + 'common areas', 430); add(m, 28, 'Expense', A, 'Super & Payroll', q + 'super', 960)
    add(m, 28, 'Expense', A, 'Management Fees', q + 'management', 1300); add(m, 28, 'Expense', A, 'Cleaning & Landscaping', q + 'hallway cleaning', 300)
for q, m in enumerate((3, 6, 9, 12), 1):
    add(m, 20, 'Expense', A, 'Water & Sewer', f'Q{q} water bill', 3420); add(m, 28, 'Expense', A, 'Other Expense', f'Q{q} supplies and permits', 1500)
    if m < 12: add(m, 22, 'Expense', C, 'Water & Sewer', f'Q{q} water bill', 980)
for m, x in ((1, 5200), (2, 4900), (3, 3600), (4, 1700), (11, 2500), (12, 4400)): add(m, 15, 'Expense', A, 'Heating Fuel', f'{MN[m-1]} heating', x)
for m in (1, 7):
    add(m, 2, 'Expense', A, 'Property Tax', 'Half-year property tax', 13300); add(m, 2, 'Expense', B, 'Property Tax', 'Half-year property tax', 3900); add(m, 2, 'Expense', C, 'Property Tax', 'Half-year property tax', 5600)
add(2, 10, 'Expense', A, 'Insurance', 'Annual policy', 24000); add(2, 10, 'Expense', B, 'Insurance', 'Annual policy', 4200); add(3, 10, 'Expense', C, 'Insurance', 'Annual policy', 7900)
add(4, 10, 'Expense', A, 'Legal & Accounting', 'Tax return', 1800)
for m, p, x, desc in ((1, A, 185, 'WO-001 Leaking faucet'), (1, B, 220, 'WO-002 Outlet repair'), (2, C, 340, 'WO-003 Thermostat'), (3, A, 5400, 'Bathroom repair, 2 units'), (5, A, 8200, 'Apartment turnover'), (6, B, 950, 'Fence repair'), (7, A, 6900, 'Pipe replacement'), (8, C, 1850, 'Stair repair'), (9, A, 5600, 'Plaster and paint'), (10, A, 6100, 'Boiler tune-up and parts')):
    add(m, 18, 'Expense', p, 'Repairs & Maintenance', desc, x)
add(8, 12, 'Principal/Capital', A, 'Capital Improvements', 'New roof section', 14000)
rows.sort(key=lambda r: r[0]); N = len(rows)
like(TX['K2'], TX['I2']); like(TX['J2'], TX['F2']); TX['J2'] = 'Unit (for rent)'; TX['K2'] = 'Check'; TX.column_dimensions['J'].width = 14; TX.column_dimensions['K'].width = 34
for c in 'GHI': TX.column_dimensions[c].hidden = True   # helper columns the dashboards read
TX.auto_filter.ref = 'A2:K1002'
CF = {'Income': 'FF2E7D32', 'Expense': 'FFC62828', 'Principal/Capital': 'FF555555'}
for r in range(3, 1003):
    vals = rows[r-3] if r-3 < N else (None,)*7
    for c, v in zip('ABCDEFJ', vals): TX[f'{c}{r}'].value = v
    f = copy(TX[f'B{r}'].font); TX[f'B{r}'].font = Font(name='Arial', size=10, bold=True, color='FF000000')
    TX[f'A{r}'].number_format = 'yyyy-mm-dd'; TX[f'F{r}'].number_format = '$#,##0.00'
    TX[f'G{r}'] = f'=IF(A{r}="","",YEAR(A{r}))'; TX[f'H{r}'] = f'=IF(A{r}="","",TEXT(A{r},"MMMM"))'; TX[f'I{r}'] = f'=IF(A{r}="","",MONTH(A{r}))'
    like(TX[f'K{r}'], TX[f'I{r}']); v = TX[f'J{r}'].value; like(TX[f'J{r}'], TX[f'E{r}']); TX[f'J{r}'].alignment = Alignment(horizontal='center')
    TX[f'K{r}'] = (f'=IF(COUNTA(A{r}:D{r},F{r})=0,"",IF(COUNTA(A{r}:D{r},F{r})<5,"⚠ Something is missing",'
      f'IF(COUNTIF({S}$B$11:$B$60,C{r})=0,"⚠ Property is not in Setup",'
      f'IF(IF(B{r}="Income",COUNTIF({S}$G$11:$G$18,D{r}),IF(B{r}="Expense",COUNTIF({S}$G$22:$G$36,D{r}),COUNTIF({S}$G$40:$G$41,D{r})))=0,"⚠ Type and category do not fit",'
      f'IF(D{r}<>{S}$G$11,"OK",IF(COUNTIF({R}$A$6:$A$125,C{r})=0,"OK",IF(J{r}="","⚠ Add the unit",IF(COUNTIFS({R}$A$6:$A$125,C{r},{R}$B$6:$B$125,J{r})=0,"⚠ Unit is not in Rent Tracker","OK"))))))))')
for ty, col in CF.items(): TX.conditional_formatting.add('B3:B1002', FormulaRule(formula=[f'$B3="{ty}"'], font=Font(color=col)))
warn = dict(font=Font(color='FF9A3412', bold=True), fill=PatternFill(bgColor='FFFFEDD5'))
TX.conditional_formatting.add('K3:K1002', FormulaRule(formula=['LEFT($K3,1)="⚠"'], **warn))
TX.column_dimensions['B'].width = 17

# ---------- Dashboards ----------
YL = '"2024,2025,2026,2027,2028,2029,2030,2031,2032"'
for ws in (AN, PD, MO): ws['B2'] = '=' + YEAR; dropdown(ws, 'B2', YL)
AN['A2'] = PD['A2'] = 'YEAR ▼'
AN.column_dimensions['A'].width = 24; AN.column_dimensions['E'].width = 26; AN.column_dimensions['F'].width = 14
def tot(ty, *conds): return f'SUMPRODUCT(({T}$G$3:$G$1002=$B$2)*({T}$B$3:$B$1002="{ty}")' + ''.join(f'*({c})' for c in conds) + f'*{T}$F$3:$F$1002)'
for i in range(8):
    AN[f'A{26+i}'] = f'=IF({S}G{11+i}="","",{S}G{11+i})'; AN[f'B{26+i}'] = f'=IF(A{26+i}="",0,{tot("Income", f"{T}$D$3:$D$1002=A{26+i}")})'
for i in range(15):
    AN[f'E{26+i}'] = f'=IF({S}G{22+i}="","",{S}G{22+i})'; AN[f'F{26+i}'] = f'=IF(E{26+i}="",0,{tot("Expense", f"{T}$D$3:$D$1002=E{26+i}")})'
AN.merge_cells('A36:C36'); put(AN, 'A36', 'CASH LEFT IN YOUR POCKET', 10, True, 'FFFFFFFF', BLUE, h='center')
for r, (l, f) in enumerate((('Net profit', '=E6'), ('Mortgage principal', '=-' + tot('Principal/Capital', f'{T}$D$3:$D$1002={S}$G$40')), ('Capital improvements', '=-' + tot('Principal/Capital', f'{T}$D$3:$D$1002={S}$G$41')), ('Cash left', '=SUM(B37:B39)')), 37):
    b = r == 40
    put(AN, f'A{r}', l, 10, b, NAVY, PALE, box=True); put(AN, f'B{r}', f, 10, b, bg=PALE if b else 'FFFFFFFF', fmt='$#,##0;[Red]-$#,##0', box=True)
AN.merge_cells('C2:H2')
put(AN, 'C2', f'=IF(COUNTIF({T}$K$3:$K$1002,"⚠*")+COUNTIF({W}$L$4:$L$51,"⚠*")=0,"",IF(COUNTIF({T}$K$3:$K$1002,"⚠*")>0,"⚠ "&COUNTIF({T}$K$3:$K$1002,"⚠*")&" to check in Transactions.  ","")&IF(COUNTIF({W}$L$4:$L$51,"⚠*")>0,"⚠ "&COUNTIF({W}$L$4:$L$51,"⚠*")&" work order cost(s) not in Transactions yet.",""))', 9, True, 'FF9A3412')
for i in range(50):
    PD[f'B{6+i}'] = MO[f'A{10+i}'] = f'=IF({S}$B${11+i}="","",{S}$B${11+i})'
def move(ch, col, row):
    dc, dr = col - ch.anchor._from.col, row - ch.anchor._from.row
    for m in (ch.anchor._from, getattr(ch.anchor, 'to', None)):
        if m is not None: m.col += dc; m.row += dr
for ws, col, row in ((PD, 8, 4), (MO, 9, 4), (MI, 9, 4)):  # these charts covered the property list / notes
    move(ws._charts[0], col, row)

# ---------- Work orders and to-do ----------
like(WO['L2'], WO['K2']); WO['L2'] = 'In the P&L?'; WO.column_dimensions['L'].width = 24; WO.column_dimensions['C'].width = 26
wos = [('2026-01-05', A, 'Apt 2A', 'Plumbing', 'Leaking faucet in kitchen', 'ABC Plumbing', '🟢 Done', '🟡 Normal', 185, 'Fixed Jan 7'),
 ('2026-01-18', B, '#1', 'Electrical', 'Outlet not working in bedroom', 'DEF Electric', '🟢 Done', '🟠 High', 220, 'GFCI replaced'),
 ('2026-02-03', C, '#3', 'HVAC', 'No heat - thermostat fault', 'GHI HVAC', '🟢 Done', '🔴 Urgent', 340, 'Thermostat replaced'),
 ('2026-10-12', A, 'Common', 'Painting', 'Touch-up hallway walls', 'Self', '🟢 Done', '🟡 Normal', 80, 'Not added yet, to show the reminder'),
 ('2026-11-01', B, '#2', 'Appliance', 'Dishwasher not draining', 'JKL Appliance', '🟡 In Progress', '🟠 High', None, 'Awaiting parts'),
 ('2026-11-20', A, 'Roof', 'Roofing', 'Leak after heavy rain', 'MNO Roofing', '🔴 Open', '🔴 Urgent', None, 'Estimate pending')]
for r in range(4, 52):
    v = wos[r-4] if r-4 < len(wos) else (None,)*10
    WO[f'A{r}'] = f'=IF(B{r}<>"","WO-"&TEXT(ROW()-3,"000"),"")'
    for c, x in zip('BCDEFGHIJK', v): WO[f'{c}{r}'].value = dt.date.fromisoformat(x) if c == 'B' and x else x
    WO[f'B{r}'].number_format = 'yyyy-mm-dd'; like(WO[f'L{r}'], WO[f'K{r}'])
    WO[f'L{r}'] = f'=IF(N(J{r})=0,"",IF(A{r}="","⚠ Add a date",IF(COUNTIF({T}$E$3:$E$1002,"*"&A{r}&"*")>0,"In the P&L","⚠ Add to Transactions")))'
WO['B54'] = '=COUNT(B4:B51)'
WO.conditional_formatting.add('L4:L51', FormulaRule(formula=['LEFT($L4,1)="⚠"'], **warn))
dropdown(WO, 'C4:C51', S + '$B$11:$B$60'); dropdown(WO, 'H4:H51', '"🟢 Done,🟡 In Progress,🔴 Open,⚫ Cancelled"'); dropdown(WO, 'I4:I51', '"🔴 Urgent,🟠 High,🟡 Normal,🟢 Low"')
WO.merge_cells('D54:L56'); put(WO, 'D54', 'Paid for a repair? Add it in Transactions and write its number (for example WO-004) in the description. The last column then shows "In the P&L". This way no cost is missed or counted twice.', 9, italic=True, color='FF555555', wrap=True)
todo = [('Renew lease, Apt 2A', A, '2026-06-01', 'Tenant confirmed renewal'), ('Schedule annual boiler inspection', A, '2026-05-30', 'Book with GHI HVAC'), ('Pay Q1 estimated tax', 'All', '2026-04-15', 'Paid on time'), ('Replace smoke detectors', C, '2026-05-15', '3 of 6 replaced'), ('Send rent increase notice', B, '2026-06-15', 'Notice period depends on length of tenancy'), ('Collect W-9 from new vendor', 'All', '2026-05-20', 'ABC Plumbing'), ('Repair parking lot pothole', C, '2026-06-01', 'Get 3 quotes'), ('Update tenant emergency contacts', 'All', '2026-05-31', '2 tenants remaining'), ('Review insurance policy renewal', 'All', '2026-07-01', 'Compare at least 2 quotes'), ('HPD registration renewal', A, '2026-09-01', 'Annual NYC requirement')]
for r, (t, p, d, n) in enumerate(todo, 4):
    TD[f'B{r}'], TD[f'C{r}'], TD[f'I{r}'] = t, p, n; TD[f'E{r}'] = dt.date.fromisoformat(d); TD[f'E{r}'].number_format = 'yyyy-mm-dd'
    if TD[f'H{r}'].value == 'Dori': TD[f'H{r}'] = 'Me'
TD.column_dimensions['C'].width = 26; TD.column_dimensions['I'].width = 36
dropdown(TD, 'G4:G63', '"🟢 Done,🟡 In Progress,🔴 Open"'); dropdown(TD, 'F4:F63', '"🔴 Urgent,🟠 High,🟡 Normal,🟢 Low"')

# ---------- Mileage ----------
MI['A2'] = 'IRS rate'; MI['C2'] = None; MI['C2'].fill = PatternFill(); MI['C2'].border = Border()
MI['D2'] = '← Picked by trip date from the table in Setup (2025 to 2027 included)'
for r, (d, p) in enumerate((('2026-01-05', A), ('2026-02-10', B), ('2026-07-14', C), ('2026-10-15', A)), 5): MI[f'A{r}'] = dt.date.fromisoformat(d); MI[f'B{r}'] = p
MI['C7'] = 'Meet contractor'
for r in range(5, 206):
    MI[f'A{r}'].number_format = 'yyyy-mm-dd'
    MI[f'F{r}'] = f'=IF(OR(D{r}="",E{r}=""),"",E{r}-D{r})'; MI[f'G{r}'] = f'=IF(OR(F{r}="",A{r}=""),"",F{r}*LOOKUP(A{r},{S}$N$11:$N$20,{S}$O$11:$O$20))'
dropdown(MI, 'B5:B205', S + '$B$11:$B$60')
MI['A206'] = f'="TOTAL FOR "&{YEAR}'
for c in 'FG': MI[f'{c}206'] = f'=SUMPRODUCT(({YEAR}=YEAR($A$5:$A$205))*1,{c}5:{c}205)'

# ---------- Bronx comparison ----------
BX = wb.create_sheet('🏙️ Bronx Comparison', wb.sheetnames.index('📅 Monthly Dashboard') + 1)
BX.sheet_view.showGridLines = False; BX.sheet_properties.tabColor = '1A5BB5'
for c, w in zip('ABCDEFGHIJKL', (30, 16, 16, 16, 16, 14, 24, 11, 11, 11, 11, 11)): BX.column_dimensions[c].width = w
BX.merge_cells('A1:G1'); put(BX, 'A1', 'MY BUILDING VS THE BRONX  |  What it costs to run, per unit', 13, True, 'FFFFFFFF', NAVY, h='center'); BX.row_dimensions[1].height = 34
BX.merge_cells('A2:G2'); put(BX, 'A2', 'Pick a building. The sheet reads your expenses from Transactions and puts them next to the average reported to the city.', 9, italic=True, color='FF555555', wrap=True); BX.row_dimensions[2].height = 20
def inp(r, l, v, yellow, hint, fmt=None):
    put(BX, f'A{r}', l, 10, True, NAVY, PALE, box=True); put(BX, f'B{r}', v, 10, True, 'FF0000CC' if yellow else 'FF000000', YEL if yellow else 'FFFFFFFF', fmt, 'left', box=True)
    BX.merge_cells(f'B{r}:C{r}'); BX[f'C{r}'].border = BOX; BX.merge_cells(f'D{r}:G{r}'); put(BX, f'D{r}', hint, 9, italic=True, color='FF555555')
inp(4, 'Building', A, True, '← Choose from your list'); dropdown(BX, 'B4', S + '$B$11:$B$60')
inp(5, 'Built', 'Before 1974', True, '← Choose'); dropdown(BX, 'B5', '"Before 1974,1974 or later"')
inp(6, 'Year', '=' + YEAR, False, 'From Setup')
inp(7, 'Units', f'=IFERROR(N(INDEX({S}$D$11:$D$60,MATCH($B$4,{S}$B$11:$B$60,0))),0)', False, 'From Setup')
inp(8, 'Months of data', f'=MAX(1,SUMPRODUCT(--(COUNTIFS({T}$G$3:$G$1002,$B$6,{T}$C$3:$C$1002,$B$4,{T}$I$3:$I$1002,{{1,2,3,4,5,6,7,8,9,10,11,12}})>0)))', True, '← Months with entries. Type over it if this is not right.')
BX.merge_cells('A9:G9'); BX.row_dimensions[9].height = 30
put(BX, 'A9', '=IF($B$7=0,"⚠ Add the number of units for this building in Setup.",IF($B$7<11,"⚠ Rough guide only: the city figures cover buildings with 11 units or more. Small buildings are often taxed and run differently.",IF($B$8<12,"⚠ Less than a full year: yearly bills such as insurance will look high.","")))', 9, True, 'FF9A3412', wrap=True)
for c, h in zip('ABCDEFG', ('Cost', 'You paid', 'You, per unit a month', 'Bronx average', 'Difference', 'Difference %', 'What it means')): put(BX, f'{c}11', h, 9, True, 'FFFFFFFF', TEAL, h='center', wrap=True, box=True)
BX.row_dimensions[11].height = 28
# our mapping of the file's categories (Setup rows) to the city's nine cost lines
MAP = [('Property tax', [23]), ('Super & payroll', [30]), ('Heating fuel', [25]), ('Water & sewer', [26]), ('Electricity & gas', [27]), ('Repairs, cleaning', [28, 29]), ('Management, legal, accounting', [31, 32]), ('Insurance', [24]), ('Everything else', [33, 34, 35, 36])]
USD = '$#,##0'; DIF = '+$#,##0;-$#,##0;$0'
for i, (l, cats) in enumerate(MAP):
    r = 12 + i; bg = 'FFF2F4F7' if i % 2 else 'FFFFFFFF'
    put(BX, f'A{r}', l, 10, True, NAVY, PALE, box=True)
    cond = '+'.join(f'({T}$D$3:$D$1002={S}$G${x})' for x in cats)
    put(BX, f'B{r}', f'=SUMPRODUCT(({T}$G$3:$G$1002=$B$6)*({T}$B$3:$B$1002="Expense")*({T}$C$3:$C$1002=$B$4)*({cond})*{T}$F$3:$F$1002)', bg=bg, fmt=USD, h='right', box=True)
    put(BX, f'C{r}', f'=IF(OR($B$7=0,B{r}=0),"",B{r}/$B$7/$B$8)', 10, True, bg=bg, fmt=USD, h='right', box=True)
    put(BX, f'D{r}', f'=INDEX({"BCDEFGHIJ"[i]}$47:{"BCDEFGHIJ"[i]}$52,$B$53)', bg=bg, fmt=USD, h='right', box=True)
    put(BX, f'E{r}', f'=IF(C{r}="","",C{r}-D{r})', bg=bg, fmt=DIF, h='right', box=True); put(BX, f'F{r}', f'=IF(C{r}="","",C{r}/D{r}-1)', bg=bg, fmt='+0%;-0%;0%', h='right', box=True)
    put(BX, f'G{r}', f'=IF(C{r}="",IF(AND(B{r}>0,$B$7=0),"Add units in Setup","No entries"),IF(F{r}>0.15,"Higher than average",IF(F{r}<-0.15,"Lower than average","About average")))', bg=bg, h='center', box=True)
for c in 'ABCDEFG': put(BX, f'{c}21', None, 10, True, 'FFFFFFFF', NAVY, h='right', box=True)
for c, v, f in (('A', 'Total, without the mortgage', None), ('B', '=SUM(B12:B20)', USD), ('C', '=IF($B$7=0,"",B21/$B$7/$B$8)', USD), ('D', '=INDEX(K47:K52,$B$53)', USD), ('E', '=IF(OR(C21="",COUNTIF(G12:G20,"No entries")>0),"",C21-D21)', DIF), ('F', '=IF(E21="","",C21/D21-1)', '+0%;-0%;0%'),
                ('G', '=IF(COUNTIF(G12:G20,"No entries")>0,"Not all lines filled in",IF(F21="","",IF(F21>0.15,"Higher than average",IF(F21<-0.15,"Lower than average","About average"))))', None)):
    BX[f'{c}21'].value = v
    if f: BX[f'{c}21'].number_format = f
BX['A21'].alignment = Alignment(horizontal='left', vertical='center'); BX['G21'].alignment = Alignment(horizontal='center', vertical='center')
hi, lo = dict(font=Font(color='FF9A3412', bold=True), fill=PatternFill(bgColor='FFFFEDD5')), dict(font=Font(color='FF166534', bold=True), fill=PatternFill(bgColor='FFDCFCE7'))
BX.conditional_formatting.add('G12:G20', FormulaRule(formula=['LEFT($G12,6)="Higher"'], **hi)); BX.conditional_formatting.add('G12:G20', FormulaRule(formula=['LEFT($G12,5)="Lower"'], **lo))
BX.merge_cells('A23:G23'); BX.row_dimensions[23].height = 34
put(BX, 'A23', '=IF(SUM(B12:B20)=0,"No expenses yet for this building and year. Add them in Transactions.",IF($B$7=0,"Add the number of units in Setup to see the comparison.",IF(COUNTIF(G12:G20,"Higher*")=0,"No line is more than 15% above the Bronx average.",COUNTIF(G12:G20,"Higher*")&IF(COUNTIF(G12:G20,"Higher*")=1," line is"," lines are")&" more than 15% above the Bronx average. "&IF(OR($B$7<11,$B$8<12),"Read it as a rough guide.","The gap is about "&TEXT(SUMIF(G12:G20,"Higher*",E12:E20)*$B$7*12,"$#,##0")&" a year. That is a place to start asking, not money you will surely save."))))', 11, True, NAVY, 'FFEBF3FD', wrap=True)
BX.merge_cells('A24:G24'); BX.row_dimensions[24].height = 24
c = put(BX, 'A24', 'Want to go over these numbers with someone? Talk to DoryAngel: (516) 847-4999, or click here to write to us', 10, True, 'FF1A5BB5')
c.hyperlink = 'https://www.doryangel.com/?utm_source=pl-spreadsheet&utm_medium=tool&utm_campaign=bronx-comparison#contact'; c.font = Font(name='Arial', size=10, bold=True, color='FF1A5BB5', underline='single')
ch = BarChart(); ch.type = 'bar'; ch.style = 10; ch.title = 'Per unit, per month ($)'; ch.height = 9.5; ch.width = 24; ch.gapWidth = 60
ch.add_data(Reference(BX, min_col=3, max_col=4, min_row=11, max_row=20), titles_from_data=True); ch.set_categories(Reference(BX, min_col=1, min_row=12, max_row=20))
from openpyxl.chart.series import SeriesLabel
for s, col, name in zip(ch.series, ('1A5BB5', 'B8C4D6'), ('You', 'Bronx average')): s.graphicalProperties.solidFill = col; s.graphicalProperties.line.solidFill = col; s.tx = SeriesLabel(v=name)
ch.y_axis.delete = False; ch.x_axis.delete = False; ch.x_axis.scaling.orientation = 'maxMin'; ch.y_axis.numFmt = '$#,##0'; ch.y_axis.number_format = '$#,##0'; ch.legend.position = 'b'; ch.y_axis.crosses = 'max'
BX.add_chart(ch, 'A26')
BX.merge_cells('A46:K46') if False else None
for c, h in zip('ABCDEFGHIJK', ('Bronx, $ per unit a month', 'Taxes', 'Labor', 'Fuel', 'Water/Sewer', 'Light & Power', 'Maintenance', 'Admin.', 'Insurance', 'Misc.', 'Total')): put(BX, f'{c}46', h, 9, True, 'FFFFFFFF', NAVY, h='center', wrap=True, box=True)
DATA = [('Before 1974, 11-19 units', 190, 81, 139, 92, 39, 224, 109, 122, 65, 1061), ('Before 1974, 20-99 units', 187, 82, 114, 94, 38, 186, 114, 127, 50, 993), ('Before 1974, 100+ units', 198, 115, 97, 93, 41, 190, 123, 123, 71, 1053),
        ('1974 or later, 11-19 units', 109, 78, 81, 61, 63, 174, 123, 75, 96, 859), ('1974 or later, 20-99 units', 69, 93, 82, 67, 59, 175, 144, 87, 50, 826), ('1974 or later, 100+ units', 81, 108, 86, 72, 45, 168, 143, 95, 76, 873)]
for r, row in enumerate(DATA, 47):
    for c, v in zip('ABCDEFGHIJK', row): put(BX, f'{c}{r}', v, 9, c == 'A', NAVY if c == 'A' else 'FF000000', PALE if c == 'A' else 'FFFFFFFF', USD if c != 'A' else None, box=True)
put(BX, 'A53', 'Row used above', 9, italic=True, color='FF555555'); put(BX, 'B53', '=IF($B$5="Before 1974",0,3)+IF($B$7<20,1,IF($B$7<100,2,3))', 9, color='FF555555', h='left')
notes = ['About these numbers', 'Source: NYC Rent Guidelines Board, 2026 Income and Expense Study (March 2026), Appendix 1 and 2. Costs are for 2024, as owners reported them to the city, not audited.',
 'They cover Bronx buildings with 11 units or more and at least one rent stabilized apartment. Buildings under 11 units are compared with the 11-19 group, as a rough guide.',
 'We matched your categories to the city\'s cost lines. The match is close, not exact. Mortgage, principal and capital improvements are left out on both sides.',
 'Higher is not always bad: a big repair or a tax reassessment can explain it. This is general information, not tax, legal or investment advice.']
for r, t in enumerate(notes, 55):
    BX.merge_cells(f'A{r}:G{r}'); put(BX, f'A{r}', t, 9, r == 55, NAVY if r == 55 else 'FF555555', wrap=True); BX.row_dimensions[r].height = 16 if r == 55 else 28
c = BX['A56']; c.hyperlink = 'https://rentguidelinesboard.cityofnewyork.us/wp-content/uploads/2026/03/2026-IE-Study-Final.pdf'
BX.freeze_panes = 'A2'

# ---------- How to use ----------
last = 2 + N
txt = {'A4': f'Set the year. List your properties (up to 50) and how many units each has. Rename categories if you like: the dropdowns and dashboards follow.\nThe file comes with sample data for 2026. To start clean: in Transactions select A3 to F{last} and press Delete, then type over the samples in Setup, Work Orders, To-Do and Mileage.',
 'A9': 'Log every rent payment and every bill here. Use the dropdowns for Type, Property and Category.\nMortgage: enter the interest as Expense and the principal as Principal/Capital, so your profit is not understated.\nThe Check column tells you if something does not fit.',
 'A14': 'The whole year: income, expenses, net profit and margin, by month and by category.\nIt also shows the cash left after mortgage principal and capital improvements, and a reminder if a repair cost is missing.',
 'A24': 'Choose a month to see its totals and how each property did. The chart shows income and expenses across the year.',
 'A34': 'Log every trip to your properties. The IRS rate is picked by the date of the trip (2025 to 2027 are included).\nAdd new rates in Setup when the IRS announces them.'}
for k, v in txt.items(): HOW[k] = v
for r in range(38, 42):
    for c in range(1, 9): like(HOW.cell(r, c), HOW.cell(r-20, c))
HOW.merge_cells('A38:H38'); HOW.merge_cells('A39:H41')
HOW['A38'] = 'STEP 8 →  🏙️ Bronx Comparison'; HOW['A39'] = 'See what each building costs to run per unit, next to the average that Bronx owners reported to the city.\nPick the building and when it was built. It works best with a full year of expenses.'
HOW.merge_cells('A43:H44'); put(HOW, 'A43', 'This file is for your own records. It is not tax, legal or accounting advice; check the numbers with your accountant. Made by DoryAngel, www.doryangel.com', 9, italic=True, color='FF555555', wrap=True)

# chart leftovers from version 1: axis titles that read "None", and curves that dip below the real numbers
for ws in wb:
    for c in ws._charts:
        for ax in (getattr(c, 'x_axis', None), getattr(c, 'y_axis', None)):
            t = ax is not None and ax.title and ax.title.tx and ax.title.tx.rich
            if ax is not None and (not t or ''.join(r.t for q in t.p for r in (q.r or [])) in ('', 'None')): ax.title = None
        for s in c.series:
            if type(c).__name__ == 'LineChart': s.smooth = False
INV._charts[0].legend = None
TX['K1'].fill = TX['J1'].fill = copy(TX['A1'].fill); WO['L1'].fill = copy(WO['A1'].fill)
for ws in wb:
    ws.page_setup.orientation = 'landscape'; ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 1 if ws.title == '🏠 Overview' else 0; ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
exec(compile(open(__file__.replace('build.py', 'manage.py')).read(), 'manage.py', 'exec'))
wb.active = 0
for ws in wb: ws.sheet_view.tabSelected = ws is wb.worksheets[0]
wb.calculation.fullCalcOnLoad = True
wb.save(sys.argv[2]); print('sample rows', N, 'last', last)
