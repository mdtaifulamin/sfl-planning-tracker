# Shipped file tab + Shipment forecast tab: column mapping (remembered), matching, day-by-day month view, re-upload replaces by date,
# the Excel-like grid (keys, block select, month days), flags with a correction, shared extra columns (text + formula), Excel downloads.
import datetime, os, tempfile
from openpyxl import Workbook, load_workbook
from common import save_so, sign_in

PO = '4901977291'
D = datetime.datetime

def _shipped_file(rows, name='Shipped daily.xlsx', head=('Dispatch Date', 'Buyer PO', 'Article', 'Qty Shipped', 'Extra Qty', 'Short Shipment')):
    wb = Workbook(); ws = wb.active; ws.title = 'Sheet1'
    ws.append(['Daily shipped report', None, None]); ws.append([])
    ws.append(list(head))
    for r in rows: ws.append(list(r))
    path = os.path.join(tempfile.mkdtemp(), name); wb.save(path)
    return path

FIRST = [(D(2026, 12, 1), int(PO), 'Paddy Pro 9102', 100, 5, 0), (D(2026, 12, 2), int(PO), 'Paddy Pro 9102', 50, 0, 0), (D(2026, 12, 2), 'ZZ99', 'Mystery', 9, 0, 0)]

def _upload_shipped(page, base, rows, expect_mapping):
    page.goto(base + '#/shipped'); page.wait_for_selector('#shipped-file', state='attached')
    page.set_input_files('#shipped-file', _shipped_file(rows))
    if expect_mapping:
        page.wait_for_selector('#mapping')
        page.click('#map-apply')
    page.wait_for_selector('#check')
    page.click('#save-shipped')
    page.wait_for_selector('#shipped-result:has-text("Saved")')

def _open_forecast(page, base, frm='2026-11', to='2027-02'):
    page.goto(base + '#/forecast'); page.wait_for_selector('#fc-from')
    page.fill('#fc-from', frm); page.dispatch_event('#fc-from', 'change')
    page.fill('#fc-to', to); page.dispatch_event('#fc-to', 'change')
    page.wait_for_selector('#forecast-grid table.xl')

def _row(page):
    return page.locator('#forecast-grid tbody tr:has(td[data-col="style"]:text-is("PADDY PRO-9102"))')

def _num(text):
    return float(text.replace(',', '') or 0)

def check_shipped_tab_empty_state(page, base, fx):
    page.goto(base); sign_in(page, base)
    page.goto(base + '#/shipped'); page.wait_for_selector('#shipped-empty')
    assert page.inner_text('.error').strip() == ''
    page.goto(base + '#/forecast'); page.wait_for_selector('#forecast-grid')
    assert 'No orders yet' in page.inner_text('#forecast-grid')

def check_shipped_mapping_matching_day_grid_and_replace(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/shipped'); page.wait_for_selector('#shipped-file', state='attached')
    page.set_input_files('#shipped-file', _shipped_file(FIRST))
    page.wait_for_selector('#mapping')
    # the guess from odd headings
    assert page.input_value('#map-date') == '0' and page.input_value('#map-po') == '1' and page.input_value('#map-style') == '2'
    assert page.input_value('#map-shipped') == '3' and page.input_value('#map-excess') == '4' and page.input_value('#map-short') == '5'
    page.select_option('#map-date', ''); page.click('#map-apply')
    assert 'Still needed' in page.inner_text('#mapping')
    page.select_option('#map-date', '0'); page.click('#map-apply')
    page.wait_for_selector('#check')
    summary = page.inner_text('#check-summary')
    assert '3 rows' in summary and 'Matched by PO: 2' in summary and 'not matched: 1' in summary, summary
    assert page.locator('tr.unmatched').count() == 1 and 'ZZ99' in page.inner_text('tr.unmatched')
    page.click('#save-shipped')
    page.wait_for_selector('#shipped-result:has-text("Saved 3 rows")')

    # day by day
    page.select_option('#shipped-month', '2026-12')
    grid = page.inner_text('#shipped-grid')
    assert 'PADDY PRO-9102' in grid and 'Not matched' in grid and PO in grid and 'ZZ99' in grid
    assert page.inner_text('#shipped-grid tfoot td.total-col').strip() == '159'
    page.select_option('#shipped-metric', 'excess')
    assert page.inner_text('#shipped-grid tfoot td.total-col').strip() == '5'
    page.select_option('#shipped-metric', 'shipped')
    out = os.path.join(tempfile.mkdtemp(), 'x.xlsx')
    with page.expect_download() as dl: page.click('#download-shipped')
    dl.value.save_as(out)
    rows = list(load_workbook(out, data_only=True).active.iter_rows(values_only=True))
    assert rows[0][0] == 'Style' and rows[0][-1] == 'Total' and rows[-1][0] == 'Total' and rows[-1][-1] == 159, rows[-1]

    # same layout again: columns remembered, and the new file replaces the dates it has
    page.set_input_files('#shipped-file', _shipped_file([(D(2026, 12, 1), int(PO), 'Paddy Pro 9102', 120, 0, 0)]))
    page.wait_for_selector('#check')
    assert page.locator('#mapping').count() == 0
    page.click('#save-shipped')
    page.wait_for_selector('#shipped-result:has-text("replacing 1 rows")')
    page.select_option('#shipped-month', '2026-12')
    assert page.inner_text('#shipped-grid tfoot td.total-col').strip() == '179'   # 120 (12-01 replaced) + 50 + 9 (12-02 kept)

def check_shipped_assign_unmatched_style_name(page, base, fx):
    save_so(page, base, fx)
    rows = [(D(2026, 12, 3), 'NOPE1', 'PP 9102 black', 30, 0, 0)]
    page.goto(base + '#/shipped'); page.wait_for_selector('#shipped-file', state='attached')
    page.set_input_files('#shipped-file', _shipped_file(rows)); page.wait_for_selector('#mapping'); page.click('#map-apply'); page.wait_for_selector('#check')
    assert 'not matched: 1' in page.inner_text('#check-summary')
    page.select_option('tr.unmatched select', 'PADDY PRO-9102'); page.click('tr.unmatched button.assign')
    page.wait_for_function("document.querySelector('#check-summary').innerText.includes('not matched: 0')")
    assert page.locator('tr.unmatched').count() == 0

def check_forecast_grid_keys_numbers_and_month_days(page, base, fx):
    save_so(page, base, fx)
    _upload_shipped(page, base, FIRST, True)
    _open_forecast(page, base)
    head = page.inner_text('#forecast-grid thead')
    assert 'Nov 2026' in head and 'Dec 2026' in head and 'Jan 2027' in head and 'Feb 2027' in head and 'Past due' in head and 'Later / no date' in head
    row = _row(page)
    order, shipped, balance = (_num(row.locator(f'td[data-col="{c}"]').inner_text()) for c in ('orderQty', 'shipped', 'balance'))
    assert shipped == 150 and order > 150 and balance == order - 150, (order, shipped, balance)
    # keys: click Shipped, Right = Balance, Tab = next, Shift+Down extends a block, Ctrl+Home goes to the first cell
    row.locator('td[data-col="shipped"]').click()
    page.keyboard.press('ArrowRight')
    assert page.locator('#forecast-grid td.sel').get_attribute('data-col') == 'short'
    page.keyboard.press('Tab')
    assert page.locator('#forecast-grid td.sel').get_attribute('data-col') == 'balance'
    page.keyboard.press('Shift+ArrowDown')
    assert page.locator('#forecast-grid td.range').count() >= 2
    page.keyboard.press('Control+Home')
    assert page.locator('#forecast-grid td.sel').get_attribute('data-c') == '0' and page.locator('#forecast-grid td.sel').get_attribute('data-r') == '0'
    # month days: each qty sits on its exact date, so 1 Dec opens under December (not under November's last week)
    assert page.locator('#forecast-grid th[data-key="d:2026-12-01"]').count() == 0
    page.click('#forecast-grid button[data-month="2026-11"]'); page.wait_for_timeout(200)
    assert page.locator('#forecast-grid th[data-key="d:2026-12-01"]').count() == 0, 'December days never open under November'
    page.click('#forecast-grid button[data-month="2026-11"]')
    page.click('#forecast-grid button[data-month="2026-12"]')
    page.wait_for_selector('#forecast-grid th[data-key="d:2026-12-01"]')
    assert page.locator('#forecast-grid th[data-key="d:2026-12-02"]').count() == 1
    assert _num(_row(page).locator('td[data-col="d:2026-12-01"]').inner_text()) == 100
    page.click('#forecast-grid button[data-month="2026-12"]')
    assert page.locator('#forecast-grid th[data-key="d:2026-12-01"]').count() == 0
    # a wrong range is refused
    page.fill('#fc-from', '2027-05'); page.dispatch_event('#fc-from', 'change')
    assert 'must not be after' in page.inner_text('#range-msg')

def check_forecast_flags_correction_and_excel(page, base, fx):
    save_so(page, base, fx)
    _upload_shipped(page, base, FIRST + [(D(2026, 12, 3), int(PO), 'Paddy Pro 9102', 99999, 0, 0)], True)
    _open_forecast(page, base)
    assert '1 flag' in page.inner_text('#flags-toggle') or 'flags' in page.inner_text('#flags-toggle')
    page.click('#flags-toggle')
    assert 'Shipped more than ordered' in page.inner_text('#flags-list')
    assert 'not matched' in page.inner_text('#unmatched-note') or 'match no style' in page.inner_text('#unmatched-note')
    page.click('#flags-list section[data-kind="over"] button.correct')
    page.fill('#corr-shipped', '150'); page.click('#corr-save')
    assert 'Write a reason' in page.inner_text('.correct-form')
    page.fill('#corr-reason', 'file counted a pallet twice'); page.click('#corr-save')
    page.wait_for_selector('#corrections')
    assert 'file counted a pallet twice' in page.inner_text('#corrections')
    assert page.locator('#flags-list section[data-kind="over"]').count() == 0
    assert _num(_row(page).locator('td[data-col="shipped"]').inner_text()) == 150
    out = os.path.join(tempfile.mkdtemp(), 'f.xlsx')
    with page.expect_download() as dl: page.click('#download-forecast')
    dl.value.save_as(out)
    wb = load_workbook(out, data_only=True)
    assert wb.sheetnames == ['Forecast', 'Shipped by PO']
    head = [c for c in next(wb['Forecast'].iter_rows(min_row=3, max_row=3, values_only=True))]
    assert 'Order qty' in head and 'Balance' in head
    po_rows = list(wb['Shipped by PO'].iter_rows(values_only=True))
    assert any(r[2] == PO and r[8] == 'yes' for r in po_rows[2:]), po_rows

def check_forecast_extra_columns_text_and_formula(page, base, fx):
    save_so(page, base, fx)
    _upload_shipped(page, base, FIRST, True)
    _open_forecast(page, base)
    # text column: add, type a value in place, it survives a reload
    page.click('#add-column'); page.fill('#col-name', 'Remark'); page.click('#col-save')
    page.wait_for_selector('#forecast-grid th:has-text("Remark")')
    cell = _row(page).locator('td.typed'); cell.dblclick()
    page.fill('input.cell-edit', 'hold for buyer'); page.keyboard.press('Enter')
    page.wait_for_timeout(300)
    page.reload(); _open_forecast(page, base)
    assert _row(page).locator('td.typed').inner_text() == 'hold for buyer'
    # formula column: a mistake is refused with a reason, a good formula calculates
    page.click('#add-column'); page.fill('#col-name', 'Open value'); page.select_option('#col-kind', 'formula')
    page.fill('#col-formula', '=[Balance]*'); page.dispatch_event('#col-formula', 'input')
    assert page.inner_text('#col-check').strip() != '' and page.locator('#col-check.error').count() == 1
    page.click('#col-save')
    assert page.locator('#forecast-grid th:has-text("Open value")').count() == 0
    page.fill('#col-formula', '=[Balance]*[Price/pcs]'); page.dispatch_event('#col-formula', 'input')
    assert 'Sample' in page.inner_text('#col-check')
    page.click('#col-save')
    page.wait_for_selector('#forecast-grid th:has-text("Open value")')
    r = _row(page)
    bal, price = _num(r.locator('td[data-col="balance"]').inner_text()), _num(r.locator('td[data-col="price"]').inner_text())
    val = _num(r.locator('td:right-of(td.typed)').first.inner_text())
    assert abs(val - bal * price) < 1, (val, bal, price)
    # delete the formula column
    page.click('#forecast-grid th:has-text("Open value") button[title="Delete column"]'); page.click('#col-delete')
    page.wait_for_function("!document.querySelector('#forecast-grid').innerText.includes('Open value')")


def check_forecast_sort_by_so(page, base, fx):
    from common import save_so
    save_so(page, base, fx)
    page.goto(base + '#/forecast'); page.wait_for_selector('#fc-sort')
    so = lambda: page.locator('#forecast-grid tbody tr, table tbody tr').evaluate_all("rows => rows.map((r) => r.cells[0] && r.cells[0].textContent.trim()).filter(Boolean)")
    assert page.input_value('#fc-sort') == 'so', 'SO wise by default'
    page.select_option('#fc-sort', 'style')
    page.reload(); page.wait_for_selector('#fc-sort')
    assert page.input_value('#fc-sort') == 'style', 'the choice is remembered'
    page.select_option('#fc-sort', 'so')

def check_forecast_dashboard_summary_follows_range_and_hides(page, base, fx):
    from common import save_so
    save_so(page, base, fx)
    _upload_shipped(page, base, FIRST, True)
    _open_forecast(page, base, '2026-11', '2027-02')
    assert page.inner_text('#dash-toggle') == 'Show summary' and page.locator('#forecast-dashboard').count() == 0, 'hidden by default'
    page.click('#dash-toggle')
    page.wait_for_selector('#forecast-dashboard .dash-card')
    assert page.locator('#forecast-dashboard .dash-card').count() == 5
    text = page.inner_text('#forecast-dashboard')
    for word in ['Shipments in range', 'Shipment value', 'Fabric required', 'Fabric still to get', 'Biggest by value']:
        assert word.lower() in text.lower(), word
    assert page.locator('#forecast-dashboard .mb').count() == 4, 'one bar per month in the range'
    assert 'past due' not in text.lower() and 'open balance' not in text.lower(), 'no past-due figures on the dashboard'
    page.fill('#fc-to', '2026-12'); page.dispatch_event('#fc-to', 'change')
    page.wait_for_function("document.querySelectorAll('#forecast-dashboard .mb').length === 2")
    page.screenshot(path='/tmp/forecast_dashboard.png', full_page=False)
    page.click('#dash-toggle')
    assert page.locator('#forecast-dashboard').count() == 0 and page.inner_text('#dash-toggle') == 'Show summary'
    page.reload(); page.wait_for_selector('#dash-toggle')
    assert page.inner_text('#dash-toggle') == 'Show summary' and page.locator('#forecast-dashboard').count() == 0, 'hidden state is remembered'
    page.click('#dash-toggle'); page.wait_for_selector('#forecast-dashboard')

def check_forecast_dashboard_animates_and_marks_this_month(page, base, fx):
    from common import save_so
    save_so(page, base, fx)
    _upload_shipped(page, base, FIRST, True)
    this_month = page.evaluate("() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }")
    _open_forecast(page, base, this_month, this_month)
    page.click('#dash-toggle')
    page.wait_for_selector('#forecast-dashboard .dash-card')
    assert page.locator('#forecast-dashboard .mb.now').count() == 1, 'the current month is marked'
    assert 'this month' in page.inner_text('#forecast-dashboard .mb.now').lower()
    fill = page.locator('#forecast-dashboard .mb-fill').first
    assert fill.evaluate("e => getComputedStyle(e).animationName") == 'dash-grow-y', 'bars grow in'
    assert page.locator('#forecast-dashboard .mb.now .mb-col').evaluate("e => getComputedStyle(e).animationName") == 'dash-pulse'
    page.wait_for_timeout(1400)
    for el in page.locator('#forecast-dashboard [data-n]').all():
        n = el.get_attribute('data-n')
        got = el.inner_text()
        want = page.evaluate("s => { const n = Number(s); const a = Math.abs(n); if (a >= 1e6) return `${(n / 1e6).toFixed(2).replace(/\\.?0+$/, '')}M`; if (a >= 1e4) return `${(n / 1e3).toFixed(1).replace(/\\.0$/, '')}K`; return new Intl.NumberFormat('en-US', { maximumFractionDigits: a < 100 ? 1 : 0 }).format(n); }", n)
        assert got == want, f'count-up ends on the real value: {got!r} vs {want!r}'
    page.screenshot(path='/tmp/dash_anim.png')

def check_forecast_plot_day_or_week_wise(page, base, fx):
    from common import save_so
    save_so(page, base, fx)
    _upload_shipped(page, base, FIRST, True)
    _open_forecast(page, base, '2026-11', '2027-02')
    assert page.input_value('#fc-plot') == 'date', 'day wise by default'
    page.click('#forecast-grid button[data-month="2026-12"]')
    page.wait_for_selector('#forecast-grid th[data-key="d:2026-12-01"]')
    page.select_option('#fc-plot', 'week:1')
    page.wait_for_timeout(300)
    heads = page.locator('#forecast-grid th[data-key^="d:"]').all_inner_texts()
    keys = [page.locator('#forecast-grid th[data-key^="d:"]').nth(i).get_attribute('data-key') for i in range(len(heads))]
    assert heads and all(t.startswith('Wk ') for t in heads), heads
    import datetime
    assert all(datetime.date.fromisoformat(k[2:]).weekday() == 0 for k in keys), keys   # every column is a Monday
    page.reload(); page.wait_for_selector('#fc-plot')
    assert page.input_value('#fc-plot') == 'week:1', 'the choice is remembered'
    page.select_option('#fc-plot', 'date')
