WORKPILOT — LOCAL PRODUCTIVITY WORKSPACE

FILES
- index.html: app entry point and metadata
- styles.css: responsive cream / forest green / muted gold styling
- app.js: task, routine, calendar, focus timer, analytics and backup logic

RUN
1. Keep all three files in the same folder.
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

DATA PRESERVATION
This build deliberately keeps the previous localStorage keys:
- workday-garden-tasks-v1
- workday-garden-daily-tasks-v1
Existing task and routine data in this browser should therefore remain available. The app does not clear those keys.

LIMITATIONS
- Data is stored only in this browser on this device. There is no login, backend or cross-device sync yet.
- Browser notifications, cloud sync, project management and AI planning are not included in this build.
- Daily routine checkmarks are calculated from the browser's local date. If the browser is closed at midnight, the new day's unchecked state appears the next time the app is opened.
