# Task 9: Excel import wizard.
from common import sign_in, import_excel

def check_import_summary_save_and_reimport(page, base, fx):
    sign_in(page, base)
    import_excel(page, fx)
    summary = page.inner_text('#import-summary')
    assert 'SO 30003525' in summary, summary
    assert '3 styles' in summary and '42,698' in summary, summary
    assert 'PAULE X(4210' in summary
    assert '4901981183' in page.inner_text('#import-flags')        # missing from price file
    page.click('button:has-text("Save SO")')
    page.wait_for_selector('h1:has-text("PO PDFs")')
    page.goto(base + '#/orders')
    page.wait_for_selector('table#orders')
    assert '30003525' in page.inner_text('table#orders') and '42,698' in page.inner_text('table#orders')
    # Orders list: sorted by SO number, search narrows it, a heading tap sorts by it; every SO screen has the SO switcher
    assert page.locator('#orders th.sortable[data-sort=so]').inner_text().endswith('▲')
    page.fill('#order-search', 'nothing-like-this'); assert 'No SO matches' in page.inner_text('main')
    page.fill('#order-search', '3525'); assert page.locator('#orders tbody tr').count() == 1
    page.click('#orders th[data-sort=total]'); assert page.locator('#orders th[data-sort=total]').inner_text().endswith('▲')
    page.click('#orders th[data-sort=total]'); assert page.locator('#orders th[data-sort=total]').inner_text().endswith('▼')
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('#so-switch')
    assert page.locator('#so-switch').input_value() == '30003525'
    assert page.locator('#so-switch option').count() >= 1
    import_excel(page, fx)
    assert 'No changes' in page.inner_text('#import-diff'), page.inner_text('#import-diff')

def check_wrong_file_is_reported(page, base, fx):
    import os
    sign_in(page, base)
    page.goto(base + '#/import')
    page.set_input_files('input[type=file]', [os.path.join(fx, 'production-file.xlsx')])
    page.wait_for_selector('#file-list')
    assert 'not recognised' in page.inner_text('#file-list')
