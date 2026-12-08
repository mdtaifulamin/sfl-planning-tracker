# Store stock: the store's daily running-stock file → Hugo Boss rows with a suggested Remark, a picked remark stays (also on re-upload),
# the Upload box routes the file here, and "Download filled file" writes Remarks + Team Leader into the store's own file.
import os, tempfile
from openpyxl import Workbook, load_workbook
from common import save_so

HEAD = ['Material', 'Material Description', 'Team Leader', 'Sales Order', 'Buyer', 'Sales item', 'Batch', 'UNIT', 'Unrestricted Stock', 'STYLE Number', 'LOACTION', 'Remarks']

def _stock_file():
    wb = Workbook(); ws = wb.active; ws.title = 'Details'
    ws.append(['Square Fashions Ltd']); ws.append(['Finished Fabrics Running Stock'])
    ws.append(['Use in the upcoming order', None, None, None, None, None, None, None, None, 0, None, 'Reporting Date 07/12/26'])
    ws.append(HEAD)
    ws.append(['9500003103', 'Left Over Finished Fabrics', None, '', 'HUGO BOSS', '0', '0KG', 'KG', 256.73, '', None, None])
    ws.append(['1500074373', 'SD L/P/PIQUE 180 (402 DK NAVY)', None, 30003525, 'HUGO BOSS', '1', '300035251KG', 'KG', 40.5, 'PADDY PRO-9102', None, None])
    ws.append(['1500011111', 'OTHER', None, 30009999, 'BRAX', '1', 'x', 'KG', 10, 'X', None, None])
    ws.append(['1500090098', 'SD S/J (001 BLACK)', None, 30003222, 'HUGO BOSS', '5', 'b4', 'KG', 7, 'UNKNOWN', None, None])
    path = os.path.join(tempfile.mkdtemp(), '07.12.26 Running Stock.xlsx'); wb.save(path)
    return path

def check_store_stock_remarks_upload_and_filled_file(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/store'); page.wait_for_selector('h1:has-text("Store stock")')
    assert page.inner_text('#top nav a.active') == 'Store stock'
    f = _stock_file()
    page.set_input_files('input[type=file]', f)
    page.wait_for_selector('table.store-table')
    assert 'Saved 3 HUGO BOSS rows' in page.inner_text('.notice.ok')
    rows = page.locator('table.store-table tbody tr')
    assert rows.count() == 3, rows.count()                      # the BRAX row is not read
    rem = lambda i: rows.nth(i).locator('select.store-remark').input_value()
    assert rem(0) == 'Leftover or Closed Style'                 # no SO
    assert rem(1) == 'Pre-production', rows.nth(1).inner_text() # SO in the app, nothing cut, PP meeting not held
    assert rem(2) == ''                                         # SO not in the app: the planner chooses
    assert 'need' in rows.nth(2).get_attribute('class')
    assert 'Needs a choice (1' in page.inner_text('.store-chips')
    # pick a remark by hand: kept after a reload and after the same file is dropped again
    rows.nth(2).locator('select.store-remark').select_option('SFL-2'); page.wait_for_timeout(300)
    page.reload(); page.wait_for_selector('table.store-table')
    assert page.locator('table.store-table tbody tr').nth(2).locator('select.store-remark').input_value() == 'SFL-2'
    page.set_input_files('input[type=file]', f); page.wait_for_selector('.notice.ok')
    page.wait_for_selector('table.store-table')
    assert page.locator('table.store-table tbody tr').nth(2).locator('select.store-remark').input_value() == 'SFL-2'
    # filter chips
    page.click('.store-chips .chip[data-k="Pre-production"]')
    assert page.locator('table.store-table tbody tr').count() == 1
    page.click('.store-chips .chip[data-k="all"]')
    # the store's own file with Remarks and Team Leader filled for Hugo Boss rows only
    with page.expect_download() as dl:
        page.click('#store-download')
    out = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(out)
    assert dl.value.suggested_filename == '07.12.26 Running Stock_HB_filled.xlsx', dl.value.suggested_filename
    ws = load_workbook(out)['Details']
    got = {r[0]: (r[2], r[11]) for r in ws.iter_rows(min_row=5, values_only=True)}
    assert got['9500003103'] == ('Mr. Arif', 'Leftover or Closed Style'), got
    assert got['1500074373'] == ('Mr. Arif', 'Pre-production'), got
    assert got['1500090098'] == ('Mr. Arif', 'SFL-2'), got
    assert got['1500011111'] == (None, None), 'other buyers untouched'

def check_upload_box_sends_the_stock_file_to_store_stock(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/upload'); page.wait_for_selector('h1:has-text("Upload")')
    page.set_input_files('input[type=file]', _stock_file())
    page.wait_for_selector('text=Store running stock')
    page.click('a[href="#/store"]')
    page.wait_for_selector('table.store-table')
    assert page.locator('table.store-table tbody tr').count() == 3
