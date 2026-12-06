# Routine: admin fills the team routine, copies it into their own, adds a task, ticks it; edit, remove; nav tab.
from common import save_so

def check_routine_team_copy_add_tick_edit(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/routine'); page.wait_for_selector('#routine-add')
    assert page.inner_text('#top nav a.active') == 'Routine'
    # team routine (admin)
    page.click('#routine-mode'); page.click('#routine-add')
    page.fill('#rt-title', 'Check Today screen'); page.click('.rt-days .chip:has-text("Every working day")'); page.fill('#rt-time', '09:00')
    page.select_option('#rt-screen', '#/today'); page.click('#rt-save')
    page.wait_for_selector('.routine-task:has-text("Check Today screen")')
    assert page.locator('.routine-day').count() == 6
    assert page.locator('.routine-task').count() == 6, 'one card per working day'
    page.click('#routine-mode')                          # back to my routine
    page.wait_for_selector('#routine-copy'); page.click('#routine-copy')
    page.wait_for_selector('#routine-count')
    assert page.inner_text('#routine-count') == '0 of 6 done this week'
    # my own task on Sunday and Wednesday
    page.click('#routine-add'); page.fill('#rt-title', 'Upload buyer ex-factory file')
    for c in page.locator('.rt-days .chip.on').all(): c.click()      # clear the preselected day
    page.click('.rt-days .chip[data-day="0"]'); page.click('.rt-days .chip[data-day="3"]')
    page.select_option('#rt-screen', '#/shipments'); page.click('#rt-save')
    page.wait_for_selector('.routine-day[data-day="3"] .routine-task:has-text("Upload buyer")')
    assert page.inner_text('#routine-count') == '0 of 8 done this week'
    sun = page.locator('.routine-day[data-day="0"] .routine-task:has-text("Upload buyer")')
    sun.locator('.rt-tick').click()
    page.wait_for_selector('.routine-day[data-day="0"] .routine-task.on')
    assert page.inner_text('#routine-count') == '1 of 8 done this week'
    page.reload(); page.wait_for_selector('#routine-count')
    assert page.inner_text('#routine-count') == '1 of 8 done this week', 'ticks are saved'
    # edit, then remove
    page.locator('.routine-day[data-day="3"] .routine-task:has-text("Upload buyer") .rt-edit').click()
    page.fill('#rt-title', 'Upload buyer file (twice a week)'); page.click('#rt-save')
    page.wait_for_selector('.routine-task:has-text("twice a week")')
    page.locator('.routine-day[data-day="3"] .routine-task:has-text("twice a week") .rt-edit').click()
    page.once('dialog', lambda d: d.accept()); page.click('#rt-delete')
    page.wait_for_function("!document.body.innerText.includes('twice a week')")
    assert page.inner_text('#routine-count') == '0 of 6 done this week'
