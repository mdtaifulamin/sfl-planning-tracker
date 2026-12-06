# Pre-production tab: styles from the app, planner fills after the PP meeting (saved on change), open-item chips, Excel in report order.
import os, tempfile
from openpyxl import load_workbook
from common import save_so

def check_preproduction_lists_styles_saves_and_downloads(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/preproduction'); page.wait_for_selector('#pp-table')
    assert page.inner_text('#top nav a.active') == 'Pre-production'
    rows = page.locator('#pp-table tbody tr[data-style]')
    n = rows.count()
    assert n >= 2, n
    assert '30003525' in page.inner_text('#pp-table tr.pp-so')
    pp_chip = page.inner_text('.chip[data-flag="pp"]')
    assert f'({n})' in pp_chip, pp_chip                     # nothing filled yet: every style still needs its PP meeting
    first = rows.first
    style = first.locator('td.pp-style').inner_text()
    first.locator('select[data-key="sample_approval"]').select_option('Approved')
    first.locator('input[data-key="operations"]').fill('Emb & Print'); first.locator('input[data-key="operations"]').press('Tab')
    first.locator('input[data-key="pp_date"]').fill('2026-11-24'); first.locator('input[data-key="pp_date"]').dispatch_event('change')
    page.wait_for_function(f"document.querySelector('.chip[data-flag=\"pp\"]').textContent.includes('({n - 1})')")
    page.reload(); page.wait_for_selector('#pp-table')
    row = page.locator('#pp-table tbody tr[data-style]').filter(has_text=style).first
    assert row.locator('input[data-key="operations"]').input_value() == 'Emb & Print'
    assert row.locator('select[data-key="sample_approval"]').input_value() == 'Approved'
    page.click('.chip[data-flag="pp"]')
    assert page.locator('#pp-table tbody tr[data-style]').count() == n - 1
    page.click('.chip[data-flag="all"]')
    page.fill('#pp-search', style)
    assert page.locator('#pp-table tbody tr[data-style]').count() >= 1
    with page.expect_download() as dl:
        page.click('#pp-excel')
    p = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(p)
    ws = load_workbook(p)['Pre-production']
    head = [c.value for c in ws[1]]
    assert head[:5] == ['SO', 'Buyer', 'Style Name', 'Style- No', 'Season'] and head[-1] == 'Remarks2', head
    vals = [c.value for c in ws[2]]
    assert vals[0] == 'SO-3525' and vals[2] == style and vals[12] == 'Emb & Print', vals
