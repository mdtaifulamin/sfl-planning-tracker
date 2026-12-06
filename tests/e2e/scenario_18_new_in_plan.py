# Shipments file › New in buyer file: second upload adds a PO line and moves another into an earlier week; the window lists them per
# ship week with fabrication and fabric needed, and downloads Excel.
import datetime, importlib.util, os, tempfile
from openpyxl import Workbook, load_workbook
from common import save_so, upload_pdfs
_s = importlib.util.spec_from_file_location('s8', os.path.join(os.path.dirname(__file__), 'scenario_8_shipments.py')); _m = importlib.util.module_from_spec(_s); _s.loader.exec_module(_m)

def _file(rows):
    wb = Workbook(); ws = wb.active; ws.title = 'Ex-factory for all SFL'; ws.append(_m.HEAD)
    for r in rows: ws.append(r)
    p = os.path.join(tempfile.mkdtemp(), 'Ex-factory plan.xlsx'); wb.save(p); return p

def check_new_in_buyer_file_report(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links .link-status')
    d = datetime.datetime
    can = ['S27SU', 'SO-3525', 4901977291, 'CAN Sea 40', 50566736, 1, 'Paddy Pro X', 45, d(2026, 12, 29), d(2026, 12, 29), None, None, None, None]
    hk = ['S27SU', 'SO-3398', 4901938851, 'H.Kong Sea 40', 50579175, 1, 'PL_GOC Goal Bodymap', 1348, d(2026, 12, 29), d(2026, 12, 29), None, None, None, None]
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _file([hk]))
    page.wait_for_selector('#new-open:has-text("(0)")')
    hk2 = hk[:9] + [d(2026, 12, 15)] + hk[10:]                  # moved from week of 28 Dec to 14 Dec
    page.set_input_files('#plan-file', _file([hk2, can]))   # Canada line is new
    page.wait_for_selector('#new-open:has-text("(1)")')
    page.click('#new-open'); page.wait_for_selector('#new-dialog table.new-table')
    weeks = page.locator('#new-dialog section.new-week').evaluate_all('s => s.map(x => x.dataset.week)')
    assert weeks == ['2026-12-14', '2026-12-28'], weeks
    new_row = page.locator('#new-dialog tr[data-type="new"]')
    assert new_row.count() == 1 and '4901977291' in new_row.inner_text(), page.inner_text('#new-dialog')
    assert 'KG' in new_row.inner_text() or 'YD' in new_row.inner_text(), new_row.inner_text()          # fabric needed shown
    moved = page.locator('#new-dialog tr[data-type="moved"]')
    assert moved.count() == 1 and 'Not in the app yet' in moved.inner_text() and '28 Dec' in moved.inner_text(), moved.inner_text()
    page.click('#new-dialog .chip[data-type="new"]')
    assert page.locator('#new-dialog tbody tr').count() == 1
    with page.expect_download() as dl:
        page.click('#new-excel')
    path = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(path)
    assert path.endswith('.xlsx')
    wb = load_workbook(path)
    assert wb.sheetnames == ['New POs', 'By week'], wb.sheetnames
    rows = list(wb['New POs'].values)
    assert rows[0][12] == 'Fabrication' and rows[0][16] == 'Fabric needed', rows[0]
    assert any(r[7] == '4901977291' and r[12] for r in rows[1:]), rows
