WORKPILOT — LOCAL PRODUCTIVITY WORKSPACE

FILES
- index.html: app entry point and metadata
- styles.css: responsive cream / forest green / muted gold styling
- app.js: task, routine, calendar, focus timer, analytics, finance, documents and backup logic
- core.js: date, progress, timer recovery, finance calculations, backup validation and storage transaction helpers
- tests/core.test.js: automated tests for core calculations and safe persistence

RUN
1. Keep index.html, styles.css, app.js and core.js in the same folder.
2. Open index.html in a modern browser.
   For best results, run a local static server from this folder, for example:
   python -m http.server 8000
   Then open http://localhost:8000

FEATURES IN THIS BUILD
- Dashboard with task progress, statistics and mountain banner
- My Tasks with add, edit, delete, complete, priority, category, notes and due date
- Personal and Professional task sections
- Per-task start / pause time tracking
- Daily routines with completion history and local-midnight date-based reset
- Monthly, weekly and daily calendar views
- Personal / Professional calendar filters and event create / edit / delete
- Pomodoro-style focus timer (25 / 5 / 15 minute presets)
- Basic productivity analytics
- Light / dark theme
- JSON backup and restore
- Search across tasks, routines and calendar events
- Weekly routine schedules with pause and archive controls
- Multi-day calendar events and compact mobile agenda
- Persisted focus sessions and optional browser notifications
- Task timer session history and weekly/monthly summaries
- My Finance: expenses, income, budgets, savings goals, recurring payments and monthly breakdowns
- My Documents: local uploads, IndexedDB file contents, search, preview/download, folders, favourites and Trash

DATA PRESERVATION
This build deliberately keeps the previous localStorage keys:
- workday-garden-tasks-v1
- workday-garden-daily-tasks-v1
Existing task and routine data in this browser should therefore remain available. The app does not clear those keys.

LIMITATIONS
- Data is stored only in this browser on this device. There is no login, backend or cross-device sync yet.
- Desktop notifications require browser permission and an open browser session; in-app alerts are always available.
- Cloud sync, project management and AI planning are not included in this build.
- Documents are stored locally in browser IndexedDB (10 MB per file) and are included in JSON backups as base64 data.
- Finance and document metadata are stored in localStorage using new WorkPilot keys; existing task, routine and event keys are preserved.
- Daily routine checkmarks are calculated from the browser's local date. If the browser is closed at midnight, the new day's unchecked state appears the next time the app is opened.

VERIFY CORE LOGIC
Run the built-in Node.js test suite from this folder:
  node --test tests/core.test.js
