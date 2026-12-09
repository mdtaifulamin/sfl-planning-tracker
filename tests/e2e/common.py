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

def save_so(page, base, fx):
    sign_in(page, base)
    import_excel(page, fx)
    page.click('button:has-text("Save SO")')
    page.wait_for_selector('#booking-card'); page.click('#go-po')
    page.wait_for_selector('h1:has-text("PO PDFs")')

def upload_pdfs(page, fx, names):
    page.set_input_files('#po-files', [os.path.join(fx, n) for n in names])
    page.wait_for_selector('#po-review')
