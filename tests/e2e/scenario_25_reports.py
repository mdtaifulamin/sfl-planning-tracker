# Custom reports (sub-tabs): template → calculated column → group → rename → share → Excel (read back, total = screen); a user the report is not
# shared with is refused by its address; two editors → "Changed by X" banner; read-only user sees "View only – not saved"; ÷0 shows "–";
# the grey "waiting for database update" pill before the SQL; charts, KPI, Flow and the "How was this made?" drawer. Screenshots of the builder,
# a table report and a chart report go to /home/claude/meeting/shots/ (when that folder exists). "This month: forecast vs shipped" on the Forecast
# tab: KPI cards equal hand-worked figures of a plan + shipped file dated around today (Dhaka day), and its Excel Summary holds the same.
import os, tempfile, json, datetime, calendar
from zoneinfo import ZoneInfo
from openpyxl import load_workbook, Workbook
from common import save_so, sign_in

SHOTS = '/home/claude/meeting/shots'

def _shot(page, name):
    if os.path.isdir(SHOTS): page.screenshot(path=os.path.join(SHOTS, name))

def _db(page, body, arg=None):
    """run `body` (JS using `db` and `arg`) against the app's own data store"""
    return page.evaluate("async ([body, arg]) => { const { db } = await import('./src/browser/db.js'); return await (new Function('db', 'arg', `return (async () => { ${body} })()`))(db, arg); }", [body, arg])

def _users(page):
    """ann (read & write, can build), bob (read & write, cannot build), vic (read only); returns their ids"""
    return _db(page, """
      const ids = {};
      for (const [email, role] of [['ann@sfl.com', 'editor'], ['bob@sfl.com', 'editor'], ['vic@sfl.com', 'viewer']])
        ids[email.split('@')[0]] = (await db.adminUser('create', { email, name: email.split('@')[0].replace(/^./, (c) => c.toUpperCase()), role, password: 'abcdefgh' })).userId;
      await db.adminUser('set-role', { userId: ids.ann, can_build: true });
      return ids;""")

def _switch(page, base, email):
    page.goto(base + '#/orders'); page.wait_for_selector('button.signout')
    page.click('button.signout'); page.wait_for_selector('form#login')
    sign_in(page, base, email)

def _report(page, title, blocks, shared=(), tab='shipments'):
    return _db(page, "return (await db.saveReport({ tab: arg.tab, title: arg.title, sharedWith: arg.shared, recipe: { v: 1, blocks: arg.blocks } })).id",
               {'tab': tab, 'title': title, 'shared': list(shared), 'blocks': blocks})

def _num(text):
    return float(text.replace(',', '').strip())

PLAN_HEAD = ['SEASON', 'SO NO', 'PO No', 'Destination', 'Style No', 'Material description', 'Style Name', 'Order Qty', 'Actual IHOD', 'Proposed IHOD', 'Ex-factory date', 'TR & SHO NO', 'Remarks', 'Comments']

def _plan_file():
    """a small buyer plan for SO-3525: two weeks, three destinations (the "Open qty by country × ship week" template reads it)"""
    wb = Workbook(); ws = wb.active; ws.title = 'Ex-factory for all SFL'; ws.append(PLAN_HEAD)
    d = datetime.datetime
    for po, dest, qty, ihod in [(4901977291, 'CAN Sea 40', 45, d(2026, 12, 29)), (4901977291, 'USA Sea 50', 2139, d(2026, 12, 29)),
                                (4901977291, 'AG Sea 20', 2969, d(2027, 1, 5)), (4901977292, 'AG Sea 10', 7440, d(2027, 1, 5))]:
        ws.append(['S27SU', 'SO-3525', po, dest, 50566736, 1, 'Paddy Pro X', qty, ihod, ihod, None, None, None, None])
    path = os.path.join(tempfile.mkdtemp(), 'Ex-factory plan.xlsx'); wb.save(path)
    return path

def check_reports_template_calc_group_rename_share_excel(page, base, fx):
    save_so(page, base, fx)
    _users(page)
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file()); page.wait_for_selector('#plan-result:has-text("Saved 4 lines")')
    page.wait_for_selector('.rep-strip .rep-new')
    assert page.inner_text('.rep-strip .rep-tab.on') == 'Shipments file', 'built-in view first and selected'
    page.click('.rep-strip .rep-new')
    page.wait_for_selector('.rep-template[data-template="blank"]')
    assert page.locator('.rep-template').count() == 8, 'the 7 templates + Blank'
    page.click('[data-template="open-qty-country-week"]')
    page.wait_for_selector('.rep-preview table.rep-table tr.grand')
    # calculated column: chips, live result on 3 rows, plain error with "did you mean"
    page.click('details.rep-sec[data-sec="calc"] > summary')
    page.click('#rep-add-calc')
    box = page.locator('textarea.rep-calc-formula').last
    box.fill('DIVIDE([Order qty],[Order qtx])')
    assert 'did you mean [Order qty]' in page.inner_text('.rep-calc-err'), page.inner_text('.rep-calc-err')
    box.fill('')
    page.click('.rep-chips .rep-chip-btn:text-is("Order qty")')
    assert box.input_value() == '[Order qty]'
    box.fill('[Order qty]*2')
    page.locator('input.rep-calc-label').last.fill('Double qty')
    page.wait_for_selector('.rep-calc-result li')
    assert page.locator('.rep-calc-result li').count() == 3, 'result on 3 rows'
    page.wait_for_selector('.rep-preview th[data-key="c1"]')
    # group: one level (ship week) instead of two
    page.click('details.rep-sec[data-sec="group"] > summary')
    page.select_option('#rep-group-1', '')
    page.wait_for_function("() => ![...document.querySelectorAll('.rep-preview tr.sub')].some((r) => r.dataset.level === '2')")
    subs = page.locator('.rep-preview tr.sub')
    assert subs.count() >= 1 and 'Total 28 Dec 2026' in subs.first.inner_text(), subs.first.inner_text()
    page.evaluate('scrollTo(0, 0)'); page.locator('.rep-panel').evaluate('e => { e.scrollTop = 0; }')
    _shot(page, 'builder.png')
    # name (near-duplicate warning) and save
    page.fill('#rep-name', 'Open qty test'); page.click('#rep-save')
    page.wait_for_function("document.querySelector('.rep-status').innerText.startsWith('Saved')")
    assert '&edit=1' in page.url and '?r=' in page.url
    # rename from the ⋯ menu
    page.goto(page.url.replace('&edit=1', '')); page.wait_for_selector('.rep-view table.rep-table')
    assert page.inner_text('#top nav a.active') == 'Shipments file', 'a report keeps its tab lit'
    page.click('.rep-strip .rep-more'); page.wait_for_selector('.rep-menu')
    assert 'Owner: planner@sfl.com' in page.inner_text('.rep-menu')
    page.click('.rep-menu .mi-rename'); page.fill('.rep-ask input', 'Open qty by week'); page.click('.rep-ask .rep-ok')
    page.wait_for_selector('.rep-strip .rep-tab.on:text-is("Open qty by week")')
    # share with Ann (name picker)
    page.click('.rep-strip .rep-more'); page.click('.rep-menu .mi-share')
    page.fill('.rep-share-dlg .rep-share-input', 'An'); page.keyboard.press('Enter')
    assert 'Ann' in page.inner_text('.rep-share-dlg .rep-share-chips')
    page.click('.rep-share-dlg .rep-ok'); page.wait_for_selector('.rep-share-dlg', state='detached')
    shared = _db(page, "return (await db.listReports()).reports.map((r) => [r.title, r.sharedWith.length])")
    assert ['Open qty by week', 1] in shared, shared
    # near-duplicate name warning in the builder of a new report
    page.goto(base + '#/shipments?r=new'); page.click('[data-template="blank"]')
    page.fill('#rep-name', 'open qty by weak')
    page.wait_for_selector('.rep-near'); assert 'Open qty by week' in page.inner_text('.rep-near')
    page.click('.rep-done'); page.click('.rep-ask .rep-ok')
    # Excel: the grand total of Order qty equals the screen
    page.click('.rep-strip a.rep-tab:text-is("Open qty by week")'); page.wait_for_selector('.rep-view tr.grand')
    cols = page.locator('.rep-view table.rep-table thead th').evaluate_all('ths => ths.map((t) => t.dataset.key)')
    qi = cols.index('orderQty')
    screen = _num(page.locator('.rep-view tr.grand > *').nth(qi).inner_text())
    assert 'Data as of' in page.inner_text('.rep-stamp') and 'rows' in page.inner_text('.rep-stamp')
    rows_before = page.locator('.rep-view tr.r:visible').count()
    page.click('.rep-view .rep-fold-all')
    assert page.locator('.rep-view tr.r:visible').count() == 0 < rows_before, 'groups fold'
    assert page.locator('.rep-view tr.sub:visible').count() >= 2
    _shot(page, 'table-report.png')
    page.locator('.rep-view tr.sub .rep-fold').first.click()
    assert page.locator('.rep-view tr.r:visible').count() > 0, 'one group unfolds'
    with page.expect_download() as dl:
        page.click('.rep-excel')
    out = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(out)
    assert dl.value.suggested_filename == 'Open qty by week.xlsx', dl.value.suggested_filename
    ws = load_workbook(out, data_only=True).worksheets[0]   # the cached results of the SUBTOTAL formulas
    rows = list(ws.iter_rows(values_only=True))
    head = next(i for i, r in enumerate(rows) if 'Order qty' in r)
    gi = next(i for i in range(head, len(rows)) if rows[i][0] == 'Grand total')
    grand = rows[gi]
    qc = rows[head].index('Order qty')
    assert abs(grand[qc] - screen) < 1e-6, (grand, screen)
    # subtotals are SUBTOTAL formulas: the detail rows alone add up to the grand total
    fx_ws = load_workbook(out).worksheets[0]
    kinds = [str(r[0].value or '') for r in fx_ws.iter_rows(min_row=head + 2, max_row=gi + 1)]
    detail = sum(rows[head + 1 + k][qc] or 0 for k, label in enumerate(kinds) if not label.startswith('Total') and label != 'Grand total')
    assert abs(detail - screen) < 1e-6, (detail, screen)
    assert str(fx_ws.cell(gi + 1, qc + 1).value).startswith('=SUBTOTAL(9,'), fx_ws.cell(gi + 1, qc + 1).value
    assert any(str(r[0]).startswith('Data as of') for r in rows if r[0]), 'stamp'
    assert any(str(r[0]).startswith('Downloaded by planner@sfl.com') for r in rows if r[0]), 'footer'
    assert 'Double qty' in rows[head]
    assert abs(screen - (45 + 2139 + 2969 + 7440)) < 1e-6, screen

def check_reports_refused_by_url_and_view_only_for_read_only(page, base, fx):
    save_so(page, base, fx)
    ids = _users(page)
    rid = _report(page, 'For Vic', [{'id': 'b1', 'kind': 'table', 'size': 'L', 'dataset': 'orderLines', 'columns': [{'key': 'styleName'}, {'key': 'qty'}], 'group': ['styleName'], 'grandTotal': True}], shared=[ids['vic']])
    # Bob: not shared, cannot build → refused by address, no strip at all
    _switch(page, base, 'bob@sfl.com')
    page.goto(base + f'#/shipments?r={rid}'); page.wait_for_selector('.rep-refused')
    assert 'not shared with you' in page.inner_text('.rep-refused')
    assert page.locator('.rep-view').count() == 0
    page.goto(base + '#/shipments'); page.wait_for_selector('h1:has-text("Shipments file")'); page.wait_for_timeout(300)
    assert page.locator('.rep-strip').count() == 0, 'no reports and cannot build: no strip'
    # Vic (read only): sees it, "View only – not saved", no Edit / New report; a ▾ filter works but is not saved
    _switch(page, base, 'vic@sfl.com')
    page.goto(base + '#/shipments'); page.wait_for_selector('.rep-strip a.rep-tab:text-is("For Vic")')
    assert page.locator('.rep-strip .rep-new').count() == 0
    page.click('.rep-strip a.rep-tab:text-is("For Vic")'); page.wait_for_selector('.rep-view tr.grand')
    assert page.inner_text('.rep-viewonly') == 'View only – not saved'
    assert page.locator('.rep-edit').count() == 0
    page.goto(base + f'#/shipments?r={rid}&edit=1'); page.wait_for_selector('.rep-view tr.grand')
    assert page.locator('.rep-builder').count() == 0, 'read-only users never build'
    before = page.locator('.rep-view tr.sub').count()
    page.click('.rep-view th[data-key="styleName"] .filter-btn'); page.wait_for_selector('.f-menu')
    page.click('.f-menu .f-all input'); page.locator('.f-menu .f-list label input[data-key]').first.check(); page.click('.f-menu .f-apply')
    page.wait_for_function(f"document.querySelectorAll('.rep-view tr.sub').length === 1")
    assert before > 1 and '1 filter' in page.inner_text('.rep-stamp')
    saved = _db(page, "return ((await db.listReports()).reports[0].recipe.blocks[0].filters ?? []).length")
    assert saved == 0, 'viewer filters are never saved'
    # the owner unticks Ann's "Can build reports": her "+ New report" goes
    _switch(page, base, 'planner@sfl.com')
    page.goto(base + '#/settings'); page.wait_for_selector(f'input.can-build[data-user="{ids["ann"]}"]')
    page.uncheck(f'input.can-build[data-user="{ids["ann"]}"]'); page.wait_for_timeout(300)
    _switch(page, base, 'ann@sfl.com')
    page.goto(base + '#/shipments'); page.wait_for_selector('h1:has-text("Shipments file")'); page.wait_for_timeout(300)
    assert page.locator('.rep-new').count() == 0

def check_reports_two_editors_changed_banner(page, base, fx):
    save_so(page, base, fx)
    rid = _report(page, 'Shared edit', [{'id': 'b1', 'kind': 'table', 'size': 'L', 'dataset': 'orderLines', 'columns': [{'key': 'styleName'}, {'key': 'qty'}]}])
    page.goto(base + '#/orders'); page.wait_for_selector('h1:has-text("Orders")')
    with page.expect_popup() as pop:                       # a second tab of the same browser (same data, same sign-in)
        page.evaluate("window.open(location.href)")
    other = pop.value; other.set_default_timeout(8000)
    for p in (page, other):
        p.goto(base + f'#/shipments?r={rid}&edit=1'); p.wait_for_selector('.rep-preview table.rep-table')
    page.fill('#rep-name', 'Shared edit A'); page.click('#rep-save')
    page.wait_for_function("document.querySelector('.rep-status').innerText.startsWith('Saved')")
    other.fill('#rep-name', 'Shared edit B'); other.click('#rep-save')
    other.wait_for_selector('.rep-changed')
    assert 'Changed by planner@sfl.com' in other.inner_text('.rep-changed')
    other.click('.rep-savecopy')
    other.wait_for_function("document.querySelector('.rep-status').innerText.includes('as a copy')")
    titles = sorted(_db(other, "return (await db.listReports()).reports.map((r) => r.title)"))
    assert titles == ['Shared edit A', 'Shared edit B (copy)'], titles
    other.close()

def check_reports_div0_shows_dash(page, base, fx):
    save_so(page, base, fx)
    calc = [{'id': 'c1', 'label': 'Qty per cut', 'formula': 'DIVIDE([k:qty],[k:cut])', 'fmt': 'dec2'}]
    rid = _report(page, 'Div zero', [
        {'id': 'b1', 'kind': 'kpi', 'size': 'S', 'dataset': 'orderLines', 'calc': calc, 'kpi': {'measure': 'c1', 'agg': None, 'label': 'Qty per cut'}},
        {'id': 'b2', 'kind': 'table', 'size': 'L', 'dataset': 'orderLines', 'columns': [{'key': 'styleName'}, {'key': 'qty'}, {'key': 'cut'}, {'key': 'c1'}], 'calc': calc, 'grandTotal': True}])
    page.goto(base + f'#/shipments?r={rid}'); page.wait_for_selector('.rep-view td.div0')
    cell = page.locator('.rep-view td.div0').first
    assert cell.inner_text() == '–' and cell.get_attribute('title') == 'divided by zero'
    assert page.inner_text('.rep-kpi .dc-big') == '–'
    assert 'divided by zero' in page.inner_text('.rep-view .rep-foot')

def check_reports_waiting_pill_before_the_database_update(page, base, fx):
    sign_in(page, base)
    page.evaluate("async () => { const { db } = await import('./src/browser/db.js'); db.listReports = async () => ({ notReady: true }); }")
    page.goto(base + '#/shipments'); page.wait_for_selector('.rep-wait-pill')
    assert page.inner_text('.rep-strip') == 'Reports – waiting for database update'
    assert page.locator('.rep-new, .rep-tab').count() == 0
    assert page.locator('h1:has-text("Shipments file")').count() == 1
    page.goto(base + '#/today'); page.wait_for_selector('.rep-wait-pill')
    page.goto(base + '#/shipments?r=new'); page.wait_for_selector('.notice.warn')
    assert 'database update' in page.inner_text('.rep-body')

def check_reports_charts_kpi_flow_and_drill_drawer(page, base, fx):
    save_so(page, base, fx)
    rid = _report(page, 'Charts', [
        {'id': 'k1', 'kind': 'kpi', 'size': 'S', 'dataset': 'orderLines', 'kpi': {'measure': 'qty', 'agg': 'sum', 'label': 'Order qty'}},
        {'id': 'k2', 'kind': 'kpi', 'size': 'S', 'dataset': 'orderLines', 'kpi': {'measure': 'poNo', 'agg': 'countDistinct', 'label': 'POs'}},
        {'id': 'k3', 'kind': 'kpi', 'size': 'S', 'dataset': 'fabricBooking', 'kpi': {'measure': 'required', 'agg': 'sum', 'label': 'Fabric required'}},
        {'id': 'n1', 'kind': 'note', 'size': 'S', 'text': 'Week figures for the Monday meeting.\nAllocated = split over lines.'},
        {'id': 'c1', 'kind': 'bar', 'size': 'M', 'dataset': 'orderLines', 'title': 'Order qty by style', 'chart': {'x': 'styleName', 'series': ['qty', 'cutBalance']}},
        {'id': 'c2', 'kind': 'pie', 'size': 'M', 'dataset': 'orderLines', 'title': 'Share of order qty by style', 'chart': {'x': 'styleName', 'series': ['qty']}},
        {'id': 'f1', 'kind': 'flow', 'size': 'L', 'dataset': 'orderLines', 'title': 'Order → cut → sew', 'flow': {'stages': ['qty', 'cut', 'sew']}},
    ], tab='today')
    page.goto(base + f'#/today?r={rid}'); page.wait_for_selector('.rep-view .chart-bar svg')
    page.wait_for_selector('.rep-view .chart-flow svg')
    assert page.locator('.rep-view .rep-kpi').count() == 3
    assert page.locator('.rep-view .chart-bar table.sr-only').count() == 1, 'hidden table for screen readers'
    assert 'mixed units' in page.inner_text('.rep-block[data-block="k3"]'), 'a sum over kg / m shows "mixed units"'
    page.wait_for_timeout(300)
    _shot(page, 'chart-report.png')
    # "Show as table" and back
    page.click('.rep-block[data-block="c1"] .rep-show-table')
    assert page.locator('.rep-block[data-block="c1"] .rep-chart-table tbody tr').count() >= 2
    # ⓘ on a category → the drawer with formula, filters, rows and "Open SO"
    page.locator('.rep-block[data-block="c1"] .rep-chart-table tbody tr').first.locator('button.rep-i').click()
    page.wait_for_selector('dialog.rep-drawer[open]')
    txt = page.inner_text('dialog.rep-drawer')
    assert 'Sum of Order qty' in txt and 'Filters' in txt and 'none' in txt, txt[:400]
    n = int(page.get_attribute('dialog.rep-drawer dd[data-rows]', 'data-rows'))
    assert n >= 1 and page.locator('dialog.rep-drawer tbody tr').count() == min(n, 50)
    assert page.locator('dialog.rep-drawer a.rep-open-so').count() >= 1
    page.keyboard.press('Escape'); page.wait_for_selector('dialog.rep-drawer', state='detached')
    # a bar of the chart drills too
    page.click('.rep-block[data-block="c1"] .rep-show-table')
    page.locator('.rep-block[data-block="c1"] .rep-drillable').first.click()
    page.wait_for_selector('dialog.rep-drawer[open]'); page.keyboard.press('Escape')
    # KPI ⓘ
    page.click('.rep-block[data-block="k1"] button.rep-i'); page.wait_for_selector('dialog.rep-drawer[open]')
    assert 'Sum of Order qty' in page.inner_text('dialog.rep-drawer')
    page.keyboard.press('Escape')
    # the ⋯ menu: move ← / → changes the strip order
    _report(page, 'Second', [{'id': 'b1', 'kind': 'note', 'size': 'L', 'text': 'x'}], tab='today')
    page.goto(base + '#/today'); page.wait_for_selector('.rep-strip a.rep-tab:text-is("Second")')
    names = lambda: page.locator('.rep-strip a.rep-tab[data-id]').all_inner_texts()
    assert names() == ['Charts', 'Second'], names()
    page.locator('.rep-tabwrap', has=page.locator('a:text-is("Second")')).locator('.rep-more').click()
    page.click('.rep-menu .mi-left'); page.wait_for_function("document.querySelector('.rep-strip a.rep-tab[data-id]')?.innerText === 'Second'")
    # phones: one column, the strip scrolls sideways
    page.set_viewport_size({'width': 390, 'height': 800})
    page.goto(base + f'#/today?r={rid}'); page.wait_for_selector('.rep-view .chart-bar svg')
    xs = page.locator('.rep-view .rep-block').evaluate_all('bs => bs.map((b) => Math.round(b.getBoundingClientRect().left))')
    assert len(set(xs)) == 1, xs
    assert page.locator('.rep-strip').evaluate("e => getComputedStyle(e).overflowX") == 'auto'


def _month_files(today):
    """a buyer plan and a shipped file for SO-3525 (PO 4901977291) dated around `today` (the Dhaka day): in the month on the 1st, today and
    the last day; out of it the day before the 1st and the day after the last. Returns (plan path, shipped path, expected KPI figures)."""
    D = datetime.datetime
    first = today.replace(day=1)
    last = today.replace(day=calendar.monthrange(today.year, today.month)[1])
    before, after = first - datetime.timedelta(days=1), last + datetime.timedelta(days=1)
    plan = [('AG Sea 10', 300, first), ('AG Sea 20', 200, today), ('AG Sea 30', 500, last), ('AG Sea 40', 888, before), ('AG Sea 50', 999, after)]
    wb = Workbook(); ws = wb.active; ws.title = 'Ex-factory for all SFL'; ws.append(PLAN_HEAD)
    for dest, qty, day in plan:
        dt = D(day.year, day.month, day.day)
        ws.append(['S27SU', 'SO-3525', 4901977291, dest, 50566736, 1, 'Paddy Pro 9102', qty, dt, dt, None, None, None, None])
    plan_path = os.path.join(tempfile.mkdtemp(), 'Ex-factory plan.xlsx'); wb.save(plan_path)
    shipped = [(first, 4901977291, 'Paddy Pro 9102', 120), (today, 4901977291, 'Paddy Pro 9102', 80), (before, 4901977291, 'Paddy Pro 9102', 444),
               (first, 'ZZ99', 'Mystery', 7)]
    if today < last: shipped.append((today + datetime.timedelta(days=1), 4901977291, 'Paddy Pro 9102', 555))   # after today: not counted
    wb = Workbook(); ws = wb.active; ws.title = 'Sheet1'
    ws.append(['Daily shipped report']); ws.append([]); ws.append(['Dispatch Date', 'Buyer PO', 'Article', 'Qty Shipped', 'Extra Qty', 'Short Shipment'])
    for day, po, style, qty in shipped: ws.append([D(day.year, day.month, day.day), po, style, qty, 0, 0])
    ship_path = os.path.join(tempfile.mkdtemp(), 'Shipped daily.xlsx'); wb.save(ship_path)
    forecast = sum(q for _, q, d in plan if (d.year, d.month) == (today.year, today.month))
    due = sum(q for _, q, d in plan if (d.year, d.month) == (today.year, today.month) and d <= today)
    done = sum(q for d, _, _, q in shipped if (d.year, d.month) == (today.year, today.month) and d <= today)
    return plan_path, ship_path, {'forecast': forecast, 'due': due, 'shipped': done, 'pct': done / due, 'behind': due - done}

def check_reports_this_month_forecast_vs_shipped(page, base, fx):
    today = datetime.datetime.now(ZoneInfo('Asia/Dhaka')).date()   # the browser runs in Dhaka time; the report's "today" is that day
    plan_path, ship_path, want = _month_files(today)
    assert want['forecast'] == 1000 and want['shipped'] == 207, want   # 300 + 200 + 500; 120 + 80 + 7 (Not in app)
    save_so(page, base, fx)
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', plan_path); page.wait_for_selector('#plan-result:has-text("Saved 5 lines")')
    page.goto(base + '#/shipped'); page.wait_for_selector('#shipped-file', state='attached')
    page.set_input_files('#shipped-file', ship_path)
    page.wait_for_selector('#mapping'); page.click('#map-apply'); page.wait_for_selector('#check')
    page.click('#save-shipped'); page.wait_for_selector('#shipped-result:has-text("Saved")')
    # the template, on the Forecast tab
    page.goto(base + '#/forecast'); page.wait_for_selector('.rep-strip .rep-new')
    page.click('.rep-strip .rep-new'); page.wait_for_selector('[data-template="month-forecast-vs-shipped"]')
    page.click('[data-template="month-forecast-vs-shipped"]')
    page.wait_for_selector('.rep-preview table.rep-table tr.grand')
    assert page.input_value('#rep-name') == 'This month: forecast vs shipped'
    page.click('#rep-save'); page.wait_for_function("document.querySelector('.rep-status').innerText.startsWith('Saved')")
    page.goto(page.url.replace('&edit=1', '')); page.wait_for_selector('.rep-view tr.grand')
    assert page.inner_text('#top nav a.active') == 'Forecast', page.inner_text('#top nav a.active')
    big = lambda b: page.inner_text(f'.rep-view .rep-block[data-block="{b}"] .dc-big')
    assert [_num(big(b)) for b in ('b1', 'b2', 'b3', 'b5')] == [want['forecast'], want['due'], want['shipped'], want['behind']], [big(b) for b in ('b1', 'b2', 'b3', 'b5')]
    pct = big('b4'); assert pct.endswith('%') and abs(_num(pct[:-1]) - want['pct'] * 100) < 0.051, (pct, want)
    # the table: SO 30003525's style and the "Not in app" row; grand total = the KPIs
    cols = page.locator('.rep-view table.rep-table thead th').evaluate_all('ths => ths.map((t) => t.dataset.key)')
    grand = page.locator('.rep-view tr.grand > *')
    assert _num(grand.nth(cols.index('forecastQty')).inner_text()) == want['forecast']
    assert _num(grand.nth(cols.index('shippedTillToday')).inner_text()) == want['shipped']
    body = page.inner_text('.rep-view table.rep-table')
    assert 'PADDY PRO-9102' in body and 'Not in app' in body, body[:600]
    page.wait_for_selector('.rep-view .rep-block[data-block="b6"] .chart-bar svg')
    # Excel: the Summary sheet holds the same KPI figures
    with page.expect_download() as dl:
        page.click('.rep-excel')
    out = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(out)
    assert dl.value.suggested_filename.endswith('.xlsx'), dl.value.suggested_filename
    wb = load_workbook(out, data_only=True)
    summary = {str(r[0]): r[1] for r in wb['Summary'].iter_rows(values_only=True) if r and r[0]}
    assert summary.get('Forecast this month') == want['forecast'] and summary.get('Due till today') == want['due'], summary
    assert summary.get('Shipped till today') == want['shipped'] and summary.get('Behind today') == want['behind'], summary
    assert abs(summary.get('Achievement % (shipped ÷ due)') - want['pct']) < 1e-9, summary
    ws = wb.worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    head = next(i for i, r in enumerate(rows) if 'Shipped till today' in r)
    gi = next(i for i in range(head, len(rows)) if rows[i][0] == 'Grand total')
    assert rows[gi][rows[head].index('Shipped till today')] == want['shipped'], rows[gi]
