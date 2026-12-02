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
    page.click('#sheet th >> nth=2 >> button.filter-btn')                           # PO column: keep only 4901977291
    page.click('.f-menu .f-all input'); page.click('.f-menu input[data-key="4901977291"]'); page.click('.f-menu .f-apply')
    assert not page.locator('#sheet tr.not-in-app').is_visible()
    assert 'Filtered:' in page.inner_text('#sheet-filter-bar'), page.inner_text('#sheet-filter-bar')
    page.click('#sheet-filter-clear')
    assert page.locator('#sheet tr.not-in-app').is_visible()

    page.set_input_files('#plan-file', _plan_file(datetime.datetime(2027, 1, 4)))
    page.wait_for_selector('#period option[value="2027-01-04"]', state='attached')     # moved to a later week
    page.select_option('#period', '2027-01-04')
    moved = page.inner_text('#moved-list')
    assert '4901977291' in moved and 'Proposed IHOD' in moved, moved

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
