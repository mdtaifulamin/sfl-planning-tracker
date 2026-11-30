# common.py — shared steps for browser checks (sign in, import SO-3525 Excel files).
import os
def sign_in(page, base, email='planner@sfl.com'):
    page.goto(base + '#/login')
    page.fill('input[name=email]', email)
    page.fill('input[name=password]', 'x')
    page.click('form#login button[type=submit]')
    page.wait_for_selector('h1:has-text("Orders")')

def import_excel(page, fx):
    page.goto(page.url.split('#')[0] + '#/import')
    page.set_input_files('input[type=file]', [os.path.join(fx, f) for f in ('ship.xlsx', 'price.xlsx', 'fabric.xlsx')])
    page.wait_for_selector('#import-summary')
