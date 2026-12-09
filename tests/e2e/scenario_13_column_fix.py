# Import SO: a needed column under another name -> the planner picks the column; remembered for the same layout.
import os, tempfile
from openpyxl import load_workbook
from common import sign_in

def _renamed(fx, name, old, new):
    wb = load_workbook(os.path.join(fx, name))
    for ws in wb.worksheets:
        for row in ws.iter_rows(min_row=1, max_row=8):
            for c in row:
                if isinstance(c.value, str) and c.value.strip() == old: c.value = new
    path = os.path.join(tempfile.mkdtemp(), name); wb.save(path); return path

def check_import_asks_which_column_and_remembers(page, base, fx):
    sign_in(page, base)
    price = _renamed(fx, 'price.xlsx', 'Order Quantity (Schedule Line)', 'Schedule Qty')
    ship, fab = os.path.join(fx, 'ship.xlsx'), os.path.join(fx, 'fabric.xlsx')
    page.goto(base + '#/import'); page.wait_for_selector('input[type=file]', state='attached')
    page.set_input_files('input[type=file]', [ship, price, fab])
    page.wait_for_selector('#column-fix')
    assert 'Order Quantity (Schedule Line)' in page.inner_text('#column-fix')
    sel = page.locator('#column-fix select').first
    assert sel.input_value() == 'Schedule Qty', 'the most alike heading is preselected'
    page.click('#fix-apply')
    page.wait_for_selector('#import-summary'); assert page.locator('#column-fix').count() == 0
    # same layout again -> remembered, no question
    page.goto(base + '#/import'); page.wait_for_selector('input[type=file]', state='attached')
    page.set_input_files('input[type=file]', [ship, price, fab])
    page.wait_for_selector('#import-summary'); assert page.locator('#column-fix').count() == 0

def check_import_asks_kind_of_unrecognised_file(page, base, fx):
    sign_in(page, base)
    odd = _renamed(fx, 'price.xlsx', 'Net Price', 'Price after discount')   # no longer looks like the price file
    page.goto(base + '#/import'); page.wait_for_selector('input[type=file]', state='attached')
    page.set_input_files('input[type=file]', [os.path.join(fx, 'ship.xlsx'), os.path.join(fx, 'fabric.xlsx'), odd])
    page.wait_for_selector('li.ask-kind')
    page.select_option('li.ask-kind select', 'price'); page.click('li.ask-kind button')
    page.wait_for_selector('#column-fix')                      # then it asks for the Net Price column
    assert page.locator('#column-fix select').first.input_value() == 'Price after discount'
    page.click('#fix-apply'); page.wait_for_selector('#import-summary')

def check_import_wrong_kind_can_be_changed_or_removed(page, base, fx):
    sign_in(page, base)
    odd = _renamed(fx, 'price.xlsx', 'Net Price', 'Price after discount')
    page.goto(base + '#/import'); page.wait_for_selector('input[type=file]', state='attached')
    page.set_input_files('input[type=file]', [odd])
    page.wait_for_selector('li.ask-kind')
    page.select_option('li.ask-kind select', 'fabric'); page.click('li.ask-kind button')   # the planner picks the wrong kind
    page.wait_for_selector('li[data-kind="fabric"]')
    page.select_option('li[data-kind="fabric"] select', 'price')                          # ...and fixes it from the list
    page.wait_for_selector('li[data-kind="price"]'); assert page.locator('li[data-kind="fabric"]').count() == 0
    page.click('li[data-kind="price"] button.remove-file')                                 # or takes the file out
    assert page.locator('#file-list li[data-kind]').count() == 0

def _edited(fx, name, header, fn):
    wb = load_workbook(os.path.join(fx, name))
    for ws in wb.worksheets:
        col = None
        for row in ws.iter_rows(min_row=1, max_row=8):
            for c in row:
                if isinstance(c.value, str) and c.value.strip() == header: col = c.column
        if col:
            for r in ws.iter_rows(min_row=2):
                if r[col - 1].value not in (None, ''): r[col - 1].value = fn(r[col - 1].value); break
    path = os.path.join(tempfile.mkdtemp(), name); wb.save(path); return path

def check_update_tab_fabric_ship_and_wrong_file(page, base, fx):
    from common import save_so
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/update'); page.wait_for_selector('#upd-fabric', state='attached')
    # the same fabric file -> nothing to save
    page.set_input_files('#upd-fabric', os.path.join(fx, 'fabric.xlsx'))
    page.wait_for_selector('#upd-fabric-out .notice.ok'); assert page.locator('#upd-fabric-save').count() == 0
    # a ship-date file dropped in the fabric box is refused in plain words
    page.set_input_files('#upd-fabric', os.path.join(fx, 'ship.xlsx'))
    page.wait_for_selector('.error:has-text("looks like a SAP ship-date file")')
    # a changed fabric quantity is listed and saved, nothing else touched
    page.set_input_files('#upd-fabric', _edited(fx, 'fabric.xlsx', 'Required Qty', lambda v: 1234 if not isinstance(v, str) else '1.234'))
    page.wait_for_selector('#upd-fabric-save'); assert '1 changed' in page.inner_text('#upd-fabric-out'), page.inner_text('#upd-fabric-out')
    page.click('#upd-fabric-save'); page.wait_for_selector('#upd-fabric-out:has-text("Saved")')
    # the ship-date file: unchanged -> no button; one changed qty -> shown and saved
    page.set_input_files('#upd-ship', [os.path.join(fx, 'ship.xlsx')])
    page.wait_for_selector('#upd-ship-out .notice.ok'); assert page.locator('#upd-ship-save').count() == 0
    page.set_input_files('#upd-ship', [_edited(fx, 'ship.xlsx', 'Order Quantity', lambda v: 777 if not isinstance(v, str) else '777')])
    page.wait_for_selector('#upd-ship-save'); assert '1 changed lines' in page.inner_text('#upd-ship-out'), page.inner_text('#upd-ship-out')
    page.click('#upd-ship-save'); page.wait_for_selector('#upd-ship-out:has-text("Saved")')
    # the New booking file: every style listed, the one whose qty changed highlighted with a remark
    page.wait_for_selector('#booking-card')
    ch = page.locator('#booking-card tr.bk-changed')
    assert ch.count() == 1, page.inner_text('#booking-card')
    assert 'pcs increased' in ch.inner_text() or 'pcs decreased' in ch.inner_text(), ch.inner_text()
    # new PO PDFs go to the PO PDFs tab and open for review
    page.set_input_files('#upd-po', os.path.join(fx, 'po-1183.pdf'))
    page.wait_for_selector('h1:has-text("PO PDFs")')
