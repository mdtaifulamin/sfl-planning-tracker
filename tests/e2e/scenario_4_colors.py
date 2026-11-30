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
