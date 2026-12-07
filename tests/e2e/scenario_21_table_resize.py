# Every table: drag a column edge to resize, remembered after reload; double-click goes back; frozen Shipments columns keep their width.
import datetime, importlib.util, os
from common import save_so
_s = importlib.util.spec_from_file_location('s8', os.path.join(os.path.dirname(__file__), 'scenario_8_shipments.py')); _m = importlib.util.module_from_spec(_s); _s.loader.exec_module(_m)

def _drag(page, grip, dx):
    grip.scroll_into_view_if_needed(); b = grip.bounding_box()
    page.mouse.move(b['x'] + 4, b['y'] + b['height'] / 2); page.mouse.down()
    page.mouse.move(b['x'] + 4 + dx, b['y'] + b['height'] / 2, steps=5); page.mouse.up()

def check_orders_table_columns_resize_and_remember(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/orders'); page.wait_for_selector('main table thead th .col-grip')
    th = page.locator('main table thead th').nth(2)
    w0 = th.evaluate('e => e.offsetWidth')
    _drag(page, th.locator('.col-grip'), 80)
    w1 = page.locator('main table thead th').nth(2).evaluate('e => e.offsetWidth')
    assert 70 <= w1 - w0 <= 90, (w0, w1)
    page.reload(); page.wait_for_selector('main table.cols-fixed')
    assert abs(page.locator('main table thead th').nth(2).evaluate('e => e.offsetWidth') - w1) <= 2, 'remembered'
    page.locator('main table thead th').nth(2).locator('.col-grip').dblclick()
    assert abs(page.locator('main table thead th').nth(2).evaluate('e => e.offsetWidth') - w0) <= 3, 'double-click: back to default'

def check_shipments_sheet_resizes_but_keeps_frozen_columns(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _m._plan_file(datetime.datetime(2026, 12, 29)))
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    page.select_option('#period', '2026-12-28'); page.wait_for_selector('table.sheet thead tr.heads th .col-grip')
    heads = page.locator('table.sheet thead tr.heads th')
    assert heads.nth(0).locator('.col-grip').count() == 0 and heads.nth(1).locator('.col-grip').count() == 0, 'SO / Style frozen: fixed widths'
    w0 = heads.nth(4).evaluate('e => e.offsetWidth')
    _drag(page, heads.nth(4).locator('.col-grip'), 60)
    assert heads.nth(4).evaluate('e => e.offsetWidth') - w0 >= 50
