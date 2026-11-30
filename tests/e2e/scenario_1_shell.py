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
