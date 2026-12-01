# Phase 3: ready to archive, archive downloads, typed delete, archived log, restore, export all, size meter.
import datetime, os, tempfile
from common import save_so, upload_pdfs

def _setup(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')

def check_archive_flow_download_delete_log_restore(page, base, fx):
    _setup(page, base, fx)
    today = datetime.date.today().isoformat()
    page.goto(base + '#/orders'); page.wait_for_selector('table#orders')
    pill = page.locator('table#orders tr', has_text='30003525').locator('.ready-pill')
    assert 'Not ready' in pill.inner_text()
    assert 'PO PDF' in pill.get_attribute('title')                           # reason: other POs still need a PDF
    fabric_rows = None
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('#fabric')
    fabric_rows = page.locator('#fabric tr[data-material]').count()
    page.goto(base + '#/so/30003525/archive'); page.wait_for_selector('#ready-status')
    assert page.locator('#delete-so').is_disabled()
    page.click('#mark-ready')
    page.wait_for_selector('#ready-status:has-text("marked ready by admin")')
    with page.expect_download() as d1:
        page.click('#dl-xlsx')
    assert d1.value.suggested_filename == f'SO-30003525_{today}.xlsx'
    with page.expect_download() as d2:
        page.click('#dl-restore')
    assert d2.value.suggested_filename == f'SO-30003525_{today}.restore.json'
    restore_path = os.path.join(tempfile.mkdtemp(), 'restore.json'); d2.value.save_as(restore_path)
    page.fill('#confirm-so', '3000')                                         # wrong number keeps delete locked
    assert page.locator('#delete-so').is_disabled()
    page.fill('#confirm-so', '30003525')
    assert page.locator('#delete-so').is_enabled()
    page.click('#delete-so')
    page.wait_for_selector('#archived-log')
    assert '30003525' in page.locator('#archived-log').inner_text()
    page.goto(base + '#/orders'); page.wait_for_selector('h1:has-text("Orders")')
    assert page.locator('table#orders tr', has_text='30003525').count() == 0
    page.goto(base + '#/archived'); page.wait_for_selector('#archived-log')
    page.set_input_files('#restore-file', restore_path)
    page.wait_for_selector('#restore-result .notice.ok')
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('#fabric')
    assert page.locator('#fabric tr[data-material]').count() == fabric_rows
    page.goto(base + '#/archived'); page.wait_for_selector('#archived-log')
    assert 'restored' in page.locator('#archived-log').inner_text().lower()
    page.set_input_files('#restore-file', restore_path)                      # restoring again is refused
    page.wait_for_selector('#restore-result .error')
    assert 'already exists' in page.locator('#restore-result').inner_text()

def check_export_all_and_size_meter(page, base, fx):
    _setup(page, base, fx)
    page.goto(base + '#/orders'); page.wait_for_selector('table#orders')
    with page.expect_download() as d:
        page.click('#export-all')
    assert d.value.suggested_filename.startswith('planning-tracker-export_') and d.value.suggested_filename.endswith('.xlsx')
    page.goto(base + '#/settings'); page.wait_for_selector('#db-size')
    assert 'MB' in page.locator('#db-size').inner_text() or 'KB' in page.locator('#db-size').inner_text()
    assert page.locator('#db-size progress, #db-size .bar').count() >= 1
