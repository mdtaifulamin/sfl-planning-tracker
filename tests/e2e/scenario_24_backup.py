# Settings › Backup: an admin downloads the whole database to the computer (JSON to put back, Excel to read).
import os, json, tempfile
from openpyxl import load_workbook
from common import save_so

def check_admin_downloads_full_backup(page, base, fx):
    save_so(page, base, fx)
    page.goto(base + '#/settings'); page.wait_for_selector('#backup-json')
    with page.expect_download() as dl:
        page.click('#backup-json')
    out = os.path.join(tempfile.mkdtemp(), dl.value.suggested_filename); dl.value.save_as(out)
    assert dl.value.suggested_filename.startswith('planning-backup-') and out.endswith('.json')
    b = json.load(open(out))
    assert b['kind'] == 'full backup' and b['counts']['sales_orders'] >= 1 and b['counts']['sap_lines'] > 10, b['counts']
    assert any(so['so_no'] == '30003525' for so in b['tables']['sales_orders'])
    page.wait_for_selector('#backup-card .notice.ok')
    with page.expect_download() as dl2:
        page.click('#backup-xlsx')
    out2 = os.path.join(tempfile.mkdtemp(), dl2.value.suggested_filename); dl2.value.save_as(out2)
    wb = load_workbook(out2, read_only=True)
    assert 'sales_orders' in wb.sheetnames and 'sap_lines' in wb.sheetnames, wb.sheetnames
