# Task 10: PO PDF check and correction screen.
from common import save_so, upload_pdfs

def check_po_review_correct_confirm_and_reupload(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-94.pdf'])
    review = page.inner_text('#po-review')
    assert 'PO 4901977294' in review
    assert page.locator('#po-review .po-item').count() == 6
    assert 'Germany' in page.input_value('#po-review .po-item >> nth=0 >> select.country')
    banner = page.inner_text('#po-banner')
    assert '12,439' in banner and 'matches' in banner.lower(), banner
    cell = page.locator('input.cell[data-key="00010|001|S"]')
    assert cell.input_value() == '113'
    cell.fill('120'); cell.dispatch_event('change')
    assert 'edited' in cell.get_attribute('class')
    assert 'PDF said 113' in cell.get_attribute('title')
    assert '12,446' in page.inner_text('#po-banner')
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos')
    assert '4901977294' in page.inner_text('#saved-pos')
    # same PDF again: correction is kept
    upload_pdfs(page, fx, ['po-94.pdf'])
    cell = page.locator('input.cell[data-key="00010|001|S"]')
    assert cell.input_value() == '120'
    assert 'edited' in cell.get_attribute('class')
    # cancel saves nothing
    cell.fill('999'); cell.dispatch_event('change')
    page.click('button:has-text("Cancel")')
    upload_pdfs(page, fx, ['po-94.pdf'])
    assert page.locator('input.cell[data-key="00010|001|S"]').input_value() == '120'

def check_several_pdfs_reviewed_in_turn_and_flags(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf', 'po-1183.pdf'])
    assert 'PO 4901977291' in page.inner_text('#po-review')
    assert '1 more waiting' in page.inner_text('#po-queue')
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#po-review:has-text("PO 4901981183")')
    assert 'SAP' in page.inner_text('#po-banner')        # SAP sizes shifted -> differences listed
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901981183")')

def check_unknown_address_country_is_asked_and_remembered(page, base, fx):
    # Settings: remove nothing; simulate by choosing a different country and confirming it is stored
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-1183.pdf'])
    sel = page.locator('#po-review .po-item >> nth=0 >> select.country')
    sel.select_option('Germany')
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901981183")')
    upload_pdfs(page, fx, ['po-1183.pdf'])
    assert page.locator('#po-review .po-item >> nth=0 >> select.country').input_value() == 'Germany'


def check_po_banner_lists_sap_differences_as_text(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-1183.pdf'])                       # PO 4901981183 has size differences against SAP
    page.wait_for_selector('#po-review')
    text = page.locator('#po-review').inner_text()
    assert 'differences' in text
    assert '[object' not in text, text[:400]
    assert '⚠' in text


def check_po_with_two_items_on_one_page(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-8576.pdf'])
    page.wait_for_selector('#po-review')
    text = page.locator('#po-review').inner_text()
    assert 'Grid total 2,044 pcs — matches PDF Total Quantity 2,044' in text, text[:300]
    assert page.locator('#po-review').get_by_text('Item 00010').count() == 1
    assert page.locator('#po-review').get_by_text('Item 00020').count() == 1
