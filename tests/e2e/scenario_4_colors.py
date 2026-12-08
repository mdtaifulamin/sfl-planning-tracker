# Task 11: color matching screen.
from common import save_so, upload_pdfs

def _style(page, name):
    return page.locator(f'.style-links[data-style="{name}"]')

def check_auto_links_drag_link_unlink_and_reload(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-92.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977292")')
    page.goto(base + '#/so/30003525/colors')
    st = _style(page, 'PAULE X(4210')
    st.wait_for()
    assert st.locator('.item.fabric.unlinked').count() == 3
    import re
    subs = st.locator('.item.fabric .muted').all_inner_texts()      # booked qty beside each fabric, e.g. "296.37 KG"
    assert subs and all(re.match(r'^[\d,.]+ \w+$', t) for t in subs), subs
    status = st.locator('.link-status').inner_text()
    assert '⚠ 3 need you' in status, status
    # drag the first uncoded fabric to SAP color 100
    src = st.locator('.item.fabric.unlinked .dot').first
    dst = st.locator('.item.sap[data-code="100"] .dot')
    src.drag_to(dst)
    page.wait_for_function("document.querySelector('.style-links[data-style=\"PAULE X(4210\"] .link-status').innerText.includes('2 need you')")
    # a fabric may be linked to two SAP colors
    src2 = st.locator('.item.fabric[data-id] .dot').first
    st.locator('.item.sap[data-code="001"] .dot').click(); src2.click()
    # reload keeps links
    page.reload()
    st = _style(page, 'PAULE X(4210'); st.wait_for()
    assert '2 need you' in st.locator('.link-status').inner_text()
    # remove a link by clicking its line then Remove
    before = st.locator('svg path.link').count()
    st.locator('svg path.link').first.click(force=True)
    page.click('button:has-text("Remove selected link")')
    page.wait_for_function(f"document.querySelectorAll('.style-links[data-style=\"PAULE X(4210\"] svg path.link').length === {before - 1}")

def check_selected_link_shows_remove_button_on_the_line(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-92.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977292")')
    page.goto(base + '#/so/30003525/colors')
    st = _style(page, 'PAULE X(4210'); st.wait_for()
    n = st.locator('svg path.link').count()
    assert n >= 2 and st.locator('.link-remove:visible').count() == 0          # no button until a line is selected
    st.locator('svg path.hit').first.click(force=True)                          # the wide invisible line is easy to hit
    chip = st.locator('.link-remove'); chip.wait_for(state='visible')
    box, area = chip.bounding_box(), st.locator('.link-area').bounding_box()
    assert area['x'] <= box['x'] and box['x'] + box['width'] <= area['x'] + area['width'] + 1, (box, area)   # sits on the line, inside the linking area
    chip.click()                                                                # one click removes that link
    page.wait_for_function(f"document.querySelectorAll('.style-links[data-style=\"PAULE X(4210\"] svg path.link').length === {n - 1}")
    assert st.locator('.link-remove:visible').count() == 0
    st.locator('svg path.hit').first.click(force=True); st.locator('.link-remove').wait_for(state='visible')
    st.locator('h2').click()                                                    # click elsewhere: the button goes away, nothing removed
    page.wait_for_function("document.querySelectorAll('.link-remove:not([hidden])').length === 0")
    assert st.locator('svg path.link').count() == n - 1
    st.locator('svg path.hit').first.click(force=True); st.locator('.link-remove').wait_for(state='visible')
    page.keyboard.press('Delete')                                               # Delete key does the same
    page.wait_for_function(f"document.querySelectorAll('.style-links[data-style=\"PAULE X(4210\"] svg path.link').length === {n - 2}")

def check_top_bar_and_so_menu_stay_in_view_while_scrolling(page, base, fx):
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-92.pdf'])
    page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977292")')
    page.goto(base + '#/so/30003525/colors')
    _style(page, 'PAULE X(4210').wait_for()
    page.evaluate('window.scrollTo(0, 900)'); page.wait_for_timeout(200)
    assert page.evaluate('window.scrollY') > 300
    bar, menu, title = (page.locator(s).bounding_box() for s in ('header#top', 'nav.so-nav', '.sticky-head h1'))
    assert bar['y'] == 0 and bar['height'] > 20, bar                                    # top bar stays at the top
    assert 0 <= menu['y'] - (bar['y'] + bar['height']) <= 16, (bar, menu)               # SO menu sits right under it
    assert menu['y'] + menu['height'] <= title['y'] + 1 and title['y'] < bar['height'] + 60, (menu, title)   # and the title row with the Remove button
    assert page.locator('button:has-text("Remove selected link")').is_visible()
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('nav.so-nav')
    page.evaluate('window.scrollTo(0, 400)'); page.wait_for_timeout(200)
    assert page.locator('nav.so-nav').bounding_box()['y'] < page.locator('header#top').bounding_box()['height'] + 20 and page.locator('#so-switch').is_visible()   # the SO menu stays on every SO screen

def check_click_a_color_lights_up_its_links(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links svg path.link')
    sec = page.locator('.style-links').first
    sap = sec.locator('.item.sap').first
    code = sap.get_attribute('data-code')
    sap.locator('.label').click()
    assert 'focusing' in sec.get_attribute('class')
    lit = sec.locator('svg path.link.lit')
    n = sec.locator('svg path.link').count()
    assert 1 <= lit.count() < n or n == 1, (lit.count(), n, code)
    assert 'focus' in sap.get_attribute('class')
    assert sec.locator('.item.fabric.lit, .item.po.lit').count() >= 1, 'linked fabrics / PO colors light up'
    sap.locator('.label').click()                             # click again: back to normal
    assert 'focusing' not in sec.get_attribute('class')
    sap.locator('.label').click()
    sec.locator('h2').click()                                 # click elsewhere: back to normal
    assert 'focusing' not in sec.get_attribute('class')
