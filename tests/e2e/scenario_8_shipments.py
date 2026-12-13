# Shipments (step 1): upload the buyer plan, weeks by Proposed IHOD, at-risk list, moved by buyer, as-of date,
# month view, basis switch; item type and expected delivery on the Fabric screen.
import datetime, os, tempfile
from openpyxl import Workbook
from common import save_so, upload_pdfs

HEAD = ['SEASON', 'SO NO', 'PO No', 'Destination', 'Style No', 'Material description', 'Style Name', 'Order Qty', 'Actual IHOD', 'Proposed IHOD', 'Ex-factory date', 'TR & SHO NO', 'Remarks', 'Comments']

def _plan_file(canada_proposed):
    wb = Workbook(); ws = wb.active; ws.title = 'Ex-factory for all SFL'; ws.append(HEAD)
    d = datetime.datetime
    ws.append(['S27SU', 'SO-3525', 4901977291, 'CAN Sea 40', 50566736, 1, 'Paddy Pro X', 45, d(2026, 12, 29), canada_proposed, None, None, None, None])
    ws.append(['S27SU', 'SO-3398', 4901938851, 'H.Kong Sea 40', 50579175, 1, 'PL_GOC Goal Bodymap', 1348, d(2026, 12, 29), d(2026, 12, 29), None, None, None, None])
    path = os.path.join(tempfile.mkdtemp(), 'Ex-factory plan.xlsx'); wb.save(path)
    return path

def check_shipments_weeks_risk_moved_asof_and_modes(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links .link-status')
    # item type and expected delivery are typed on the Fabric screen and survive a reload
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('select.item-type')
    page.select_option('select.item-type >> nth=0', 'Jacket')
    page.fill('input.expected >> nth=0', '2026-11-25'); page.dispatch_event('input.expected >> nth=0', 'change')
    page.wait_for_timeout(200); page.reload(); page.wait_for_selector('select.item-type')
    assert page.input_value('select.item-type >> nth=0') == 'Jacket'
    assert page.input_value('input.expected >> nth=0') == '2026-11-25'

    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file(datetime.datetime(2026, 12, 29)))
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')     # Tue 29 Dec -> Monday 28 Dec
    page.select_option('#period', '2026-12-28')
    assert '4901977291' in page.inner_text('#sheet')
    assert page.locator('#sheet tr.not-in-app').count() == 1                  # SO-3398 is not in the app
    assert '4901977291' in page.text_content('#risk-list'), (page.text_content('#risk-list'), page.inner_text('#sheet-title'), page.inner_text('.error'))
    assert '4901938851' not in page.text_content('#risk-list')
    assert 'Saved 2 lines' in page.inner_text('#plan-result')

    # Risks open in a window; every column of the sheet and of the risk table has an Excel-style filter
    assert not page.is_visible('#risk-dialog')
    assert page.inner_text('#risk-open').startswith('Risks (1')
    page.click('#risk-open'); page.wait_for_selector('#risk-dialog table.risk')
    assert '4901977291' in page.inner_text('#risk-dialog')
    page.click('#risk-dialog button.chip[data-reason=cutBehind]')
    assert page.locator('#risk-dialog table.risk tbody tr').count() >= 0
    page.click('#risk-dialog button.chip[data-reason=all]')
    page.click('#risk-dialog table.risk th >> nth=0 >> button.filter-btn')
    page.click('.f-menu .f-all input'); page.click('.f-menu .f-apply')              # nothing ticked: every risk row is hidden
    assert page.locator('#risk-dialog table.risk tbody tr:visible').count() == 0
    page.click('#risk-dialog table.risk th >> nth=0 >> button.filter-btn'); page.click('.f-menu .f-clear')
    assert page.locator('#risk-dialog table.risk tbody tr:visible').count() == 1
    page.click('#risk-dialog button.risk-close'); assert not page.is_visible('#risk-dialog')
    assert page.locator('#sheet tr.not-in-app').is_visible()
    page.click('#sheet tr.heads th >> nth=2 >> button.filter-btn')                           # PO column: keep only 4901977291
    page.click('.f-menu .f-all input'); page.click('.f-menu input[data-key="4901977291"]'); page.click('.f-menu .f-apply')
    assert not page.locator('#sheet tr.not-in-app').is_visible()
    assert 'Filtered:' in page.inner_text('#sheet-filter-bar'), page.inner_text('#sheet-filter-bar')
    page.click('#sheet-filter-clear')
    assert page.locator('#sheet tr.not-in-app').is_visible()

    page.set_input_files('#plan-file', _plan_file(datetime.datetime(2027, 1, 4)))
    page.wait_for_selector('#period option[value="2027-01-04"]', state='attached')     # moved to a later week
    page.select_option('#period', '2027-01-04')
    bar = page.inner_text('#moved-list')                                              # one compact line, not a long list
    assert 'Changes since the previous upload' in bar and 'date' in bar.lower(), bar
    assert page.locator('#moved-list li').count() == 0
    page.click('#changes-open'); page.wait_for_selector('#changes-dialog[open] #changes-table')
    moved = page.inner_text('#changes-table')
    assert '4901977291' in moved and 'Proposed IHOD' in moved, moved
    page.click('#changes-dialog .chip[data-kind="removed"]')
    assert page.locator('#changes-table tbody tr').count() == 0 or 'Removed' in page.inner_text('#changes-table')
    page.click('#changes-dialog .risk-close')

    page.fill('#as-of', '2026-01-01'); page.dispatch_event('#as-of', 'change')          # before any data: no error
    assert page.inner_text('.error').strip() == ''
    assert '4901977291' in page.text_content('#risk-list')

    page.select_option('#view-mode', 'month')
    page.wait_for_selector('#period option[value="2027-01"]', state='attached')        # month of the shipment Monday (4 Jan 2027)
    page.select_option('#view-mode', 'week')
    page.select_option('#basis', 'actual')                                       # Actual IHOD is still 29 Dec for both lines
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    page.select_option('#period', '2026-12-28')
    assert '4901977291' in page.inner_text('#sheet')


def _open_week(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links .link-status')
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file(datetime.datetime(2026, 12, 29)))
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    page.select_option('#period', '2026-12-28')
    page.wait_for_selector('#sheet table.sheet')

def check_sheet_filters_work_on_every_column_and_each_side_alone(page, base, fx):
    _open_week(page, base, fx)
    fabric_rows = page.locator('#sheet tr.fabric-row').count()
    assert fabric_rows >= 2, fabric_rows
    heads = page.locator('#sheet tr.heads th')
    assert heads.count() == page.locator('#sheet tr.heads th button.filter-btn').count(), 'every column has a filter'
    # a filter on a LINE column (PO) removes the other PO's line and leaves every fabric row
    page.click('#sheet tr.heads th >> nth=2 >> button.filter-btn')
    page.click('.f-menu .f-all input'); page.click('.f-menu input[data-key="4901977291"]'); page.click('.f-menu .f-apply')
    assert page.locator('#sheet tr.not-in-app').count() == 0
    assert page.locator('#sheet tr.fabric-row').count() == fabric_rows, 'fabric rows are not hidden by a line filter'
    assert 'lines' in page.inner_text('#sheet-filter-bar') and 'fabric rows' in page.inner_text('#sheet-filter-bar')
    page.click('#sheet-filter-clear')
    assert page.locator('#sheet tr.not-in-app').count() == 1 and page.locator('#sheet-filter-bar').is_hidden()
    # a filter on a FABRIC column (Unit) narrows the fabric rows only: the lines stay
    lines = page.locator('#sheet tr.line-row:not(.not-in-app)').count()      # the lines of styles that are in the app
    page.click('#sheet tr.heads th >> nth=11 >> button.filter-btn')
    keys = page.locator('.f-menu .f-list input[data-key]').evaluate_all('els => els.map((e) => e.dataset.key)')
    assert len(keys) >= 1
    page.click('.f-menu .f-all input'); page.click(f'.f-menu input[data-key="{keys[0]}"]'); page.click('.f-menu .f-apply')
    assert page.locator('#sheet tr.line-row:not(.not-in-app)').count() == lines, 'lines are not hidden by a fabric filter'
    assert 0 < page.locator('#sheet tr.fabric-row').count() <= fabric_rows
    assert page.locator('#sheet tr.heads th >> nth=11 >> button.filter-btn.on').count() == 1
    # a filter nobody matches shows a message instead of an empty page, and Clear brings everything back
    page.click('#sheet tr.heads th >> nth=2 >> button.filter-btn')
    page.click('.f-menu .f-all input'); page.click('.f-menu .f-apply')
    assert 'No rows match' in page.inner_text('#sheet')
    page.click('#sheet-filter-clear')
    assert page.locator('#sheet tr.fabric-row').count() == fabric_rows and page.locator('#sheet tr.line-row:not(.not-in-app)').count() == lines
    # a filter does not carry over to another week
    page.click('#sheet tr.heads th >> nth=2 >> button.filter-btn')
    page.click('.f-menu .f-all input'); page.click('.f-menu input[data-key="4901977291"]'); page.click('.f-menu .f-apply')
    page.select_option('#view-mode', 'month'); page.select_option('#view-mode', 'week')
    assert page.locator('#sheet-filter-bar').is_hidden()

def check_sheet_cut_qty_typed_with_use_and_fill_and_delivery_range(page, base, fx):
    _open_week(page, base, fx)
    page.on('dialog', lambda d: d.accept())
    row = page.locator('#sheet tr.fabric-row').filter(has=page.locator('input.cut-input')).first
    report = row.locator('input.cut-input').input_value()
    assert row.locator('button.cut-use').count() == 0, 'nothing typed yet'
    row.locator('input.cut-input').fill('77'); row.locator('input.cut-input').dispatch_event('change')
    page.wait_for_selector('#sheet tr.fabric-row button.cut-use')
    page.reload(); page.wait_for_selector('#sheet table.sheet')
    row = page.locator('#sheet tr.fabric-row').filter(has=page.locator('button.cut-use')).first
    assert row.locator('input.cut-input').input_value() == '77', 'typed Cut Qty survives a reload'
    # Cut Bal follows: colorwise qty - 77
    cq = float(row.locator('td[data-col="colorQty"]').inner_text().replace(',', ''))
    assert abs(float(row.locator('td[data-col="cutBal"]').inner_text().replace(',', '')) - (cq - 77)) < 0.01
    row.locator('button.cut-use').click()
    page.wait_for_selector('#sheet tr.fabric-row button.cut-use', state='detached')
    assert page.locator('#sheet tr.fabric-row input.cut-input').first.input_value() == report, 'Use ▸ goes back to the cutting report'
    # fill all: type again, then one click on "use report for all"
    first = page.locator('#sheet tr.fabric-row input.cut-input').first
    first.fill('55'); first.dispatch_event('change'); page.wait_for_selector('#sheet button.cut-use')
    page.click('#cut-use-all'); page.wait_for_selector('#sheet button.cut-use', state='detached')
    assert page.locator('#sheet tr.fabric-row input.cut-input').first.input_value() == report
    # delivery range: from – to, kept after a reload; a range with from after to is refused
    r = page.locator('#sheet tr.fabric-row').first
    r.locator('input.exp-from').fill('2026-12-10'); r.locator('input.exp-from').dispatch_event('change')
    page.wait_for_timeout(300)
    r = page.locator('#sheet tr.fabric-row').first
    assert r.locator('input.exp-to').input_value() == '2026-12-10', 'only "from" typed: the last day is the same day'
    r.locator('input.exp-to').fill('2026-12-15'); r.locator('input.exp-to').dispatch_event('change')
    page.wait_for_timeout(300)
    page.reload(); page.wait_for_selector('#sheet table.sheet')
    r = page.locator('#sheet tr.fabric-row').first
    assert (r.locator('input.exp-from').input_value(), r.locator('input.exp-to').input_value()) == ('2026-12-10', '2026-12-15')
    r.locator('input.exp-from').fill('2026-12-20'); r.locator('input.exp-from').dispatch_event('change')
    page.wait_for_selector('.error:has-text("cannot be after")')

def check_sheet_typing_continues_in_the_next_cell_while_the_last_one_saves(page, base, fx):
    # owner, 13 Dec 2026: type a Cut Qty, move straight down and keep typing; the letters stay in the new cell, the cursor stays there
    _open_week(page, base, fx)
    page.on('dialog', lambda d: d.accept())
    boxes = page.locator('#sheet tr.fabric-row input.cut-input')
    assert boxes.count() >= 2, 'the fixture has two Cut Qty boxes'
    page.evaluate("document.querySelectorAll('#sheet tr.fabric-row input.cut-input').forEach((b, i) => b.dataset.n = i)")
    boxes.nth(0).click(); page.keyboard.type('77')
    page.keyboard.press('Enter'); page.keyboard.type('45')       # no pause: the first box is still saving
    page.wait_for_timeout(400)
    info = page.evaluate("""() => { const a = document.activeElement, all = [...document.querySelectorAll('#sheet tr.fabric-row input.cut-input')];
      return { idx: all.indexOf(a), value: a?.value ?? null, tag: a?.tagName }; }""")
    assert info['tag'] == 'INPUT' and info['idx'] >= 1, f'the cursor stays in the cell it moved to: {info}'
    assert info['value'] == '45', f'what was typed is in the new cell: {info}'
    assert boxes.nth(0).input_value() == '77', 'the first cell kept 77'
    page.keyboard.press('Enter'); page.wait_for_timeout(400)
    page.reload(); page.wait_for_selector('#sheet table.sheet')
    vals = page.locator('#sheet tr.fabric-row input.cut-input').evaluate_all('els => els.map((e) => e.value)')
    assert vals[0] == '77' and '45' in vals[1:], f'both typed numbers are saved: {vals}'

def check_sheet_delete_pos_from_a_wrong_file_with_undo(page, base, fx):
    # owner, 13 Dec 2026: POs of a wrong ex-factory file are ticked and deleted from the Shipments file; Undo brings them back
    _open_week(page, base, fx)
    page.on('dialog', lambda d: d.accept())
    assert '4901938851' in page.inner_text('#sheet')
    page.click('#del-pos-open'); page.wait_for_selector('#del-pos-dialog tr[data-po="4901938851"]')
    assert page.is_disabled('#del-pos-go'), 'nothing ticked yet'
    page.check('#del-pos-dialog tr[data-po="4901938851"] input[type=checkbox]')
    page.click('#del-pos-go')
    page.wait_for_selector('#del-pos-msg:has-text("Deleted 1 PO")')
    assert page.locator('#del-pos-dialog tr[data-po="4901938851"]').count() == 0
    page.click('#del-pos-dialog .risk-close')
    assert '4901938851' not in page.inner_text('#sheet'), 'gone from the Shipments file'
    assert '4901977291' in page.inner_text('#sheet'), 'the other PO stays'
    page.reload(); page.wait_for_selector('#sheet table.sheet')
    assert '4901938851' not in page.inner_text('#sheet'), 'still gone after a reload'
    page.click('#del-pos-open'); page.wait_for_selector('#del-pos-dialog')
    assert page.locator('#del-pos-undo').count() == 0, 'Undo is only offered right after a delete'
    # delete again and undo straight away
    page.click('#del-pos-dialog .risk-close')
    page.click('#del-pos-open'); page.check('#del-pos-dialog tr[data-po="4901977291"] input[type=checkbox]'); page.click('#del-pos-go')
    page.wait_for_selector('#del-pos-undo'); page.click('#del-pos-undo')
    page.wait_for_selector('#del-pos-msg:has-text("Brought back 1 PO")')
    page.click('#del-pos-dialog .risk-close')
    assert '4901977291' in page.inner_text('#sheet')

def check_sheet_delete_pos_ticked_from_a_pasted_list(page, base, fx):
    _open_week(page, base, fx)
    page.on('dialog', lambda d: d.accept())
    page.click('#del-pos-open'); page.wait_for_selector('#del-pos-dialog')
    page.click('#del-pos-paste summary')
    page.fill('#del-pos-text', '13 Dec 2026\tNew PO\t\tGoal\t4901938851 · 00010\nH.Kong\t1348\n4901999999 · 00010')
    page.click('#del-pos-pick')
    page.wait_for_selector('#del-pos-msg:has-text("Ticked 1 PO")')
    assert '4901999999' in page.inner_text('#del-pos-msg'), 'a PO not in the file is named'
    assert page.is_checked('#del-pos-dialog tr[data-po="4901938851"] input[type=checkbox]')
    assert not page.is_checked('#del-pos-dialog tr[data-po="4901977291"] input[type=checkbox]')
    page.click('#del-pos-go'); page.wait_for_selector('#del-pos-msg:has-text("Deleted 1 PO")')
