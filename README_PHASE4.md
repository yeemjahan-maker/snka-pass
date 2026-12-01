# Phase 4: Dashboard, Reports, Backup

## A. Apps Script update
1. **+ -> Script** -> nam `Reports` -> `Reports.gs` er puro code paste.
2. `Api.gs` puro replace. Save.
3. **Deploy -> Manage deployments -> pencil -> New version -> Deploy**.
4. Prothom **Backup now** chaple Google "Authorization needed" (Drive access) chaibe: **Review permissions -> Allow**. Na hole editor-e `dailyBackup` function ekbar Run kore Allow dien.

## B. Website (auto push kora)
Ctrl+Shift+R. Sidebar-e **Dashboard**, **Reports**, **Backup**.

## C. Dashboard
Inside now, total, ever entered, not arrived, blocked, aajker entry/exit/rejected, ghonta-wari chart, category ar device-wari hisab, shesh scan. 15 second-e auto refresh.

## D. Reports
Attendance, Currently inside, Not arrived, Blocked, Rejected scans, All scan log, Per device, Hourly, Category summary, Admin overrides, Audit log. Category / date filter. **Download CSV** (Excel-e Bangla thik thake).

## E. Backup
**Backup now** = puro database-er copy Drive-er `SNKA Backups` folder-e (shesh 30 ta thake). **Daily backup ON** = proti raat ~3 AM auto. Event-er age ar event-er pore ekbar kore manual backup nin.
