# Settings › Item types: the admin adds an item with its lead days, renames/removes, saves; the Fabric screen's drop-down follows.
from common import save_so

def check_admin_item_types_list_feeds_fabric_dropdown(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/settings'); page.wait_for_selector('#item-types tbody tr')
    names = page.locator('#item-types tbody tr').evaluate_all('rs => rs.map(r => r.dataset.item)')
    assert names[-1] == 'Other' and 'Tank Top' in names and 'Sweat Shirt' in names, names
    page.fill('#new-item', 'Coat'); page.fill('#new-item-days', '20'); page.click('#add-item')
    page.fill('#new-item', 'coat'); page.click('#add-item')
    assert 'already in the list' in page.inner_text('#items-card')
    page.click('#item-types tr[data-item="Cap"] .item-remove')
    page.click('#save-items'); page.wait_for_selector('#items-card .notice.ok')
    page.reload(); page.wait_for_selector('#item-types tbody tr')
    after = page.locator('#item-types tbody tr').evaluate_all('rs => rs.map(r => r.dataset.item)')
    assert 'Coat' in after and 'Cap' not in after and after[-1] == 'Other', after
    assert page.input_value('#item-types tr[data-item="Coat"] .item-days') == '20'
    page.goto(base + '#/so/30003525/fabric'); page.wait_for_selector('select.item-type')
    opts = page.locator('select.item-type >> nth=0').locator('option').all_inner_texts()
    assert 'Coat' in opts and 'Cap' not in opts, opts
