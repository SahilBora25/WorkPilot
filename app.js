(() => {
  "use strict";

  // Keep the original storage keys so existing Workday Garden data is migrated in place.
  const STORAGE = {
    tasks: "workday-garden-tasks-v1",
    daily: "workday-garden-daily-tasks-v1",
    events: "workpilot-events-v1",
    theme: "workpilot-theme-v1"
  };

  const app = document.querySelector("#app");
  const modalRoot = document.querySelector("#modal-root");
  const state = {
    route: location.hash.slice(1) || "dashboard",
    filter: "all",
    calendarFilter: "all",
    calendarMode: "month",
    calendarDate: new Date(),
    search: "",
    theme: readJSON(STORAGE.theme, "light"),
    focusMode: "focus",
    focusRemaining: 25 * 60,
    focusEndsAt: null,
    focusRunning: false,
    renderedDay: todayKey()
  };

  const savedTasks = readJSON(STORAGE.tasks, []);
  const savedDailyTasks = readJSON(STORAGE.daily, []);
  const savedEvents = readJSON(STORAGE.events, []);
  let tasks = (Array.isArray(savedTasks) ? savedTasks : []).map(normalizeTask);
  let dailyTasks = (Array.isArray(savedDailyTasks) ? savedDailyTasks : []).map(normalizeDailyTask);
  let events = (Array.isArray(savedEvents) ? savedEvents : []).map(normalizeEvent);
  let toastTimer = null;

  function readJSON(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch (error) {
      console.warn(`Unable to read ${key}; using an empty default.`, error);
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error(`Unable to save ${key}.`, error);
      showToast("Your browser could not save this change. Check available storage.");
      return false;
    }
  }

  function normalizeTask(task) {
    return {
      id: String(task?.id || createId()),
      title: String(task?.title || "Untitled task"),
      category: task?.category === "Personal" ? "Personal" : "Professional",
      priority: ["High", "Medium", "Low"].includes(task?.priority) ? task.priority : "Medium",
      description: String(task?.description || ""),
      dueAt: typeof task?.dueAt === "string" && task.dueAt ? task.dueAt : null,
      estimateMinutes: Number.isFinite(Number(task?.estimateMinutes)) && Number(task?.estimateMinutes) > 0 ? Number(task.estimateMinutes) : null,
      elapsedSeconds: Number.isFinite(Number(task?.elapsedSeconds)) ? Math.max(0, Number(task.elapsedSeconds)) : 0,
      runningSince: Number.isFinite(Number(task?.runningSince)) && task.runningSince !== null ? Number(task.runningSince) : null,
      completed: Boolean(task?.completed),
      createdAt: Number.isFinite(Number(task?.createdAt)) ? Number(task.createdAt) : Date.now()
    };
  }

  function normalizeDailyTask(task) {
    return {
      id: String(task?.id || createId()),
      title: String(task?.title || "Untitled routine"),
      completedDates: Array.isArray(task?.completedDates) ? task.completedDates.filter(x => typeof x === "string") : [],
      createdAt: Number.isFinite(Number(task?.createdAt)) ? Number(task.createdAt) : Date.now()
    };
  }

  function normalizeEvent(event) {
    return {
      id: String(event?.id || createId()),
      title: String(event?.title || "Untitled event"),
      category: event?.category === "Personal" ? "Personal" : "Professional",
      startAt: typeof event?.startAt === "string" ? event.startAt : (typeof event?.start === "string" ? event.start : ""),
      endAt: typeof event?.endAt === "string" ? event.endAt : (typeof event?.end === "string" ? event.end : ""),
      description: String(event?.description || "")
    };
  }

  function createId() {
    return globalThis.crypto?.randomUUID?.() || `wp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function pad(number) { return String(number).padStart(2, "0"); }

  // Use the browser's local calendar date (not UTC) for midnight resets and calendar cells.
  function dateKey(date = new Date()) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function todayKey() { return dateKey(new Date()); }

  function keyFromDateTime(value) {
    if (!value) return "";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "" : dateKey(parsed);
  }

  function dateFromKey(key) {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function toLocalInputValue(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function fromLocalInputValue(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function saveTasks() { return writeJSON(STORAGE.tasks, tasks); }
  function saveDailyTasks() { return writeJSON(STORAGE.daily, dailyTasks); }
  function saveEvents() { return writeJSON(STORAGE.events, events); }

  function showToast(message) {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
  }

  function formatDate(value, options = { month: "short", day: "numeric" }) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, options).format(date);
  }

  function formatDateTime(value) {
    if (!value) return "No due date";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "No due date";
    const day = dateKey(date) === todayKey() ? "Today" : formatDate(date);
    return `${day}, ${formatDate(date, { hour: "numeric", minute: "2-digit" })}`;
  }

  function formatDuration(totalSeconds) {
    const totalMinutes = Math.floor(Math.max(0, totalSeconds) / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours === 0) return `${minutes}m`;
    if (minutes === 0) return `${hours}h`;
    return `${hours}h ${minutes}m`;
  }

  function formatEstimate(minutes) {
    if (!minutes) return "No estimate";
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return hours ? (remainder ? `${hours}h ${remainder}m` : `${hours}h`) : `${minutes}m`;
  }

  function elapsedSeconds(task) {
    const active = task.runningSince === null ? 0 : Math.max(0, Math.floor((Date.now() - task.runningSince) / 1000));
    return task.elapsedSeconds + active;
  }

  function isOverdue(task) {
    return !task.completed && task.dueAt && new Date(task.dueAt).getTime() < Date.now();
  }

  function isUpcoming(task) {
    return !task.completed && task.dueAt && new Date(task.dueAt).getTime() > Date.now();
  }

  function isDailyDone(task, key = todayKey()) {
    return task.completedDates.includes(key);
  }

  function taskMatchesFilter(task, filter = state.filter) {
    if (filter === "pending") return !task.completed;
    if (filter === "upcoming") return Boolean(isUpcoming(task));
    if (filter === "completed") return task.completed;
    return true;
  }

  function sortedTasks(list) {
    return [...list].sort((a, b) => {
      if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
      const priority = { High: 0, Medium: 1, Low: 2 };
      if (!a.completed && priority[a.priority] !== priority[b.priority]) return priority[a.priority] - priority[b.priority];
      if (a.dueAt && b.dueAt) return new Date(a.dueAt) - new Date(b.dueAt);
      if (a.dueAt) return -1;
      if (b.dueAt) return 1;
      return b.createdAt - a.createdAt;
    });
  }

  const navItemsLegacy = [
    ["dashboard", "⌂", "Dashboard"],
    ["tasks", "☷", "My Tasks"],
    ["daily", "↻", "Daily Tasks"],
    ["professional", "▣", "Professional"],
    ["personal", "◇", "Personal"],
    ["calendar", "▦", "Calendar"],
    ["focus", "◷", "Focus Timer"],
    ["analytics", "▥", "Analytics"],
    ["settings", "⚙", "Settings"]
  ];

  const navItems = [
    ["dashboard", "✦", "Overview"],
    ["tasks", "✓", "Tasks"],
    ["daily", "↻", "Routines"],
    ["professional", "W", "Work"],
    ["personal", "P", "Personal"],
    ["calendar", "▦", "Schedule"],
    ["focus", "◷", "Focus"],
    ["analytics", "∿", "Insights"],
    ["settings", "⚙", "Preferences"]
  ];

  function renderShell() {
    app.innerHTML = `
      <div class="app-shell">
        <aside class="sidebar">
          <a class="brand" href="#dashboard" aria-label="WorkPilot dashboard">
            <span class="brand-mark" aria-hidden="true">W</span>
            <span class="brand-copy"><span class="brand-name">WorkPilot</span><span class="brand-tagline">Take Control. Get Things Done.</span></span>
          </a>
          <p class="nav-label">Workspace</p>
          <nav class="side-nav" aria-label="Main navigation">
            ${navItems.map(([route, symbol, label]) => `
              <a class="nav-link ${state.route === route ? "active" : ""}" href="#${route}" ${state.route === route ? 'aria-current="page"' : ""}>
                <span class="nav-symbol" aria-hidden="true">${symbol}</span><span class="nav-text">${label}</span>
              </a>`).join("")}
          </nav>
          <div class="sidebar-bottom"><div class="local-status"><span class="local-dot"></span><span>Saved on this device</span></div></div>
        </aside>
        <main class="main-area">
          <header class="topbar">
            <div class="topbar-title" id="topbar-title">Workspace overview</div>
            <div class="topbar-actions">
              <label class="search-wrap" aria-label="Search tasks"><span aria-hidden="true">⌕</span><input id="global-search" type="search" placeholder="Search tasks…" autocomplete="off" value="${escapeHTML(state.search)}"></label>
              <button class="icon-button" type="button" data-action="theme" aria-label="Toggle light and dark mode" title="Toggle theme">${state.theme === "dark" ? "☀" : "☾"}</button>
              <div class="profile-chip" title="Local workspace profile" aria-label="WorkPilot workspace">WP</div>
            </div>
          </header>
          <div class="content" id="page-content"></div>
        </main>
      </div>`;
    document.body.dataset.theme = state.theme;
    renderPage();
  }

  function pageHeading(eyebrow, title, copy, action = "") {
    return `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${copy}</p></div>${action}</div>`;
  }

  function button(label, action, extraClass = "") {
    return `<button type="button" class="button ${extraClass}" data-action="${action}">${label}</button>`;
  }

  function renderHero() {
    const completed = tasks.filter(task => task.completed).length;
    const pending = tasks.length - completed;
    const percent = tasks.length ? Math.round(completed / tasks.length * 100) : 0;
    const title = tasks.length && completed === tasks.length ? "You made it through your list." : completed ? "Good work is getting done." : "Plan one thing at a time.";
    const copy = tasks.length ? `${pending} ${pending === 1 ? "task remains" : "tasks remain"}. Keep moving at your own pace.` : "Add a task to get your workday moving.";
    return `
      <section class="hero" aria-label="Today's task progress">
        <div class="hero-copy"><p class="eyebrow">YOUR WORK, AT A GLANCE</p><h2>${title}</h2><p>${copy}</p></div>
        <div class="hero-progress"><div class="progress-ring" style="--progress:${percent * 3.6}deg"><div class="progress-ring-inner"><strong>${percent}%</strong><span>complete</span></div></div><span class="hero-count">${completed} of ${tasks.length} tasks</span></div>
        <div class="mountain-art" aria-hidden="true">
          <svg viewBox="0 0 650 230" preserveAspectRatio="xMidYMax slice">
            <path d="M0 185 105 95 170 150 270 45 390 170 470 88 650 202V230H0Z" fill="#9DB69A" opacity=".45"/>
            <path d="m0 205 135-92 82 60L350 65l117 140 78-75 105 62v38H0Z" fill="#D7E0C7" opacity=".48"/>
            <path d="m0 224 142-65 95 39 113-89 96 86 91-45 113 49v31H0Z" fill="#173F30" opacity=".55"/>
            <path d="m350 65 32 38-27-11-24 8Z" fill="#F5F5ED" opacity=".68"/>
            <path d="m217 113 19 23-18-7-16 6Z" fill="#F5F5ED" opacity=".5"/>
          </svg>
        </div>
      </section>`;
  }

  function statCard(symbol, label, value, extra = "") {
    return `<article class="stat-card"><span class="stat-icon ${extra}">${symbol}</span><div><span class="label">${label}</span><strong>${value}</strong></div></article>`;
  }

  function renderStats() {
    const completed = tasks.filter(task => task.completed).length;
    const pending = tasks.length - completed;
    const totalTracked = tasks.reduce((sum, task) => sum + elapsedSeconds(task), 0);
    const completedToday = dailyTasks.filter(task => isDailyDone(task)).length;
    return `<section class="stats-grid" aria-label="Workspace statistics">
      ${statCard("◷", "Pending tasks", pending, "gold")}
      ${statCard("✓", "Completed tasks", completed)}
      ${statCard("◴", "Time tracked", formatDuration(totalTracked), "blue")}
      ${statCard("↻", "Daily routines done", `${completedToday}/${dailyTasks.length}`)}
    </section>`;
  }

  function renderFilterButtons() {
    return `<div class="filter-row" role="group" aria-label="Filter tasks">${["all", "pending", "upcoming", "completed"].map(filter => `<button class="filter-button ${state.filter === filter ? "active" : ""}" type="button" data-filter="${filter}" aria-pressed="${state.filter === filter}">${filter[0].toUpperCase()}${filter.slice(1)}</button>`).join("")}</div>`;
  }

  function taskRow(task) {
    const overdue = isOverdue(task);
    const due = task.dueAt ? formatDateTime(task.dueAt) : "No due date";
    const time = formatDuration(elapsedSeconds(task));
    return `<article class="task-row ${task.completed ? "done" : ""} ${overdue ? "overdue" : ""}">
      <button class="check-button ${task.completed ? "checked" : ""}" type="button" data-action="complete-task" data-id="${escapeHTML(task.id)}" aria-label="${task.completed ? "Reopen" : "Complete"} ${escapeHTML(task.title)}">${task.completed ? "✓" : ""}</button>
      <div class="task-row-main"><span class="task-row-title">${escapeHTML(task.title)}</span>
        <div class="task-meta"><span class="priority ${task.priority.toLowerCase()}">${task.priority}</span><span>${task.category}</span><span class="task-due">${escapeHTML(due)}</span><span>Estimate: ${formatEstimate(task.estimateMinutes)}</span><span class="task-tracked">Tracked: ${time}</span></div>
        ${task.description ? `<span class="task-description">${escapeHTML(task.description)}</span>` : ""}
      </div>
      <div class="task-actions"><button class="small-button" type="button" data-action="toggle-task-timer" data-id="${escapeHTML(task.id)}">${task.runningSince !== null ? "Pause" : "Start"}</button><button class="small-button icon-only" type="button" data-action="edit-task" data-id="${escapeHTML(task.id)}" aria-label="Edit ${escapeHTML(task.title)}" title="Edit">✎</button><button class="small-button icon-only" type="button" data-action="delete-task" data-id="${escapeHTML(task.id)}" aria-label="Delete ${escapeHTML(task.title)}" title="Delete">×</button></div>
    </article>`;
  }

  function visibleTasks(list) {
    const search = state.search.trim().toLowerCase();
    return sortedTasks(list.filter(task => taskMatchesFilter(task) && (!search || `${task.title} ${task.description} ${task.category} ${task.priority}`.toLowerCase().includes(search))));
  }

  function renderTaskPanel(list, title = "Tasks", showQuickAdd = true) {
    const filtered = visibleTasks(list);
    return `<section class="panel"><div class="panel-heading"><div><h2>${title} <span class="muted-copy">${list.length}</span></h2><p>Keep the next action clear and manageable.</p></div></div>
      ${renderFilterButtons()}
      <div class="task-list">${filtered.length ? filtered.map(taskRow).join("") : `<div class="empty-state">${state.search ? "No tasks match your search." : "No tasks in this view yet."}</div>`}</div>
      ${showQuickAdd ? `<button class="quick-add" type="button" data-action="new-task">＋ Add a task</button>` : ""}
    </section>`;
  }

  function categoryProgress(category) {
    const list = tasks.filter(task => task.category === category);
    const completed = list.filter(task => task.completed).length;
    return { total: list.length, percent: list.length ? Math.round(completed / list.length * 100) : 0 };
  }

  function renderDashboard() {
    const professional = categoryProgress("Professional");
    const personal = categoryProgress("Personal");
    const routineDone = dailyTasks.filter(task => isDailyDone(task)).length;
    const routinePercent = dailyTasks.length ? Math.round(routineDone / dailyTasks.length * 100) : 0;
    const today = formatDate(new Date(), { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const list = visibleTasks(tasks).slice(0, 7);
    const overdue = tasks.filter(task => isOverdue(task)).length;
    const dueToday = tasks.filter(task => !task.completed && task.dueAt && keyFromDateTime(task.dueAt) === todayKey()).length;
    const nextTask = sortedTasks(tasks.filter(task => !task.completed))[0];
    const nextTaskCopy = nextTask ? `Next up: <strong>${escapeHTML(nextTask.title)}</strong>` : "You are clear for now. Add a task when something comes up.";
    return pageHeading("WORKSPACE OVERVIEW", "Good to see you.", `${today} · Here's your personal and professional progress.`, button("＋ New task", "new-task")) + renderHero() + renderStats() + `
      <section class="dashboard-status" aria-label="Today's status">
        <div class="status-lead"><span class="status-kicker">TODAY'S STATUS</span><span>${nextTaskCopy}</span></div>
        <div class="status-metrics"><span><strong>${dueToday}</strong> due today</span><span class="${overdue ? "status-alert" : ""}"><strong>${overdue}</strong> overdue</span><span><strong>${routineDone}/${dailyTasks.length}</strong> routines</span></div>
      </section>
      <div class="dashboard-grid">
        <section class="panel"><div class="panel-heading"><div><h2>Priority tasks</h2><p>Your next actions, in one place.</p></div><a class="muted-copy" href="#tasks">View all</a></div>
          ${renderFilterButtons()}<div class="task-list">${list.length ? list.map(taskRow).join("") : `<div class="empty-state">${state.search ? "No tasks match your search." : "No tasks yet. Add your first task."}</div>`}</div>
          <button class="quick-add" type="button" data-action="new-task">＋ Add a task</button>
        </section>
        <aside class="panel focus-areas"><div><div class="panel-heading"><div><h2>Focus areas</h2><p>Personal and professional balance.</p></div></div>
          <div class="category-line"><strong>Professional</strong><span>${professional.percent}% · ${professional.total} tasks</span></div><div class="mini-bar"><span style="width:${professional.percent}%"></span></div>
          <div class="category-line"><strong>Personal</strong><span>${personal.percent}% · ${personal.total} tasks</span></div><div class="mini-bar"><span style="width:${personal.percent}%"></span></div>
        </div><div><div class="category-line"><strong>Daily routines</strong><span>${routinePercent}% complete</span></div><div class="daily-progress"><span style="width:${routinePercent}%"></span></div><p class="muted-copy">${routineDone} of ${dailyTasks.length} routines completed today.</p></div>
        <div class="note-card"><strong>Make time visible.</strong><br>Start a timer when you begin a task. WorkPilot keeps the tracked time with that task.</div></aside>
      </div>`;
  }

  function renderTasksPage(category = "all") {
    let list = tasks;
    let title = "My Tasks";
    let description = "Every task, organized by priority and due date.";
    if (category !== "all") {
      list = tasks.filter(task => task.category === category);
      title = `${category} Tasks`;
      description = category === "Personal" ? "Keep personal plans, routines and commitments together." : "Keep office work, deliverables and deadlines organized.";
    }
    return pageHeading(category === "all" ? "TASK MANAGEMENT" : `${category.toUpperCase()} WORKSPACE`, title, description, button("＋ New task", "new-task")) + renderTaskPanel(list, title);
  }

  function dailyStreak() {
    let count = 0;
    const cursor = new Date();
    while (count < 365) {
      const key = dateKey(cursor);
      if (!dailyTasks.some(task => isDailyDone(task, key))) break;
      count++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }

  function renderDailyPage() {
    const completed = dailyTasks.filter(task => isDailyDone(task)).length;
    const percent = dailyTasks.length ? Math.round(completed / dailyTasks.length * 100) : 0;
    const search = state.search.trim().toLowerCase();
    const list = [...dailyTasks].filter(task => !search || task.title.toLowerCase().includes(search)).sort((a, b) => Number(isDailyDone(a)) - Number(isDailyDone(b)) || a.createdAt - b.createdAt);
    return pageHeading("REPEATING ROUTINES", "Daily Tasks", "Build consistency with routines that return fresh each day.", button("＋ Add routine", "new-daily")) + `
      <section class="panel"><div class="panel-heading"><div><h2>Today's routine <span class="muted-copy">${dailyTasks.length}</span></h2><p>Completion checkmarks reset at local midnight; your history stays saved.</p></div><span class="muted-copy">${dailyStreak()} day streak</span></div>
        <div class="daily-progress"><span style="width:${percent}%"></span></div><p class="muted-copy">${completed} of ${dailyTasks.length} completed · ${percent}%</p>
        <div class="task-list">${list.length ? list.map(task => `<article class="task-row ${isDailyDone(task) ? "done" : ""}"><button class="check-button ${isDailyDone(task) ? "checked" : ""}" type="button" data-action="toggle-daily" data-id="${escapeHTML(task.id)}" aria-label="Toggle ${escapeHTML(task.title)}">${isDailyDone(task) ? "✓" : ""}</button><div class="task-row-main"><span class="task-row-title">${escapeHTML(task.title)}</span><div class="task-meta"><span>${isDailyDone(task) ? "Completed today" : "Repeats every day"}</span><span>${task.completedDates.length} completed days recorded</span></div></div><div class="task-actions"><button class="small-button icon-only" type="button" data-action="edit-daily" data-id="${escapeHTML(task.id)}" aria-label="Edit routine">✎</button><button class="small-button icon-only" type="button" data-action="delete-daily" data-id="${escapeHTML(task.id)}" aria-label="Delete routine">×</button></div></article>`).join("") : `<div class="empty-state">${search ? "No routines match your search." : "No daily routines yet. Add one you want to repeat."}</div>`}</div>
        <button class="quick-add" type="button" data-action="new-daily">＋ Add a daily routine</button>
      </section>`;
  }

  function eventDateKey(event) { return keyFromDateTime(event.startAt); }

  function calendarItemsForKey(key) {
    const taskItems = tasks.filter(task => task.dueAt && keyFromDateTime(task.dueAt) === key && (state.calendarFilter === "all" || task.category === state.calendarFilter)).map(task => ({ type: "task", item: task }));
    const eventItems = events.filter(event => event.startAt && eventDateKey(event) === key && (state.calendarFilter === "all" || event.category === state.calendarFilter)).map(event => ({ type: "event", item: event }));
    return [...taskItems, ...eventItems].sort((a, b) => {
      const da = a.type === "task" ? new Date(a.item.dueAt) : new Date(a.item.startAt);
      const db = b.type === "task" ? new Date(b.item.dueAt) : new Date(b.item.startAt);
      return da - db;
    });
  }

  function calendarChip(entry) {
    const isEvent = entry.type === "event";
    const item = entry.item;
    const timeValue = isEvent ? item.startAt : item.dueAt;
    const time = timeValue ? formatDate(timeValue, { hour: "numeric", minute: "2-digit" }) : "";
    const label = `${time ? `${time} ` : ""}${item.title}`;
    return `<button class="calendar-item ${isEvent ? "event" : ""} ${item.completed ? "done" : ""}" type="button" data-action="${isEvent ? "edit-event" : "edit-task"}" data-id="${escapeHTML(item.id)}" title="${escapeHTML(label)}">${escapeHTML(label)}</button>`;
  }

  function calendarModeButtons() {
    return `<div class="calendar-modes">${["month", "week", "day"].map(mode => `<button class="filter-button ${state.calendarMode === mode ? "active" : ""}" type="button" data-calendar-mode="${mode}" aria-pressed="${state.calendarMode === mode}">${mode[0].toUpperCase()}${mode.slice(1)}</button>`).join("")}</div>`;
  }

  function calendarFilterButtons() {
    return `<div class="filter-row calendar-filters">${["all", "Professional", "Personal"].map(filter => `<button type="button" class="filter-button ${state.calendarFilter === filter ? "active" : ""}" data-calendar-filter="${filter}">${filter === "all" ? "All" : filter}</button>`).join("")}</div>`;
  }

  function renderMonthCalendar() {
    const year = state.calendarDate.getFullYear();
    const month = state.calendarDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let index = 0; index < 42; index++) {
      const dayNumber = index - startOffset + 1;
      const date = new Date(year, month, dayNumber);
      const key = dateKey(date);
      const inMonth = dayNumber >= 1 && dayNumber <= daysInMonth;
      const items = calendarItemsForKey(key);
      cells.push(`<div class="calendar-day ${inMonth ? "" : "outside"} ${key === todayKey() ? "today" : ""} ${key === dateKey(state.calendarDate) ? "selected" : ""}" data-action="select-calendar-day" data-date="${key}" role="button" tabindex="0" aria-label="${formatDate(date, { weekday: "long", month: "long", day: "numeric" })}"><span class="calendar-day-number">${date.getDate()}</span>${items.slice(0, 3).map(calendarChip).join("")}${items.length > 3 ? `<span class="calendar-item">+${items.length - 3} more</span>` : ""}</div>`);
    }
    return `<div class="calendar-grid">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => `<div class="calendar-weekday">${day}</div>`).join("")}${cells.join("")}</div>`;
  }

  function startOfWeek(date) {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    result.setDate(result.getDate() - result.getDay());
    return result;
  }

  function renderWeekCalendar() {
    const start = startOfWeek(state.calendarDate);
    const cells = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      const key = dateKey(date);
      const items = calendarItemsForKey(key);
      return `<div class="calendar-day ${key === todayKey() ? "today" : ""} ${key === dateKey(state.calendarDate) ? "selected" : ""}" data-action="select-calendar-day" data-date="${key}" role="button" tabindex="0"><span class="calendar-day-number">${formatDate(date, { weekday: "short" })} ${date.getDate()}</span>${items.map(calendarChip).join("")}${items.length ? "" : `<span class="muted-copy">No items</span>`}</div>`;
    });
    return `<div class="calendar-grid">${cells.join("")}</div>`;
  }

  function renderDayAgenda() {
    const key = dateKey(state.calendarDate);
    const items = calendarItemsForKey(key);
    return `<div class="agenda-list">${items.length ? items.map(({ type, item }) => {
      const isEvent = type === "event";
      const when = isEvent ? item.startAt : item.dueAt;
      const time = when ? formatDate(when, { hour: "numeric", minute: "2-digit" }) : "";
      return `<article class="agenda-row"><span class="agenda-mark ${isEvent ? "event" : ""}"></span><div class="agenda-main"><strong>${escapeHTML(item.title)}</strong><span>${time} · ${isEvent ? `${item.category} event` : `${item.category} task · ${item.priority} priority`}</span>${item.description ? `<span>${escapeHTML(item.description)}</span>` : ""}</div><button class="small-button" type="button" data-action="${isEvent ? "edit-event" : "edit-task"}" data-id="${escapeHTML(item.id)}">Edit</button></article>`;
    }).join("") : `<div class="empty-state">Nothing scheduled for this day. Add an event or give a task a due date.</div>`}</div>`;
  }

  function changeCalendar(step) {
    const date = state.calendarDate;
    if (state.calendarMode === "month") date.setMonth(date.getMonth() + step);
    else if (state.calendarMode === "week") date.setDate(date.getDate() + (7 * step));
    else date.setDate(date.getDate() + step);
  }

  function renderCalendarPage() {
    let title;
    if (state.calendarMode === "month") title = formatDate(state.calendarDate, { month: "long", year: "numeric" });
    else if (state.calendarMode === "week") {
      const start = startOfWeek(state.calendarDate);
      const end = new Date(start); end.setDate(start.getDate() + 6);
      title = `${formatDate(start)} – ${formatDate(end, { month: "short", day: "numeric", year: "numeric" })}`;
    } else title = formatDate(state.calendarDate, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const calendarContent = state.calendarMode === "month" ? renderMonthCalendar() : state.calendarMode === "week" ? renderWeekCalendar() : renderDayAgenda();
    return pageHeading("PLAN AHEAD", "Calendar", "Keep professional commitments and personal plans in one view.", button("＋ New event", "new-event")) + `
      <section class="panel"><div class="calendar-toolbar"><div class="calendar-nav"><button type="button" data-action="calendar-prev" aria-label="Previous">‹</button><button type="button" data-action="calendar-today">Today</button><button type="button" data-action="calendar-next" aria-label="Next">›</button></div><h2>${title}</h2>${calendarModeButtons()}</div>
        ${calendarFilterButtons()}${calendarContent}
        <p class="muted-copy">Green entries are task due dates. Gold entries are calendar events. Select a date to add an event.</p>
      </section>`;
  }

  function focusDuration(mode) { return mode === "short" ? 5 * 60 : mode === "long" ? 15 * 60 : 25 * 60; }

  function getFocusRemaining() {
    if (!state.focusRunning || !state.focusEndsAt) return state.focusRemaining;
    const remaining = Math.max(0, Math.ceil((state.focusEndsAt - Date.now()) / 1000));
    if (remaining === 0) {
      state.focusRunning = false;
      state.focusEndsAt = null;
      state.focusRemaining = 0;
    }
    return remaining;
  }

  function renderFocusPage() {
    const remaining = getFocusRemaining();
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    const label = state.focusMode === "focus" ? "Focus session" : state.focusMode === "short" ? "Short break" : "Long break";
    return pageHeading("PROTECT YOUR ATTENTION", "Focus Timer", "Work in focused intervals and give yourself time to reset.") + `
      <section class="panel focus-panel"><div class="focus-mode">${["focus", "short", "long"].map(mode => `<button class="filter-button ${state.focusMode === mode ? "active" : ""}" type="button" data-focus-mode="${mode}">${mode === "focus" ? "Focus · 25 min" : mode === "short" ? "Short break · 5 min" : "Long break · 15 min"}</button>`).join("")}</div>
        <p class="eyebrow">${label.toUpperCase()}</p><div class="focus-clock" id="focus-clock">${pad(minutes)}:${pad(seconds)}</div><div class="focus-controls"><button class="button" type="button" data-action="focus-toggle">${state.focusRunning ? "Pause timer" : remaining === 0 ? "Start again" : "Start focus"}</button><button class="button secondary" type="button" data-action="focus-reset">Reset</button></div>
        <p class="muted-copy">Keep this tab open while you work. Your task timers are tracked separately.</p>
      </section>`;
  }

  function renderAnalyticsPage() {
    const completed = tasks.filter(task => task.completed);
    const totalTracked = tasks.reduce((sum, task) => sum + elapsedSeconds(task), 0);
    const professional = tasks.filter(task => task.category === "Professional");
    const personal = tasks.filter(task => task.category === "Personal");
    const routinesDone = dailyTasks.filter(task => isDailyDone(task)).length;
    const completionRate = tasks.length ? Math.round(completed.length / tasks.length * 100) : 0;
    const card = (label, value, note) => `<article class="analytics-card"><span>${label}</span><strong>${value}</strong><p class="muted-copy">${note}</p></article>`;
    return pageHeading("YOUR WORK PATTERNS", "Analytics", "A simple snapshot of your locally stored productivity data.") + `
      <div class="analytics-grid">
        ${card("Overall completion", `${completionRate}%`, `${completed.length} of ${tasks.length} tasks completed`)}
        ${card("Total tracked time", formatDuration(totalTracked), "Across all professional and personal tasks")}
        ${card("Professional tasks", `${professional.filter(task => task.completed).length}/${professional.length}`, "Completed / total")}
        ${card("Personal tasks", `${personal.filter(task => task.completed).length}/${personal.length}`, "Completed / total")}
        ${card("Today's routines", `${routinesDone}/${dailyTasks.length}`, "Daily routine check-ins for today")}
        ${card("Routine streak", `${dailyStreak()} days`, "Consecutive days with at least one routine completed")}
      </div>
      <section class="panel" style="margin-top:16px"><div class="panel-heading"><div><h2>Category progress</h2><p>Completion rates for each workspace.</p></div></div>
        ${["Professional", "Personal"].map(category => { const info = categoryProgress(category); return `<div class="category-line"><strong>${category}</strong><span>${info.percent}% · ${info.total} tasks</span></div><div class="mini-bar" style="margin-bottom:18px"><span style="width:${info.percent}%"></span></div>`; }).join("")}
      </section>`;
  }

  function renderSettingsPage() {
    return pageHeading("WORKSPACE PREFERENCES", "Settings", "Manage appearance and keep a portable backup of your data.") + `
      <div class="settings-grid">
        <section class="panel"><div class="panel-heading"><div><h2>Appearance</h2><p>Choose a comfortable workspace theme.</p></div></div><p>WorkPilot uses warm cream, forest green and muted gold in light mode.</p><button class="button secondary" type="button" data-action="theme">Switch to ${state.theme === "dark" ? "light" : "dark"} mode</button></section>
        <section class="panel"><div class="panel-heading"><div><h2>Backup and restore</h2><p>Download a copy of your local workspace or restore one.</p></div></div><p>Your backup includes tasks, daily routines and calendar events.</p><button class="button" type="button" data-action="export">Download JSON backup</button><label class="button secondary file-label" for="import-file">Import JSON backup</label><input id="import-file" type="file" accept="application/json" hidden></section>
      </div>
      <section class="panel"><h2>Local data storage</h2><p class="muted-copy">This version stores data in this browser on this device. It does not yet sync across devices or use a cloud account. Keep a regular backup before clearing browser data.</p><p class="muted-copy">Existing tasks and routines saved by your earlier Workday Garden version are kept under their original storage keys.</p></section>`;
  }

  function renderPage() {
    const page = document.querySelector("#page-content");
    if (!page) return;
    const titles = { dashboard: "Workspace overview", tasks: "My Tasks", daily: "Daily Tasks", professional: "Professional", personal: "Personal", calendar: "Calendar", focus: "Focus Timer", analytics: "Analytics", settings: "Settings" };
    const titleElement = document.querySelector("#topbar-title");
    if (titleElement) titleElement.textContent = titles[state.route] || "WorkPilot";
    document.querySelectorAll(".nav-link").forEach(link => {
      const active = link.getAttribute("href") === `#${state.route}`;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
    });

    let content;
    switch (state.route) {
      case "tasks": content = renderTasksPage(); break;
      case "professional": content = renderTasksPage("Professional"); break;
      case "personal": content = renderTasksPage("Personal"); break;
      case "daily": content = renderDailyPage(); break;
      case "calendar": content = renderCalendarPage(); break;
      case "focus": content = renderFocusPage(); break;
      case "analytics": content = renderAnalyticsPage(); break;
      case "settings": content = renderSettingsPage(); break;
      default: state.route = "dashboard"; content = renderDashboard(); break;
    }
    page.innerHTML = `${content}<footer class="footer"><span>WorkPilot · Take Control. Get Things Done.</span><span>Saved locally on this device</span></footer>`;
    document.body.dataset.theme = state.theme;
  }

  function openModal(type, item = null, presetDate = "") {
    let title = "New task";
    let fields = "";
    if (type === "task") {
      title = item ? "Edit task" : "Create a task";
      fields = `<form id="task-modal-form" data-type="task"><input type="hidden" name="id" value="${escapeHTML(item?.id || "")}">
        <div class="form-grid"><label class="form-field full">Task name<input name="title" maxlength="120" required value="${escapeHTML(item?.title || "")}" placeholder="What needs to be done?"></label>
        <label class="form-field">Workspace<select name="category"><option ${item?.category !== "Personal" ? "selected" : ""}>Professional</option><option ${item?.category === "Personal" ? "selected" : ""}>Personal</option></select></label>
        <label class="form-field">Priority<select name="priority"><option ${item?.priority === "High" ? "selected" : ""}>High</option><option ${!item || item.priority === "Medium" ? "selected" : ""}>Medium</option><option ${item?.priority === "Low" ? "selected" : ""}>Low</option></select></label>
        <label class="form-field">Due date and time<input name="dueAt" type="datetime-local" value="${toLocalInputValue(item?.dueAt)}"></label>
        <label class="form-field">Estimated minutes<input name="estimateMinutes" type="number" min="1" max="1440" step="5" value="${item?.estimateMinutes || ""}" placeholder="30"></label>
        <label class="form-field full">Notes<textarea name="description" maxlength="1000" placeholder="Add details or instructions…">${escapeHTML(item?.description || "")}</textarea></label></div>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${item ? "Save changes" : "Create task"}</button></div></form>`;
    } else if (type === "daily") {
      title = item ? "Edit daily routine" : "Add a daily routine";
      fields = `<form id="daily-modal-form" data-type="daily"><input type="hidden" name="id" value="${escapeHTML(item?.id || "")}"><label class="form-field">Routine name<input name="title" maxlength="120" required value="${escapeHTML(item?.title || "")}" placeholder="e.g. Read for 20 minutes"></label><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${item ? "Save changes" : "Add routine"}</button></div></form>`;
    } else if (type === "event") {
      title = item ? "Edit calendar event" : "Create calendar event";
      const defaultStart = presetDate ? `${presetDate}T09:00` : toLocalInputValue(new Date().toISOString());
      fields = `<form id="event-modal-form" data-type="event"><input type="hidden" name="id" value="${escapeHTML(item?.id || "")}">
        <div class="form-grid"><label class="form-field full">Event title<input name="title" maxlength="120" required value="${escapeHTML(item?.title || "")}" placeholder="Meeting, appointment, class…"></label>
        <label class="form-field">Workspace<select name="category"><option ${item?.category !== "Personal" ? "selected" : ""}>Professional</option><option ${item?.category === "Personal" ? "selected" : ""}>Personal</option></select></label>
        <label class="form-field">Start date and time<input name="startAt" type="datetime-local" required value="${toLocalInputValue(item?.startAt) || defaultStart}"></label>
        <label class="form-field">End date and time<input name="endAt" type="datetime-local" value="${toLocalInputValue(item?.endAt)}"></label>
        <label class="form-field full">Notes<textarea name="description" maxlength="1000" placeholder="Location, agenda or notes…">${escapeHTML(item?.description || "")}</textarea></label></div>
        <div class="modal-actions">${item ? `<button type="button" class="button danger" data-action="delete-event-from-modal" data-id="${escapeHTML(item.id)}">Delete event</button>` : ""}<button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${item ? "Save changes" : "Create event"}</button></div></form>`;
    }
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button><h2 id="modal-title">${title}</h2>${fields}</section></div>`;
    modalRoot.querySelector("input[name='title']")?.focus();
  }

  function closeModal() { modalRoot.innerHTML = ""; }

  function toggleTaskComplete(id) {
    const task = tasks.find(item => item.id === id);
    if (!task) return;
    if (!task.completed && task.runningSince !== null) stopTaskTimer(task);
    task.completed = !task.completed;
    saveTasks();
    renderPage();
  }

  function stopTaskTimer(task) {
    if (task.runningSince === null) return;
    task.elapsedSeconds += Math.max(0, Math.floor((Date.now() - task.runningSince) / 1000));
    task.runningSince = null;
  }

  function toggleTaskTimer(id) {
    const task = tasks.find(item => item.id === id);
    if (!task || task.completed) return;
    if (task.runningSince !== null) {
      stopTaskTimer(task);
    } else {
      tasks.forEach(other => { if (other.id !== id) stopTaskTimer(other); });
      task.runningSince = Date.now();
    }
    saveTasks();
    renderPage();
  }

  function deleteTask(id) {
    const task = tasks.find(item => item.id === id);
    if (!task || !confirm(`Delete “${task.title}”?`)) return;
    tasks = tasks.filter(item => item.id !== id);
    saveTasks();
    renderPage();
  }

  function toggleDaily(id) {
    const task = dailyTasks.find(item => item.id === id);
    if (!task) return;
    const key = todayKey();
    task.completedDates = isDailyDone(task, key) ? task.completedDates.filter(date => date !== key) : [...task.completedDates, key];
    saveDailyTasks();
    renderPage();
  }

  function deleteDaily(id) {
    const task = dailyTasks.find(item => item.id === id);
    if (!task || !confirm(`Delete the routine “${task.title}”? Its completion history will also be removed.`)) return;
    dailyTasks = dailyTasks.filter(item => item.id !== id);
    saveDailyTasks();
    renderPage();
  }

  function saveTaskForm(form) {
    const data = new FormData(form);
    const id = String(data.get("id") || "");
    const old = tasks.find(task => task.id === id);
    const title = String(data.get("title") || "").trim().replace(/\s+/g, " ");
    if (!title) return;
    const task = normalizeTask({
      id: old?.id || createId(), title,
      category: data.get("category"), priority: data.get("priority"),
      description: String(data.get("description") || "").trim(),
      dueAt: fromLocalInputValue(data.get("dueAt")),
      estimateMinutes: Number(data.get("estimateMinutes")) || null,
      elapsedSeconds: old?.elapsedSeconds || 0,
      runningSince: old?.runningSince ?? null,
      completed: old?.completed || false,
      createdAt: old?.createdAt || Date.now()
    });
    if (old) tasks = tasks.map(item => item.id === id ? task : item);
    else tasks.push(task);
    saveTasks();
    closeModal();
    showToast(old ? "Task updated." : "Task created.");
    renderPage();
  }

  function saveDailyForm(form) {
    const data = new FormData(form);
    const id = String(data.get("id") || "");
    const old = dailyTasks.find(task => task.id === id);
    const title = String(data.get("title") || "").trim().replace(/\s+/g, " ");
    if (!title) return;
    if (old) old.title = title;
    else dailyTasks.push({ id: createId(), title, completedDates: [], createdAt: Date.now() });
    saveDailyTasks();
    closeModal();
    showToast(old ? "Routine updated." : "Daily routine added.");
    renderPage();
  }

  function saveEventForm(form) {
    const data = new FormData(form);
    const id = String(data.get("id") || "");
    const old = events.find(event => event.id === id);
    const title = String(data.get("title") || "").trim().replace(/\s+/g, " ");
    const startAt = fromLocalInputValue(data.get("startAt"));
    const endAt = fromLocalInputValue(data.get("endAt"));
    if (!title || !startAt) return;
    if (endAt && new Date(endAt) < new Date(startAt)) {
      showToast("The event end time must be after the start time.");
      return;
    }
    const event = normalizeEvent({ id: old?.id || createId(), title, category: data.get("category"), startAt, endAt, description: String(data.get("description") || "").trim() });
    if (old) events = events.map(item => item.id === id ? event : item);
    else events.push(event);
    saveEvents();
    closeModal();
    showToast(old ? "Calendar event updated." : "Calendar event created.");
    renderPage();
  }

  function deleteEvent(id) {
    const event = events.find(item => item.id === id);
    if (!event || !confirm(`Delete event “${event.title}”?`)) return;
    events = events.filter(item => item.id !== id);
    saveEvents();
    closeModal();
    renderPage();
  }

  function exportBackup() {
    const backup = { app: "WorkPilot", version: 1, exportedAt: new Date().toISOString(), tasks, dailyTasks, events };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `workpilot-backup-${todayKey()}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("WorkPilot backup downloaded.");
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.dailyTasks) || !Array.isArray(parsed.events)) {
        throw new Error("This file does not look like a WorkPilot backup.");
      }
      if (!confirm("Import this backup and replace the current tasks, routines and events? Download a backup first if you want to keep the current data.")) return;
      tasks = parsed.tasks.map(normalizeTask);
      dailyTasks = parsed.dailyTasks.map(normalizeDailyTask);
      events = parsed.events.map(normalizeEvent);
      saveTasks(); saveDailyTasks(); saveEvents();
      state.search = "";
      renderShell();
      showToast("Backup imported successfully.");
    } catch (error) {
      console.error(error);
      showToast(error.message || "Unable to import this backup.");
    }
  }

  function setFocusMode(mode) {
    state.focusMode = mode;
    state.focusRemaining = focusDuration(mode);
    state.focusRunning = false;
    state.focusEndsAt = null;
    renderPage();
  }

  function toggleFocusTimer() {
    if (state.focusRunning) {
      state.focusRemaining = getFocusRemaining();
      state.focusRunning = false;
      state.focusEndsAt = null;
    } else {
      if (state.focusRemaining <= 0) state.focusRemaining = focusDuration(state.focusMode);
      state.focusEndsAt = Date.now() + state.focusRemaining * 1000;
      state.focusRunning = true;
    }
    renderPage();
  }

  function resetFocusTimer() {
    state.focusRunning = false;
    state.focusEndsAt = null;
    state.focusRemaining = focusDuration(state.focusMode);
    renderPage();
  }

  function updateLiveTimers() {
    // Keep task time labels current without rebuilding the page every second.
    document.querySelectorAll(".task-row").forEach(row => {
      const timerButton = row.querySelector('[data-action="toggle-task-timer"]');
      const timeLabel = row.querySelector(".task-tracked");
      if (!timerButton || !timeLabel) return;
      const task = tasks.find(item => item.id === timerButton.dataset.id);
      if (task) timeLabel.textContent = `Tracked: ${formatDuration(elapsedSeconds(task))}`;
    });
    const focusClock = document.querySelector("#focus-clock");
    if (focusClock && state.focusRunning) {
      const remaining = getFocusRemaining();
      if (remaining <= 0) {
        state.focusRemaining = 0;
        state.focusRunning = false;
        state.focusEndsAt = null;
        focusClock.textContent = "00:00";
        showToast("Focus session complete. Take a short break.");
        renderPage();
      } else {
        focusClock.textContent = `${pad(Math.floor(remaining / 60))}:${pad(remaining % 60)}`;
      }
    }
    const currentDay = todayKey();
    if (currentDay !== state.renderedDay) {
      state.renderedDay = currentDay;
      if (state.route === "daily" || state.route === "dashboard" || state.route === "analytics" || state.route === "calendar") renderPage();
    }
  }

  // One delegated listener handles all page controls; there are no duplicate click handlers.
  document.addEventListener("click", event => {
    const modeButton = event.target.closest("[data-calendar-mode]");
    if (modeButton) { state.calendarMode = modeButton.dataset.calendarMode; renderPage(); return; }
    const calendarFilter = event.target.closest("[data-calendar-filter]");
    if (calendarFilter) { state.calendarFilter = calendarFilter.dataset.calendarFilter; renderPage(); return; }
    const filterButton = event.target.closest("[data-filter]");
    if (filterButton) { state.filter = filterButton.dataset.filter; renderPage(); return; }
    const focusMode = event.target.closest("[data-focus-mode]");
    if (focusMode) { setFocusMode(focusMode.dataset.focusMode); return; }

    const actionButton = event.target.closest("[data-action]");
    if (!actionButton) return;
    const action = actionButton.dataset.action;
    const id = actionButton.dataset.id;

    switch (action) {
      case "new-task": openModal("task"); break;
      case "edit-task": { const task = tasks.find(item => item.id === id); if (task) openModal("task", task); break; }
      case "complete-task": toggleTaskComplete(id); break;
      case "toggle-task-timer": toggleTaskTimer(id); break;
      case "delete-task": deleteTask(id); break;
      case "new-daily": openModal("daily"); break;
      case "edit-daily": { const task = dailyTasks.find(item => item.id === id); if (task) openModal("daily", task); break; }
      case "toggle-daily": toggleDaily(id); break;
      case "delete-daily": deleteDaily(id); break;
      case "new-event": openModal("event", null, dateKey(state.calendarDate)); break;
      case "edit-event": { const item = events.find(eventItem => eventItem.id === id); if (item) openModal("event", item); break; }
      case "delete-event-from-modal": deleteEvent(id); break;
      case "close-modal": closeModal(); break;
      case "backdrop-close": if (event.target === actionButton) closeModal(); break;
      case "calendar-prev": changeCalendar(-1); renderPage(); break;
      case "calendar-next": changeCalendar(1); renderPage(); break;
      case "calendar-today": state.calendarDate = new Date(); renderPage(); break;
      case "select-calendar-day": {
        state.calendarDate = dateFromKey(actionButton.dataset.date);
        if (event.target.closest(".calendar-item")) return;
        openModal("event", null, actionButton.dataset.date);
        break;
      }
      case "focus-toggle": toggleFocusTimer(); break;
      case "focus-reset": resetFocusTimer(); break;
      case "theme": state.theme = state.theme === "dark" ? "light" : "dark"; writeJSON(STORAGE.theme, state.theme); renderShell(); break;
      case "export": exportBackup(); break;
      default: break;
    }
  });

  document.addEventListener("submit", event => {
    if (event.target.id === "task-modal-form") { event.preventDefault(); saveTaskForm(event.target); }
    if (event.target.id === "daily-modal-form") { event.preventDefault(); saveDailyForm(event.target); }
    if (event.target.id === "event-modal-form") { event.preventDefault(); saveEventForm(event.target); }
  });

  document.addEventListener("input", event => {
    if (event.target.id === "global-search") {
      state.search = event.target.value;
      renderPage();
      const input = document.querySelector("#global-search");
      if (input) { input.focus(); input.setSelectionRange(state.search.length, state.search.length); }
    }
  });

  document.addEventListener("change", event => {
    if (event.target.id === "import-file") importBackup(event.target.files?.[0]);
  });

  window.addEventListener("hashchange", () => {
    const next = location.hash.slice(1) || "dashboard";
    state.route = navItems.some(item => item[0] === next) ? next : "dashboard";
    state.filter = "all";
    state.search = "";
    const search = document.querySelector("#global-search");
    if (search) search.value = "";
    renderPage();
  });

  // A fresh local date is calculated on every render. When the app is left open overnight,
  // this interval notices the date change; when reopened later, today's checkmarks are fresh too.
  renderShell();
  window.setInterval(updateLiveTimers, 1000);
})();
