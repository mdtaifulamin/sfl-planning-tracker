# Edit data screen: change a PO + colour's price and ship date with a reason, see it marked, keep it after reload, clear it.
from common import save_so

def check_edit_data_price_and_date_with_reason(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/edit'); page.wait_for_selector('tr.edit-row')
    assert page.locator('#edit-msg .error').count() == 0
    row = page.locator('tr.edit-row').first
    orig_price = row.locator('.e-price').input_value()
    row.locator('.e-price').fill('99.5')
    row.locator('.e-save').click()
    page.wait_for_selector('#edit-msg .bad')            # no reason yet -> refused
    assert 'reason' in page.inner_text('#edit-msg').lower()
    row = page.locator('tr.edit-row').first
    row.locator('.e-price').fill('99.5'); row.locator('.e-date').fill('2027-01-15'); row.locator('.e-reason').fill('buyer agreed')
    row.locator('.e-save').click()
    page.wait_for_selector('#edit-msg .ok')
    page.reload(); page.wait_for_selector('tr.edit-row')
    row = page.locator('tr.edit-row').first
    assert row.locator('.e-price').input_value() == '99.5' and row.locator('.e-date').input_value() == '2027-01-15'
    assert row.locator('td.edited').count() == 2 and row.locator('.e-reason').input_value() == 'buyer agreed'
    assert orig_price in (row.locator('.e-price').get_attribute('title') or ''), row.locator('.e-price').get_attribute('title')
    row.locator('.e-clear').click()
    page.wait_for_function("document.querySelectorAll('tr.edit-row td.edited').length === 0")
    assert page.locator('tr.edit-row').first.locator('.e-price').input_value() == orig_price
