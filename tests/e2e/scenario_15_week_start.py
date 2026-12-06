# Settings › Shipment week: the admin picks the day weeks open on; the Shipments file and Today follow it (one setting for everyone).
import datetime
from common import save_so
import importlib.util, os
_s = importlib.util.spec_from_file_location('s8', os.path.join(os.path.dirname(__file__), 'scenario_8_shipments.py')); _m = importlib.util.module_from_spec(_s); _s.loader.exec_module(_m); _plan_file = _m._plan_file

def check_week_start_setting_moves_shipments_and_today_weeks(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _plan_file(datetime.datetime(2026, 12, 29)))
    page.wait_for_selector('#period option[value="2026-12-28"]', state='attached')        # default: Monday weeks (Tue 29 Dec → Mon 28 Dec)
    page.goto(base + '#/settings'); page.wait_for_selector('#week-start')
    assert page.input_value('#week-start') == '1'
    page.select_option('#week-start', '6')                                                # Saturday
    page.wait_for_selector('#week-card .notice.ok')
    page.reload(); page.wait_for_selector('#week-start')
    assert page.input_value('#week-start') == '6', 'saved'
    page.goto(base + '#/shipments')
    page.wait_for_selector('#period option[value="2026-12-26"]', state='attached')       # Tue 29 Dec → Sat 26 Dec
    assert page.locator('#period option[value="2026-12-28"]').count() == 0
    assert 'Saturday' in page.get_attribute('#period', 'title')
    page.goto(base + '#/today')
    page.wait_for_selector('#today-week option[value="2026-12-26"]', state='attached')
