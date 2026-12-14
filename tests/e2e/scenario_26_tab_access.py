# Tab access (Settings › Users › Access): an admin gives a user Shipping = View and nothing else. That user lands on Shipments, sees only the three Shipping tabs,
# gets "You do not have access to this section" for any other address (and Settings), has read-only inputs on the Shipping tabs and cannot save (clear message).
# The admin is unaffected; "Same as role" gives the old behaviour back. Uses the Add-a-user boxes and the Access button.
import os
from common import save_so, sign_in, upload_pdfs
from scenario_9_week_sheet import _plan_file, _open_week

def _db(page, body, arg=None):
    return page.evaluate("async ([body, arg]) => { const { db } = await import('./src/browser/db.js'); return await (new Function('db', 'arg', `return (async () => { ${body} })()`))(db, arg); }", [body, arg])

def _sign_out(page):
    page.click('button.signout'); page.wait_for_selector('form#login')

def _login(page, email):
    page.fill('input[name=email]', email); page.fill('input[name=password]', 'abcdefgh')
    page.click('form#login button[type=submit]')
    page.wait_for_selector('button.signout')

def _nav(page):
    return [t.strip() for t in page.locator('header#top nav a').all_inner_texts()]

def check_shipping_view_only_user(page, base, fx):
    # data: an SO with a PO, and a buyer plan so the week sheet has typed boxes
    save_so(page, base, fx)
    upload_pdfs(page, fx, ['po-91.pdf']); page.click('button:has-text("Confirm")')
    page.wait_for_selector('#saved-pos:has-text("4901977291")')
    page.goto(base + '#/so/30003525/colors'); page.wait_for_selector('.style-links .link-status')
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file()); page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')
    _open_week(page, base, '2026-12-28')
    assert page.locator('#sheet input.scan').first.is_enabled(), 'admin: typed boxes are open'
    assert 'Settings' in _nav(page) and len(_nav(page)) == 13, _nav(page)

    # Settings › Users: add a user whose role is Read & write but whose groups are Shipping = View, the rest None
    page.goto(base + '#/settings'); page.wait_for_selector('#nu-access')
    assert page.is_visible('#nu-access') and page.locator('#nu-access select.access-level').count() == 5
    assert all(page.input_value(f'#nu-access select[data-group={g}]') == 'edit' for g in ['planning', 'preproduction', 'uploads', 'fabric_store', 'shipping']), 'editor starts as Edit everywhere'
    page.select_option('#nu-role', 'viewer')
    assert all(page.input_value(f'#nu-access select[data-group={g}]') == 'view' for g in ['planning', 'shipping']), 'viewer starts as View everywhere'
    page.select_option('#nu-role', 'editor')
    for g in ['planning', 'preproduction', 'uploads', 'fabric_store']: page.select_option(f'#nu-access select[data-group={g}]', 'none')
    page.select_option('#nu-access select[data-group=shipping]', 'view')
    page.fill('#nu-email', 'ship@sfl.com'); page.fill('#nu-name', 'Shirin'); page.fill('#nu-pw', 'abcdefgh'); page.click('#nu-add')
    page.wait_for_selector('#users-msg .notice.ok')
    row = page.locator('#users tr[data-user]', has_text='Shirin')
    assert 'Shipping: View' in row.inner_text(), row.inner_text()
    assert page.locator('#users tr:has-text("planner@sfl.com") .access-open').count() == 0, 'an admin row has no Access button'
    # the Access button: change, save, then "Same as role"
    row.locator('button.access-open').click()
    uid = row.get_attribute('data-user')
    page.select_option(f'.access-row select[data-user="{uid}"][data-group=shipping]', 'edit'); page.click('.access-row button.access-save')
    page.wait_for_selector('#users-msg .notice.ok:has-text("access was saved")')
    assert 'Shipping: Edit' in page.locator('#users tr[data-user]', has_text='Shirin').inner_text()   # the panel stays open after Save
    page.click('.access-row button.access-reset'); page.wait_for_selector('#users-msg .notice.ok:has-text("same as their role")')
    assert 'Same as role' in page.locator('#users tr[data-user]', has_text='Shirin').inner_text()
    for g in ['planning', 'preproduction', 'uploads', 'fabric_store']: page.select_option(f'.access-row select[data-user="{uid}"][data-group={g}]', 'none')
    page.select_option(f'.access-row select[data-user="{uid}"][data-group=shipping]', 'view'); page.click('.access-row button.access-save')
    page.wait_for_selector('#users-msg .notice.ok:has-text("Shipping: View")')

    # the user: lands on Shipments, only the three Shipping tabs
    _sign_out(page); page.fill('input[name=email]', 'ship@sfl.com'); page.fill('input[name=password]', 'abcdefgh'); page.click('form#login button[type=submit]')
    page.wait_for_selector('#period')
    assert page.evaluate('location.hash') == '#/shipments', page.evaluate('location.hash')
    assert _nav(page) == ['Shipments file', 'Forecast', 'Daily shipped'], _nav(page)
    assert page.is_visible('header#top .badge.ro:has-text("VIEW ONLY")')
    # any other address: the clear page, no data
    for hash_ in ['#/orders', '#/today', '#/preproduction', '#/upload', '#/daily', '#/received', '#/store', '#/archived', '#/settings', '#/so/30003525/fabric', '#/import', '#/today?r=abc']:
        page.goto(base + hash_); page.wait_for_selector('#no-access')
        txt = page.inner_text('#app')
        assert 'You do not have access to this section' in txt, (hash_, txt)
        assert '30003525' not in txt and 'PADDY' not in txt, (hash_, txt)
    assert page.locator('#no-access a:has-text("Go to my first section")').count() == 1
    # Shipping tabs are read-only
    _open_week(page, base, '2026-12-28')
    assert page.locator('#sheet input.scan').count() >= 1
    assert all(not e for e in page.eval_on_selector_all('#sheet input.scan, #sheet input.short, #sheet input.cutting', 'els => els.map(e => !e.disabled)')), 'typed boxes must be disabled'
    assert page.is_disabled('#plan-file') and page.locator('label.drop:visible').count() == 0
    assert page.locator('#sheet button.correct:enabled').count() == 0
    # the column filters keep working
    assert page.locator('#sheet .filter-btn').first.is_enabled()
    page.goto(base + '#/forecast'); page.wait_for_selector('#add-column'); assert page.is_disabled('#add-column')
    page.goto(base + '#/shipped'); page.wait_for_selector('#shipped-file', state='attached'); assert page.is_disabled('#shipped-file')
    # a save that gets through anyway is refused with a clear message
    err = _db(page, "try { await db.saveShippedMap('sig', {}); return ''; } catch (e) { return e.message; }")
    assert 'view-only access to Shipping' in err, err
    assert _db(page, "return (await db.listOrders()).length") >= 1, 'reading still works (the database hides nothing, the app does)'

    # admin unaffected
    _sign_out(page); sign_in(page, base)
    assert page.evaluate('location.hash') == '#/orders'
    assert len(_nav(page)) == 13 and 'Settings' in _nav(page)
    _open_week(page, base, '2026-12-28'); assert page.locator('#sheet input.scan').first.is_enabled()
    page.goto(base + '#/orders'); page.wait_for_selector('h1:has-text("Orders")'); assert page.locator('#no-access').count() == 0

def check_custom_access_planning_edit_uploads_view(page, base, fx):
    """Planning = Edit, Uploads = View: lands on Orders, Planning inputs open, Uploads drop zone gone; Shipping hidden; role change keeps the groups"""
    sign_in(page, base)
    _db(page, "await db.adminUser('create', { email: 'pia@sfl.com', name: 'Pia', role: 'viewer', password: 'abcdefgh', tab_access: { planning: 'edit', uploads: 'view' } })")
    _sign_out(page); page.fill('input[name=email]', 'pia@sfl.com'); page.fill('input[name=password]', 'abcdefgh'); page.click('form#login button[type=submit]')
    page.wait_for_selector('h1:has-text("Orders")')
    assert _nav(page) == ['Today', 'Routine', 'Orders', 'Upload', 'Daily uploads', 'Archived'], _nav(page)
    assert page.locator('header#top .badge.ro').count() == 0, 'Planning is Edit: no View only badge'
    page.goto(base + '#/daily'); page.wait_for_selector('label.drop[hidden]', state='attached')
    assert page.is_visible('header#top .badge.ro:has-text("VIEW ONLY")') and page.locator('label.drop:visible').count() == 0
    page.goto(base + '#/shipments'); page.wait_for_selector('#no-access')
    # a person with no sections at all
    _sign_out(page); sign_in(page, base)
    _db(page, "await db.adminUser('create', { email: 'zed@sfl.com', name: 'Zed', role: 'editor', password: 'abcdefgh', tab_access: {} })")
    _sign_out(page); page.fill('input[name=email]', 'zed@sfl.com'); page.fill('input[name=password]', 'abcdefgh'); page.click('form#login button[type=submit]')
    page.wait_for_selector('#no-access'); assert _nav(page) == [] and 'No sections are switched on' in page.inner_text('#no-access')
