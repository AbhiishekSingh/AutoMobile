STEP 118 - Reports page (Owner report + KPI view combined), at /reports
Read-only. No database changes. Old Owner report and KPI view are untouched.

1. Unzip over your repo (backend files go to app/, frontend to src/).
2. From the repo root:  python apply_step118.py backend frontend   (adjust folder names)
   It edits main.py, App.jsx, Layout.jsx (backups *.bak118) - safe to run twice.
3. Server:  git pull ; sudo systemctl restart skcrm-backend ; cd frontend && npm run build
4. Browser: hard refresh (Ctrl+Shift+R). Menu: Reports (Owner, Admin, GM).
