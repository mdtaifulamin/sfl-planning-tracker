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
