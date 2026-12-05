# Task 8: app shell, login, orders list (demo mode).
def check_unauthenticated_goes_to_login(page, base, fx):
    page.goto(base)
    page.wait_for_selector('form#login')
    assert page.url.endswith('#/login'), page.url

def check_empty_email_shows_error(page, base, fx):
    page.goto(base + '#/login')
    page.click('form#login button[type=submit]')
    assert 'Enter your email' in page.inner_text('#login .error')

def check_login_shows_orders_and_name_then_logout(page, base, fx):
    page.goto(base + '#/login')
    page.fill('input[name=email]', 'planner@sfl.com')
    page.fill('input[name=password]', 'x')
    page.click('form#login button[type=submit]')
    page.wait_for_selector('h1:has-text("Orders")')
    assert 'planner@sfl.com' in page.inner_text('header')
    assert 'No orders yet' in page.inner_text('main')
    assert 'DEMO MODE' in page.inner_text('header')
    page.click('text=Sign out')
    page.wait_for_selector('form#login')

def check_nav_tray_shows_current_tab_and_loading_view_exists(page, base, fx):
    from common import sign_in
    sign_in(page, base)
    page.goto(base + '#/forecast'); page.wait_for_selector('#fc-from')
    active = page.locator('header#top nav a.active')
    assert active.count() == 1 and active.inner_text() == 'Forecast'
    assert 'inset' not in (active.evaluate("e => getComputedStyle(e).boxShadow") or '') and active.evaluate("e => getComputedStyle(e).boxShadow") != 'none', 'the current tab is raised'
    assert page.locator('header#top nav a:not(.active)').first.evaluate("e => getComputedStyle(e).boxShadow") == 'none'
    assert page.locator('header#top nav').evaluate("e => getComputedStyle(e).borderRadius") != '0px'
    page.screenshot(path='/tmp/nav_tray.png', clip={'x': 0, 'y': 0, 'width': 1280, 'height': 80})
    page.evaluate("""() => { const el = document.getElementById('app'); el.replaceChildren(); }""")
    page.goto(base + '#/settings'); page.wait_for_selector('#db-size')
    assert page.locator('header#top nav a.active').inner_text() == 'Settings'


def check_nav_shows_every_tab_on_laptop_and_phone(page, base, fx):
    from common import sign_in
    sign_in(page, base)
    for width, name in ((1280, 'laptop'), (1600, 'wide'), (400, 'phone')):
        page.set_viewport_size({'width': width, 'height': 800})
        page.goto(base + '#/archived'); page.wait_for_selector('header#top nav a.active')
        page.wait_for_timeout(200)
        nav = page.locator('header#top nav')
        if width >= 1000:
            assert nav.evaluate("n => n.scrollWidth <= n.clientWidth + 1"), f'all tabs fit on a {name} screen'
        box, a = nav.bounding_box(), page.locator('header#top nav a.active').bounding_box()
        assert box['x'] - 1 <= a['x'] and a['x'] + a['width'] <= box['x'] + box['width'] + 1, f'current tab is visible on a {name} screen'
        page.screenshot(path=f'/tmp/nav_{name}.png', clip={'x': 0, 'y': 0, 'width': width, 'height': 130})

def check_app_installs_service_worker_and_manifest(page, base, fx):
    from common import sign_in
    sign_in(page, base)
    page.wait_for_function("() => navigator.serviceWorker && navigator.serviceWorker.controller !== null || (navigator.serviceWorker.ready.then(() => window.__swReady = true), window.__swReady === true)", timeout=8000)
    m = page.evaluate("() => fetch('manifest.json').then(r => r.json())")
    assert m['display'] == 'standalone' and m['short_name'] == 'Planning'
    ok = page.evaluate("() => fetch('icons/maskable-512.png').then(r => r.ok && r.headers.get('content-type').includes('image'))")
    assert ok
    page.reload(); page.wait_for_selector('header#top nav a.active')   # still works with the service worker in charge

def check_date_boxes_read_day_month_year(page, base, fx):
    from common import sign_in
    sign_in(page, base)
    page.goto(base + '#/received'); page.wait_for_selector('#rc-from')
    page.fill('#rc-from', '2026-11-01'); page.dispatch_event('#rc-from', 'change'); page.locator('#rc-search').click()
    label = page.locator('#rc-from + .date-text')
    assert label.inner_text() == '01 Nov 2026', label.inner_text()
    assert page.input_value('#rc-from') == '2026-11-01', 'the value the page uses is unchanged'
    page.click('button[data-range="today"]'); page.wait_for_timeout(200)
    import datetime
    t = datetime.date.today()
    assert page.locator('#rc-to + .date-text').inner_text() == t.strftime('%d %b %Y'), 'a date set by the page updates the label'
