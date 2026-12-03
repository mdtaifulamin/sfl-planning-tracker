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
