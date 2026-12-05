# The "New SO layout" switch (Settings › Layout): off = the usual SO bar, untouched; on = trail, Overview · Fabric · Production · Setup ▾,
# the Overview page, Orders lit inside an SO, and style links that open a style already picked. Off again = back to the usual layout.
from common import save_so, upload_pdfs

def _so(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')

def check_so_layout_off_by_default_keeps_the_usual_bar(page, base, fx):
    _so(page, base, fx)
    page.goto(base + '#/so/30003525/fabric')
    page.wait_for_selector('nav.so-nav .pages')
    assert page.locator('nav.so-nav.v2').count() == 0
    assert page.locator('nav.so-nav .pages a').all_inner_texts() == ['PO PDFs', 'Colors', 'Edit data', 'Fabric', 'Production', 'Update', 'Archive']
    assert page.locator('#settings-link, #top nav a.active').count() == 0 or 'Orders' not in page.inner_text('#top nav a.active')

def check_so_layout_on_overview_setup_menu_style_links_and_back_off(page, base, fx):
    _so(page, base, fx)
    page.goto(base + '#/settings')
    page.check('#new-so-layout')
    page.wait_for_selector('#layout-card .notice.ok')
    # Orders: the SO number opens the Overview
    page.goto(base + '#/orders')
    page.click('tr[data-so="30003525"] td:first-child a')
    page.wait_for_selector('nav.so-nav.v2 .so-crumbs')
    assert page.url.endswith('#/so/30003525/overview'), page.url
    assert page.inner_text('#top nav a.active') == 'Orders', 'Orders stays lit inside an SO'
    crumbs = page.inner_text('.so-crumbs')
    assert 'Orders' in crumbs and 'SO 30003525' in crumbs and 'Overview' in crumbs, crumbs
    assert page.locator('.so-tabs > a').all_inner_texts() == ['Overview', 'Fabric', 'Production']
    assert page.locator('.so-kpis .dash-card').count() == 5
    kp = page.inner_text('.so-kpis').lower()
    assert 'cutting' in kp and 'fabric to get' in kp, kp
    assert page.locator('#so-styles tbody tr').count() >= 1
    # Setup menu holds the SO's set-up pages, Archive apart
    page.click('details.so-setup > summary')
    items = [t.split('\n')[0] for t in page.locator('.so-menu a').all_inner_texts()]
    assert items == ['PO PDFs', 'Colors', 'Edit data', 'Update from SAP', 'Archive this SO…'], items
    page.click('.so-menu a:has-text("Colors")')
    page.wait_for_selector('details.so-setup > summary.active')
    assert 'Setup: Colors' in page.inner_text('details.so-setup > summary')
    # a style name opens Fabric with that style already picked
    page.goto(base + '#/so/30003525/overview')
    link = page.locator('#so-styles a.style-link').first
    name = link.inner_text()
    link.click()
    page.wait_for_selector('#style-pick')
    page.wait_for_function(f"document.querySelector('#style-pick').value === {name!r}")
    assert name in page.inner_text('.so-crumbs')
    # switch off again → the usual bar
    page.goto(base + '#/settings')
    page.uncheck('#new-so-layout')
    page.goto(base + '#/so/30003525/fabric')
    page.wait_for_selector('nav.so-nav .pages')
    assert page.locator('nav.so-nav.v2').count() == 0
