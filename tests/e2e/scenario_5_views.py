# Task 12: fabric view, shipment view, flags panel, settings.
from common import save_so, upload_pdfs, sign_in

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
    t = page.locator('tr[data-material="000000001500090040"]').inner_text()
    assert '304.67' in t and 'short 294.67' in t, t   # the week need stays; the 10 kg leftover covers part of it
    row.locator('input.excess').fill('20'); row.locator('input.excess').dispatch_event('change')
    page.wait_for_function("document.querySelector('tr[data-material=\"000000001500090040\"]').innerText.includes('769.26')")
    assert page.locator('tr[data-material="000000001500090041"] .colors .warn-mark').count() == 1     # 493 not linked
    assert '4901981183' in page.inner_text('#flags')

def check_shipment_view_priority_and_flag_checked(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/shipment')
    page.wait_for_selector('table#shipment')
    rows = page.locator('table#shipment tbody tr', has_text='4901977291')
    assert rows.count() == 11, rows.count()
    first = page.locator('table#shipment tbody tr.line').first.inner_text()
    assert 'Canada' in first or 'USA' in first, first
    assert page.locator('table#shipment tbody tr', has_text='4901981183*').count() == 1      # no PDF yet -> SAP row
    # the sewing table's week cells name the country (from the PO PDF) next to the last 3 digits of the PO
    assert any(t.strip() for t in page.locator('table.sewing td.wk-lines .ctry').all_inner_texts()), 'country in the week cells'
    # grouped by style: a header and a subtotal per style, and a grand total whose Qty is the sum of the subtotals
    assert page.locator('table#shipment tbody tr.style-head').count() == page.locator('table#shipment tbody tr.style-sub').count() >= 1
    qty = lambda loc: sum(int(t.replace(',', '') or 0) for t in loc.all_inner_texts())
    assert qty(page.locator('table#shipment tr.line td:nth-child(8)')) == qty(page.locator('table#shipment tr.style-sub td:nth-child(2)')) == int(page.inner_text('table#shipment tfoot td:nth-child(2)').replace(',', '')), 'subtotals add up'
    first = page.locator('table#shipment tr.style-sub').first   # sewing column of the subtotal sits under the sewing column of the lines (same position)
    assert first.locator('td').count() == 15 and page.locator('table#shipment tr.line').first.locator('td').count() == 21
    page.click('table#shipment tr.style-head >> nth=0'); assert page.locator('table#shipment tbody.folded').count() == 1
    page.click('table#shipment tr.style-head >> nth=0'); assert page.locator('table#shipment tbody.folded').count() == 0
    pr = page.locator('table#shipment input.priority').first
    page.evaluate('window.__same_page = 1')
    pr.fill('1'); pr.dispatch_event('change')
    page.wait_for_timeout(300)
    assert page.evaluate('window.__same_page') == 1, 'the page reloaded after changing a priority'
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

def check_settings_admin_adds_user_sets_role_and_password(page, base, fx):
    ANN = '#users tbody tr:has(td:first-child:text-is("Ann"))'
    sign_in(page, base)
    page.goto(base + '#/settings'); page.wait_for_selector('#users')
    page.fill('#nu-email', 'bad'); page.click('#nu-add')
    assert 'valid email' in page.inner_text('#users-msg')
    page.fill('#nu-email', 'ann@sfl.com'); page.fill('#nu-name', 'Ann'); page.select_option('#nu-role', 'viewer')
    page.click('#nu-suggest'); pw = page.input_value('#nu-pw'); assert len(pw) == 10
    page.click('#nu-add')
    page.wait_for_selector(ANN)
    assert 'ann@sfl.com' in page.inner_text('#users-msg') and pw in page.inner_text('#users-msg')
    row = page.locator(ANN)
    assert row.locator('select.role').input_value() == 'viewer'
    row.locator('select.role').select_option('editor')
    page.wait_for_function("document.querySelector('#users-msg').innerText.includes('Read & write')")
    page.reload(); page.wait_for_selector('#users')
    assert page.locator(ANN).locator('select.role').input_value() == 'editor'
    page.locator(ANN).locator('button.set-pw').click()
    page.fill('#users input.pw', 'abc'); page.click('#users button.pw-save')
    assert 'at least 8' in page.inner_text('#users-msg')
    page.fill('#users input.pw', 'newpass99'); page.click('#users button.pw-save')
    page.wait_for_function("document.querySelector('#users-msg').innerText.includes('newpass99')")
    # you cannot change or remove yourself
    mine = page.locator('#users tbody tr', has_text='(you)')
    assert mine.locator('select.role').is_disabled() and mine.locator('button.remove-user').is_disabled()
    page.once('dialog', lambda d: d.accept())
    page.locator(ANN).locator('button.remove-user').click()
    page.wait_for_function("!document.querySelector('#users tbody').innerText.split('\\n').some((l) => l.startsWith('Ann'))")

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

def check_fabric_cells_move_with_keys_and_arrows_never_change_numbers(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/fabric')
    page.wait_for_selector('input.excess')
    ex = page.locator('input.excess')
    assert ex.first.get_attribute('type') == 'text'                         # no spinner: Up / Down never change the number
    first_id = ex.first.get_attribute('data-fid')
    ex.first.click(); page.keyboard.press('ArrowUp'); page.keyboard.press('ArrowUp')
    assert ex.first.input_value() == '' and ex.first.get_attribute('placeholder') == '0'   # zero shows as an empty cell with a grey 0 hint
    assert ex.first.input_value() == ''                                     # Up on the first cell: stays, number unchanged
    page.keyboard.type('5'); page.keyboard.press('ArrowDown')               # type, then move down: the 5 is saved and the cursor is in the cell below
    page.wait_for_function("(id) => document.activeElement.matches('input.excess') && document.activeElement.dataset.fid !== id", arg=first_id)
    page.wait_for_function("(id) => document.querySelector(`input.excess[data-fid=\"${id}\"]`).value === '5'", arg=first_id)
    page.keyboard.press('ArrowDown'); page.keyboard.press('ArrowUp')
    assert page.evaluate("(id) => document.querySelector(`input.excess[data-fid=\"${id}\"]`).value", first_id) == '5'
    # Right moves from Excess to Leftover of the same row (whole value is selected on entering a cell)
    page.evaluate("(id) => document.querySelector(`input.excess[data-fid=\"${id}\"]`).focus()", first_id)
    page.keyboard.press('ArrowRight')
    assert page.evaluate("document.activeElement.dataset.field") == 'leftover'
    assert page.evaluate("document.activeElement.dataset.fid") == first_id
    page.keyboard.press('ArrowLeft')
    assert page.evaluate("document.activeElement.dataset.field") == 'excess'
    # the saved value survives a reload
    page.reload(); page.wait_for_selector('input.excess')
    assert page.evaluate("(id) => document.querySelector(`input.excess[data-fid=\"${id}\"]`).value", first_id) == '5'

def check_fabric_screen_marks_body_and_trim_fabric(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/fabric')
    page.wait_for_selector('#fabric tbody tr[data-material]')
    assert page.locator('#fabric .part.role-body').count() >= 1                 # one Body per color group
    body = page.locator('#fabric tbody tr[data-material]', has=page.locator('.role-body')).first
    assert body.locator('td').nth(3).inner_text().strip().upper() not in ('PC', 'PCS'), body.inner_text()   # the Body is never a piece item

def check_fabric_header_text_is_readable(page, base, fx):
    # the coloured group band over the Fabric table must have enough contrast (white text on a light background was unreadable)
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('#fabric thead tr.band th')
    ratios = page.evaluate("""() => {
      const lum = (c) => { const [r, g, b] = c.match(/\\d+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
      return [...document.querySelectorAll('#fabric thead th')].map((th) => { const s = getComputedStyle(th); const a = lum(s.color) + .05, b = lum(s.backgroundColor) + .05; return [th.textContent.trim(), Math.max(a, b) / Math.min(a, b)]; });
    }""")
    bad = [r for r in ratios if r[1] < 4.5]
    assert not bad, bad

def check_shipment_cells_move_with_arrow_keys_and_never_change_numbers(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table#shipment input.priority')
    pri = page.locator('table#shipment input.priority')
    assert pri.count() >= 3
    pri.nth(0).focus()
    pri.nth(0).fill('5')
    key = page.keyboard.press
    pk0 = pri.nth(0).get_attribute('data-pk'); pid0 = pk0.split('|')[0]
    key('ArrowDown'); page.wait_for_timeout(400)
    active = page.evaluate("document.activeElement.className + '|' + (document.activeElement.dataset.pk || '')")
    assert active.startswith('cell priority') and not active.endswith('|' + pk0), active           # moved to the next row's priority box
    assert page.locator(f'table#shipment input.priority[data-pk^="{pid0}"]').first.input_value() == '5', 'moving saved the typed value'
    key('ArrowUp'); key('ArrowUp'); key('ArrowDown'); page.wait_for_timeout(400)
    vals = page.locator('table#shipment input.priority').evaluate_all("els => els.map(e => e.value)")
    assert sorted(vals) == sorted(['5', '5'] + [''] * (len(vals) - 2)), vals                      # arrow keys must not step any number
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table#allowances input.cell')
    cut = page.locator('table#allowances input.cut').first
    before = cut.input_value(); cut.focus(); page.keyboard.press('ArrowUp'); page.keyboard.press('ArrowDown')
    assert cut.input_value() == before, 'allowance number changed with the arrow keys'

def check_remove_fabric_line_and_undo(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/fabric')
    mat = 'tr[data-material="000000001500090041"]'
    page.wait_for_selector(mat)
    n = page.locator('#fabric tr[data-material]').count()
    answer = {'ok': False}
    page.on('dialog', lambda d: d.accept() if answer['ok'] else d.dismiss())    # Cancel on the question: nothing is removed
    page.locator(f'{mat} button.remove-line').click(); page.wait_for_timeout(200)
    assert page.locator('#fabric tr[data-material]').count() == n
    answer['ok'] = True
    page.locator(f'{mat} button.remove-line').click()
    page.wait_for_selector('#removed-fabrics tr[data-removal]')
    assert page.locator('#fabric tr[data-material]').count() == n - 1 and page.locator(mat).count() == 0
    assert '15 days' in page.inner_text('#removed-fabrics') and 'Undo' in page.inner_text('#removed-fabrics')
    page.reload(); page.wait_for_selector('#removed-fabrics tr[data-removal]')       # still there after a reload (kept, not just hidden)
    page.click('#removed-fabrics button.undo-remove')
    page.wait_for_selector(mat); page.wait_for_function("document.querySelectorAll('#removed-fabrics tr[data-removal]').length === 0")
    assert page.locator('#fabric tr[data-material]').count() == n


def check_fabric_excess_and_leftover_cells_take_notes(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('#fabric input.cell.excess')
    assert page.locator('#fabric button.cell-note.has').count() == 0
    # right-click the Excess cell: a note box opens; the note is kept after a reload and shows as a corner marker with the text on hover
    page.locator('#fabric input.cell.excess').first.click(button='right')
    page.fill('.note-pop textarea', '40 kg left over from SO-3398, moved here on 12 Nov'); page.click('.note-pop .note-save')
    page.wait_for_selector('#fabric button.cell-note.has')
    page.reload(); page.wait_for_selector('#fabric input.cell.excess')
    mark = page.locator('#fabric button.cell-note.has').first
    assert mark.get_attribute('title') == '40 kg left over from SO-3398, moved here on 12 Nov'
    assert page.locator('#fabric button.cell-note.has').count() == 1, 'only that cell has a note'
    # the Leftover cell has its own note; Shift+F2 opens it from the keyboard; Remove deletes it
    lo = page.locator('#fabric input.cell.leftover').first
    lo.focus(); page.keyboard.press('Shift+F2')
    page.fill('.note-pop textarea', 'counted by store'); page.click('.note-pop .note-save')
    page.wait_for_selector('#fabric button.cell-note.has >> nth=1')
    page.locator('#fabric button.cell-note.has').first.click()
    page.click('.note-pop .note-remove'); page.wait_for_timeout(200)
    assert page.locator('#fabric button.cell-note.has').count() == 1
    assert page.locator('#fabric button.cell-note.has').first.get_attribute('title') == 'counted by store'

def _bom_file():
    import os, tempfile
    from openpyxl import Workbook
    wb = Workbook(); ws = wb.active
    ws.append(['Material', 'Material Description', 'Plnt', 'BOM', 'Created', 'Created by', 'UoM', 'Base quantity', 'UoM', 'BOMcat', 'UoM', 'Quantity', 'UoM', 'Component', 'Material description', 'Item', 'Valid From', 'Chngd On', 'Changed By', 'Chngd On', 'Changed By', 'AltBOM'])
    ws.append(['2110012558', 'PADDY PRO-9102', '8120', '1', None, 'X', 'PC', 12, 'PC', 'M', 'PC', 3, 'KG', '1500090040', 'SD L/P/PIQUE 180 (002 BLACK)', '0010', None, None, '', None, '', '1'])
    path = os.path.join(tempfile.mkdtemp(), 'EXPORT_bom.xlsx'); wb.save(path)
    return path

def check_sap_bom_upload_sets_week_fabric_and_shows_consumption(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/upload'); page.wait_for_selector('#any-files', state='attached')
    page.set_input_files('#any-files', _bom_file())
    page.wait_for_selector('#upload-table')
    t = page.inner_text('#upload-table')
    assert 'SAP BOM (consumption)' in t and 'Saved: consumption of 1 fabrics and trims for 1 style' in t, t
    page.goto(base + '#/so/30003525/fabric')
    row = page.locator('tr[data-material="000000001500090040"]'); row.wait_for()
    cons = row.locator('td.cons')
    assert 'SAP 3' in cons.inner_text() and 'cons-off' in (cons.get_attribute('class') or ''), cons.inner_text()   # booking 3.207/dz vs SAP 3 = +6.9%
    # booking (3.207/dz) is bigger than SAP (3): the bigger need wins, so the booking is shown in bold as the one used (owner, 6 Dec 2026)
    assert cons.locator('div > b').count() == 1 and cons.locator('small b').count() == 0, cons.inner_html()

def check_production_style_order_and_folding(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table#shipment')
    names = lambda: page.locator('#shipment tbody[data-style]').evaluate_all('ts => ts.map(t => t.dataset.style)')
    a_z = names()
    assert a_z == sorted(a_z, key=str.lower), a_z
    sew = lambda: page.locator('div.sew-block').evaluate_all('bs => bs.map(b => b.dataset.style)')
    assert sew() == a_z, 'sewing section in the same order'
    page.select_option('#prod-style-sort', 'balance'); page.wait_for_timeout(200)
    assert sorted(names()) == sorted(a_z) and sew() == names()
    page.click('#prod-collapse-all')
    assert page.locator('#shipment tbody.folded').count() == len(a_z)
    assert page.locator('div.sew-block.folded').count() == len(a_z)
    page.reload(); page.wait_for_selector('table#shipment')
    assert page.input_value('#prod-style-sort') == 'balance', 'style order remembered'
    assert page.locator('#shipment tbody.folded').count() == len(a_z), 'folds remembered'
    first = page.locator('div.sew-block').first
    first.locator('h3.sew-head').click()
    assert 'folded' not in first.get_attribute('class')
    assert page.locator('#shipment tbody.folded').count() == len(a_z) - 1, 'unfolding in the sewing section unfolds the table too'
    page.click('#prod-expand-all')
    assert page.locator('#shipment tbody.folded').count() == 0 and page.locator('div.sew-block.folded').count() == 0
    page.select_option('#prod-style-sort', 'name')

def check_fabric_weeks_start_at_each_colours_own_first_shipment(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('#fabric tr.style-head')
    heads = page.locator('#fabric thead th.wk-name').all_inner_texts()
    assert heads and heads[0] == '1st shipment', heads
    bands = page.locator('#fabric tr.color-group').all()
    assert bands
    for band in bands:
        dates = band.locator('td.wk-date').all_inner_texts()
        filled = [d for d in dates if d]
        if not filled: continue                                          # e.g. fabrics not linked to a colour
        assert dates[0].startswith('Mon '), (band.inner_text(), dates)   # the colour's first week sits in the first column
        assert dates[:len(filled)] == filled, 'a colour\'s weeks start at the left with no gaps'
    # every week cell of a colour's fabric rows inside its own weeks holds a figure (no "–" gaps)
    first = page.locator('#fabric tbody tr[data-material]').first.locator('td.wk-start').first
    assert first.inner_text().strip() not in ('', '–'), first.inner_text()

def check_production_sewing_weeks_follow_each_styles_shipments(page, base, fx):
    _with_po91(page, base, fx)
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table.sewing')
    for table in page.locator('table.sewing').all():
        heads = table.locator('thead th.wk-name')
        weeks = [heads.nth(i).get_attribute('data-week') for i in range(heads.count())]
        filled = [w for w in weeks if w]
        assert filled and heads.first.inner_text().startswith('1st shipment') and 'Wk ' in heads.first.inner_text(), heads.first.inner_text()
        assert weeks[:len(filled)] == filled and filled == sorted(filled), weeks   # the style's own weeks, from the first column, in date order
        for row in table.locator('tbody tr[data-code]').all():                     # every colour's figure sits under the style's week it ships in
            for c in row.locator('td.wk-lines').all():
                idx = row.locator('td.wk-start').evaluate_all('(els, el) => els.indexOf(el)', c.element_handle())
                assert weeks[idx], (idx, weeks)

def check_production_colour_hover_shows_fabric_required_and_balance(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/shipment'); page.wait_for_selector('table.sewing')
    cell = page.locator('table.sewing td.fab-hover').first
    tip = page.locator('.float-tip')
    page.mouse.move(5, 5); page.wait_for_timeout(100)   # the mouse rests away from the colours
    assert not tip.is_visible(), 'hidden until hover'
    cell.locator('.fab-name').hover(); page.wait_for_timeout(250)
    assert tip.is_visible(), 'shown on hover'
    t = tip.inner_text()
    assert 'Required' in t and 'Balance' in t, t
    assert tip.locator('.fab-row:not(.fab-th)').count() >= 1, t
    page.screenshot(path='/tmp/fab_hover.png')

def check_fabric_tab_download_one_po(page, base, fx):
    import os, tempfile
    from openpyxl import load_workbook
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('#po-fabric-pick')
    assert page.locator('#po-fabric-download').is_disabled()
    po = page.locator('#po-fabric-pick option').nth(1).get_attribute('value')
    page.select_option('#po-fabric-pick', po)
    with page.expect_download() as dl:
        page.click('#po-fabric-download')
    out = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(out)
    assert dl.value.suggested_filename == f'Fabric_SO3525_PO{po}.xlsx', dl.value.suggested_filename
    ws = load_workbook(out).active
    assert [c.value for c in ws[2]][:3] == ['Style', 'PO', 'Item']
    assert ws.cell(3, 2).value == po, [c.value for c in ws[3]]
    assert ws.cell(ws.max_row, 1).value == 'Total'
