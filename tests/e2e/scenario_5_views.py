# Task 12: fabric view, shipment view, flags panel, settings.
from common import save_so, upload_pdfs

def _with_po91(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors')            # first visit creates the auto links
    page.wait_for_selector('.style-links .link-status')

def check_fabric_view_totals_weeks_and_leftover(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/fabric')
    row = page.locator('tr[data-material="000000001500090040"]')
    row.wait_for()
    t = row.inner_text()
    assert '759.26' in t and '2,841' in t and '304.67' in t, t
    row.locator('input.leftover').fill('10'); row.locator('input.leftover').dispatch_event('change')
    page.wait_for_function("document.querySelector('tr[data-material=\"000000001500090040\"]').innerText.includes('749.26')")
    assert '300.65' in page.locator('tr[data-material="000000001500090040"]').inner_text()
    row.locator('input.excess').fill('20'); row.locator('input.excess').dispatch_event('change')
    page.wait_for_function("document.querySelector('tr[data-material=\"000000001500090040\"]').innerText.includes('769.26')")
    assert page.locator('tr[data-material="000000001500090041"] td.colors .warn-mark').count() == 1     # 493 not linked
    assert '4901981183' in page.inner_text('#flags')

def check_shipment_view_priority_and_flag_checked(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/shipment')
    page.wait_for_selector('table#shipment')
    rows = page.locator('table#shipment tbody tr', has_text='4901977291')
    assert rows.count() == 11, rows.count()
    first = page.locator('table#shipment tbody tr').first.inner_text()
    assert 'Canada' in first or 'USA' in first, first
    assert page.locator('table#shipment tbody tr', has_text='4901981183*').count() == 1      # no PDF yet -> SAP row
    pr = page.locator('table#shipment input.priority').first
    pr.fill('1'); pr.dispatch_event('change')
    page.wait_for_timeout(200)
    page.reload()
    page.wait_for_selector('table#shipment')
    assert page.locator('table#shipment input.priority').first.input_value() == '1'
    # mark the price-file flag checked
    flag = page.locator('#flags .flag', has_text='4901981183').first
    flag.locator('input.note').fill('merch will resend price file')
    flag.locator('button:has-text("Mark checked")').click()
    page.wait_for_selector('#flags details.checked-flags')
    page.locator('#flags details.checked-flags summary').click()
    assert 'merch will resend price file' in page.inner_text('#flags details.checked-flags')
    page.goto(base + '#/orders'); page.wait_for_selector('table#orders')

def check_settings_buyer_and_allowance(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/settings')
    page.wait_for_selector('#buyers')
    page.select_option('#buyers select.last-country', 'UK')
    page.click('#buyers button:has-text("Save")')
    page.wait_for_selector('#buyers .notice.ok')
    page.reload(); page.wait_for_selector('#buyers')
    assert page.locator('#buyers select.last-country').input_value() == 'UK'
    page.goto(base + '#/so/30003525/shipment')
    page.wait_for_selector('table#allowances')
    cut = page.locator('table#allowances input.cut').first
    cut.fill('5'); cut.dispatch_event('change')
    page.wait_for_timeout(200); page.reload(); page.wait_for_selector('table#allowances')
    assert page.locator('table#allowances input.cut').first.input_value() == '5'

def check_grouped_flags_one_click_and_collapse(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-1183.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901981183")')
    page.goto(base + '#/so/30003525/fabric')
    group = page.locator('#flags .flag', has_text='color 103')
    group.wait_for()
    assert group.count() == 1
    assert 'shifted by one' in group.inner_text()
    group.locator('button:has-text("show sizes")').click()
    assert group.locator('.size-line').count() == 10
    group.locator('input.note').fill('SAP wrong, merch informed')
    group.locator('button:has-text("Mark checked")').click()
    page.wait_for_selector('#flags details.checked-flags')
    assert 'color 103' not in page.locator('#flags > .flag').all_inner_texts().__str__()
    page.locator('#flags details.checked-flags summary').click()
    assert 'SAP wrong, merch informed' in page.inner_text('#flags details.checked-flags')


def check_style_filter_and_collapse_on_fabric_and_shipment(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('tr.style-head')
    total = page.locator('#fabric tr[data-material]').count()
    assert total > 0
    page.fill('#style-search', 'zzz-no-such-style')
    assert page.locator('#fabric tr[data-material]').count() == 0
    page.fill('#style-search', 'paddy')
    assert page.locator('#fabric tr[data-material]').count() > 0
    page.click('#style-search ~ button')                      # Show all
    assert page.locator('#fabric tr[data-material]').count() == total
    page.click('#collapse-all')
    assert page.locator('#fabric tr[data-material]').count() == 0
    page.locator('tr.style-head').first.click()               # open one style again
    assert page.locator('#fabric tr[data-material]').count() > 0
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table#shipment')
    n = page.locator('table#shipment tbody tr:visible').count()
    assert n > 0
    page.fill('#style-search', 'zzz-no-such-style')
    assert page.locator('table#shipment tbody tr:visible').count() == 0
    page.select_option('#style-pick', index=1)
    assert page.locator('table#shipment tbody tr:visible').count() > 0
