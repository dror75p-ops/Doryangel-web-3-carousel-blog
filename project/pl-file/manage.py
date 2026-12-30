# Sheets for running the property month by month. Run by build.py, in its namespace.
# Rule: money is typed once, in Transactions. These sheets only read it and compare it with what was expected.
from openpyxl.formatting.rule import DataBarRule
from openpyxl.utils import get_column_letter as CL
WHITE, GREY, INK, SITE = 'FFFFFFFF', 'FFF2F4F7', 'FF555555', 'FF1A5BB5'
MONTHS = ','.join(MN); IDX = '{' + ','.join(f'"{m}"' for m in MN) + '}'
GOOD, BAD = dict(font=Font(color='FF166534'), fill=PatternFill(bgColor='FFDCFCE7')), dict(font=Font(color='FF9A3412', bold=True), fill=PatternFill(bgColor='FFFFEDD5'))
YM = lambda c: f'(YEAR({c})*12+MONTH({c}))'
def sheet(name, title, widths, last_col, tab):
    ws = wb.create_sheet(name); ws.sheet_view.showGridLines = False; ws.sheet_properties.tabColor = tab
    for i, w in enumerate(widths, 1): ws.column_dimensions[CL(i)].width = w
    ws.merge_cells(f'A1:{last_col}1'); put(ws, 'A1', title, 14, True, WHITE, NAVY, h='center'); ws.row_dimensions[1].height = 34
    return ws
def head(ws, row, names, start=1, bg=TEAL):
    for i, n in enumerate(names): put(ws, f'{CL(start+i)}{row}', n, 9, True, WHITE, bg, h='center', wrap=True, box=True)
    ws.row_dimensions[row].height = 30
def hide(ws, cols):
    for c in cols: ws.column_dimensions[c].hidden = True

# ---------- Rent Tracker ----------
R1, R2 = 6, 125
RT = sheet('💵 Rent Tracker', 'RENT TRACKER  |  Who paid, who owes', [26, 8, 18, 11, 12, 12, 12, 12] + [12, 12, 12, 13] + [9.5]*12 + [9, 9, 9], 'X', '1A7A6E')
RT.merge_cells('A2:X2'); put(RT, 'A2', 'Fill in the yellow cells once. The months fill themselves from the rent you log in Transactions (category Rental Income, with the unit). New rent or new tenant? Put the last day in the old row and add a new row for the same unit.', 9, italic=True, color=INK, wrap=True); RT.row_dimensions[2].height = 28
RT['Y3'] = f'={O}$K$3'; RT['Z3'] = f'={O}$K$4'; RT['AA3'] = f'={O}$K$5'
RT.merge_cells('A3:G3'); put(RT, 'A3', f'="Balances run through "&{O}$B$3&" "&{YEAR}&". Change the month in Overview."', 10, True, NAVY)
head(RT, 5, ['Property', 'Unit', 'Tenant', 'Monthly rent', 'Rent starts', 'Last day (if left)', 'Lease ends', 'Owed from last year'] + ['Rent due so far', 'Paid so far', 'Still owed', 'Status'] + [None]*12)
for i in range(12): c = RT[f'{CL(13+i)}5']; c.value = f'=DATE({YEAR},{i+1},1)'; c.number_format = 'mmm'
RT.merge_cells('A4:G4'); put(RT, 'A4', 'TOTAL', 10, True, WHITE, NAVY, h='right')
for i in range(8, 25):
    c = CL(i); put(RT, f'{c}4', f'=SUM({c}{R1}:{c}{R2})' if i != 12 else None, 10, True, WHITE, NAVY, USD, h='right')
for k, r in enumerate(range(R1, R2+1)):
    t = TEN[k] if k < len(TEN) else (None,)*7; bg = GREY if k % 2 else WHITE
    for c, v, f in zip('ABCDEFGH', t + (None,), (None, '@', None, USD, 'yyyy-mm-dd', 'yyyy-mm-dd', 'yyyy-mm-dd', USD)): put(RT, f'{c}{r}', v, 10, c == 'A', 'FF0000CC', YEL, f if c != 'B' else None, h='center' if c in 'BEFG' else None, box=True)
    act = lambda m: f'AND($D{r}>0,IF($E{r}="",0,{YM(f"$E{r}")})<={m},IF($F{r}="",999999,{YM(f"$F{r}")})>={m})'
    for i in range(12):
        c = CL(13+i)
        put(RT, f'{c}{r}', f'=IF($A{r}="","",IF({act(f"({YEAR}*12+{i+1})")},SUMIFS({T}$F$3:$F$1002,{T}$C$3:$C$1002,$A{r},{T}$J$3:$J$1002,$B{r},{T}$D$3:$D$1002,{S}$G$11,{T}$G$3:$G$1002,{YEAR},{T}$I$3:$I$1002,{i+1}),""))', 9, bg=bg, fmt='#,##0', h='right', box=True)
    put(RT, f'I{r}', f'=IF(N($D{r})=0,"",N($H{r})+$D{r}*MAX(0,MIN($Z$3,IF($F{r}="",999999,{YM(f"$F{r}")}))-MAX({YEAR}*12+1,IF($E{r}="",0,{YM(f"$E{r}")}))+1))', bg=bg, fmt=USD, h='right', box=True)
    put(RT, f'J{r}', f'=IF(N($D{r})=0,"",SUMPRODUCT((MONTH($M$5:$X$5)<=$Y$3)*1,$M{r}:$X{r}))', bg=bg, fmt=USD, h='right', box=True)
    put(RT, f'K{r}', f'=IF(N($D{r})=0,"",I{r}-J{r})', 10, True, bg=bg, fmt='$#,##0;-$#,##0;$0', h='right', box=True)
    put(RT, f'L{r}', f'=IF(A{r}="","",IF(N(D{r})=0,"Vacant",IF(K{r}>0.5,IF(Y{r}=0,"Left, owes","Owes"),IF(Y{r}=0,"Ended",IF(K{r}<-0.5,"Paid ahead","Paid up")))))', 9, True, bg=bg, h='center', box=True)
    RT[f'Y{r}'] = f'=IF({act("$Z$3")},$D{r},0)'
    RT[f'Z{r}'] = f'=IF(N(K{r})>0.5,K{r}+ROW()/1000000,"")'
    RT[f'AA{r}'] = f'=IF(OR(Y{r}=0,G{r}=""),"",IF({YM(f"G{r}")}<=$Z$3+3,G{r}+ROW()/1000000,""))'
rng = f'M{R1}:X{R2}'
RT.conditional_formatting.add(rng, FormulaRule(formula=[f'AND(M{R1}<>"",MONTH(M$5)<=$Y$3,M{R1}>=$D{R1})'], stopIfTrue=True, **GOOD))
RT.conditional_formatting.add(rng, FormulaRule(formula=[f'AND(M{R1}<>"",MONTH(M$5)<=$Y$3,M{R1}<$D{R1})'], stopIfTrue=True, **BAD))
RT.conditional_formatting.add(f'K{R1}:L{R2}', FormulaRule(formula=[f'N($K{R1})>0.5'], **BAD))
RT.conditional_formatting.add(f'L{R1}:L{R2}', FormulaRule(formula=[f'LEFT($L{R1},4)="Paid"'], **GOOD))
dropdown(RT, f'A{R1}:A{R2}', S + '$B$11:$B$60'); hide(RT, ['Y', 'Z', 'AA']); RT.freeze_panes = f'C{R1}'
dropdown(TX, 'J3:J1002', f'{R}$B${R1}:$B${R2}', strict=False)

# ---------- Bills ----------
B1, B2 = 6, 65
BL = sheet('🧾 Bills', 'BILLS CALENDAR  |  What is coming, what is missing', [26, 26, 24, 12, 14, 13] + [9.5]*12 + [13], 'S', 'C62828')
BL.merge_cells('A2:S2'); put(BL, 'A2', 'List each regular bill once: one line for each property and category. Green = there is an entry in Transactions that month. Orange = the month has come and nothing was entered yet.', 9, italic=True, color=INK, wrap=True); BL.row_dimensions[2].height = 28
BL['T3'] = f'={O}$K$3'; BL['U3'] = f'={O}$K$4'
BL.merge_cells('A3:F3'); put(BL, 'A3', f'="Checked through "&{O}$B$3&" "&{YEAR}&". Change the month in Overview."', 10, True, NAVY)
BL.merge_cells('A4:F4'); put(BL, 'A4', 'CASH NEEDED FOR BILLS', 10, True, WHITE, NAVY, h='right')
head(BL, 5, ['Bill', 'Property', 'Category', 'Usual amount', 'How often', 'First due date'] + [None]*12 + ['Whole year'])
for i in range(12): c = BL[f'{CL(7+i)}5']; c.value = f'=DATE({YEAR},{i+1},1)'; c.number_format = 'mmm'
for i in range(7, 20): put(BL, f'{CL(i)}4', f'=SUM({CL(i)}{B1}:{CL(i)}{B2})', 10, True, WHITE, NAVY, USD, h='right')
J1 = lambda m, d: D(2026, m, d)
BILLS = [('Mortgage interest', A, 'Mortgage Interest', 2600, 'Monthly', J1(1, 1)), ('Mortgage principal', A, 'Mortgage Principal', 900, 'Monthly', J1(1, 1)), ('Property tax', A, 'Property Tax', 13300, 'Twice a year', J1(1, 2)), ('Insurance', A, 'Insurance', 23000, 'Yearly', J1(2, 10)),
 ('Water', A, 'Water & Sewer', 3400, 'Quarterly', J1(3, 20)), ('Common area electric', A, 'Electricity & Gas', 430, 'Monthly', J1(1, 25)), ('Super', A, 'Super & Payroll', 960, 'Monthly', J1(1, 28)), ('Management', A, 'Management Fees', 1300, 'Monthly', J1(1, 28)), ('Hallway cleaning', A, 'Cleaning & Landscaping', 300, 'Monthly', J1(1, 28)),
 ('Property tax', B, 'Property Tax', 3900, 'Twice a year', J1(1, 2)), ('Insurance', B, 'Insurance', 4200, 'Yearly', J1(2, 10)),
 ('Mortgage interest', C, 'Mortgage Interest', 1500, 'Monthly', J1(1, 1)), ('Mortgage principal', C, 'Mortgage Principal', 500, 'Monthly', J1(1, 1)), ('Property tax', C, 'Property Tax', 5600, 'Twice a year', J1(1, 2)), ('Insurance', C, 'Insurance', 7900, 'Yearly', J1(3, 10)), ('Water', C, 'Water & Sewer', 980, 'Quarterly', J1(3, 22))]
for k, r in enumerate(range(B1, B2+1)):
    t = BILLS[k] if k < len(BILLS) else (None,)*6; bg = GREY if k % 2 else WHITE
    for c, v, f in zip('ABCDEF', t, (None, None, None, USD, None, 'yyyy-mm-dd')): put(BL, f'{c}{r}', v, 10, c == 'A', 'FF0000CC', YEL, f, h='center' if c in 'EF' else None, box=True)
    BL[f'T{r}'] = f'=IF(OR(N(D{r})=0,E{r}="",F{r}=""),0,IFERROR(CHOOSE(MATCH(E{r},{{"Monthly","Quarterly","Twice a year","Yearly"}},0),1,3,6,12),0))'
    due = lambda ix: f'IF($T{r}=0,0,IF({ix}<{YM(f"$F{r}")},0,IF(MOD({ix}-{YM(f"$F{r}")},$T{r})=0,$D{r},0)))'
    for i in range(12):
        c, h = CL(7+i), CL(23+i)
        put(BL, f'{c}{r}', f'=IF({due(f"({YEAR}*12+{i+1})")}=0,"",$D{r})', 9, bg=bg, fmt='#,##0', h='right', box=True)
        BL[f'{h}{r}'] = f'=IF({c}{r}="","",IF(COUNTIFS({T}$C$3:$C$1002,$B{r},{T}$D$3:$D$1002,$C{r},{T}$G$3:$G$1002,{YEAR},{T}$I$3:$I$1002,{i+1})>0,1,0))'
    put(BL, f'S{r}', f'=IF(T{r}=0,"",SUM(G{r}:R{r}))', 10, True, bg=bg, fmt=USD, h='right', box=True)
    BL[f'U{r}'] = f'=IF({due("($U$3+1)")}=0,"",DAY(F{r})+ROW()/1000)'                                   # due next month, by day
    BL[f'V{r}'] = f'=IF(T{r}=0,"",IF(SUMPRODUCT((MONTH($G$5:$R$5)<=$T$3)*(W{r}:AH{r}=0)*(W{r}:AH{r}<>""))>0,ROW(),""))'  # something not entered
    BL[f'AI{r}'] = f'=IF(V{r}="","",SUMPRODUCT((MONTH($G$5:$R$5)<=$T$3)*(W{r}:AH{r}=0)*(W{r}:AH{r}<>"")))'
rng = f'G{B1}:R{B2}'
BL.conditional_formatting.add(rng, FormulaRule(formula=[f'AND(G{B1}<>"",W{B1}=1)'], stopIfTrue=True, **GOOD))
BL.conditional_formatting.add(rng, FormulaRule(formula=[f'AND(G{B1}<>"",W{B1}=0,MONTH(G$5)<=$T$3)'], stopIfTrue=True, **BAD))
dropdown(BL, f'B{B1}:B{B2}', S + '$B$11:$B$60'); dropdown(BL, f'C{B1}:C{B2}', S + '$L$19:$L$35'); dropdown(BL, f'E{B1}:E{B2}', '"Monthly,Quarterly,Twice a year,Yearly"')
hide(BL, [CL(i) for i in range(20, 36)]); BL.freeze_panes = f'B{B1}'

# ---------- Budget ----------
BG = sheet('🎯 Budget', 'BUDGET  |  The plan against what you really spent', [28, 17, 17, 17, 17, 17, 13, 18], 'H', 'C97B2F')
BG.merge_cells('A2:H2'); put(BG, 'A2', 'Regular bills come from the Bills sheet. In the yellow column add what you plan to spend on everything else, such as repairs and heating.', 9, italic=True, color=INK, wrap=True); BG.row_dimensions[2].height = 20
BG.merge_cells('A3:H3'); put(BG, 'A3', f'="All properties together, "&{YEAR}', 10, True, NAVY)
head(BG, 5, ['Category', 'From your bills', 'Other plans', 'Plan for the year', 'Spent this year', 'Left to spend', 'Used', 'What it means'])
PLAN = {'Heating Fuel': 21000, 'Repairs & Maintenance': 32000, 'Legal & Accounting': 1800, 'Other Expense': 6000, 'Capital Improvements': 15000}
cats = list(range(22, 37)) + [40, 41]
for k, src in enumerate(cats):
    r = 6 + k; bg = GREY if k % 2 else WHITE; ty = 'Expense' if src < 40 else 'Principal/Capital'; g = f'{S}$G${src}'
    put(BG, f'A{r}', f'=IF({g}="","",{g})', 10, True, NAVY, PALE, box=True)
    put(BG, f'B{r}', f'=IF(A{r}="",0,SUMIFS({L}$S${B1}:$S${B2},{L}$C${B1}:$C${B2},A{r}))', bg=bg, fmt=USD, h='right', box=True)
    put(BG, f'C{r}', PLAN.get((EXP + ['Mortgage Principal', 'Capital Improvements'])[k]), color='FF0000CC', bg=YEL, fmt=USD, h='right', box=True)
    put(BG, f'D{r}', f'=B{r}+N(C{r})', 10, True, bg=bg, fmt=USD, h='right', box=True)
    put(BG, f'E{r}', f'=IF(A{r}="",0,SUMIFS({T}$F$3:$F$1002,{T}$B$3:$B$1002,"{ty}",{T}$D$3:$D$1002,A{r},{T}$G$3:$G$1002,{YEAR}))', bg=bg, fmt=USD, h='right', box=True)
    put(BG, f'F{r}', f'=D{r}-E{r}', bg=bg, fmt='$#,##0;[Red]-$#,##0;$0', h='right', box=True)
    put(BG, f'G{r}', f'=IF(D{r}=0,"",E{r}/D{r})', bg=bg, fmt='0%', h='right', box=True)
    put(BG, f'H{r}', f'=IF(AND(D{r}=0,E{r}=0),"",IF(D{r}=0,"No plan yet",IF(E{r}>D{r}*1.02,"Over the plan","On plan")))', 10, True, bg=bg, h='center', box=True)
for c, v, f in (('A', 'TOTAL', None), ('B', '=SUM(B6:B22)', USD), ('C', '=SUM(C6:C22)', USD), ('D', '=SUM(D6:D22)', USD), ('E', '=SUM(E6:E22)', USD), ('F', '=D23-E23', '$#,##0;-$#,##0;$0'), ('G', '=IF(D23=0,"",E23/D23)', '0%'), ('H', None, None)): put(BG, f'{c}23', v, 10, True, WHITE, NAVY, f, h='right' if c != 'A' else None, box=True)
BG.conditional_formatting.add('H6:H22', FormulaRule(formula=['OR($H6="Over the plan",$H6="No plan yet")'], **BAD)); BG.conditional_formatting.add('H6:H22', FormulaRule(formula=['$H6="On plan"'], **GOOD))
BG.merge_cells('A24:H24'); put(BG, 'A24', '"Over the plan" means more than 2% above it. The last two lines (loan principal and big upgrades) take cash but are not yearly expenses.', 9, italic=True, color=INK, wrap=True); BG.row_dimensions[24].height = 20
bc = BarChart(); bc.type = 'bar'; bc.title = 'Plan and spent ($)'; bc.height = 12; bc.width = 27; bc.gapWidth = 50
bc.add_data(Reference(BG, min_col=4, max_col=5, min_row=5, max_row=22), titles_from_data=True); bc.set_categories(Reference(BG, min_col=1, min_row=6, max_row=22))
def style(ch, cols, names):
    for s, col, n in zip(ch.series, cols, names): s.graphicalProperties.solidFill = col; s.graphicalProperties.line.solidFill = col; s.tx = SeriesLabel(v=n)
    ch.x_axis.delete = ch.y_axis.delete = False; ch.y_axis.numFmt = ch.y_axis.number_format = '$#,##0'; ch.legend.position = 'b'
style(bc, ('B8C4D6', '1A5BB5'), ('Plan for the year', 'Spent')); bc.x_axis.scaling.orientation = 'maxMin'; bc.y_axis.crosses = 'max'; BG.add_chart(bc, 'A26'); BG.freeze_panes = 'B6'

# ---------- Overview ----------
OV = sheet('🏠 Overview', '=' + S + '$B$4&"  |  Overview"', [28, 14, 22, 20, 3, 18, 26, 22, 22], 'I', '1A5BB5')
OV.row_dimensions[1].height = 40; OV['A1'].font = Font(name='Arial', size=16, bold=True, color=WHITE)
put(OV, 'A3', 'Month to show ▼', 11, True, NAVY, PALE, h='center', box=True); put(OV, 'B3', 'December', 11, True, 'FF0000CC', YEL, h='center', box=True); dropdown(OV, 'B3', f'"{MONTHS}"')
put(OV, 'C3', '=' + YEAR, 11, True, NAVY, h='left'); OV.merge_cells('F3:I3'); put(OV, 'F3', 'New here? Start with the How To Use sheet. Nothing is typed on this page except the month.', 9, italic=True, color=INK, h='right')
OV['K3'] = f'=IFERROR(MATCH(B3,{IDX},0),12)'; OV['K4'] = f'={YEAR}*12+K3'; OV['K5'] = f'=DATE({YEAR},K3,1)'
OV.row_dimensions[3].height = 24
sm = lambda ty, op='': f'SUMIFS({T}$F$3:$F$1002,{T}$B$3:$B$1002,"{ty}",{T}$G$3:$G$1002,{YEAR},{T}$I$3:$I$1002,"{op}"&$K$3)'
CARDS = [('RENT DUE THIS MONTH', f'=SUM({R}$Y${R1}:$Y${R2})', NAVY, 'A', 5), ('RENT RECEIVED THIS MONTH', f'=INDEX({R}$M$4:$X$4,$K$3)', TEAL, 'C', 5), ('STILL OWED BY TENANTS', f'=SUMIF({R}$K${R1}:$K${R2},">0")', 'FFB45309', 'F', 5), ('SPENT THIS MONTH', '=' + sm('Expense'), 'FFC62828', 'H', 5),
         ('PROFIT THIS MONTH', f'={sm("Income")}-{sm("Expense")}', SITE, 'A', 8), ('PROFIT THIS YEAR SO FAR', f'={sm("Income", "<=")}-{sm("Expense", "<=")}', SITE, 'C', 8), ('CASH LEFT THIS YEAR SO FAR', f'={sm("Income", "<=")}-{sm("Expense", "<=")}-{sm("Principal/Capital", "<=")}', SITE, 'F', 8), ('THINGS TO CHECK', f'=COUNTIF({T}$K$3:$K$1002,"⚠*")+COUNTIF({W}$L$4:$L$51,"⚠*")', 'FFB45309', 'H', 8)]
nxt = {'A': 'B', 'C': 'D', 'F': 'G', 'H': 'I'}
for l, f, col, c, r in CARDS:
    n = nxt[c]
    OV.merge_cells(f'{c}{r}:{n}{r}'); OV.merge_cells(f'{c}{r+1}:{n}{r+1}')
    put(OV, f'{c}{r}', l, 9, True, WHITE, col, h='center', box=True); put(OV, f'{c}{r+1}', f, 18, True, col, 'FFF8FAFC', '0' if 'CHECK' in l else '$#,##0;-$#,##0;$0', h='center', box=True)
    for x in (OV[f'{n}{r}'], OV[f'{n}{r+1}']): x.border = BOX
    OV.row_dimensions[r].height = 18; OV.row_dimensions[r+1].height = 34
OV.row_dimensions[4].height = OV.row_dimensions[7].height = 8
def block(row, start, title, heads, key, fn, cols, n, small, empty, fmts):
    """A short list: the n smallest or largest keys in a hidden helper column, looked up row by row."""
    a, z = CL(start), CL(start+3); OV.merge_cells(f'{a}{row}:{z}{row}'); put(OV, f'{a}{row}', title, 10, True, WHITE, NAVY, h='left').alignment = Alignment(horizontal='left', vertical='center', indent=1); OV.row_dimensions[row].height = 22
    head(OV, row+1, heads, start, 'FF5B6B82'); OV.row_dimensions[row+1].height = 18
    for k in range(1, n+1):
        r = row + 1 + k; pos = f'MATCH({small}({key},{k}),{key},0)'
        for i, (c, f) in enumerate(zip(cols, fmts)):
            e = f'IFERROR(INDEX({c},{pos})&"","")' if f is None else f'IFERROR(INDEX({c},{pos}),"")'
            if k == 1 and i == 0: e = f'IF(COUNT({key})=0,"{empty}",{e})'
            put(OV, f'{CL(start+i)}{r}', '=' + e, 10, i == 0, NAVY if i == 0 else 'FF000000', GREY if k % 2 == 0 else WHITE, f, h='right' if f and 'yy' not in f else ('center' if i else None), box=True)
col = lambda sh, c, a, b: f'{sh}${c}${a}:${c}${b}'
rc, bc_ = (lambda c: col(R, c, R1, R2)), (lambda c: col(L, c, B1, B2))
block(11, 1, f'="WHO OWES RENT:  "&COUNT({rc("Z")})', ['Property', 'Unit', 'Tenant', 'Owes'], rc('Z'), 0, [rc('A'), rc('B'), rc('C'), rc('K')], 6, 'LARGE', 'Everyone is paid up', [None, None, None, USD])
block(11, 6, f'="BILLS NOT ENTERED YET:  "&COUNT({bc_("V")})', ['Bill', 'Property', 'Months missing', 'Usual amount'], bc_('V'), 0, [bc_('A'), bc_('B'), bc_('AI'), bc_('D')], 6, 'SMALL', 'Nothing is missing', [None, None, '0', USD])
block(20, 1, f'="LEASES ENDING IN THE NEXT 3 MONTHS:  "&COUNT({rc("AA")})', ['Property', 'Unit', 'Tenant', 'Ends'], rc('AA'), 0, [rc('A'), rc('B'), rc('C'), rc('G')], 6, 'SMALL', 'No lease ends soon', [None, None, None, 'mmm d, yyyy'])
block(20, 6, f'="BILLS DUE NEXT MONTH:  "&TEXT(SUMPRODUCT(({bc_("U")}<>"")*{bc_("D")}),"$#,##0")', ['Bill', 'Property', 'Day', 'Amount'], bc_('U'), 0, [bc_('A'), bc_('B'), None, bc_('D')], 6, 'SMALL', 'No bills next month', [None, None, '0', USD])
for k in range(1, 7): OV[f'H{21+k}'] = f'=IFERROR(INT(SMALL({bc_("U")},{k})),"")'
for r in range(4, 52): WO[f'N{r}'] = f'=IF(C{r}="","",IF(OR(RIGHT(H{r},4)="Open",RIGHT(H{r},8)="Progress"),IF(RIGHT(I{r},6)="Urgent",1,IF(RIGHT(I{r},4)="High",2,3))*1000+ROW(),""))'
WO.column_dimensions['N'].hidden = True; wc = lambda c: col(W, c, 4, 51)
block(29, 1, f'="OPEN REPAIRS:  "&COUNT({wc("N")})', ['Property', 'Unit', 'Vendor', 'Priority'], wc('N'), 0, [wc('C'), wc('D'), wc('G'), wc('I')], 6, 'SMALL', 'No open repairs', [None]*4)
lc = BarChart(); lc.type = 'col'; lc.title = 'Income and expenses by month ($)'; lc.height = 7.6; lc.width = 17.2; lc.gapWidth = 60
lc.add_data(Reference(AN, min_col=2, max_col=3, min_row=9, max_row=21), titles_from_data=True); lc.set_categories(Reference(AN, min_col=1, min_row=10, max_row=21)); style(lc, ('1A7A6E', 'E8A08F'), ('Income', 'Expenses')); OV.add_chart(lc, 'F29')
OV.merge_cells('A38:D41'); put(OV, 'A38', 'Things to check: rows marked ⚠ in Transactions (last column) and in Work Orders. Lists show up to six lines; the number in the title counts them all.', 9, italic=True, color=INK, wrap=True)
OV.conditional_formatting.add('D13:D18', FormulaRule(formula=['N(D13)>0'], font=Font(color='FF9A3412', bold=True)))
OV.conditional_formatting.add('D22:D27', FormulaRule(formula=['AND(ISNUMBER(D22),D22<$K$5)'], **BAD))
OV.column_dimensions['K'].hidden = True; OV.page_setup.fitToHeight = 1; OV.freeze_panes = 'A4'
MO['E2'] = f'={O}$B$3'

# ---------- Order, and the how-to page for the whole set ----------
order = ['🏠 Overview', '📖 How To Use', '⚙️ Setup', '📝 Transactions', '💵 Rent Tracker', '🧾 Bills', '🎯 Budget', '📊 Annual Dashboard', '📅 Monthly Dashboard', '🏘️ Property Dashboard', '🏙️ Bronx Comparison', '🔧 Work Orders', '✅ To-Do List', '🚗 Mileage Tracker', '💰 Investment Calc']
assert sorted(order) == sorted(wb.sheetnames); wb._sheets = [wb[n] for n in order]
for m in list(HOW.merged_cells.ranges): HOW.unmerge_cells(str(m))
for row in HOW['A1:H60']:
    for c in row: c.value = None; c.fill = PatternFill(); c.border = Border()
for i in range(1, 9): HOW.column_dimensions[CL(i)].width = 15
HOW.merge_cells('A1:H1'); put(HOW, 'A1', 'HOW TO USE THIS FILE', 14, True, WHITE, NAVY, h='center'); HOW.row_dimensions[1].height = 34
STEPS = [('FIRST TIME, ABOUT 20 MINUTES', None),
 ('1.  ⚙️ Setup', 'Set the year. List your properties and how many units each has. Rename categories if you like, but keep rent in the first income row.'),
 ('2.  💵 Rent Tracker', 'One row for each apartment: tenant, rent, when the rent started and when the lease ends.'),
 ('3.  🧾 Bills', 'One row for each regular bill: mortgage, tax, insurance, water. Pick how often it comes.'),
 ('4.  🎯 Budget', 'Add what you plan to spend on everything else, such as repairs and heating.'),
 ('EVERY WEEK OR MONTH', None),
 ('5.  📝 Transactions', 'The only place where you type money. Log each rent payment (with its unit) and each bill. Rent did not change? Copy last month\'s rent rows and change the date. Mortgage: interest is an Expense, principal is Principal/Capital. The Check column tells you when something does not fit.'),
 ('6.  🏠 Overview', 'Pick the month. See who owes rent, which bills are missing, what is due next month, which leases end soon and how much is left.'),
 ('7.  🔧 Work Orders, ✅ To-Do, 🚗 Mileage', 'Repairs, tasks and trips. When you pay for a repair, add it in Transactions with its number, for example WO-004. The IRS mileage rate is picked by the date of the trip.'),
 ('WHEN YOU WANT THE FULL PICTURE', None),
 ('📊 Annual, 📅 Monthly, 🏘️ Property', 'Income, expenses, profit and margin for the year, for one month and for each building. Annual also shows the cash left after loan principal and big upgrades.'),
 ('🏙️ Bronx Comparison', 'What a building costs per unit, next to the average that Bronx owners reported to the city.'),
 ('💰 Investment Calc', 'Cap rate, cash flow and cash-on-cash return for a property you think of buying.'),
 ('CLEAN START', None),
 ('Remove the sample data', f'Transactions: select A3 to F{last} and press Delete, then the same for J3 to J{last}. Then clear the yellow cells in Rent Tracker, Bills and Budget, and the samples in Setup, Work Orders, To-Do and Mileage. Do not delete whole rows or columns: the formulas live there.'),
 ('Room', 'Up to 50 properties, 120 rent rows, 60 bills and 1,000 entries. Use a new copy for each year, and write old debts in "Owed from last year".')]
r = 3
for t, x in STEPS:
    if x is None:
        r += 0 if r == 3 else 1; HOW.merge_cells(f'A{r}:H{r}'); put(HOW, f'A{r}', t, 10, True, WHITE, TEAL); HOW.row_dimensions[r].height = 20
    else:
        HOW.merge_cells(f'A{r}:C{r}'); HOW.merge_cells(f'D{r}:H{r}'); put(HOW, f'A{r}', t, 11, True, NAVY, PALE, wrap=True); put(HOW, f'D{r}', x, 10, wrap=True); HOW.row_dimensions[r].height = 8 + 14 * max(1, -(-len(x) // 78))
        for c in 'ABCDEFGH': HOW[f'{c}{r}'].border = Border(bottom=thin)
    r += 1
HOW.merge_cells(f'A{r+1}:H{r+2}'); put(HOW, f'A{r+1}', 'Yellow cells are for you; the rest is automatic. This file is for your own records. It is not tax, legal or accounting advice; check the numbers with your accountant. Made by DoryAngel, www.doryangel.com', 9, italic=True, color=INK, wrap=True)
