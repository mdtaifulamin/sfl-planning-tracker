# Shipments week sheet (part A): one week shown like the owner's "24-Nov" sheet; typed boxes survive a reload;
# corrections with a reason change the balance and the style total and can be cleared; merchandiser name on the Total row.
import datetime, os, tempfile
from openpyxl import Workbook
from common import save_so, upload_pdfs

HEAD = ['SEASON', 'SO NO', 'PO No', 'Destination', 'Style No', 'Material description', 'Style Name', 'Order Qty', 'Actual IHOD', 'Proposed IHOD', 'Ex-factory date', 'TR & SHO NO', 'Remarks', 'Comments']

def _plan_file():
    wb = Workbook(); ws = wb.active; ws.title = 'Ex-factory for all SFL'; ws.append(HEAD)
    d = datetime.datetime
    ws.append(['S27SU', 'SO-3525', 4901977291, 'CAN Sea 40', 50566736, 1, 'Paddy Pro X', 45, d(2026, 12, 29), d(2026, 12, 29), None, None, None, None])
    ws.append(['S27SU', 'SO-3398', 4901938851, 'H.Kong Sea 40', 50579175, 1, 'PL_GOC Goal Bodymap', 1348, d(2027, 1, 12), d(2027, 1, 12), None, None, None, None])
    path = os.path.join(tempfile.mkdtemp(), 'Ex-factory plan.xlsx'); wb.save(path)
    return path

def _open_week(page, base, week):
    page.goto(base + '#/shipments'); page.wait_for_selector('#period')
    page.select_option('#period', week)
    page.wait_for_selector('#sheet')

def check_week_sheet_empty_shows_upload_hint(page, base, fx):
    page.goto(base); from common import sign_in; sign_in(page, base)
    page.goto(base + '#/shipments'); page.wait_for_selector('#sheet')
    assert 'Upload the buyer' in page.inner_text('#sheet')
    assert page.is_disabled('#download-week')
    assert page.inner_text('.error').strip() == ''

def check_week_sheet_typed_boxes_corrections_and_totals(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links .link-status')
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file())
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    _open_week(page, base, '2026-12-28')

    sheet = page.inner_text('#sheet')
    assert '4901977291' in sheet and 'CAN Sea 40' in sheet and '45' in sheet, sheet
    assert page.locator('#sheet tr.fabric-row').count() >= 1
    assert page.inner_text('#sheet tr.fabric-row td[data-col="unit"] >> nth=0').strip() != ''
    assert page.inner_text('#sheet tr.fabric-row td[data-col="color"] >> nth=0').strip() != ''

    # typed scan qty survives a reload and does not touch Short qty
    page.fill('#sheet input.scan >> nth=0', '40'); page.dispatch_event('#sheet input.scan >> nth=0', 'change')
    page.wait_for_timeout(300)
    assert page.inner_text('#sheet tr.style-total td[data-col="scanQty"] >> nth=0').strip() == '40'
    page.reload(); _open_week(page, base, '2026-12-28')
    assert page.input_value('#sheet input.scan >> nth=0') == '40'
    assert page.input_value('#sheet input.short >> nth=0') == ''

    # cutting status on the first fabric row
    page.fill('#sheet input.cutting >> nth=0', 'Cutting ok'); page.dispatch_event('#sheet input.cutting >> nth=0', 'change')
    page.wait_for_timeout(300)
    page.reload(); _open_week(page, base, '2026-12-28')
    assert page.input_value('#sheet input.cutting >> nth=0') == 'Cutting ok'

    # correction of Fabric QTY of the first fabric row
    cell = '#sheet tr.fabric-row td[data-col="fabricQty"] >> nth=0'
    total = '#sheet tr.style-total td[data-col="fabricQty"] >> nth=0'
    deli = '#sheet tr.fabric-row td[data-col="deliBal"] >> nth=0'
    before = (page.inner_text(cell), page.inner_text(total), page.inner_text(deli))
    page.click('#sheet button.correct >> nth=0')
    page.wait_for_selector('#sheet .correct-form')
    page.select_option('#sheet .correct-form select.corr-field', 'fabricQty')
    page.fill('#sheet .correct-form input.corr-value', '5')
    page.click('#sheet .correct-form button.corr-save')                       # no reason yet: must be refused
    assert page.locator('#sheet td.corrected').count() == 0
    page.fill('#sheet .correct-form input.corr-reason', 'test')
    page.click('#sheet .correct-form button.corr-save')
    page.wait_for_selector('#sheet td.corrected')
    assert page.inner_text(cell).strip() == '5', page.inner_text(cell)
    assert page.inner_text(total) != before[1] and page.inner_text(deli) != before[2]
    page.reload(); _open_week(page, base, '2026-12-28')
    assert page.locator('#sheet td.corrected').count() == 1
    page.click('#sheet button.correct >> nth=0'); page.wait_for_selector('#sheet .correct-form')
    page.click('#sheet .correct-form button.corr-clear')
    page.wait_for_function("document.querySelectorAll('#sheet td.corrected').length === 0")
    assert (page.inner_text(cell), page.inner_text(total), page.inner_text(deli)) == before

    # merchandiser name on the Total row
    page.fill('#sheet input.merchandiser >> nth=0', 'Mr. Khalil'); page.dispatch_event('#sheet input.merchandiser >> nth=0', 'change')
    page.wait_for_timeout(300)
    page.reload(); _open_week(page, base, '2026-12-28')
    assert page.input_value('#sheet tr.style-total input.merchandiser >> nth=0') == 'Mr. Khalil'

    # download the week as Excel: main sheet named by the Monday, plus the pending-fabric sheet
    from openpyxl import load_workbook
    with page.expect_download() as dl:
        page.click('#download-week')
    path = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(path)
    assert dl.value.suggested_filename == 'Shipment_2026-12-28.xlsx', dl.value.suggested_filename
    wb = load_workbook(path)
    assert wb.sheetnames[0] == '28-Dec' and 'Fabrics' in wb.sheetnames, wb.sheetnames
    cells = [str(c) for row in wb['28-Dec'].iter_rows(values_only=True) for c in row if c is not None]
    assert any(c.startswith('Shipment Schedule — week of 28-Dec-2026') for c in cells) and '4901977291' in cells and 'Mr. Khalil' in cells and 'Cutting ok' in cells, cells[:30]
    ws = wb['28-Dec']   # the formatted look: navy title bar, group bands, frozen panes, filter, landscape
    assert ws['A1'].fill.fgColor.rgb.endswith('1F4E79') and ws['A2'].fill.fgColor.rgb.endswith('2E75B6') and ws['L2'].fill.fgColor.rgb.endswith('548235')
    assert ws.freeze_panes == 'C4' and ws.auto_filter.ref and ws.page_setup.orientation == 'landscape', (ws.freeze_panes, ws.auto_filter.ref)
    assert any(str(r).startswith('A1:') for r in ws.merged_cells.ranges)
    body = [r for r in ws.iter_rows(min_row=4, values_only=True) if r[2] not in (None, '') and not str(r[1] or '').endswith(' Total')]
    assert body and all(r[0] not in (None, '') and r[1] not in (None, '') for r in body), body[:3]   # SO + Style on every line, none left empty
    assert not [m for m in ws.merged_cells.ranges if m.min_col <= 2 and m.min_row > 2], ws.merged_cells.ranges   # and no merged cells down them
    assert str(wb['Fabrics']['A1'].value).startswith("Shipment: 28-Dec'26, Buyer: ")
    # 3rd sheet: Delivery balance (fabric rows still to deliver + style totals)
    assert wb.sheetnames[2] == 'Summary', wb.sheetnames
    d = wb['Summary']
    assert [c.value for c in d[2]] == ['SO', 'Style', 'Unit', 'Fabric color', 'Fabric QTY', 'Received', 'Bal. adj.', 'Deli. Bal', 'Item']
    alld = [r for r in d.iter_rows(min_row=3, values_only=True) if any(v is not None for v in r)]
    # the last five rows are the balance totals: kg, yd, collar, neck, bottom (owner, 14 Dec 2026)
    assert [r[1] for r in alld[-5:]] == ['KG balance total', 'YD balance total', 'Collar balance total', 'Neck balance total', 'Bottom balance total'], alld[-6:]
    assert all(isinstance(r[7], (int, float)) for r in alld[-5:]), alld[-5:]
    drows = alld[:-5]
    assert drows and all((r[7] or 0) > 0.5 for r in drows), drows[:5]

    # next week with lines (SO-3398 is not in the app: greyed, no fabric rows)
    page.click('#period-next')
    page.wait_for_function("document.querySelector('#period').value === '2027-01-11'")
    assert '4901938851' in page.inner_text('#sheet')
    assert page.locator('#sheet tr.not-in-app').count() == 1
    assert page.locator('#sheet tr.fabric-row').count() == 0
    assert page.inner_text('.error').strip() == ''

def check_week_sheet_fabric_balance_summary(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links .link-status')
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file())
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    _open_week(page, base, '2026-12-28')
    assert page.inner_text('#summary-toggle') == 'Show summary' and page.locator('#week-fabric-summary .dash-card').count() == 0, 'hidden by default'
    page.click('#summary-toggle')
    page.wait_for_selector('#week-fabric-summary .dash-card')
    box = page.inner_text('#week-fabric-summary')
    assert 'Fabric balance this week' in box and 'MAIN FABRIC' in box.upper(), box
    # the main fabric balance equals the open Deli. Bal of the sheet's kg fabric rows (no fabric received yet, so balance = Fabric QTY)
    main = page.locator('#week-fabric-summary .dash-card[data-group="Main fabric"]')
    assert 'still to get' in main.inner_text()
    page.select_option('#view-mode', 'month'); page.wait_for_selector('#week-fabric-summary h2:has-text("this month")')
    page.reload(); _open_week(page, base, '2026-12-28')
    assert page.locator('#week-fabric-summary .dash-card').count() > 0, 'stays open after a refresh'
    page.click('#summary-toggle'); assert page.locator('#week-fabric-summary .dash-card').count() == 0

def check_week_sheet_balance_adjustment(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links .link-status')
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file())
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    _open_week(page, base, '2026-12-28')
    row = page.locator('#sheet tr.fabric-row').first
    num = lambda s: float((s or '0').replace(',', '') or 0)
    before = num(row.locator('td[data-col="deliBal"]').inner_text())
    assert before > 1, before
    row.locator('input.adjust').fill('1'); row.locator('input.adjust').dispatch_event('change')
    page.wait_for_function("document.querySelector('#sheet tr.fabric-row td[data-col=\"deliBal\"]').classList.contains('adjusted')")
    row = page.locator('#sheet tr.fabric-row').first
    after = num(row.locator('td[data-col="deliBal"]').inner_text())
    assert abs(before - 1 - after) < 0.011, (before, after)
    page.reload(); _open_week(page, base, '2026-12-28')
    row = page.locator('#sheet tr.fabric-row').first
    assert row.locator('input.adjust').input_value() == '1', 'the adjustment is saved'
    row.locator('input.adjust').fill(''); row.locator('input.adjust').dispatch_event('change')
    page.wait_for_function("!document.querySelector('#sheet tr.fabric-row td[data-col=\"deliBal\"]').classList.contains('adjusted')")
    assert abs(num(page.locator('#sheet tr.fabric-row').first.locator('td[data-col="deliBal"]').inner_text()) - before) < 0.011, 'clearing it brings the balance back'

def check_week_sheet_frozen_columns_groups_and_balance_colours(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links .link-status')
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file())
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    page.set_viewport_size({'width': 1300, 'height': 850})
    _open_week(page, base, '2026-12-28')
    bal = page.locator('#sheet tr.fabric-row td[data-col="deliBal"]').first
    assert 'bal-open' in bal.get_attribute('class'), 'an open balance is red'
    # SO and Style stay put when the sheet scrolls sideways
    wrap = page.locator('#sheet .table-wrap')
    so = page.locator('#sheet tr.fabric-row').first.locator('td').nth(1)
    x0 = so.bounding_box()['x']
    wrap.evaluate('w => w.scrollLeft = 600'); page.wait_for_timeout(150)
    assert abs(so.bounding_box()['x'] - x0) < 2, 'Style column is frozen'
    wrap.evaluate('w => w.scrollLeft = 0')
    # fold the Cutting group away and back; the choice is remembered
    cut_head = page.locator('#sheet thead tr.heads th', has_text='Cut Qty')
    w_before = cut_head.bounding_box()['width']
    page.click('#col-groups button[data-group="cut"]')
    page.wait_for_timeout(150)
    assert (cut_head.bounding_box() or {'width': 0})['width'] < 2, 'Cutting columns are hidden'
    page.screenshot(path='/tmp/sheet_groups.png')
    page.reload(); _open_week(page, base, '2026-12-28')
    assert 'folded' in page.locator('#col-groups button[data-group="cut"]').get_attribute('class'), 'remembered after reload'
    page.click('#col-groups button.show-all'); page.wait_for_timeout(150)
    assert page.locator('#sheet thead tr.heads th', has_text='Cut Qty').bounding_box()['width'] > w_before - 2

def check_week_sheet_zoom(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file())
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    _open_week(page, base, '2026-12-28')
    th = page.locator('#sheet tr.heads th').nth(5)
    w = th.bounding_box()['width']
    page.click('#sheet-zoom-out'); page.click('#sheet-zoom-out')
    assert page.inner_text('#sheet-zoom-val') == '80%'
    assert th.bounding_box()['width'] < w * 0.9, 'the sheet got smaller'
    page.reload(); _open_week(page, base, '2026-12-28')
    assert page.inner_text('#sheet-zoom-val') == '80%', 'zoom is remembered'
    page.click('#sheet .zoom-reset'); assert page.inner_text('#sheet-zoom-val') == '100%'

def check_week_sheet_remembers_week_and_headings_stay_joined(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file())
    page.wait_for_selector('#period option[value="2027-01-11"]', state='attached')
    _open_week(page, base, '2027-01-11')
    page.reload(); page.wait_for_selector('#period option[value="2027-01-11"]', state='attached')
    assert page.input_value('#period') == '2027-01-11', 'the chosen week is kept after a refresh'
    page.click('#sheet-zoom-out'); page.click('#sheet-zoom-out')
    wrap = page.locator('#sheet .table-wrap')
    wrap.evaluate('w => w.scrollTop = 40'); page.wait_for_timeout(100)
    band = page.locator('#sheet thead tr.band').bounding_box(); heads = page.locator('#sheet thead tr.heads').bounding_box()
    assert abs(band['y'] + band['height'] - heads['y']) < 1.5, (band, heads)
    page.click('#sheet .zoom-reset')

def check_week_sheet_style_all_ok_toggle(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file())
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    _open_week(page, base, '2026-12-28')
    body = page.locator('#sheet tbody[data-style]').first
    btn = body.locator('button.style-ok')
    assert btn.inner_text().strip() == 'Mark all OK'
    btn.click()
    page.wait_for_selector('#sheet tbody.all-ok')
    shades = page.locator('#sheet tbody.all-ok td').evaluate_all('tds => [...new Set(tds.map(td => getComputedStyle(td).backgroundColor))]')
    assert shades == ['rgb(227, 244, 230)'], shades   # one green for every cell of the style, total row included
    page.reload(); _open_week(page, base, '2026-12-28')
    assert page.locator('#sheet tbody.all-ok').count() == 1, 'kept after reload'
    page.locator('#sheet tbody.all-ok button.style-ok').click()
    page.wait_for_function("!document.querySelector('#sheet tbody.all-ok')")

def check_today_screen_shows_the_week_at_a_glance(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file())
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    page.click('header#top nav >> text=Today')
    page.wait_for_selector('#today-week option[value="2026-12-28"]', state='attached')
    page.select_option('#today-week', '2026-12-28')
    page.wait_for_selector('.today-kpis .dash-card')
    assert 'SHIPPING' in page.inner_text('.today-kpis').upper()
    assert 'Week of 28 Dec 2026' in page.inner_text('#today-sub')
    card = page.locator('.today-style').first
    assert card.locator('.ts-name').inner_text(), 'a card per style'
    page.set_viewport_size({'width': 400, 'height': 860}); page.wait_for_timeout(200)
    assert page.evaluate('document.documentElement.scrollWidth') <= 402, 'fits a phone screen'
    page.screenshot(path='/tmp/today_phone.png', full_page=True)
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.click('.today-open')
    page.wait_for_selector('#period'); page.wait_for_function("document.querySelector('#period').value === '2026-12-28'")

def check_week_sheet_destination_hover_shows_colour_qty(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file())
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    _open_week(page, base, '2026-12-28')
    cell = page.locator('#sheet td.dest-hover').first
    tip = page.locator('.float-tip')
    assert not tip.is_visible()
    cell.locator('.dest-name').hover(); page.wait_for_timeout(250)
    assert tip.is_visible()
    t = tip.inner_text()
    assert 'PO 4901977291' in t and tip.locator('.dest-row').count() >= 1, t
    page.screenshot(path='/tmp/dest_hover.png')
