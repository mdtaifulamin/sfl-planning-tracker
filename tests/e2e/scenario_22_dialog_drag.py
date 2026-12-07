# Pop-up windows move by their title bar; double-click centres; opened again in the middle.
import datetime, importlib.util, os
from common import save_so
_s = importlib.util.spec_from_file_location('s8', os.path.join(os.path.dirname(__file__), 'scenario_8_shipments.py')); _m = importlib.util.module_from_spec(_s); _s.loader.exec_module(_m)

def check_windows_move_by_title_bar(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/shipments'); page.wait_for_selector('#plan-file')
    page.set_input_files('#plan-file', _m._plan_file(datetime.datetime(2026, 12, 29)))
    page.wait_for_selector('#missing-open:has-text("(")')
    page.click('#missing-open'); page.wait_for_selector('#missing-dialog[open] .risk-head')
    box0 = page.locator('#missing-dialog').bounding_box()
    head = page.locator('#missing-dialog .risk-head h2').bounding_box()
    page.mouse.move(head['x'] + 10, head['y'] + 8); page.mouse.down()
    page.mouse.move(head['x'] - 140, head['y'] + 68, steps=6); page.mouse.up()
    box1 = page.locator('#missing-dialog').bounding_box()
    assert abs((box1['x'] - box0['x']) + 150) <= 3 and abs((box1['y'] - box0['y']) - 60) <= 3, (box0, box1)
    page.dblclick('#missing-dialog .risk-head h2')
    box2 = page.locator('#missing-dialog').bounding_box()
    assert abs(box2['x'] - box0['x']) <= 2 and abs(box2['y'] - box0['y']) <= 2, 'double-click: back in the middle'
    page.mouse.move(head['x'] + 10, head['y'] + 8); page.mouse.down(); page.mouse.move(head['x'] + 200, head['y'] + 8, steps=4); page.mouse.up()
    page.click('#missing-dialog .risk-close')
    page.click('#missing-open'); page.wait_for_selector('#missing-dialog[open]')
    box3 = page.locator('#missing-dialog').bounding_box()
    assert abs(box3['x'] - box0['x']) <= 2, 'opened again: in the middle'
