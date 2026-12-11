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
    sew = sum(int(v or 0) for v in page.locator('table#shipment tbody[data-style="PADDY PRO-9102"] tr.line').filter(has_text='002 ').locator('td.sew input').evaluate_all('els => els.map((e) => e.value)'))
    assert sew == 1200, sew
    row.locator('button:has-text("Use")').click()
    page.wait_for_selector('table.sewing[data-style="PADDY PRO-9102"] tr[data-code="002"] .source:has-text("cutting report")')
    assert row.locator('input.sew').input_value() == '0'

def check_sewing_balance_remarks_and_week_marks(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table.sewing')
    t = 'table.sewing[data-style="PADDY PRO-9102"]'
    row = page.locator(f'{t} tr[data-code="002"]')
    order = int(row.locator('td').nth(1).inner_text().replace(',', ''))
    assert int(row.locator('td.bal').inner_text().replace(',', '')) == round(order * 1.03), 'no input yet: balance = order qty + 3%'
    page.evaluate('window.__same_page = 1')
    row.locator('input.sew').fill('1200'); row.locator('input.sew').dispatch_event('change')
    page.wait_for_selector(f'{t} tr[data-code="002"] .source:has-text("manual")')
    # no page reload: the balance, the style total and the production table all update in place
    assert page.evaluate('window.__same_page') == 1, 'the page reloaded after typing'
    assert int(row.locator('td.bal').inner_text().replace(',', '')) == round(order * 1.03 - 1200)
    assert int(page.locator(f'{t} tr.sew-total td[data-t="in"]').inner_text().replace(',', '')) == 1200
    assert page.locator('table#shipment tbody[data-style="PADDY PRO-9102"] tr.style-sub td.sew-sub').inner_text().replace(',', '') == '1200'
    page.reload(); page.wait_for_selector('table.sewing')
    row = page.locator(f'{t} tr[data-code="002"]')
    assert int(row.locator('td.bal').inner_text().replace(',', '')) == round(order * 1.03 - 1200), row.inner_text()
    # remarks are saved and survive a reload
    row.locator('input.remarks').fill('waiting for trims'); row.locator('input.remarks').dispatch_event('change')
    page.wait_for_timeout(200)
    # the planner's mark for the first shipment week: · → ✓ → ✗ → ·
    mark = row.locator('button.mark').first
    assert mark.inner_text() == '·'
    mark.click(); assert mark.inner_text() == '✓'
    mark.click(); assert mark.inner_text() == '✗'
    mark.click(); assert mark.inner_text() == '·'
    mark.click(); page.wait_for_timeout(200)
    page.reload(); page.wait_for_selector('table.sewing')
    row = page.locator(f'{t} tr[data-code="002"]')
    assert row.locator('input.remarks').input_value() == 'waiting for trims'
    assert row.locator('button.mark').first.inner_text() == '✓'
    # week order qtys add up to the colour's order qty, and every style table has the same columns (so they line up)
    wk = sum(int(x) for x in row.locator('td.wk-start').evaluate_all("els => els.map((e) => e.dataset.qty || '0')"))
    assert row.locator('td.wk-lines .po3').first.inner_text().startswith('…') and len(row.locator('td.wk-lines .po3').first.inner_text()) == 4, 'last 3 digits of the PO'
    assert row.locator('td.wk-lines .ctry').count() >= 1
    # the lines show only on hover: hidden at rest, visible (and inside the cell's column) while the mouse is over the qty
    tip = row.locator('td.wk-lines .wk-tip').first
    assert tip.evaluate('e => getComputedStyle(e).opacity') == '0', 'breakdown hidden at rest'
    row.locator('td.wk-lines .wk-qty').first.hover()
    assert tip.evaluate('e => getComputedStyle(e).opacity') == '1', 'breakdown shows on hover'
    assert tip.is_visible() and tip.bounding_box()['height'] > 20
    row.scroll_into_view_if_needed(); row.locator('td.wk-lines .wk-qty').first.hover(); page.mouse.wheel(0, 150); row.locator('td.wk-lines .wk-qty').first.hover(); page.screenshot(path='/tmp/hover.png')
    assert wk == order, (wk, order)
    counts = {page.locator(f'table.sewing >> nth={i} >> thead tr >> nth=0 >> th').count() for i in range(page.locator('table.sewing').count())}
    assert len(counts) == 1, counts
    total = page.locator(f'{t} tr.sew-total td').nth(1).inner_text()
    assert total.strip() != ''

def check_sewing_cells_move_with_arrow_keys(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table.sewing')
    t = 'table.sewing[data-style="PADDY PRO-9102"]'
    first = page.locator(f'{t} tr[data-code] input.sew').nth(0)
    first.focus(); first.fill('300')
    page.keyboard.press('ArrowDown'); page.wait_for_timeout(300)
    assert page.evaluate("document.activeElement.className") == 'cell sew', 'ArrowDown goes to the next colour\'s sewing input'
    assert page.evaluate("document.activeElement === document.querySelectorAll('table.sewing[data-style=\"PADDY PRO-9102\"] input.sew')[1]")
    assert page.locator(f'{t} tr[data-code] input.sew').nth(0).input_value() == '300', 'saved when leaving the cell'
    page.keyboard.press('ArrowUp'); page.keyboard.press('ArrowUp'); page.keyboard.press('ArrowDown')
    assert page.locator(f'{t} tr[data-code] input.sew').nth(0).input_value() == '300', 'arrow keys must not change the number'
    page.keyboard.press('ArrowUp'); page.keyboard.press('ArrowRight'); page.wait_for_timeout(100)
    assert page.evaluate("document.activeElement.className") == 'cell remarks', 'ArrowRight goes to the remarks box'
    page.keyboard.press('ArrowRight'); page.wait_for_timeout(100)
    assert page.evaluate("document.activeElement.className").startswith('mark'), 'then to the week mark button'
    page.keyboard.press('Space')
    assert page.evaluate("document.activeElement.textContent") == '✓', 'Space marks the week'
    page.keyboard.press('ArrowDown')
    assert page.evaluate("document.activeElement.className").startswith('mark'), 'ArrowDown goes to the next colour\'s mark'


def check_production_line_sewing_input_remarks_and_marks_sync_the_section(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table#shipment')
    lines = lambda: page.locator('table#shipment tbody[data-style="PADDY PRO-9102"] tr.line').filter(has_text='002 ')
    sec = 'table.sewing[data-style="PADDY PRO-9102"] tr[data-code="002"]'
    assert lines().count() >= 2
    assert lines().first.locator('input.line-remark').count() == 2, 'two remarks columns on every line'
    # typing the sewing input on one line: the colour total below becomes that figure, and the other lines keep their (automatic) figures
    before = lines().locator('td.sew input').evaluate_all('els => els.map((e) => Number(e.value))')
    first = lines().first.locator('td.sew input')
    first.fill('50'); first.dispatch_event('change')
    page.wait_for_selector(f'{sec} .source:has-text("line entries")')
    now = lines().locator('td.sew input').evaluate_all('els => els.map((e) => Number(e.value))')
    assert now[0] == 50 and now[1:] == before[1:], (before, now)
    assert int(page.locator(f'{sec} input.sew').input_value()) == sum(now), 'the section total is the sum of the lines'
    # two remarks and an ok mark on the line survive a reload
    r1, r2 = lines().first.locator('input.line-remark').nth(0), lines().first.locator('input.line-remark').nth(1)
    r1.fill('trim short'); r1.dispatch_event('change'); r2.fill('follow up Mon'); r2.dispatch_event('change')
    page.wait_for_timeout(200)
    lines().first.locator('button.mark').click(); page.wait_for_timeout(300)
    assert lines().first.locator('button.mark').inner_text() == '✓'
    # the section's week mark follows: that week has more lines than the one marked, so it shows ½, or ✓ when it was the only line
    wk = page.locator(f'{sec} button.mark').first.inner_text()
    assert wk in ('✓', '½'), wk
    page.reload(); page.wait_for_selector('table#shipment')
    assert lines().first.locator('input.line-remark').nth(0).input_value() == 'trim short'
    assert lines().first.locator('input.line-remark').nth(1).input_value() == 'follow up Mon'
    assert lines().first.locator('td.sew input').input_value() == '50'
    assert page.locator(f'{sec} input.sew').input_value() == str(sum(lines().locator('td.sew input').evaluate_all('els => els.map((e) => Number(e.value))')))
    # tapping the section's week mark marks every line of that week; ✓ → ✗
    btn = page.locator(f'{sec} button.mark').first
    while btn.inner_text() != '✗': btn.click(); page.wait_for_timeout(250)
    week_lines = [i for i in range(lines().count()) if lines().nth(i).locator('button.mark').inner_text() == '✗']
    assert week_lines, 'the lines of that week are marked ✗'
    # typing the colour total in the section goes back to the automatic split (sum = typed figure)
    inp = page.locator(f'{sec} input.sew'); inp.fill('10'); inp.dispatch_event('change')
    page.wait_for_selector(f'{sec} .source:has-text("manual")'); page.wait_for_timeout(300)
    assert sum(lines().locator('td.sew input').evaluate_all('els => els.map((e) => Number(e.value))')) == 10
    assert lines().first.locator('input.line-remark').nth(0).input_value() == 'trim short', 'remarks stay'

def check_production_colorwise_sort_groups_colours_under_each_style(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table#shipment')
    body = 'table#shipment tbody[data-style="PADDY PRO-9102"] tr.line'
    colours = lambda: page.locator(body).evaluate_all("rows => rows.map((r) => r.cells[5].textContent.trim().slice(0, 3))")
    assert page.input_value('#prod-sort') == 'date'
    page.select_option('#prod-sort', 'color')
    c = colours()
    assert c == sorted(c) and len(set(c)) >= 2, c
    page.reload(); page.wait_for_selector('table#shipment')
    assert page.input_value('#prod-sort') == 'color', 'the choice is remembered'
    page.select_option('#prod-sort', 'date')
    assert page.input_value('#prod-sort') == 'date'

def check_fabric_received_tab_lists_receipts_by_date(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/daily'); page.wait_for_selector('h1:has-text("Daily uploads")')
    page.set_input_files('#daily-files-input', [os.path.join(fx, 'fabric-received.xlsx')])
    page.wait_for_selector('#daily-summary')
    page.click('button:has-text("Save today")'); page.wait_for_selector('#daily-result .notice.ok')
    page.click('nav >> text=Fabric received')
    page.wait_for_selector('h1:has-text("Fabric received")')
    page.fill('#rc-from', '2026-11-01'); page.fill('#rc-to', '2026-11-30'); page.dispatch_event('#rc-to', 'change')
    page.wait_for_selector('#rc-table')
    day = page.locator('#rc-table tr.rc-day').first
    assert '29 Nov 2026' in day.inner_text() and '150' in day.inner_text(), day.inner_text()
    assert page.locator('#rc-table tbody tr:not(.rc-day)').count() == 1
    assert '150' in page.inner_text('#rc-kpis')
    assert page.locator('#rc-chart .rc-bar').count() == 30, 'every day of the range has a bar'
    page.fill('#rc-search', 'zzzz'); page.wait_for_selector('#rc-empty')
    page.fill('#rc-search', '')
    with page.expect_download() as d:
        page.click('#rc-download')
    assert d.value.suggested_filename == 'Fabric_received_2026-11-01_2026-11-30.xlsx'
    page.click('button[data-range="today"]'); page.wait_for_timeout(300)
    assert page.input_value('#rc-from') == page.input_value('#rc-to')
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.fill('#rc-from', '2026-11-01'); page.fill('#rc-to', '2026-11-30'); page.dispatch_event('#rc-to', 'change'); page.wait_for_selector('#rc-table')
    page.screenshot(path='/tmp/received_tab.png', full_page=True)

def check_sewing_table_shows_print_and_embroidery_in_out(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/daily'); page.wait_for_selector('h1:has-text("Daily uploads")')
    _drop(page, fx)
    page.locator('#daily-unknown .ask', has_text='Paddy Pro X').locator('select').select_option(label='PADDY PROX6736')
    page.locator('#daily-unknown .ask', has_text='Paule X').locator('select').select_option(label='PAULE X(4210')
    page.click('button:has-text("Save today")'); page.wait_for_selector('#daily-result .notice.ok')
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table.sewing')
    heads = page.locator('table.sewing').first.locator('thead tr').first.locator('th').all_inner_texts()
    i = heads.index('Print in')
    assert heads[i:i + 4] == ['Print in', 'Print out', 'Emb in', 'Emb out'], heads
    figures = [t for t in page.locator('table.sewing td.pe:not(.muted)').all_inner_texts() if t.strip()]
    assert figures, 'print / embroidery figures from the reports are shown'
    assert page.locator('table.sewing tr.sew-total').first.locator('td').count() == page.locator('table.sewing tbody tr').first.locator('td').count()
