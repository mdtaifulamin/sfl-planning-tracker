# Pre-production tab: styles from the app, planner fills after the PP meeting (saved on change), open-item chips, Excel in report order.
import os, tempfile
from openpyxl import load_workbook
from common import save_so

def check_preproduction_lists_styles_saves_and_downloads(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/preproduction'); page.wait_for_selector('#pp-table')
    assert page.inner_text('#top nav a.active') == 'Pre-production'
    rows = page.locator('#pp-table tbody tr[data-style]')
    n = rows.count()
    assert n >= 2, n
    assert '30003525' in page.inner_text('#pp-table tr.pp-so')
    pp_chip = page.inner_text('.chip[data-flag="pp"]')
    assert f'({n})' in pp_chip, pp_chip                     # nothing filled yet: every style still needs its PP meeting
    first = rows.first
    style = first.locator('td.pp-style').inner_text()
    first.locator('select[data-key="sample_approval"]').select_option('Approved')
    first.locator('input[data-key="operations"]').fill('Emb & Print'); first.locator('input[data-key="operations"]').press('Tab')
    first.locator('input[data-key="pp_date"]').fill('2026-11-24'); first.locator('input[data-key="pp_date"]').dispatch_event('change')
    page.wait_for_function(f"document.querySelector('.chip[data-flag=\"pp\"]').textContent.includes('({n - 1})')")
    page.reload(); page.wait_for_selector('#pp-table')
    row = page.locator('#pp-table tbody tr[data-style]').filter(has_text=style).first
    assert row.locator('input[data-key="operations"]').input_value() == 'Emb & Print'
    assert row.locator('select[data-key="sample_approval"]').input_value() == 'Approved'
    page.click('.chip[data-flag="pp"]')
    assert page.locator('#pp-table tbody tr[data-style]').count() == n - 1
    page.click('.chip[data-flag="all"]')
    page.fill('#pp-search', style)
    assert page.locator('#pp-table tbody tr[data-style]').count() >= 1
    with page.expect_download() as dl:
        page.click('#pp-excel')
    p = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(p)
    ws = load_workbook(p)['Pre-production']
    head = [c.value for c in ws[1]]
    assert head[:5] == ['SO', 'Buyer', 'Style Name', 'Style- No', 'Season'] and head[-1] == 'Remarks2', head
    vals = [c.value for c in ws[2]]
    assert vals[0] == 'SO-3525' and vals[2] == style and vals[12] == 'Emb & Print', vals

def check_preproduction_import_old_excel(page, base, fx):
    from openpyxl import Workbook
    import datetime
    save_so(page, base, fx)
    page.goto(base + '#/preproduction'); page.wait_for_selector('#pp-table')
    first = page.locator('#pp-table tbody tr[data-style]').first
    style = first.locator('td.pp-style').inner_text()
    first.locator('input[data-key="operations"]').fill('Kept'); first.locator('input[data-key="operations"]').press('Tab')
    page.wait_for_timeout(300)
    wb = Workbook(); ws = wb.active; ws.title = 'SO-3525'
    ws.append(['Hugo Boss'])
    ws.append(['SO', 'Buyer', 'Style Name', 'Item', 'Order qty', 'Ship date', 'PP Date', 'Season', 'O/P', 'Pilot ', 'Pilot Line', 'Pilot Start date', 'Pilot End date', 'Remarks'])
    ws.append([3525, 'Hugo Boss', style.lower(), None, 10, None, datetime.datetime(2026, 11, 24), 'FA27', 'From Excel', 'Yes', 'L-7', datetime.datetime(2026, 12, 1), None, 'old'])
    ws.append([3525, 'Hugo Boss', 'NOT A STYLE', None, 1, None, None, None, 'X', None, None, None, None, None])
    ws2 = wb.create_sheet('SO-2983'); ws2.append(['Hugo Boss']); ws2.append(['SO', 'Buyer', 'Style Name', 'PP Date']); ws2.append([2983, 'Hugo Boss', 'OLD', datetime.datetime(2025, 1, 1)])
    p = os.path.join(tempfile.mkdtemp(), 'PPM - List SO Wise.xlsx'); wb.save(p)
    page.set_input_files('#pp-import', p)
    page.wait_for_selector('#pp-import-dialog[open]')
    txt = page.inner_text('#pp-import-dialog')
    assert '1 style(s) match' in txt and 'SOs not in the app (skipped) (1)' in txt and 'Styles not found' in txt, txt
    page.click('#pp-import-go')
    page.wait_for_selector('.notice.ok:has-text("Imported")')
    row = page.locator('#pp-table tbody tr[data-style]').filter(has_text=style).first
    assert row.locator('input[data-key="operations"]').input_value() == 'Kept', 'empty-only: what was typed in the app stays'
    assert row.locator('input[data-key="pilot_line"]').input_value() == 'L-7'
    assert row.locator('input[data-key="pp_date"]').input_value() == '2026-11-24'
    page.reload(); page.wait_for_selector('#pp-table')
    row = page.locator('#pp-table tbody tr[data-style]').filter(has_text=style).first
    assert row.locator('input[data-key="pilot"]').input_value() == 'Yes', 'saved'

def check_preproduction_moves_like_excel(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/preproduction'); page.wait_for_selector('#pp-table')
    rows = page.locator('#pp-table tbody tr[data-style]')
    active = lambda: page.evaluate("(() => { const a = document.activeElement; const tr = a.closest('tr[data-style]'); return [a.dataset.key, [...document.querySelectorAll('#pp-table tbody tr[data-style]')].indexOf(tr)]; })()")
    rows.nth(0).locator('input[data-key="operations"]').click()
    page.keyboard.press('ArrowDown'); assert active() == ['operations', 1], active()
    page.keyboard.press('ArrowUp'); assert active() == ['operations', 0], active()
    page.keyboard.press('ArrowRight'); assert active() == ['remarks', 0], active()         # whole text selected: moves
    page.keyboard.press('ArrowLeft'); page.keyboard.press('ArrowLeft'); assert active() == ['pp_date', 0], active()
    page.keyboard.press('ArrowLeft'); assert active() == ['sample_approval', 0], active()
    before = rows.nth(0).locator('select[data-key="sample_approval"]').input_value()
    page.keyboard.press('ArrowDown'); assert active() == ['sample_approval', 1], active()
    assert rows.nth(0).locator('select[data-key="sample_approval"]').input_value() == before, 'arrows move, never change the drop-down'
    page.keyboard.press('Enter'); assert active() == ['sample_approval', 2], active()
    rows.nth(0).locator('input[data-key="brand"]').click(); page.keyboard.type('BOSS'); page.keyboard.press('Enter')
    assert active() == ['brand', 1], active()
    page.wait_for_timeout(300); page.reload(); page.wait_for_selector('#pp-table')
    assert page.locator('#pp-table tbody tr[data-style]').nth(0).locator('input[data-key="brand"]').input_value() == 'BOSS', 'moving away saves the cell'

def check_preproduction_column_widths_drag_and_remember(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/preproduction'); page.wait_for_selector('#pp-table')
    width = lambda i: page.evaluate(f"document.querySelectorAll('#pp-table colgroup col')[{i}].getBoundingClientRect().width || parseFloat(document.querySelectorAll('#pp-table colgroup col')[{i}].style.width)")
    th = page.locator('#pp-table thead th').nth(12)                  # Operations
    w0 = width(12)
    grip = th.locator('.col-grip'); grip.scroll_into_view_if_needed(); box = grip.bounding_box()
    page.mouse.move(box['x'] + 4, box['y'] + box['height'] / 2); page.mouse.down()
    page.mouse.move(box['x'] + 104, box['y'] + box['height'] / 2, steps=5); page.mouse.up()
    w1 = width(12)
    assert 90 <= w1 - w0 <= 110, (w0, w1)
    page.reload(); page.wait_for_selector('#pp-table')
    assert abs(width(12) - w1) < 2, 'remembered'
    g2 = page.locator('#pp-table thead th').nth(12).locator('.col-grip'); g2.scroll_into_view_if_needed(); g2.dblclick()
    assert abs(width(12) - w0) < 2, 'double-click: default width'

def check_preproduction_column_filters(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/preproduction'); page.wait_for_selector('#pp-table')
    heads = page.locator('#pp-table thead th')
    assert heads.count() == page.locator('#pp-table thead th button.filter-btn').count(), 'every column has a filter'
    rows = page.locator('#pp-table tbody tr[data-style]')
    n = rows.count()
    first = rows.first
    first.locator('select[data-key="sample_approval"]').select_option('Approved'); page.wait_for_timeout(300)
    # Sample Approval column: keep only "Approved"
    names = [t.split('▾')[0].strip() for t in heads.all_inner_texts()]
    col = names.index('Sample Approval')
    page.click(f'#pp-table thead th >> nth={col} >> button.filter-btn')
    page.wait_for_selector('.f-menu')
    page.click('.f-menu .f-all input'); page.click('.f-menu input[data-key="Approved"]'); page.click('.f-menu .f-apply')
    assert page.locator('#pp-table tbody tr[data-style]:visible').count() == 1
    assert f'1 of {n} styles' in page.inner_text('#pp-filter-count')
    assert page.locator('#pp-table tr.pp-so:visible').count() == 1, 'only the SO that still has a style shown'
    page.click('#pp-filter-count button')
    assert page.locator('#pp-table tbody tr[data-style]:visible').count() == n

def check_preproduction_add_new_sample_status(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/preproduction'); page.wait_for_selector('#pp-table')
    page.once('dialog', lambda d: d.accept('Lab dip pending'))
    first = page.locator('#pp-table tbody tr[data-style]').first
    first.locator('select[data-key="sample_approval"]').select_option('__add__')
    page.wait_for_timeout(500)
    assert page.locator('#pp-table tbody tr[data-style]').first.locator('select[data-key="sample_approval"]').input_value() == 'Lab dip pending'
    # every style's list now offers it, and it is kept after a reload
    others = page.locator('#pp-table tbody tr[data-style]').nth(1).locator('select[data-key="sample_approval"] option').all_inner_texts()
    assert 'Lab dip pending' in others and '+ Add new…' in others, others
    page.reload(); page.wait_for_selector('#pp-table')
    assert page.locator('#pp-table tbody tr[data-style]').first.locator('select[data-key="sample_approval"]').input_value() == 'Lab dip pending'
