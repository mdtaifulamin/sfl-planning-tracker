# One Upload box: files are recognised and sent to the right screen, which reads them as usual.
import os, shutil, tempfile
from common import sign_in

def _f(fx, *names):
    return [os.path.join(fx, n) for n in names]

def check_upload_box_routes_sap_files_pdf_and_mixed_reports(page, base, fx):
    sign_in(page, base)
    # SAP files -> Import SO, already read
    page.goto(base + '#/upload'); page.wait_for_selector('#any-files', state='attached')
    page.set_input_files('#any-files', _f(fx, 'ship.xlsx', 'price.xlsx', 'fabric.xlsx'))
    page.wait_for_selector('#import-summary')
    assert page.inner_text('#file-list').count('rows') == 3
    page.click('button:has-text("Save SO")'); page.wait_for_selector('#booking-card'); page.click('#go-po'); page.wait_for_selector('h1:has-text("PO PDFs")')
    # a PO PDF whose PO number is in the file name -> that SO's PO screen
    pdf = os.path.join(tempfile.mkdtemp(), 'Purchase_order_4901981183_H_U_G_O.pdf'); shutil.copy(os.path.join(fx, 'po-1183.pdf'), pdf)
    page.goto(base + '#/upload'); page.wait_for_selector('#any-files', state='attached')
    page.set_input_files('#any-files', pdf)
    page.wait_for_selector('#po-review, #po-queue li, #po-queue table')
    assert '/po' in page.url
    # a mix: daily report + buyer plan + something unknown -> list with a button per screen, nothing opens by itself
    junk = os.path.join(tempfile.mkdtemp(), 'notes.xlsx')
    from openpyxl import Workbook
    wb = Workbook(); wb.active.append(['hello', 'world']); wb.save(junk)
    page.goto(base + '#/upload'); page.wait_for_selector('#any-files', state='attached')
    page.set_input_files('#any-files', _f(fx, 'fabric-received.xlsx', 'ex-factory-plan.xls') + [junk])
    page.wait_for_selector('#upload-table')
    table = page.inner_text('#upload-table')
    assert 'Fabric received report' in table and 'Buyer ex-factory plan' in table and 'Not recognised' in table, table
    assert page.locator('a.open-group').count() == 2 and page.url.endswith('#/upload')
    page.click('a.open-group:has-text("Daily uploads")')
    page.wait_for_selector('#daily-files-input', state='attached')
    page.wait_for_function("document.body.innerText.toLowerCase().includes('fabric-received')")
