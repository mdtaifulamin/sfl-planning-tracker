# Task 6: daily uploads screen.
import os
from common import save_so

REPORTS = ['fabric-received.xlsx', 'cutting.xls', 'printing.xlsx', 'embroidery.xlsx']

def _drop(page, fx):
    page.set_input_files('#daily-files-input', [os.path.join(fx, f) for f in REPORTS])
    page.wait_for_selector('#daily-summary')

def check_daily_upload_asks_styles_saves_and_dedupes(page, base, fx):
    save_so(page, base, fx)
    page.click('nav >> text=Daily uploads')
    page.wait_for_selector('h1:has-text("Daily uploads")')
    _drop(page, fx)
    summary = page.inner_text('#daily-summary')
    for word in ['Fabric received', 'Cutting', 'Printing', 'Embroidery', '29 Nov 2026']:
        assert word in summary, (word, summary)
    assert '1 receipt' in summary, summary
    asks = page.locator('#daily-unknown select.alias')
    assert asks.count() == 2, asks.count()                       # Paddy Pro X, Paule X (embroidery)
    page.locator('#daily-unknown .ask', has_text='Paddy Pro X').locator('select').select_option(label='PADDY PROX6736')
    page.locator('#daily-unknown .ask', has_text='Paule X').locator('select').select_option(label='PAULE X(4210')
    page.click('button:has-text("Save today")')
    page.wait_for_selector('#daily-result .notice.ok')
    first = page.inner_text('#daily-result')
    assert 'new figures saved' in first and not first.startswith('0 '), first
    # same files again: styles remembered, nothing new
    page.goto(base + '#/orders'); page.goto(base + '#/daily'); page.wait_for_selector('h1:has-text("Daily uploads")')
    _drop(page, fx)
    assert page.locator('#daily-unknown select.alias').count() == 0
    page.click('button:has-text("Save today")')
    page.wait_for_selector('#daily-result .notice.ok')
    assert page.inner_text('#daily-result').startswith('0 new figures'), page.inner_text('#daily-result')

def check_fabric_view_shows_received_and_balance(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/daily'); page.wait_for_selector('h1:has-text("Daily uploads")')
    page.set_input_files('#daily-files-input', [os.path.join(fx, 'fabric-received.xlsx')])
    page.wait_for_selector('#daily-summary')
    page.click('button:has-text("Save today")'); page.wait_for_selector('#daily-result .notice.ok')
    page.goto(base + '#/so/30003525/fabric')
    row = page.locator('tr[data-material="000000001500080821"]'); row.wait_for()
    assert row.locator('td.received').inner_text() == '150', row.inner_text()
    assert row.locator('td.balance').inner_text() != '—'

def check_shipment_production_and_sewing_input(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/daily'); page.wait_for_selector('h1:has-text("Daily uploads")')
    page.set_input_files('#daily-files-input', [os.path.join(fx, 'cutting.xls')])
    page.wait_for_selector('#daily-summary')
    page.click('button:has-text("Save today")'); page.wait_for_selector('#daily-result .notice.ok')
    page.goto(base + '#/so/30003525/shipment')
    page.wait_for_selector('table#shipment')
    cut = sum(int(t.replace(',', '') or 0) for t in page.locator('table#shipment tbody[data-style="PADDY PRO-9102"] tr.line').filter(has_text='002 ').locator('td.cut').all_inner_texts())
    assert cut == 2616, cut
    row = page.locator('table.sewing[data-style="PADDY PRO-9102"] tr[data-code="002"]')
    row.locator('input.sew').fill('1200'); row.locator('input.sew').dispatch_event('change')
    page.wait_for_selector('table.sewing[data-style="PADDY PRO-9102"] tr[data-code="002"] .source:has-text("manual")')
    page.reload(); page.wait_for_selector('table#shipment')
    row = page.locator('table.sewing[data-style="PADDY PRO-9102"] tr[data-code="002"]')
    assert row.locator('input.sew').input_value() == '1200'
    sew = sum(int(t.replace(',', '') or 0) for t in page.locator('table#shipment tbody[data-style="PADDY PRO-9102"] tr.line').filter(has_text='002 ').locator('td.sew').all_inner_texts())
    assert sew == 1200, sew
    row.locator('button:has-text("Use")').click()
    page.wait_for_selector('table.sewing[data-style="PADDY PRO-9102"] tr[data-code="002"] .source:has-text("cutting report")')
    assert row.locator('input.sew').input_value() == '0'
