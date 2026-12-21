# harness.py — starts a static server for the app (demo mode) and a headless Chrome page.
# Each scenario file defines functions named check_*(page, base, fixtures) and is run by run.py.
import contextlib, http.server, os, socketserver, threading
from functools import partial
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FIXTURES = os.path.join(ROOT, 'tests', 'fixtures')

class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript'}
    def log_message(self, *a): pass

@contextlib.contextmanager
def app():
    httpd = socketserver.TCPServer(('127.0.0.1', 0), partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{httpd.server_address[1]}/index.html?demo=1'
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            yield browser, base
        finally:
            browser.close(); httpd.shutdown()

def new_page(browser, errors):
    page = browser.new_page(viewport={'width': 1400, 'height': 900}, timezone_id='Asia/Dhaka')
    page.set_default_timeout(8000)
    page.add_init_script("try { localStorage.setItem('orders-view', 'list'); } catch (e) {}")   # the checks read the Orders table; the card view is the default for people
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    return page
