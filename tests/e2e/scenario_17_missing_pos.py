# Shipments file › Missing POs: POs of the buyer file not in the app — SO not imported, PO PDF missing; drops off once uploaded.
import datetime, importlib.util, os
from common import save_so, upload_pdfs
_s = importlib.util.spec_from_file_location('s8', os.path.join(os.path.dirname(__file__), 'scenario_8_shipments.py')); _m = importlib.util.module_from_spec(_s); _s.loader.exec_module(_m)

def check_missing_pos_window_lists_and_clears(page, base, fx):
    save_so(page, base, fx)                                   # SO 30003525 from SAP, no PO PDF yet
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _m._plan_file(datetime.datetime(2026, 12, 29)))
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    assert page.inner_text('#missing-open') == 'Missing POs (2)', page.inner_text('#missing-open')
    page.click('#missing-open'); page.wait_for_selector('#missing-table')
    rows = page.locator('#missing-table tbody tr')
    assert rows.count() == 2
    reasons = {r.get_attribute('data-so'): r.get_attribute('data-reason') for r in rows.all()}
    assert reasons == {'SO-3398': 'so', 'SO-3525': 'pdf'} or reasons == {'30003398': 'so', '30003525': 'pdf'}, reasons
    assert '4901938851' in page.inner_text('#missing-table') and '4901977291' in page.inner_text('#missing-table')
    page.fill('#missing-search', '4901938851'); page.wait_for_timeout(100)
    assert page.locator('#missing-table tbody tr').count() == 1
    page.fill('#missing-search', '')
    page.click('#missing-dialog .chip[data-reason="pdf"]')
    assert page.locator('#missing-table tbody tr').count() == 1
    with page.expect_download() as d:
        page.click('#missing-excel')
    assert d.value.suggested_filename.startswith('Missing POs')
    page.click('#missing-dialog .risk-close')
    # upload the PO PDF → that PO drops off
    page.goto(base + '#/so/30003525/po')
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/shipments'); page.wait_for_selector('#missing-open')
    page.wait_for_function("document.querySelector('#missing-open').textContent === 'Missing POs (1)'")
    # Today card opens the list
    page.goto(base + '#/today'); page.wait_for_selector('#today-week')
    page.select_option('#today-week', '2026-12-28'); page.wait_for_selector('#today-missing')
    page.click('#today-missing'); page.wait_for_selector('#missing-dialog[open] #missing-table')

def check_wrong_so_in_buyer_file_matched_by_po(page, base, fx):
    import tempfile
    from openpyxl import Workbook
    save_so(page, base, fx)                                   # SO 30003525 holds PO 4901977291
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links .link-status')
    wb = Workbook(); ws = wb.active; ws.title = 'Ex-factory for all SFL'; ws.append(_m.HEAD)
    d = datetime.datetime
    ws.append(['S27SU', 'SO-3255', 4901977291, 'CAN Sea 40', 50566736, 1, 'Paddy Pro X', 45, d(2026, 12, 29), d(2026, 12, 29), None, None, None, None])  # digits swapped
    path = os.path.join(tempfile.mkdtemp(), 'Ex-factory plan.xlsx'); wb.save(path)
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', path)
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    page.select_option('#period', '2026-12-28')
    page.wait_for_selector('#sheet td.so-fixed')
    cell = page.inner_text('#sheet td.so-fixed')
    assert '30003525' in cell and '30003255' in cell, cell
    assert page.locator('#sheet tr.not-in-app').count() == 0, 'the line is matched to the right SO, not greyed'
    page.click('#missing-open'); page.wait_for_selector('#missing-table')
    row = page.locator('#missing-table tr[data-reason="wrong"]')
    assert row.count() == 1 and 'file says 30003255' in row.inner_text(), page.inner_text('#missing-table')
