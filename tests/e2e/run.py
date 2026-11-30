# run.py — runs every check_* in tests/e2e/scenario_*.py against the app in demo mode.
# Usage: python3 tests/e2e/run.py [name-filter]   → prints PASS/FAIL per check, exit 1 on any failure.
import glob, importlib.util, os, sys, traceback
sys.path.insert(0, os.path.dirname(__file__))
from harness import app, new_page, FIXTURES

flt = sys.argv[1] if len(sys.argv) > 1 else ''
failed = 0
with app() as (browser, base):
    for path in sorted(glob.glob(os.path.join(os.path.dirname(__file__), 'scenario_*.py'))):
        spec = importlib.util.spec_from_file_location(os.path.basename(path)[:-3], path)
        mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
        for name in [n for n in dir(mod) if n.startswith('check_') and flt in n]:
            errors = []
            page = new_page(browser, errors)
            try:
                getattr(mod, name)(page, base, FIXTURES)
                bad = [e for e in errors if 'favicon' not in e]
                assert not bad, 'browser errors: ' + ' | '.join(bad)
                print(f'PASS {name}')
            except Exception as e:
                failed += 1
                print(f'FAIL {name}: {e}'); traceback.print_exc(limit=2)
                page.screenshot(path=f'/tmp/{name}.png', full_page=True)
            finally:
                page.close()
print(f'{"ALL E2E CHECKS PASSED" if not failed else f"{failed} E2E CHECK(S) FAILED"}')
sys.exit(1 if failed else 0)
