(() => {
  "use strict";

  const Core = globalThis.WorkPilotCore;
  const Finance = globalThis.WorkPilotFinance;
  const Documents = globalThis.WorkPilotDocuments;

  // Keep the original storage keys so existing Workday Garden data is migrated in place.
  const STORAGE = {
    tasks: "workday-garden-tasks-v1",
    daily: "workday-garden-daily-tasks-v1",
    events: "workpilot-events-v1",
    financeTransactions: "workpilot-finance-transactions-v1",
    financeIncome: "workpilot-finance-income-v1",
    financeBudgets: "workpilot-finance-budgets-v1",
    financeSavings: "workpilot-finance-savings-v1",
    financeSavingsContributions: "workpilot-finance-savings-contributions-v1",
    financeRecurring: "workpilot-finance-recurring-v1",
    financeCategories: "workpilot-finance-categories-v1",
    documents: "workpilot-documents-v1",
    documentFolders: "workpilot-document-folders-v1",
    documentSettings: "workpilot-document-settings-v1",
    theme: "workpilot-theme-v1",
    focus: "workpilot-focus-timer-v1",
    onboardingSeen: "workpilot-onboarding-seen-v1"
  };

  const app = document.querySelector("#app");
  const modalRoot = document.querySelector("#modal-root");
  let storageReadWarnings = [];
  const state = {
    route: location.hash.slice(1) || "dashboard",
    filter: "all",
    calendarFilter: "all",
    calendarMode: "month",
    calendarDate: new Date(),
    calendarPreferredDay: new Date().getDate(),
    search: "",
    theme: readJSON(STORAGE.theme, "light"),
    focusMode: "focus",
    focusDurationSeconds: 25 * 60,
    focusCustomDurationSeconds: 25 * 60,
    focusRemaining: 25 * 60,
    focusEndsAt: null,
    focusRunning: false,
    focusCompletedPending: false,
    dailyView: "active",
    renderedDay: todayKey(),
    homeDocTab: "recent",
    financeUI: {
      tab: "overview",
      month: Core.financeMonthKey(new Date()),
      expenseSearch: "",
      expenseCategory: "all",
      expensePayment: "all",
      expenseStart: "",
      expenseEnd: "",
      expenseFiltersOpen: false,
      incomeSearch: "",
      incomeSource: "all",
      incomeStart: "",
      incomeEnd: "",
      incomeFiltersOpen: false,
      reportStart: `${new Date().getFullYear()}-${pad(new Date().getMonth() + 1)}-01`,
      reportEnd: todayKey(),
      reportCategory: "all",
      reportType: "all",
      reportPayment: "all",
      reportView: "overview",
      reportFiltersOpen: false
    },
    documentsUI: {
      view: "all",
      folderId: null,
      uploadFolderId: "",
      uploadOptionsOpen: false,
      duplicateMode: "rename",
      search: "",
      fileType: "all",
      uploadedFrom: "",
      uploadedTo: "",
      modifiedFrom: "",
      modifiedTo: "",
      sort: "modified-desc",
      favouritesOnly: false,
      filtersOpen: false,
      foldersOpen: true,
      quickTab: "recent"
    }
  };

  const savedTasks = readJSON(STORAGE.tasks, []);
  const savedDailyTasks = readJSON(STORAGE.daily, []);
  const savedEvents = readJSON(STORAGE.events, []);
  const savedFinanceTransactions = readJSON(STORAGE.financeTransactions, []);
  const savedFinanceIncome = readJSON(STORAGE.financeIncome, []);
  const savedFinanceBudgets = readJSON(STORAGE.financeBudgets, []);
  const savedFinanceSavings = readJSON(STORAGE.financeSavings, []);
  const savedFinanceContributions = readJSON(STORAGE.financeSavingsContributions, []);
  const savedFinanceRecurring = readJSON(STORAGE.financeRecurring, []);
  const savedFinanceCategories = readJSON(STORAGE.financeCategories, []);
  const savedDocuments = readJSON(STORAGE.documents, []);
  const savedDocumentFolders = readJSON(STORAGE.documentFolders, []);
  const savedDocumentSettings = readJSON(STORAGE.documentSettings, null);
  let tasks = (Array.isArray(savedTasks) ? savedTasks : []).map(normalizeTask);
  let dailyTasks = (Array.isArray(savedDailyTasks) ? savedDailyTasks : []).map(normalizeDailyTask);
  let events = (Array.isArray(savedEvents) ? savedEvents : []).map(normalizeEvent);
  const financeData = {
    transactions: (Array.isArray(savedFinanceTransactions) ? savedFinanceTransactions : []).map(normalizeFinanceTransaction),
    income: (Array.isArray(savedFinanceIncome) ? savedFinanceIncome : []).map(normalizeFinanceIncome),
    budgets: (Array.isArray(savedFinanceBudgets) ? savedFinanceBudgets : []).map(normalizeFinanceBudget),
    savings: (Array.isArray(savedFinanceSavings) ? savedFinanceSavings : []).map(normalizeFinanceSaving),
    savingsContributions: (Array.isArray(savedFinanceContributions) ? savedFinanceContributions : []).map(normalizeSavingsContribution),
    recurring: (Array.isArray(savedFinanceRecurring) ? savedFinanceRecurring : []).map(normalizeFinanceRecurring),
    categories: (Array.isArray(savedFinanceCategories) ? savedFinanceCategories : []).map(c => String(c || "").trim()).filter(Boolean)
  };
  let documentsData = {
    documents: (Array.isArray(savedDocuments) ? savedDocuments : []).map(normalizeDocument),
    folders: Array.isArray(savedDocumentFolders) ? savedDocumentFolders : [],
    settings: {
      maxUploadBytes: Number.isFinite(Number(savedDocumentSettings?.maxUploadBytes)) && Number(savedDocumentSettings.maxUploadBytes) >= 1024 * 1024
        ? Math.min(50 * 1024 * 1024, Math.floor(Number(savedDocumentSettings.maxUploadBytes)))
        : 10 * 1024 * 1024
    }
  };
  const seededFolders = Documents.seedDefaultFolders(documentsData.folders, documentsData.documents);
  documentsData.folders = seededFolders.folders;
  if (seededFolders.changed) saveDocuments();
  let toastTimer = null;
  let searchTimer = null;
  let moduleSearchTimer = null;
  let activeModalClose = null;
  let lastTaskCheckpointAt = Date.now();
  let modalReturnFocus = null;
  let modalReturnDescriptor = null;
  const savedFocus = Core.reconcileFocus(readJSON(STORAGE.focus, null), Date.now());
  if (savedFocus) Object.assign(state, {
    focusMode: savedFocus.mode,
    focusDurationSeconds: savedFocus.durationSeconds,
    focusCustomDurationSeconds: savedFocus.customDurationSeconds,
    focusRemaining: savedFocus.remainingSeconds,
    focusEndsAt: savedFocus.endsAt,
    focusRunning: savedFocus.running,
    focusCompletedPending: savedFocus.completed
  });
  let recoveredTaskTimers = false;
  tasks.forEach(task => {
    if (task.runningSince !== null) {
      // Only persisted checkpoints count. This drops any uncertain time after a crash.
      Object.assign(task, Core.pauseRecoveredTask(task));
      recoveredTaskTimers = true;
    }
  });
  if (recoveredTaskTimers) writeJSON(STORAGE.tasks, tasks);

  function readJSON(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch (error) {
      console.warn(`Unable to read ${key}; using an empty default.`, error);
      storageReadWarnings.push(key);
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
      lastHeartbeatAt: Number.isFinite(Number(task?.lastHeartbeatAt)) && task.lastHeartbeatAt !== null ? Number(task.lastHeartbeatAt) : null,
      timeSessions: Array.isArray(task?.timeSessions) ? task.timeSessions.filter(session => session && Number.isFinite(Number(session.seconds)) && Number(session.seconds) > 0) : [],
      completed: Boolean(task?.completed),
      completedAt: task?.completedAt !== null && Number.isFinite(Number(task?.completedAt)) ? Number(task.completedAt) : null,
      completionDates: Array.isArray(task?.completionDates) ? task.completionDates.filter(value => Number.isFinite(value)) : (task?.completedAt !== null && Number.isFinite(Number(task?.completedAt)) ? [Number(task.completedAt)] : []),
      createdAt: Number.isFinite(Number(task?.createdAt)) ? Number(task.createdAt) : Date.now()
    };
  }

  function normalizeDailyTask(task) {
    return {
      id: String(task?.id || createId()),
      title: String(task?.title || "Untitled routine"),
      completedDates: Array.isArray(task?.completedDates) ? task.completedDates.filter(x => typeof x === "string") : [],
      daysOfWeek: Array.isArray(task?.daysOfWeek) ? task.daysOfWeek.filter(day => Number.isInteger(day) && day >= 0 && day <= 6) : [0, 1, 2, 3, 4, 5, 6],
      paused: Boolean(task?.paused),
      archived: Boolean(task?.archived),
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

  function normalizeFinanceTransaction(item) {
    return {
      id: String(item?.id || createId()),
      amount: Math.max(0, Core.roundMoney(item?.amount)),
      category: String(item?.category || "Other").trim() || "Other",
      date: Core.validDateKey(String(item?.date || "")) ? String(item.date) : todayKey(),
      paymentMethod: ["Cash", "UPI", "Card", "Bank Transfer"].includes(item?.paymentMethod) ? item.paymentMethod : "UPI",
      description: String(item?.description || ""),
      recurringId: item?.recurringId ? String(item.recurringId) : null,
      recurringDueDate: item?.recurringDueDate ? String(item.recurringDueDate) : null,
      createdAt: Number(item?.createdAt) || Date.now()
    };
  }
  function normalizeFinanceIncome(item) {
    const rawSource = String(item?.source || "Other Income").trim();
    return {
      id: String(item?.id || createId()),
      amount: Math.max(0, Core.roundMoney(item?.amount)),
      source: rawSource === "Other income" ? "Other Income" : (rawSource || "Other Income"),
      date: Core.validDateKey(String(item?.date || "")) ? String(item.date) : todayKey(),
      description: String(item?.description || ""),
      createdAt: Number(item?.createdAt) || Date.now()
    };
  }
  function normalizeFinanceBudget(item) {
    return {
      id: String(item?.id || createId()),
      month: Core.validMonthKey(String(item?.month || "")) ? String(item.month) : Core.financeMonthKey(new Date()),
      category: String(item?.category || "Total budget").trim() || "Total budget",
      amount: Math.max(0, Core.roundMoney(item?.amount))
    };
  }
  function normalizeFinanceSaving(item) {
    return {
      id: String(item?.id || createId()),
      title: String(item?.title || "Savings goal").trim() || "Savings goal",
      target: Math.max(0, Core.roundMoney(item?.target)),
      contributed: Math.max(0, Core.roundMoney(item?.contributed)),
      deadline: Core.validDateKey(String(item?.deadline || "")) ? String(item.deadline) : ""
    };
  }
  function normalizeSavingsContribution(item) {
    return {
      id: String(item?.id || createId()),
      goalId: String(item?.goalId || ""),
      amount: Math.max(0, Core.roundMoney(item?.amount)),
      date: Core.validDateKey(String(item?.date || "")) ? String(item.date) : todayKey(),
      note: String(item?.note || ""),
      createdAt: Number(item?.createdAt) || Date.now()
    };
  }
  function normalizeFinanceRecurring(item) {
    const freqs = ["Monthly", "Weekly", "Bi-weekly", "Quarterly", "Yearly", "One-time"];
    return {
      id: String(item?.id || createId()),
      title: String(item?.title || "Recurring payment").trim() || "Recurring payment",
      amount: Math.max(0, Core.roundMoney(item?.amount)),
      category: String(item?.category || "Bills").trim() || "Bills",
      frequency: freqs.includes(item?.frequency) ? item.frequency : "Monthly",
      dueDate: Core.validDateKey(String(item?.dueDate || "")) ? String(item.dueDate) : todayKey(),
      status: item?.status === "Paid" ? "Paid" : "Due",
      description: String(item?.description || ""),
      lastPaidDueDate: item?.lastPaidDueDate ? String(item.lastPaidDueDate) : null
    };
  }
  function normalizeDocument(item) {
    const now = new Date().toISOString();
    const safeName = Core.sanitizeFilename(item?.name || "Untitled document", "document");
    return {
      id: String(item?.id || createId()),
      name: safeName,
      originalName: Core.sanitizeFilename(item?.originalName || safeName, safeName),
      type: String(item?.type || "file").toLowerCase(),
      mimeType: String(item?.mimeType || "application/octet-stream"),
      size: Math.max(0, Number(item?.size) || 0),
      category: ["WORK", "PERSONAL", "OTHER"].includes(item?.category) ? item.category : "OTHER",
      legacyCategory: item?.legacyCategory === "OTHER" ? "OTHER" : null,
      folderId: item?.folderId ? String(item.folderId) : "",
      folder: String(item?.folder || "Miscellaneous"),
      favourite: Boolean(item?.favourite),
      description: String(item?.description || ""),
      tags: Array.isArray(item?.tags) ? item.tags.map(t => String(t || "").trim()).filter(Boolean) : [],
      storageRef: String(item?.storageRef || ""),
      uploadedAt: String(item?.uploadedAt || now),
      modifiedAt: String(item?.modifiedAt || item?.uploadedAt || now),
      lastAccessedAt: item?.lastAccessedAt ? String(item.lastAccessedAt) : null,
      trashed: Boolean(item?.trashed),
      deletedAt: item?.deletedAt ? String(item.deletedAt) : null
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
  function saveFinance() {
    return Core.writeTransaction(localStorage, [
      [STORAGE.financeTransactions, financeData.transactions],
      [STORAGE.financeIncome, financeData.income],
      [STORAGE.financeBudgets, financeData.budgets],
      [STORAGE.financeSavings, financeData.savings],
      [STORAGE.financeSavingsContributions, financeData.savingsContributions],
      [STORAGE.financeRecurring, financeData.recurring],
      [STORAGE.financeCategories, financeData.categories]
    ]).ok;
  }
  function saveDocuments() {
    return Core.writeTransaction(localStorage, [
      [STORAGE.documents, documentsData.documents],
      [STORAGE.documentFolders, documentsData.folders],
      [STORAGE.documentSettings, documentsData.settings]
    ]).ok;
  }
  function formatBytes(bytes) { return Documents.formatBytes(bytes); }
  function documentDate(value) { return formatDate(value, { month: "short", day: "numeric", year: "numeric" }); }
  function formatMoney(value) { return Finance.formatMoney(value); }

  function renderPagePreservingSearchFocus() {
    const active = document.activeElement;
    const selector = active?.dataset?.financeUi
      ? `[data-finance-ui="${CSS.escape(active.dataset.financeUi)}"]`
      : active?.dataset?.docUi
        ? `[data-doc-ui="${CSS.escape(active.dataset.docUi)}"]`
        : null;
    const pos = typeof active?.selectionStart === "number" ? active.selectionStart : null;
    renderPage();
    if (selector) {
      const next = document.querySelector(selector);
      if (next) {
        next.focus();
        if (pos !== null && typeof next.setSelectionRange === "function") {
          try { next.setSelectionRange(pos, pos); } catch (_) { /* ignore */ }
        }
      }
    }
  }

  function showModal(title, bodyHTML, onSubmit = null, options = {}) {
    if (activeModalClose) { try { activeModalClose(); } catch (_) { /* ignore */ } activeModalClose = null; }
    modalReturnFocus = document.activeElement;
    modalReturnDescriptor = modalReturnFocus?.dataset ? { action: modalReturnFocus.dataset.action, id: modalReturnFocus.dataset.id, date: modalReturnFocus.dataset.date } : { href: modalReturnFocus?.getAttribute?.("href") };
    activeModalClose = typeof options.onClose === "function" ? options.onClose : null;
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal ${options.wide ? "modal-wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1"><button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button><h2 id="modal-title">${title}</h2>${bodyHTML}</section></div>`;
    const form = modalRoot.querySelector("form");
    if (form && typeof onSubmit === "function") {
      form.addEventListener("submit", event => { event.preventDefault(); onSubmit(form); });
    }
    const firstInput = modalRoot.querySelector("input:not([type='hidden']), select, textarea");
    if (firstInput && !options.wide) firstInput.focus();
    else modalRoot.querySelector(".modal")?.focus();
  }

  const moduleCtx = {
    escapeHTML,
    createId,
    todayKey,
    showToast,
    pageHeading,
    statCard,
    renderPage,
    renderPageDebounced() {
      clearTimeout(moduleSearchTimer);
      moduleSearchTimer = setTimeout(renderPagePreservingSearchFocus, 140);
    },
    showModal,
    closeModal,
    getRoute: () => state.route,
    getFinanceData: () => financeData,
    getFinanceUI: () => state.financeUI,
    saveFinance,
    getDocumentsData: () => documentsData,
    getDocumentsUI: () => state.documentsUI,
    saveDocuments
  };

  function showToast(message) {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      toast.setAttribute("aria-atomic", "true");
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
    return Core.elapsedTaskSeconds(task, Date.now());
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

  function renderFilterButtons() {
    return `<div class="filter-row" role="group" aria-label="Filter tasks">${["all", "pending", "upcoming", "completed"].map(filter => `<button class="filter-button ${state.filter === filter ? "active" : ""}" type="button" data-filter="${filter}" aria-pressed="${state.filter === filter}">${filter[0].toUpperCase()}${filter.slice(1)}</button>`).join("")}</div>`;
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

  const ALL_ROUTES = ["dashboard", "tasks", "professional", "personal", "daily", "calendar", "finance", "documents", "focus", "analytics", "settings"];
  const TASKS_HUB_ROUTES = ["tasks", "professional", "personal", "daily", "focus", "analytics"];
  const NAV_ICONS = {
    dashboard: '<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-6h5v6"/></svg>',
    tasks: '<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.4 2.4 4.8-5"/></svg>',
    calendar: '<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>',
    finance: '<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7a3 3 0 0 1 3-3h11v4"/><rect x="3" y="7" width="18" height="13" rx="3"/><path d="M16 13.5h2.5"/></svg>',
    documents: '<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>',
    settings: '<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 .9-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5.9H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z"/></svg>'
  };

  const navItems = [
    ["dashboard", "Home"],
    ["tasks", "Tasks"],
    ["calendar", "Calendar"],
    ["finance", "Money"],
    ["documents", "Files"],
    ["settings", "Settings"]
  ];

  function isNavRouteActive(navRoute, currentRoute) {
    if (navRoute === "tasks") return TASKS_HUB_ROUTES.includes(currentRoute);
    return navRoute === currentRoute;
  }

  function renderTasksHubTabs() {
    const tabs = [
      ["tasks", "All Tasks"],
      ["professional", "Work"],
      ["personal", "Personal"],
      ["daily", "Daily Habits"],
      ["focus", "Focus Timer"],
      ["analytics", "Progress"]
    ];
    return `<nav class="filter-row hub-tabs" aria-label="Tasks sections">${tabs.map(([route, label]) => `<a class="filter-button hub-tab-link ${state.route === route ? "active" : ""}" href="#${route}" ${state.route === route ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</nav>`;
  }

  const ONBOARDING_STEPS = [
    {
      title: "Welcome to WorkPilot",
      eyebrow: "QUICK TOUR · START",
      body: "WorkPilot brings your daily tasks, schedule, money, and private files together in one calm place. Everything is saved privately on this device — no sign-up or cloud account needed.",
      grid: true
    },
    {
      title: "Home — Your daily snapshot",
      eyebrow: "STEP 1 OF 6",
      body: "Home gives you a quick look at today as soon as you open WorkPilot.",
      bullets: [
        "Use the Quick Actions bar to add a task, log an expense, upload a file, or start a focus timer in one click.",
        "See today's task progress, money earned and spent, upcoming bills, and recent files at a glance.",
        "Replay this guide anytime by clicking \"Guide\" on Home or inside Settings."
      ]
    },
    {
      title: "Tasks — Everything to get done",
      eyebrow: "STEP 2 OF 6",
      body: "All your task tools live together under clean tabs at the top of the Tasks page:",
      bullets: [
        "All Tasks, Work & Personal: organize to-dos with priority, due dates, notes, and a built-in timer.",
        "Daily Habits: repeating routines (like reading or exercise) that reset every morning while keeping your streak.",
        "Focus Timer & Progress: run distraction-free 25-minute sessions and review your completed work and time."
      ]
    },
    {
      title: "Calendar — Plan your days",
      eyebrow: "STEP 3 OF 6",
      body: "See your whole schedule by Month, Week, or Day — with both tasks and events side by side.",
      bullets: [
        "Green entries are task due dates; gold entries are calendar events like appointments or classes.",
        "Click any date to add a new event right on that day.",
        "Switch between All, Work, and Personal to stay focused."
      ]
    },
    {
      title: "Money — Simple personal finance",
      eyebrow: "STEP 4 OF 6",
      body: "Track your money honestly from your own saved entries — with no confusing accounting jargon.",
      bullets: [
        "Log daily spending in Expenses and earnings in Income, using past/next buttons to browse any month.",
        "Set monthly spending caps in Budgets (we warn you at 80% used) and track Bills that repeat.",
        "Savings goals stay separate from expenses so they are never counted twice. Export CSV anytime in Reports."
      ]
    },
    {
      title: "Files — Your private folder locker",
      eyebrow: "STEP 5 OF 6",
      body: "Store PDFs, photos, bills, receipts, and Word/Excel files safely on this device inside Work, Personal, and Other folders.",
      bullets: [
        "Drag & drop files or click Upload files. Preview PDFs, photos, and text files right inside WorkPilot.",
        "Deleted files go to Trash first, so you can restore them anytime.",
        "Your files are never uploaded to cloud storage or third-party AI services."
      ]
    },
    {
      title: "Settings — Theme, alerts & backups",
      eyebrow: "STEP 6 OF 6",
      body: "Customize WorkPilot and keep a safe copy of your data whenever you want.",
      bullets: [
        "Switch between warm light mode and dark mode, or turn on optional desktop timer alerts.",
        "Adjust the maximum file upload size (1–50 MB) right from Settings or inside Files.",
        "Download a full JSON backup anytime — restoring defaults to safe Merge so existing data is protected."
      ]
    }
  ];

  function openOnboardingModal(step = 0) {
    const safeStep = Math.max(0, Math.min(ONBOARDING_STEPS.length - 1, step));
    const info = ONBOARDING_STEPS[safeStep];
    const isFirst = safeStep === 0;
    const isLast = safeStep === ONBOARDING_STEPS.length - 1;
    const sectionsOverview = info.grid ? `<div class="onboarding-grid">
      <div><strong>Home</strong><span>Daily snapshot & quick actions</span></div>
      <div><strong>Tasks</strong><span>To-dos, Work, Personal, Habits, Timer & Progress</span></div>
      <div><strong>Calendar</strong><span>Month, week & day schedule</span></div>
      <div><strong>Money</strong><span>Expenses, income, budgets, savings & bills</span></div>
      <div><strong>Files</strong><span>Private folders, upload, preview & Trash</span></div>
      <div><strong>Settings</strong><span>Theme, alerts, upload limit & backups</span></div>
    </div>` : "";
    const bulletsHTML = info.bullets ? `<ul class="onboarding-list">${info.bullets.map(b => `<li>${escapeHTML(b)}</li>`).join("")}</ul>` : "";
    const dots = ONBOARDING_STEPS.map((_, idx) => `<button type="button" class="tour-dot ${idx === safeStep ? "active" : ""}" data-tour-step="${idx}" aria-label="Go to step ${idx + 1} of ${ONBOARDING_STEPS.length}"></button>`).join("");
    const body = `<div class="onboarding-body">
      <p class="eyebrow">${escapeHTML(info.eyebrow)}</p>
      <p class="onboarding-lead">${escapeHTML(info.body)}</p>
      ${sectionsOverview}
      ${bulletsHTML}
      <div class="tour-dots" role="group" aria-label="Tour progress">${dots}</div>
      <div class="modal-actions onboarding-actions">
        <button type="button" class="button ghost" data-action="finish-tour">Skip tour</button>
        <div class="finance-row-actions">
          ${!isFirst ? `<button type="button" class="button secondary" data-tour-step="${safeStep - 1}">Back</button>` : ""}
          ${isLast
            ? `<button type="button" class="button" data-action="finish-tour">Start using WorkPilot</button>`
            : `<button type="button" class="button" data-tour-step="${safeStep + 1}">${isFirst ? "Take quick tour" : "Next"}</button>`}
        </div>
      </div>
    </div>`;
    showModal(escapeHTML(info.title), body, null, {
      onClose: () => { writeJSON(STORAGE.onboardingSeen, true); }
    });
  }

  function renderShell() {
    app.innerHTML = `
      <div class="app-shell">
        <aside class="sidebar">
          <a class="brand" href="#dashboard" aria-label="WorkPilot home">
            <span class="brand-mark" aria-hidden="true">W</span>
            <span class="brand-copy"><span class="brand-name">WorkPilot</span><span class="brand-tagline">Take Control. Get Things Done.</span></span>
          </a>
          <p class="nav-label">Menu</p>
          <nav class="side-nav" aria-label="Main navigation">
            ${navItems.map(([route, label]) => `
              <a class="nav-link ${isNavRouteActive(route, state.route) ? "active" : ""}" href="#${route}" aria-label="${label}" ${isNavRouteActive(route, state.route) ? 'aria-current="page"' : ""}>
                <span class="nav-symbol" aria-hidden="true">${NAV_ICONS[route]}</span><span class="nav-text">${label}</span>
              </a>`).join("")}
          </nav>
          <div class="sidebar-bottom"><div class="local-status"><span class="local-dot"></span><span>Saved on this device</span></div></div>
        </aside>
        <main class="main-area">
          <header class="topbar">
            <div class="topbar-title" id="topbar-title">Home</div>
            <div class="topbar-actions">
              <div class="search-wrap"><input id="global-search" type="search" aria-label="Search tasks, habits, events, and files" placeholder="Search anything…" autocomplete="off" value="${escapeHTML(state.search)}">${state.search ? '<button class="search-clear" type="button" data-action="clear-search" aria-label="Clear search">Clear</button>' : ""}</div>
              <button class="icon-button" type="button" data-action="theme" aria-label="Toggle light and dark mode" title="Toggle light/dark mode">${state.theme === "dark" ? "☀" : "☾"}</button>
              <div class="profile-chip" title="Saved locally on this device" aria-label="WorkPilot local workspace">WP</div>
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
    const overall = Core.overallProgress(tasks);
    const percent = overall.percent;
    const title = tasks.length && overall.pending === 0 ? "You made it through your list." : overall.completed ? "Good work is getting done." : "Plan one thing at a time.";
    const copy = tasks.length ? `${overall.pending} ${overall.pending === 1 ? "task remains" : "tasks remain"}. Keep moving at your own pace.` : "Add a task to get your workday moving.";
    return `
      <section class="hero" aria-label="Overall task progress">
        <div class="hero-copy"><p class="eyebrow">YOUR WORK, AT A GLANCE</p><h2>${title}</h2><p>${copy}</p></div>
        <div class="hero-progress"><div class="progress-ring" role="progressbar" aria-label="Overall task completion" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" style="--progress:${percent * 3.6}deg"><div class="progress-ring-inner"><strong>${percent}%</strong><span>overall</span></div></div><span class="hero-count">Overall Progress · ${overall.completed} of ${overall.total}</span></div>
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
    return `<article class="stat-card"><span class="stat-icon ${extra}" aria-hidden="true">${symbol}</span><div><span class="label">${label}</span><strong data-stat="${escapeHTML(label)}">${value}</strong></div></article>`;
  }

  function activeRoutinesForDate(key = todayKey()) {
    const date = dateFromKey(key);
    return dailyTasks.filter(task => !task.paused && !task.archived && Core.routineScheduled(task.daysOfWeek, date));
  }

  function renderStats(){
    const today=Core.todayProgress(tasks);
    const tracked=tasks.reduce((sum,task)=>sum+elapsedSeconds(task),0);
    const routines=activeRoutinesForDate();
    const done=routines.filter(task=>isDailyDone(task)).length;
    const todayValue=today.total?`${today.completed} done / ${today.pending} pending`:'No tasks due';
    return `<section class="stats-grid" aria-label="Workspace statistics">${statCard("D","Tasks today",todayValue,"gold")}${statCard("T","Time tracked",formatDuration(tracked),"blue")}${statCard("R","Daily habits today",`${done}/${routines.length}`)}</section>`;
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
      <div class="task-actions"><button class="small-button" type="button" data-action="toggle-task-timer" data-id="${escapeHTML(task.id)}" aria-label="${task.runningSince !== null ? "Pause" : "Start"} time for ${escapeHTML(task.title)}">${task.runningSince !== null ? "Pause" : "Start"}</button><button class="small-button icon-only" type="button" data-action="edit-task" data-id="${escapeHTML(task.id)}" aria-label="Edit ${escapeHTML(task.title)}" title="Edit">✎</button><button class="small-button icon-only" type="button" data-action="delete-task" data-id="${escapeHTML(task.id)}" aria-label="Delete ${escapeHTML(task.title)}" title="Delete">×</button></div>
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

  function renderTasksPage(category = "all") {
    const list = category === "all" ? tasks : tasks.filter(task => task.category === category);
    const title = category === "all" ? "All Tasks" : category === "Professional" ? "Work Tasks" : "Personal Tasks";
    const description = category === "all"
      ? "Every to-do in one list. Use the tabs below to switch between Work, Personal, Daily Habits, Focus Timer, and Progress."
      : category === "Personal"
        ? "Personal plans, errands, and commitments kept neatly together."
        : "Office work, deliverables, and deadlines kept neatly together.";
    return pageHeading("TASKS", title, description, button("＋ New task", "new-task")) + renderTasksHubTabs() + renderTaskPanel(list, title);
  }

  function categoryProgress(category) {
    const list = tasks.filter(task => task.category === category);
    const completed = list.filter(task => task.completed).length;
    return { total: list.length, percent: list.length ? Math.round(completed / list.length * 100) : 0 };
  }

  function renderDashboard(){
    const professional=categoryProgress("Professional");const personal=categoryProgress("Personal");
    const today=formatDate(new Date(),{weekday:"long",month:"long",day:"numeric",year:"numeric"});
    const todayStr=todayKey();
    const currentMonth=Core.financeMonthKey(new Date());
    const list=visibleTasks(tasks).slice(0,7);const overdue=tasks.filter(task=>isOverdue(task)).length;
    const nextTask=sortedTasks(tasks.filter(task=>!task.completed))[0];
    const nextTaskCopy=nextTask?`Next up: <strong>${escapeHTML(nextTask.title)}</strong>`:"You are all caught up! Add a task whenever something comes up.";
    const finance=Core.financeTotals(financeData.transactions,financeData.income,currentMonth);
    const totalBudgetItem=financeData.budgets.find(b=>b.month===currentMonth&&b.category==="Total budget");
    const budgetRemaining=totalBudgetItem?Core.roundMoney(totalBudgetItem.amount-finance.expenses):finance.remaining;
    const budgetExceeded=Boolean(totalBudgetItem&&finance.expenses>totalBudgetItem.amount);
    const todayExpenses=Core.sumMoney(financeData.transactions.filter(item=>item.date===todayStr).map(item=>item.amount));
    const upcomingPayments=financeData.recurring.filter(item=>item.status!=="Paid").sort((a,b)=>a.dueDate.localeCompare(b.dueDate)).slice(0,3);
    const activeDocs=documentsData.documents.filter(item=>!item.trashed);
    const recentDocs=activeDocs.slice().sort((a,b)=>new Date(b.uploadedAt)-new Date(a.uploadedAt)).slice(0,4);
    const favDocs=activeDocs.filter(item=>item.favourite).slice(0,4);
    const docListToShow=state.homeDocTab==="favourites"?favDocs:recentDocs;
    const renderDashDocList=(items,empty)=>items.length?items.map(item=>`<button type="button" class="document-mini doc-mini-btn" data-action="preview-document" data-id="${escapeHTML(item.id)}"><span class="file-badge">${escapeHTML(item.type.toUpperCase())}</span><div><strong>${escapeHTML(item.name)}</strong><span>${escapeHTML(item.category==="WORK"?"Work":item.category==="PERSONAL"?"Personal":"Other")} · ${formatBytes(item.size)}</span></div></button>`).join(""):`<div class="empty-state empty-state-compact">${empty}</div>`;
    return `<div class="dashboard-page">${pageHeading("HOME","Good to see you.",`${today} · Your tasks, schedule, money and files in one place.`,`<div class="page-actions">${button("Guide","open-tour","secondary")}${button("＋ New task","new-task")}</div>`)}${renderHero()}
        <section class="home-quick-actions" aria-label="Quick actions">
          <button type="button" class="quick-action-btn" data-action="new-task"><strong>＋ Add Task</strong><span>Create a to-do</span></button>
          <button type="button" class="quick-action-btn" data-action="quick-add-expense"><strong>₹ Log Expense</strong><span>Record spending</span></button>
          <button type="button" class="quick-action-btn" data-action="quick-open-files"><strong>↑ Upload File</strong><span>Save privately</span></button>
          <a class="quick-action-btn" href="#focus"><strong>▶ Focus Timer</strong><span>Start 25 min</span></a>
        </section>
        ${renderStats()}
        <section class="dashboard-finance-widgets" aria-label="Money at a glance">
          <a class="widget-tile" href="#finance"><span>Income this month</span><strong class="money-positive">${formatMoney(finance.income)}</strong><small class="tile-hint">Money earned</small></a>
          <a class="widget-tile" href="#finance"><span>Spent this month</span><strong>${formatMoney(finance.expenses)}</strong><small class="tile-hint">Total expenses</small></a>
          <a class="widget-tile ${budgetExceeded?"danger":""}" href="#finance"><span>${totalBudgetItem?(budgetExceeded?"Over monthly budget":"Budget left"):"Money left (Net)"}</span><strong>${formatMoney(budgetRemaining)}</strong><small class="tile-hint">${totalBudgetItem?"Cap minus spent":"Earned minus spent"}</small></a>
          <a class="widget-tile" href="#finance"><span>Spent today</span><strong>${formatMoney(todayExpenses)}</strong><small class="tile-hint">Click to open Money</small></a>
        </section>
        <div class="dashboard-module-grid">
          <section class="panel"><div class="panel-heading"><div><h2>Your Files</h2><p>${activeDocs.length} saved · ${activeDocs.filter(i=>i.favourite).length} favourites</p></div><a class="small-button" href="#documents">Open Files</a></div>
            <div class="filter-row" role="group" aria-label="Files preview tab">
              <button type="button" class="filter-button ${state.homeDocTab==="recent"?"active":""}" data-home-doc-tab="recent">Recent</button>
              <button type="button" class="filter-button ${state.homeDocTab==="favourites"?"active":""}" data-home-doc-tab="favourites">Favourites</button>
            </div>
            ${renderDashDocList(docListToShow,state.homeDocTab==="favourites"?"No favourite files yet. Open Files and star the ones you need often.":"No files uploaded yet. Click Upload File above to add your first document.")}
          </section>
          <section class="panel"><div class="panel-heading"><div><h2>Upcoming Bills</h2><p>Repeating payments coming up</p></div><button type="button" class="small-button" data-action="open-recurring">Open Bills</button></div>
            ${upcomingPayments.length?upcomingPayments.map(item=>{const isLate=item.dueDate<todayStr;return `<div class="finance-row"><div class="finance-row-main"><strong>${escapeHTML(item.title)} ${isLate?'<span class="finance-badge danger">Overdue</span>':""}</strong><span>${escapeHTML(item.category)} · Due ${escapeHTML(item.dueDate)}</span></div><strong>${formatMoney(item.amount)}</strong></div>`;}).join(""):'<div class="empty-state">No upcoming bills tracked yet. Add rent, Wi-Fi, or subscriptions under Money → Bills.</div>'}
          </section>
        </div>
        <section class="dashboard-status" aria-label="Today's status"><div class="status-lead"><span class="status-kicker">TODAY'S STATUS</span><span>${nextTaskCopy}</span></div><div class="status-metrics"><span class="${overdue?"status-alert":""}"><strong>${overdue}</strong> overdue</span></div></section>
        <div class="dashboard-grid"><section class="panel"><div class="panel-heading"><div><h2>Priority tasks</h2><p>Your next actions, sorted by urgency.</p></div><a class="small-button" href="#tasks">Open Tasks</a></div>${renderFilterButtons()}<div class="task-list">${list.length?list.map(taskRow).join(""):'<div class="empty-state">No tasks yet. Click "Add a task" below to plan your day.</div>'}</div><button class="quick-add" type="button" data-action="new-task">＋ Add a task</button></section>
          <aside class="panel focus-areas"><div class="panel-heading"><div><h2>Work vs Personal</h2><p>Keep life and work balanced.</p></div></div><div class="category-line"><strong>Work</strong><span>${professional.percent}% · ${professional.total} tasks</span></div><div class="mini-bar"><span style="width:${professional.percent}%"></span></div><div class="category-line"><strong>Personal</strong><span>${personal.percent}% · ${personal.total} tasks</span></div><div class="mini-bar"><span style="width:${personal.percent}%"></span></div><div class="note-card"><strong>New here?</strong><br>Click <strong>Guide</strong> at the top anytime for a quick 1-minute tour of all 6 sections.</div></aside>
        </div></div>`;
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
    const scheduled = activeRoutinesForDate();
    const completed = scheduled.filter(task => isDailyDone(task)).length;
    const percent = scheduled.length ? Math.round(completed / scheduled.length * 100) : 0;
    const search = state.search.trim().toLowerCase();
    const source = dailyTasks.filter(task => state.dailyView === "archived" ? task.archived : state.dailyView === "paused" ? task.paused && !task.archived : !task.paused && !task.archived);
    const list = [...source].filter(task => !search || task.title.toLowerCase().includes(search)).sort((a, b) => Number(isDailyDone(a)) - Number(isDailyDone(b)) || a.createdAt - b.createdAt);
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return pageHeading("TASKS", "Daily Habits", "Repeating routines that reset every morning while keeping your streak and history saved.", button("＋ Add habit", "new-daily")) + renderTasksHubTabs() + `
        <section class="panel"><div class="panel-heading"><div><h2>Today's habits <span class="muted-copy">${scheduled.length}</span></h2><p>Check them off as you go. Completed days stay saved even after midnight reset.</p></div><span class="finance-badge ok">${dailyStreak()} day streak</span></div>
          <div class="daily-progress"><span style="width:${percent}%"></span></div><p class="muted-copy">${completed} of ${scheduled.length} scheduled done today (${percent}%)</p>
          <div class="routine-tabs" role="group" aria-label="Habit status">${["active", "paused", "archived"].map(view => `<button type="button" class="filter-button ${state.dailyView === view ? "active" : ""}" data-routine-view="${view}" aria-pressed="${state.dailyView === view}">${view[0].toUpperCase()}${view.slice(1)}</button>`).join("")}</div>
          <div class="task-list">${list.length ? list.map(task => {
            const checked = isDailyDone(task);
            const schedule = task.daysOfWeek.length === 7 ? "Every day" : task.daysOfWeek.map(day => days[day]).join(", ") || "No days selected";
            return `<article class="task-row ${checked ? "done" : ""}"><button class="check-button ${checked ? "checked" : ""}" type="button" data-action="toggle-daily" data-id="${escapeHTML(task.id)}" aria-label="${checked ? "Uncheck" : "Complete"} ${escapeHTML(task.title)} today" ${task.paused || task.archived || !task.daysOfWeek.includes(new Date().getDay()) ? "disabled" : ""}>${checked ? "&#10003;" : ""}</button><div class="task-row-main"><span class="task-row-title">${escapeHTML(task.title)}</span><div class="task-meta"><span>${checked ? "Completed today" : escapeHTML(schedule)}</span><span>${task.completedDates.length} completed days recorded</span></div></div><div class="task-actions"><button class="small-button" type="button" data-action="toggle-routine-paused" data-id="${escapeHTML(task.id)}" ${task.archived ? "disabled" : ""}>${task.archived ? "Archived" : task.paused ? "Resume" : "Pause"}</button><button class="small-button" type="button" data-action="toggle-routine-archived" data-id="${escapeHTML(task.id)}">${task.archived ? "Restore" : "Archive"}</button><button class="small-button" type="button" data-action="edit-daily" data-id="${escapeHTML(task.id)}" aria-label="Edit ${escapeHTML(task.title)}">Edit</button><button class="small-button" type="button" data-action="delete-daily" data-id="${escapeHTML(task.id)}" aria-label="Delete ${escapeHTML(task.title)}">Delete</button></div></article>`;
          }).join("") : `<div class="empty-state">${search ? "No habits match your search." : state.dailyView === "active" ? "No daily habits yet. Add one like \"Drink water\", \"Exercise\", or \"Read 20 minutes\"." : `No ${state.dailyView} habits.`}</div>`}</div>
          ${state.dailyView === "active" ? '<button class="quick-add" type="button" data-action="new-daily">＋ Add a daily habit</button>' : ""}
        </section>`;
  }

  function calendarItemsForKey(key) {
    const taskItems = tasks.filter(task => task.dueAt && keyFromDateTime(task.dueAt) === key && (state.calendarFilter === "all" || task.category === state.calendarFilter)).map(task => ({ type: "task", item: task }));
    const eventItems = events.filter(event => Core.eventCoversDate(event, key) && (state.calendarFilter === "all" || event.category === state.calendarFilter)).map(event => ({ type: "event", item: event }));
    return [...taskItems, ...eventItems].sort((a, b) => new Date(a.type === "task" ? a.item.dueAt : a.item.startAt) - new Date(b.type === "task" ? b.item.dueAt : b.item.startAt));
  }

  function calendarChip(entry) {
    const isEvent = entry.type === "event";
    const item = entry.item;
    const timeValue = isEvent ? item.startAt : item.dueAt;
    const time = timeValue ? formatDate(timeValue, { hour: "numeric", minute: "2-digit" }) : "";
    const end = isEvent && item.endAt ? ` to ${formatDate(item.endAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "";
    const label = `${time ? `${time} ` : ""}${item.title}${end}`;
    return `<button class="calendar-item ${isEvent ? "event" : ""} ${item.completed ? "done" : ""}" type="button" data-action="${isEvent ? "edit-event" : "edit-task"}" data-id="${escapeHTML(item.id)}" aria-label="Edit ${escapeHTML(label)}" title="Edit ${escapeHTML(label)}"><span class="calendar-item-label">${escapeHTML(label)}</span><span class="calendar-item-edit" aria-hidden="true">Edit</span></button>`;
  }

  function calendarModeButtons() {
    return `<div class="calendar-modes">${["month", "week", "day"].map(mode => `<button class="filter-button ${state.calendarMode === mode ? "active" : ""}" type="button" data-calendar-mode="${mode}" aria-pressed="${state.calendarMode === mode}">${mode[0].toUpperCase()}${mode.slice(1)}</button>`).join("")}</div>`;

  }

  function calendarFilterButtons() {
    return `<div class="filter-row calendar-filters" role="group" aria-label="Filter calendar">${[["all", "All"], ["Professional", "Work"], ["Personal", "Personal"]].map(([filter, label]) => `<button type="button" class="filter-button ${state.calendarFilter === filter ? "active" : ""}" data-calendar-filter="${filter}" aria-pressed="${state.calendarFilter === filter}">${label}</button>`).join("")}</div>`;
  }

  function renderMonthCalendar() {
    const year = state.calendarDate.getFullYear();
    const month = state.calendarDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    const agenda = [];
    for (let index = 0; index < 42; index++) {
      const dayNumber = index - startOffset + 1;
      const date = new Date(year, month, dayNumber);
      const key = dateKey(date);
      const inMonth = dayNumber >= 1 && dayNumber <= daysInMonth;
      const items = calendarItemsForKey(key);
      const dateLabel = formatDate(date, { weekday: "long", month: "long", day: "numeric" });
      cells.push(`<div class="calendar-day ${inMonth ? "" : "outside"} ${key === todayKey() ? "today" : ""} ${key === dateKey(state.calendarDate) ? "selected" : ""}"><button class="calendar-day-number" type="button" data-action="select-calendar-day" data-date="${key}" aria-label="Create an event on ${dateLabel}">${date.getDate()}</button><div class="calendar-day-items">${items.slice(0, 3).map(calendarChip).join("")}${items.length > 3 ? `<button class="calendar-item calendar-more" type="button" data-action="show-calendar-day" data-date="${key}">+${items.length - 3} more</button>` : ""}</div></div>`);
      if (inMonth && items.length) agenda.push(`<section class="compact-agenda-day"><button type="button" class="compact-agenda-date" data-action="show-calendar-day" data-date="${key}">${escapeHTML(dateLabel)} - ${items.length} ${items.length === 1 ? "item" : "items"}</button><div>${items.map(calendarChip).join("")}</div></section>`);

  }
  return `<div class="calendar-grid month-grid">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => `<div class="calendar-weekday">${day}</div>`).join("")}${cells.join("")}</div><div class="compact-agenda">${agenda.length ? agenda.join("") : '<div class="empty-state">No events or task deadlines in this month.</div>'}</div>`;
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
      const dateLabel = formatDate(date, { weekday: "long", month: "long", day: "numeric" });
      return `<div class="calendar-day ${key === todayKey() ? "today" : ""} ${key === dateKey(state.calendarDate) ? "selected" : ""}"><button class="calendar-day-number" type="button" data-action="select-calendar-day" data-date="${key}" aria-label="Create an event on ${dateLabel}">${formatDate(date, { weekday: "short" })} ${date.getDate()}</button><div class="calendar-day-items">${items.length ? items.map(calendarChip).join("") : `<span class="muted-copy">No items</span>`}</div></div>`;

  });
  return `<div class="calendar-grid week-grid">${cells.join("")}</div>`;
}

  function renderDayAgenda() {
    const key = dateKey(state.calendarDate);
    const items = calendarItemsForKey(key);
    return `<div class="agenda-list">${items.length ? items.map(({ type, item }) => {
      const isEvent = type === "event";
      const when = isEvent ? item.startAt : item.dueAt;
      const start = when ? formatDate(when, { hour: "numeric", minute: "2-digit" }) : "";
      const end = isEvent && item.endAt ? ` to ${formatDate(item.endAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "";
      const time = `${start}${end}`;
      return `<article class="agenda-row"><span class="agenda-mark ${isEvent ? "event" : ""}"></span><div class="agenda-main"><strong>${escapeHTML(item.title)}</strong><span>${time} | ${isEvent ? `${item.category} event` : `${item.category} task - ${item.priority} priority`}</span>${item.description ? `<span>${escapeHTML(item.description)}</span>` : ""}</div><button class="small-button" type="button" data-action="${isEvent ? "edit-event" : "edit-task"}" data-id="${escapeHTML(item.id)}">Edit</button></article>`;

  }).join("") : `<div class="empty-state">Nothing scheduled for this day. Add an event or give a task a due date.</div>`}</div>`;
}

  function changeCalendar(step) {
    if (state.calendarMode === "month") state.calendarDate = Core.changeMonthDate(state.calendarDate, step, state.calendarPreferredDay);
    else {
      const date = new Date(state.calendarDate);
      date.setDate(date.getDate() + (state.calendarMode === "week" ? 7 * step : step));
      state.calendarDate = date; state.calendarPreferredDay = date.getDate();

  }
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
    return pageHeading("CALENDAR", "Calendar", "See your task deadlines and events together by month, week, or day.", button("＋ New event", "new-event")) + `
      <section class="panel"><div class="calendar-toolbar"><div class="calendar-nav"><button type="button" data-action="calendar-prev" aria-label="Previous">‹ Prev</button><button type="button" data-action="calendar-today">Today</button><button type="button" data-action="calendar-next" aria-label="Next">Next ›</button></div><h2>${title}</h2>${calendarModeButtons()}</div>
        ${calendarFilterButtons()}${calendarContent}
        <p class="muted-copy"><strong>Tip:</strong> Green items are task due dates. Gold items are calendar events. Click any day number to add an event.</p>
      </section>`;
  }

  function focusDuration(mode) { return mode === "short" ? 300 : mode === "long" ? 900 : mode === "custom" ? state.focusDurationSeconds : 1500; }

  function persistFocus() {
    return writeJSON(STORAGE.focus, { mode: state.focusMode, durationSeconds: focusDuration(state.focusMode), customDurationSeconds: state.focusCustomDurationSeconds, remainingSeconds: state.focusRemaining, endsAt: state.focusEndsAt, running: state.focusRunning });
  }

  function notifyFocusComplete() {
    showToast("Focus session complete. Take a short break.");
    if ("Notification" in window && Notification.permission === "granted") new Notification("WorkPilot focus session complete", { body: "Take a short break before your next session." });
  }

  function getFocusRemaining() {
    if (!state.focusRunning || !state.focusEndsAt) return state.focusRemaining;
    const remaining = Math.max(0, Math.ceil((state.focusEndsAt - Date.now()) / 1000));
    if (remaining === 0) {
      state.focusRunning = false; state.focusEndsAt = null; state.focusRemaining = 0;
      persistFocus(); notifyFocusComplete();

  }
  return remaining;
}

  function renderFocusPage() {
    const remaining = getFocusRemaining();
    const minutes = Math.floor(remaining / 60); const seconds = remaining % 60;
    const label = state.focusMode === "focus" ? "Focus session" : state.focusMode === "short" ? "Short break" : state.focusMode === "long" ? "Long break" : "Custom session";
    return pageHeading("TASKS", "Focus Timer", "Work distraction-free in timed sessions and take short breaks in between.") + renderTasksHubTabs() + `
        <section class="panel focus-panel"><div class="focus-mode">${["focus", "short", "long"].map(mode => `<button class="filter-button ${state.focusMode === mode ? "active" : ""}" type="button" data-focus-mode="${mode}" aria-pressed="${state.focusMode === mode}">${mode === "focus" ? "Focus - 25 min" : mode === "short" ? "Short break - 5 min" : "Long break - 15 min"}</button>`).join("")}</div>
          <label class="custom-duration">Custom minutes<input id="custom-focus-minutes" type="number" min="1" max="180" step="1" value="${state.focusCustomDurationSeconds / 60}" aria-label="Custom focus duration in minutes"><button class="filter-button ${state.focusMode === "custom" ? "active" : ""}" type="button" data-action="apply-custom-focus" aria-pressed="${state.focusMode === "custom"}">Use custom duration</button></label>
          <p class="eyebrow">${label.toUpperCase()}</p><div class="focus-clock" id="focus-clock" role="timer" aria-label="${minutes} minutes and ${seconds} seconds remaining">${pad(minutes)}:${pad(seconds)}</div><div class="focus-controls"><button class="button" type="button" data-action="focus-toggle">${state.focusRunning ? "Pause timer" : remaining === 0 ? "Start again" : state.focusRemaining < focusDuration(state.focusMode) ? "Resume timer" : "Start timer"}</button><button class="button secondary" type="button" data-action="focus-reset">Reset</button></div>
          <p class="muted-copy">Your timer keeps running accurately even if you switch tabs or reopen WorkPilot later.</p></section>`;
  }

  function renderFinancePage() { return Finance.renderPage(moduleCtx); }
  function renderDocumentsPage() { return Documents.renderPage(moduleCtx); }

  function renderAnalyticsPage() {
    const completed = tasks.filter(task => task.completed);
    const totalTracked = tasks.reduce((sum, task) => sum + elapsedSeconds(task), 0);
    const professional = tasks.filter(task => task.category === "Professional"); const personal = tasks.filter(task => task.category === "Personal");
    const routines = activeRoutinesForDate(); const routinesDone = routines.filter(task => isDailyDone(task)).length;
    const completionRate = tasks.length ? Math.round(completed.length / tasks.length * 100) : 0;
    const now = new Date(); const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const periodTracked = start => tasks.reduce((sum, task) => sum + task.timeSessions.reduce((part, session) => part + (new Date(session.endAt).getTime() >= start.getTime() ? Number(session.seconds) || 0 : 0), 0), 0);
    const weekCompleted = tasks.reduce((sum, task) => sum + task.completionDates.filter(stamp => stamp >= weekStart.getTime()).length, 0);
    const monthCompleted = tasks.reduce((sum, task) => sum + task.completionDates.filter(stamp => stamp >= monthStart.getTime()).length, 0);
    const estimated = tasks.filter(task => task.estimateMinutes).reduce((sum, task) => sum + task.estimateMinutes * 60, 0);
    const actual = tasks.reduce((sum, task) => sum + task.elapsedSeconds, 0);
    const card = (label, value, note) => `<article class="analytics-card"><span>${label}</span><strong>${value}</strong><p class="muted-copy">${note}</p></article>`;
    const compared = tasks.filter(task => task.estimateMinutes).map(task => `<tr><th scope="row">${escapeHTML(task.title)}</th><td>${formatEstimate(task.estimateMinutes)}</td><td>${formatDuration(task.elapsedSeconds)}</td></tr>`).join("");
    const recentSessions = tasks.flatMap(task => task.timeSessions.map(session => ({ title: task.title, ...session }))).sort((a, b) => new Date(b.endAt) - new Date(a.endAt)).slice(0, 8);
    const sessionRows = recentSessions.map(session => `<tr><th scope="row">${escapeHTML(session.title)}</th><td>${formatDate(session.endAt, { month: "short", day: "numeric", year: "numeric" })}</td><td>${formatDuration(session.seconds)}</td></tr>`).join("");
    return pageHeading("TASKS", "Progress & Stats", "See how much you completed and how much time you tracked.") + renderTasksHubTabs() + `<div class="analytics-grid">
          ${card("Overall completion", `${completionRate}%`, `${completed.length} of ${tasks.length} tasks completed`)}
          ${card("Total tracked time", formatDuration(totalTracked), "Across all work and personal tasks")}
          ${card("This week", formatDuration(periodTracked(weekStart)), `${weekCompleted} tasks completed this week`)}
          ${card("This month", formatDuration(periodTracked(monthStart)), `${monthCompleted} tasks completed this month`)}
          ${card("Work tasks", `${professional.filter(task => task.completed).length}/${professional.length}`, "Completed / total")}
          ${card("Personal tasks", `${personal.filter(task => task.completed).length}/${personal.length}`, "Completed / total")}
          ${card("Today's habits", `${routinesDone}/${routines.length}`, "Scheduled daily habits checked off today")}
          ${card("Habit streak", `${dailyStreak()} days`, "Days in a row with at least one habit done")}
          ${card("Planned vs actual time", `${formatDuration(estimated)} / ${formatDuration(actual)}`, "Estimated total / tracked total")}
        </div><section class="panel" style="margin-top:16px"><div class="panel-heading"><div><h2>Planned vs actual time</h2><p>Compare your task estimates with real tracked time.</p></div></div>${compared ? `<div class="table-scroll"><table class="comparison-table"><thead><tr><th scope="col">Task</th><th scope="col">Planned</th><th scope="col">Tracked</th></tr></thead><tbody>${compared}</tbody></table></div>` : '<div class="empty-state">Add time estimates when creating a task to compare planned and actual time here.</div>'}</section><section class="panel" style="margin-top:16px"><div class="panel-heading"><div><h2>Recent timer sessions</h2><p>Saved task timer history from this device.</p></div></div>${sessionRows ? `<div class="table-scroll"><table class="comparison-table"><thead><tr><th scope="col">Task</th><th scope="col">Date</th><th scope="col">Time</th></tr></thead><tbody>${sessionRows}</tbody></table></div>` : '<div class="empty-state">Click Start on any task to begin tracking time and build your history.</div>'}</section>`;
  }

  function renderSettingsPage() {
    const notificationsAvailable = "Notification" in window;
    const notificationStatus = !notificationsAvailable ? "Browser alerts are not supported on this device." : Notification.permission === "granted" ? "Desktop alerts are turned on." : Notification.permission === "denied" ? "Desktop alerts are blocked in your browser settings." : "Optional: turn on browser alerts when a Focus Timer ends. In-app messages always work.";
    const maxMB = Math.round((documentsData.settings.maxUploadBytes || 10 * 1024 * 1024) / (1024 * 1024));
    return pageHeading("SETTINGS", "Settings", "Customize how WorkPilot looks, alerts you, and saves backups.") + `
        <div class="settings-grid">
          <section class="panel"><div class="panel-heading"><div><h2>Look & Theme</h2><p>Choose a comfortable colour theme.</p></div></div><p>Switch between warm light mode and calm dark mode anytime.</p><button class="button secondary" type="button" data-action="theme">Switch to ${state.theme === "dark" ? "light" : "dark"} mode</button></section>
          <section class="panel"><div class="panel-heading"><div><h2>Reminders & Focus</h2><p>Alerts when a Focus Timer finishes.</p></div></div><p>${notificationStatus}</p>${notificationsAvailable && Notification.permission === "default" ? '<button class="button secondary" type="button" data-action="enable-notifications">Turn on desktop alerts</button>' : ""}</section>
          <section class="panel"><div class="panel-heading"><div><h2>File Upload Limit</h2><p>Maximum size per uploaded file in Files.</p></div></div><form id="settings-upload-limit-form" class="settings-inline-form"><label class="form-field">Max file size (MB)<input name="maxUploadMB" type="number" min="1" max="50" step="1" required value="${maxMB}"></label><button type="submit" class="button secondary">Save limit</button></form><p class="muted-copy">Current limit: ${maxMB} MB (you can choose 1–50 MB).</p></section>
          <section class="panel"><div class="panel-heading"><div><h2>Getting Started</h2><p>New to WorkPilot or want a refresher?</p></div></div><p>Replay the short 1-minute welcome guide explaining all 6 sections.</p><button class="button secondary" type="button" data-action="open-tour">Replay welcome tour</button></section>
        </div>
        <section class="panel"><div class="panel-heading"><div><h2>Backup & Restore</h2><p>Keep a safe copy of everything on your computer or phone.</p></div></div><p class="muted-copy" style="margin-top:0">Your backup file saves tasks, daily habits, calendar events, money records, and uploaded files (including the actual file contents). Restoring defaults to <strong>Merge safely</strong> so existing data is never overwritten by mistake.</p><div class="page-actions"><button class="button" type="button" data-action="export">Download backup file</button> <label class="button secondary file-label" for="import-file">Restore from backup</label><input id="import-file" type="file" accept="application/json" hidden></div></section>
        <section class="panel"><h2>Privacy & Storage</h2><p class="muted-copy">Everything stays privately in this browser on this device. There is no cloud sync, no account, and nothing is sent to AI services. Download a backup before clearing your browser data.</p>
          <details class="disclosure-panel" style="margin-top:10px"><summary>Technical storage details</summary><div class="disclosure-body"><p class="muted-copy" style="margin:0">Tasks, habits, events, finance data, and folder metadata are stored in browser <code>localStorage</code> (preserving legacy Workday Garden keys). Uploaded document file contents are stored separately in browser <code>IndexedDB</code> (<code>workpilot-documents-v1</code>).</p></div></details>
        </section>`;
  }

  function renderSearchResults() {
    const query = state.search.trim();
    const matches = (...values) => Core.matchesSearch(query, ...values);
    const foundTasks = sortedTasks(tasks.filter(task => matches(task.title, task.description, task.category, task.priority)));
    const foundRoutines = dailyTasks.filter(task => matches(task.title));
    const foundEvents = events.filter(item => matches(item.title, item.description, item.category));
    const foundDocuments = documentsData.documents.filter(item => !item.trashed && matches(item.name, item.originalName, item.type, Documents.folderPath(item.folderId, documentsData.folders) || item.folder, item.category, item.description, (item.tags || []).join(" ")));
    const taskRows = foundTasks.map(task => `<article class="search-result"><div><span class="result-type">${task.category} task - ${task.priority}</span><strong>${escapeHTML(task.title)}</strong><span>${escapeHTML(task.description || (task.dueAt ? formatDateTime(task.dueAt) : "No due date"))}</span></div><button class="small-button" type="button" data-action="edit-task" data-id="${escapeHTML(task.id)}">Edit task</button></article>`).join("");
    const routineRows = foundRoutines.map(task => `<article class="search-result"><div><span class="result-type">Routine${task.paused ? " - Paused" : ""}${task.archived ? " - Archived" : ""}</span><strong>${escapeHTML(task.title)}</strong><span>${task.completedDates.length} completed days recorded</span></div><button class="small-button" type="button" data-action="edit-daily" data-id="${escapeHTML(task.id)}">Edit routine</button></article>`).join("");
    const eventRows = foundEvents.map(item => `<article class="search-result"><div><span class="result-type">${item.category} event</span><strong>${escapeHTML(item.title)}</strong><span>${formatDateTime(item.startAt)}${item.endAt ? ` to ${formatDateTime(item.endAt)}` : ""}</span></div><button class="small-button" type="button" data-action="edit-event" data-id="${escapeHTML(item.id)}">Edit event</button></article>`).join("");
    const documentRows = foundDocuments.map(item => `<article class="search-result"><div><span class="result-type">Document · ${escapeHTML(item.category)}</span><strong>${escapeHTML(item.name)}</strong><span>${escapeHTML(item.folder)} · ${formatBytes(item.size)}</span></div><button class="small-button" type="button" data-action="preview-document" data-id="${escapeHTML(item.id)}">Preview</button></article>`).join("");
    const total = foundTasks.length + foundRoutines.length + foundEvents.length + foundDocuments.length;
    return pageHeading("WORKSPACE SEARCH", `Results for "${escapeHTML(state.search.trim())}"`, `${total} matching ${total === 1 ? "item" : "items"}`) + (total ? `<div class="search-results">${taskRows}${routineRows}${eventRows}${documentRows}</div>` : `<div class="empty-state search-empty">No tasks, routines, events, or documents match "${escapeHTML(state.search.trim())}".</div>`);
  }

  function renderPage() {
    const page = document.querySelector("#page-content");
    if (!page) return;
    const titles = { dashboard: "Home", tasks: "Tasks", daily: "Tasks · Daily Habits", professional: "Tasks · Work", personal: "Tasks · Personal", calendar: "Calendar", finance: "Money (My Finance)", documents: "Files (My Documents)", focus: "Tasks · Focus Timer", analytics: "Tasks · Progress", settings: "Settings" };
    const titleElement = document.querySelector("#topbar-title");
    if (titleElement) titleElement.textContent = state.search.trim() ? "Search results" : (titles[state.route] || "WorkPilot");
    document.querySelectorAll(".nav-link").forEach(link => {
      const linkRoute = (link.getAttribute("href") || "").slice(1);
      const active = !state.search.trim() && isNavRouteActive(linkRoute, state.route);
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
    });
  const content = state.search.trim() ? renderSearchResults() : (() => {
    switch (state.route) {
      case "tasks": return renderTasksPage();
      case "professional": return renderTasksPage("Professional");
      case "personal": return renderTasksPage("Personal");
      case "daily": return renderDailyPage();
      case "calendar": return renderCalendarPage();
      case "finance": return renderFinancePage();
      case "documents": return renderDocumentsPage();
      case "focus": return renderFocusPage();
      case "analytics": return renderAnalyticsPage();
      case "settings": return renderSettingsPage();
      default: state.route = "dashboard"; return renderDashboard();
    }
  })();
  page.innerHTML = `${content}<footer class="footer"><span>WorkPilot | Take Control. Get Things Done.</span><span>Saved locally on this device</span></footer>`;
  document.body.dataset.theme = state.theme;
}

  function openModal(type, item = null, presetDate = "") {
    if (activeModalClose) { try { activeModalClose(); } catch (_) { /* ignore */ } activeModalClose = null; }
    modalReturnFocus = document.activeElement;
    modalReturnDescriptor = modalReturnFocus?.dataset ? { action: modalReturnFocus.dataset.action, id: modalReturnFocus.dataset.id, date: modalReturnFocus.dataset.date } : { href: modalReturnFocus?.getAttribute?.("href") };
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
      fields = `<form id="daily-modal-form" data-type="daily"><input type="hidden" name="id" value="${escapeHTML(item?.id || "")}"><label class="form-field">Routine name<input name="title" maxlength="120" required value="${escapeHTML(item?.title || "")}" placeholder="e.g. Read for 20 minutes"></label><fieldset class="routine-days"><legend>Repeat on</legend>${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, index) => `<label><input type="checkbox" name="daysOfWeek" value="${index}" ${(item?.daysOfWeek || [0,1,2,3,4,5,6]).includes(index) ? "checked" : ""}>${day}</label>`).join("")}</fieldset><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${item ? "Save changes" : "Add routine"}</button></div></form>`;
     } else if (type === "event") {
      title = item ? "Edit calendar event" : "Create calendar event";
      const selectedDate = presetDate ? dateFromKey(presetDate) : state.calendarDate;
      const defaultStart = item?.startAt ? toLocalInputValue(item.startAt) : Core.nextEventStart(selectedDate, new Date());
      const defaultEndDate = new Date(defaultStart); defaultEndDate.setMinutes(defaultEndDate.getMinutes() + 60);
      const defaultEnd = item?.endAt ? toLocalInputValue(item.endAt) : toLocalInputValue(defaultEndDate.toISOString());
      fields = `<form id="event-modal-form" data-type="event"><input type="hidden" name="id" value="${escapeHTML(item?.id || "")}">
        <div class="form-grid"><label class="form-field full">Event title<input name="title" maxlength="120" required value="${escapeHTML(item?.title || "")}" placeholder="Meeting, appointment, class…"></label>
        <label class="form-field">Workspace<select name="category"><option ${item?.category !== "Personal" ? "selected" : ""}>Professional</option><option ${item?.category === "Personal" ? "selected" : ""}>Personal</option></select></label>
        <label class="form-field">Start date and time<input name="startAt" type="datetime-local" required value="${toLocalInputValue(item?.startAt) || defaultStart}"></label>
        <label class="form-field">End date and time<input name="endAt" type="datetime-local" required value="${toLocalInputValue(item?.endAt) || defaultEnd}"></label>
        <label class="form-field full">Notes<textarea name="description" maxlength="1000" placeholder="Location, agenda or notes…">${escapeHTML(item?.description || "")}</textarea></label></div>
        <div class="modal-actions">${item ? `<button type="button" class="button danger" data-action="delete-event-from-modal" data-id="${escapeHTML(item.id)}">Delete event</button>` : ""}<button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${item ? "Save changes" : "Create event"}</button></div></form>`;
    }
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1"><button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button><h2 id="modal-title">${title}</h2>${fields}</section></div>`;
    const form = modalRoot.querySelector("form");
    form?.addEventListener("submit", event => {
      event.preventDefault();
      if (form.dataset.type === "task") saveTaskForm(form);
      if (form.dataset.type === "daily") saveDailyForm(form);
      if (form.dataset.type === "event") saveEventForm(form);
    });
    modalRoot.querySelector("input[name='title']")?.focus();
  }

  function restoreModalFocus() {
    let target = modalReturnFocus;
    if (!target?.isConnected && modalReturnDescriptor?.action) {
      const action = CSS.escape(modalReturnDescriptor.action);
      const id = modalReturnDescriptor.id ? '[data-id="' + CSS.escape(modalReturnDescriptor.id) + '"]' : "";
      const date = modalReturnDescriptor.date ? '[data-date="' + CSS.escape(modalReturnDescriptor.date) + '"]' : "";
      target = document.querySelector('[data-action="' + action + '"]' + id + date);
    }
    if (!target?.isConnected && modalReturnDescriptor?.href) target = document.querySelector('a[href="' + CSS.escape(modalReturnDescriptor.href) + '"]');
    if (!target?.isConnected && modalReturnDescriptor?.action) {
      const fallbackAction = { "edit-task": "new-task", "edit-daily": "new-daily", "edit-event": "new-event" }[modalReturnDescriptor.action];
      if (fallbackAction) target = document.querySelector('[data-action="' + fallbackAction + '"]');
    }
    if (target?.isConnected) target.focus();
    modalReturnFocus = null; modalReturnDescriptor = null;
  }

  function closeModal() {
    if (activeModalClose) { try { activeModalClose(); } catch (_) { /* ignore */ } activeModalClose = null; }
    modalRoot.innerHTML = "";
    setTimeout(restoreModalFocus, 0);
  }

  function toggleTaskComplete(id) {
    const current = tasks.find(item => item.id === id); if (!current) return;
    const previous = structuredClone(tasks);
    const task = tasks.find(item => item.id === id);
    if (!task.completed && task.runningSince !== null) stopTaskTimer(task);
    task.completed = !task.completed;
    task.completedAt = task.completed ? Date.now() : null;
    if (task.completed) task.completionDates.push(task.completedAt);
    if (!saveTasks()) tasks = previous;
    renderPage();
  }

  function stopTaskTimer(task) {
    if (task.runningSince === null) return;
    const end = Date.now();
    const seconds = Math.max(0, Math.floor((end - task.runningSince) / 1000));
    if (seconds > 0) recordTaskSession(task, task.runningSince, end, seconds);
    task.elapsedSeconds += seconds;
    task.runningSince = null; task.lastHeartbeatAt = null;
  }

  function recordTaskSession(task, start, end, seconds) {
    const last = task.timeSessions[task.timeSessions.length - 1];
    if (last && new Date(last.endAt).getTime() === start) {
      last.endAt = new Date(end).toISOString();
      last.seconds += seconds;
    } else {
      task.timeSessions.push({ startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(), seconds });
    }

  }

  function toggleTaskTimer(id) {
    const current = tasks.find(item => item.id === id); if (!current || current.completed) return;
    const previous = structuredClone(tasks);
    const task = tasks.find(item => item.id === id);
  const wasRunning = task.runningSince !== null;
  if (wasRunning) stopTaskTimer(task);
    else {
      tasks.forEach(other => { if (other.id !== id) stopTaskTimer(other); });
      task.runningSince = Date.now(); task.lastHeartbeatAt = task.runningSince;

  }
  if (!saveTasks() && !wasRunning) tasks = previous;
  renderPage();
}

  function deleteTask(id) {
    const task = tasks.find(item => item.id === id); if (!task || !confirm(`Delete task "${task.title}"?`)) return;
    const next = tasks.filter(item => item.id !== id);
    if (!writeJSON(STORAGE.tasks, next)) return;
    tasks = next; renderPage();
  }

  function toggleDaily(id) {
    const previous = structuredClone(dailyTasks);
    const task = dailyTasks.find(item => item.id === id); if (!task || task.paused || task.archived) return;
    const key = todayKey();
    task.completedDates = isDailyDone(task, key) ? task.completedDates.filter(date => date !== key) : [...task.completedDates, key];
    if (!saveDailyTasks()) dailyTasks = previous;
    renderPage();
  }

  function setRoutineState(id, field, value) {
    const previous = structuredClone(dailyTasks);
    dailyTasks = dailyTasks.map(item => item.id === id ? { ...item, [field]: value } : item);
    if (!saveDailyTasks()) dailyTasks = previous;
    else showToast(value ? (field === "paused" ? "Routine paused." : "Routine archived.") : (field === "paused" ? "Routine resumed." : "Routine restored."));
    renderPage();
  }

  function deleteDaily(id) {
    const task = dailyTasks.find(item => item.id === id); if (!task || !confirm(`Delete routine "${task.title}"? Its completion history will also be removed.`)) return;
    const next = dailyTasks.filter(item => item.id !== id);
    if (!writeJSON(STORAGE.daily, next)) return;
    dailyTasks = next; renderPage();
  }

  function saveTaskForm(form) {
    const data = new FormData(form); const id = String(data.get("id") || ""); const old = tasks.find(task => task.id === id);
    const title = String(data.get("title") || "").trim().replace(/\s+/g, " ");
    const estimate = String(data.get("estimateMinutes") || "");
    if (!title || title.length > 120) { showToast("Enter a task name up to 120 characters."); return; }
    if (estimate && (!Number.isInteger(Number(estimate)) || Number(estimate) < 1 || Number(estimate) > 1440)) { showToast("Estimate must be between 1 and 1440 minutes."); return; }
    const task = normalizeTask({ id: old?.id || createId(), title, category: data.get("category"), priority: data.get("priority"), description: String(data.get("description") || "").trim(), dueAt: fromLocalInputValue(data.get("dueAt")), estimateMinutes: Number(estimate) || null, elapsedSeconds: old?.elapsedSeconds || 0, runningSince: old?.runningSince ?? null, lastHeartbeatAt: old?.lastHeartbeatAt ?? null, timeSessions: old?.timeSessions || [], completed: old?.completed || false, completedAt: old?.completedAt || null, completionDates: old?.completionDates || [], createdAt: old?.createdAt || Date.now() });
    const next = old ? tasks.map(item => item.id === id ? task : item) : [...tasks, task];
    if (!writeJSON(STORAGE.tasks, next)) return;
    tasks = next; closeModal(); showToast(old ? "Task updated." : "Task created."); renderPage();
  }

  function saveDailyForm(form) {
    const data = new FormData(form); const id = String(data.get("id") || ""); const old = dailyTasks.find(task => task.id === id);
    const title = String(data.get("title") || "").trim().replace(/\s+/g, " ");
    if (!title || title.length > 120) { showToast("Enter a routine name up to 120 characters."); return; }
    const days = data.getAll("daysOfWeek").map(Number).filter(day => Number.isInteger(day) && day >= 0 && day <= 6);
    if (!days.length) { showToast("Choose at least one day for this routine."); return; }
    const routine = normalizeDailyTask({ ...old, id: old?.id || createId(), title, completedDates: old?.completedDates || [], daysOfWeek: [...new Set(days)], paused: old?.paused || false, archived: old?.archived || false, createdAt: old?.createdAt || Date.now() });
    const next = old ? dailyTasks.map(item => item.id === id ? routine : item) : [...dailyTasks, routine];
    if (!writeJSON(STORAGE.daily, next)) return;
    dailyTasks = next; closeModal(); showToast(old ? "Routine updated." : "Daily routine added."); renderPage();
  }

  function saveEventForm(form) {
    const data = new FormData(form); const id = String(data.get("id") || ""); const old = events.find(event => event.id === id);
    const title = String(data.get("title") || "").trim().replace(/\s+/g, " ");
    const startAt = fromLocalInputValue(data.get("startAt")); const endAt = fromLocalInputValue(data.get("endAt"));
    if (!title || title.length > 120 || !startAt || !endAt) { showToast("Enter an event title, start time, and end time."); return; }
    if (!Core.validEventRange(startAt, endAt)) { showToast("The event end time must be after the start time."); return; }
    const event = normalizeEvent({ id: old?.id || createId(), title, category: data.get("category"), startAt, endAt, description: String(data.get("description") || "").trim() });
    const next = old ? events.map(item => item.id === id ? event : item) : [...events, event];
    if (!writeJSON(STORAGE.events, next)) return;
    events = next; closeModal(); showToast(old ? "Calendar event updated." : "Calendar event created."); renderPage();
  }

  function deleteEvent(id) {
    const event = events.find(item => item.id === id); if (!event || !confirm(`Delete event "${event.title}"?`)) return;
    const next = events.filter(item => item.id !== id);
    if (!writeJSON(STORAGE.events, next)) return;
    events = next; closeModal(); renderPage();
  }

  function blobToDataUrl(blob) { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); }); }
  function dataUrlToBlob(value) {
    if (typeof value !== "string") return null;
    const parts = value.split(",");
    if (parts.length < 2) return null;
    const match = parts[0].match(/data:([^;]+);base64/);
    if (!match) return null;
    try {
      const binary = atob(parts.slice(1).join(","));
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
      return new Blob([bytes], { type: match[1] });
    } catch (_) {
      return null;
    }
  }

  async function exportBackup() {
    showToast("Preparing full backup including documents…");
    const documentBackup = [];
    let missingBlobs = 0;
    for (const item of documentsData.documents) {
      try {
        const blob = await Documents.getFile(item.id);
        if (blob) documentBackup.push({ ...item, dataUrl: await blobToDataUrl(blob) });
        else { missingBlobs++; documentBackup.push({ ...item, dataUrl: null }); }
      } catch (_) {
        missingBlobs++;
        documentBackup.push({ ...item, dataUrl: null });
      }
    }
    const backup = {
      app: "WorkPilot",
      version: 1,
      exportedAt: new Date().toISOString(),
      tasks,
      dailyTasks,
      events,
      finance: {
        transactions: financeData.transactions,
        income: financeData.income,
        budgets: financeData.budgets,
        savings: financeData.savings,
        savingsContributions: financeData.savingsContributions,
        recurring: financeData.recurring,
        categories: financeData.categories
      },
      documents: {
        folders: documentsData.folders,
        files: documentBackup,
        settings: documentsData.settings
      }
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `workpilot-backup-${todayKey()}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showToast(missingBlobs ? `Backup downloaded (${missingBlobs} document file${missingBlobs === 1 ? "" : "s"} missing locally).` : "Full WorkPilot backup downloaded.");
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const raw = await file.text();
      let parsed;
      try { parsed = JSON.parse(raw); } catch (_) { throw new Error("This file is not valid JSON."); }
      const problem = Core.validateBackup(parsed);
      if (problem) throw new Error(problem);

      const hasFinance = Boolean(parsed.finance);
      const hasDocuments = Boolean(parsed.documents);
      const rawDocs = Array.isArray(parsed.documents?.files) ? parsed.documents.files : [];
      const blobCount = rawDocs.filter(item => typeof item.dataUrl === "string" && item.dataUrl.startsWith("data:")).length;

      const summary = [
        ["Tasks", parsed.tasks.length],
        ["Routines", parsed.dailyTasks.length],
        ["Events", parsed.events.length],
        ["Expenses", hasFinance ? (parsed.finance.transactions?.length || 0) : "Not in backup"],
        ["Income", hasFinance ? (parsed.finance.income?.length || 0) : "Not in backup"],
        ["Budgets", hasFinance ? (parsed.finance.budgets?.length || 0) : "Not in backup"],
        ["Savings goals", hasFinance ? (parsed.finance.savings?.length || 0) : "Not in backup"],
        ["Recurring bills", hasFinance ? (parsed.finance.recurring?.length || 0) : "Not in backup"],
        ["Folders", hasDocuments ? (parsed.documents.folders?.length || 0) : "Not in backup"],
        ["Documents", hasDocuments ? `${rawDocs.length} (${blobCount} with files)` : "Not in backup"]
      ].map(([label, val]) => `<div><span>${label}</span><strong>${val}</strong></div>`).join("");

      const modalHTML = `
        <p class="muted-copy" style="margin-top:0">Review the backup contents before importing. Older backups without Finance or Documents will keep your existing Finance and Documents untouched.</p>
        <div class="backup-summary-grid">${summary}</div>
        <form data-type="backup-import">
          <fieldset class="routine-days">
            <legend>Import mode</legend>
            <label><input type="radio" name="mode" value="merge" checked> Merge safely (keep existing data, add missing IDs)</label>
            <label><input type="radio" name="mode" value="replace"> Replace data (overwrite sections present in this backup)</label>
          </fieldset>
          <div class="modal-actions">
            <button type="button" class="button secondary" data-action="close-modal">Cancel</button>
            <button type="submit" class="button">Import backup</button>
          </div>
        </form>`;

      showModal("Import WorkPilot backup", modalHTML, async form => {
        const mode = new FormData(form).get("mode") === "replace" ? "replace" : "merge";
        await applyBackupImport(parsed, mode);
      });
    } catch (error) {
      console.error(error);
      showToast(error.message || "Unable to read this backup.");
    }
  }

  async function applyBackupImport(parsed, mode) {
    try {
      const hasFinance = Boolean(parsed.finance);
      const hasDocuments = Boolean(parsed.documents);
      const inTasks = parsed.tasks.map(normalizeTask);
      const inDaily = parsed.dailyTasks.map(normalizeDailyTask);
      const inEvents = parsed.events.map(normalizeEvent);

      const nextTasks = mode === "merge" ? Core.mergeById(tasks, inTasks).items : inTasks;
      const nextDaily = mode === "merge" ? Core.mergeById(dailyTasks, inDaily).items : inDaily;
      const nextEvents = mode === "merge" ? Core.mergeById(events, inEvents).items : inEvents;

      const fin = parsed.finance || {};
      const nextFin = {
        transactions: hasFinance ? (mode === "merge" ? Core.mergeById(financeData.transactions, (fin.transactions || []).map(normalizeFinanceTransaction)).items : (fin.transactions || []).map(normalizeFinanceTransaction)) : financeData.transactions,
        income: hasFinance ? (mode === "merge" ? Core.mergeById(financeData.income, (fin.income || []).map(normalizeFinanceIncome)).items : (fin.income || []).map(normalizeFinanceIncome)) : financeData.income,
        budgets: hasFinance ? (mode === "merge" ? Core.mergeById(financeData.budgets, (fin.budgets || []).map(normalizeFinanceBudget)).items : (fin.budgets || []).map(normalizeFinanceBudget)) : financeData.budgets,
        savings: hasFinance ? (mode === "merge" ? Core.mergeById(financeData.savings, (fin.savings || []).map(normalizeFinanceSaving)).items : (fin.savings || []).map(normalizeFinanceSaving)) : financeData.savings,
        savingsContributions: hasFinance ? (mode === "merge" ? Core.mergeById(financeData.savingsContributions, (fin.savingsContributions || []).map(normalizeSavingsContribution)).items : (fin.savingsContributions || []).map(normalizeSavingsContribution)) : financeData.savingsContributions,
        recurring: hasFinance ? (mode === "merge" ? Core.mergeById(financeData.recurring, (fin.recurring || []).map(normalizeFinanceRecurring)).items : (fin.recurring || []).map(normalizeFinanceRecurring)) : financeData.recurring,
        categories: hasFinance
          ? (mode === "merge"
              ? [...new Set([...financeData.categories, ...(fin.categories || []).map(c => String(c || "").trim()).filter(Boolean)])]
              : [...new Set((fin.categories || []).map(c => String(c || "").trim()).filter(Boolean))])
          : financeData.categories
      };

      const rawDocFiles = hasDocuments && Array.isArray(parsed.documents?.files) ? parsed.documents.files : [];
      const inDocs = rawDocFiles.map(item => normalizeDocument(item));
      const inFolders = hasDocuments && Array.isArray(parsed.documents?.folders) ? parsed.documents.folders : [];
      const nextDocs = hasDocuments ? (mode === "merge" ? Core.mergeById(documentsData.documents, inDocs).items : inDocs) : documentsData.documents;
      let nextFolders = hasDocuments ? (mode === "merge" ? Core.mergeById(documentsData.folders, inFolders).items : inFolders) : documentsData.folders;
      const seeded = Documents.seedDefaultFolders(nextFolders, nextDocs);
      nextFolders = seeded.folders;
      const nextDocSettings = hasDocuments && parsed.documents?.settings?.maxUploadBytes
        ? { maxUploadBytes: Math.min(50 * 1024 * 1024, Math.max(1024 * 1024, Math.floor(Number(parsed.documents.settings.maxUploadBytes)))) }
        : documentsData.settings;

      // Write metadata transaction first so rollback is clean if localStorage quota is hit!
      const result = Core.writeTransaction(localStorage, [
        [STORAGE.tasks, nextTasks],
        [STORAGE.daily, nextDaily],
        [STORAGE.events, nextEvents],
        [STORAGE.financeTransactions, nextFin.transactions],
        [STORAGE.financeIncome, nextFin.income],
        [STORAGE.financeBudgets, nextFin.budgets],
        [STORAGE.financeSavings, nextFin.savings],
        [STORAGE.financeSavingsContributions, nextFin.savingsContributions],
        [STORAGE.financeRecurring, nextFin.recurring],
        [STORAGE.financeCategories, nextFin.categories],
        [STORAGE.documents, nextDocs],
        [STORAGE.documentFolders, nextFolders],
        [STORAGE.documentSettings, nextDocSettings]
      ]);
      if (!result.ok) throw new Error("The backup could not be saved. Existing data was restored; check available browser storage.");

      // Now store document binary blobs in IndexedDB (skipping existing IDs during merge).
      const existingDocIds = new Set(documentsData.documents.map(d => d.id));
      let restoredFiles = 0;
      for (const item of rawDocFiles) {
        if (mode === "merge" && existingDocIds.has(item.id)) continue;
        const blob = dataUrlToBlob(item.dataUrl);
        if (blob) {
          await Documents.putFile(item.id, blob);
          restoredFiles++;
        }
      }

      tasks = nextTasks;
      dailyTasks = nextDaily;
      events = nextEvents;
      Object.assign(financeData, nextFin);
      documentsData = { documents: nextDocs, folders: nextFolders, settings: nextDocSettings };
      state.search = "";
      closeModal();
      renderShell();
      showToast(`Backup ${mode === "merge" ? "merged" : "restored"} successfully${restoredFiles ? ` (${restoredFiles} file${restoredFiles === 1 ? "" : "s"} saved)` : ""}.`);
    } catch (error) {
      console.error(error);
      showToast(error.message || "Unable to import this backup.");
    }
  }

  function setFocusMode(mode) {
    if (!["focus", "short", "long"].includes(mode)) return;
    state.focusMode = mode; state.focusDurationSeconds = focusDuration(mode); state.focusRemaining = state.focusDurationSeconds;
    state.focusRunning = false; state.focusEndsAt = null; persistFocus(); renderPage();
  }

  function applyCustomFocusDuration() {
    const input = document.querySelector("#custom-focus-minutes"); const minutes = Number(input?.value);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) { showToast("Choose a custom duration from 1 to 180 minutes."); input?.focus(); return; }
    state.focusMode = "custom"; state.focusCustomDurationSeconds = minutes * 60; state.focusDurationSeconds = state.focusCustomDurationSeconds; state.focusRemaining = state.focusDurationSeconds;
    state.focusRunning = false; state.focusEndsAt = null; persistFocus(); renderPage();
  }

  function toggleFocusTimer() {
    if (state.focusRunning) { state.focusRemaining = getFocusRemaining(); state.focusRunning = false; state.focusEndsAt = null; }
    else { if (state.focusRemaining <= 0) state.focusRemaining = focusDuration(state.focusMode); state.focusEndsAt = Date.now() + state.focusRemaining * 1000; state.focusRunning = true; }
    persistFocus(); renderPage();
  }

  function resetFocusTimer() {
    state.focusRunning = false; state.focusEndsAt = null; state.focusRemaining = focusDuration(state.focusMode); persistFocus(); renderPage();
  }

  function checkpointTaskTimers() {
    const now = Date.now(); let changed = false;
    tasks.forEach(task => {
      if (task.runningSince === null) return;
      const seconds = Math.max(0, Math.floor((now - task.runningSince) / 1000));
      if (!seconds) return;
      const end = task.runningSince + seconds * 1000;
      task.elapsedSeconds += seconds;
      recordTaskSession(task, task.runningSince, end, seconds);
      task.runningSince = end; task.lastHeartbeatAt = end; changed = true;

  });
  if (changed) saveTasks();
}

  function updateLiveTimers() {
    document.querySelectorAll(".task-row").forEach(row => {
      const timerButton = row.querySelector('[data-action="toggle-task-timer"]'); const timeLabel = row.querySelector(".task-tracked");
      if (!timerButton || !timeLabel) return;
      const task = tasks.find(item => item.id === timerButton.dataset.id);
      if (task) timeLabel.textContent = `Tracked: ${formatDuration(elapsedSeconds(task))}`;

  });
  const focusClock = document.querySelector("#focus-clock");
  const totalTracked = document.querySelector('[data-stat="Time tracked"]');
  if (totalTracked) totalTracked.textContent = formatDuration(tasks.reduce((sum, task) => sum + elapsedSeconds(task), 0));
  if (state.focusRunning) {
    const remaining = getFocusRemaining();
    if (focusClock) { focusClock.textContent = `${pad(Math.floor(remaining / 60))}:${pad(remaining % 60)}`; focusClock.setAttribute("aria-label", `${Math.floor(remaining / 60)} minutes and ${remaining % 60} seconds remaining`); }
  }
  if (Date.now() - lastTaskCheckpointAt >= 10000) { checkpointTaskTimers(); lastTaskCheckpointAt = Date.now(); }
  const currentDay = todayKey();
  if (currentDay !== state.renderedDay) { state.renderedDay = currentDay; if (["daily", "dashboard", "analytics", "calendar"].includes(state.route)) renderPage(); }
}

  // One delegated listener handles all page controls; there are no duplicate click handlers.
  document.addEventListener("keydown", event => {
    const dialog = modalRoot.querySelector(".modal");
    if (!dialog) return;
    if (event.key === "Escape") { event.preventDefault(); closeModal(); return; }
    if (event.key !== "Tab") return;
    const focusable = [...dialog.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')].filter(element => element.offsetParent !== null);
    if (!focusable.length) { event.preventDefault(); dialog.focus(); return; }
    const first = focusable[0]; const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  document.addEventListener("click", event => {
    // Close any open row dropdown menu when clicking outside it.
    document.querySelectorAll("details.row-menu[open]").forEach(menu => {
      if (!menu.contains(event.target)) menu.open = false;
    });
    const tourStepBtn = event.target.closest("[data-tour-step]");
    if (tourStepBtn) { openOnboardingModal(Number(tourStepBtn.dataset.tourStep)); return; }
    const homeDocTabBtn = event.target.closest("[data-home-doc-tab]");
    if (homeDocTabBtn) { state.homeDocTab = homeDocTabBtn.dataset.homeDocTab; renderPage(); return; }
    const modeButton = event.target.closest("[data-calendar-mode]");
    if (modeButton) { state.calendarMode = modeButton.dataset.calendarMode; renderPage(); return; }
    const calendarFilter = event.target.closest("[data-calendar-filter]");
    if (calendarFilter) { state.calendarFilter = calendarFilter.dataset.calendarFilter; renderPage(); return; }
    const filterButton = event.target.closest("[data-filter]");
    if (filterButton) { state.filter = filterButton.dataset.filter; renderPage(); return; }
    const routineView = event.target.closest("[data-routine-view]");
    if (routineView) { state.dailyView = routineView.dataset.routineView; renderPage(); return; }
    const focusMode = event.target.closest("[data-focus-mode]");
    if (focusMode) { setFocusMode(focusMode.dataset.focusMode); return; }

    if (Finance.handleClick(moduleCtx, event.target)) return;
    if (Documents.handleClick(moduleCtx, event.target)) return;

    const actionButton = event.target.closest("[data-action]");
    if (!actionButton) return;
    const action = actionButton.dataset.action;
    const id = actionButton.dataset.id;

    switch (action) {
      case "open-tour": openOnboardingModal(0); break;
      case "finish-tour": writeJSON(STORAGE.onboardingSeen, true); closeModal(); break;
      case "quick-add-expense": state.financeUI.tab = "expenses"; location.hash = "#finance"; setTimeout(() => { Finance.openExpenseModal?.(moduleCtx); }, 30); break;
      case "quick-open-files": location.hash = "#documents"; break;
      case "open-recurring": state.financeUI.tab = "recurring"; location.hash = "#finance"; break;
      case "new-task": openModal("task"); break;
      case "edit-task": { const task = tasks.find(item => item.id === id); if (task) openModal("task", task); break; }
      case "complete-task": toggleTaskComplete(id); break;
      case "toggle-task-timer": toggleTaskTimer(id); break;
      case "delete-task": deleteTask(id); break;
      case "new-daily": openModal("daily"); break;
      case "edit-daily": { const task = dailyTasks.find(item => item.id === id); if (task) openModal("daily", task); break; }
      case "toggle-daily": toggleDaily(id); break;
      case "delete-daily": deleteDaily(id); break;
      case "toggle-routine-paused": { const task = dailyTasks.find(item => item.id === id); if (task) setRoutineState(id, "paused", !task.paused); break; }
      case "toggle-routine-archived": { const task = dailyTasks.find(item => item.id === id); if (task) setRoutineState(id, "archived", !task.archived); break; }
      case "new-event": openModal("event", null, dateKey(state.calendarDate)); break;
      case "edit-event": { const item = events.find(eventItem => eventItem.id === id); if (item) openModal("event", item); break; }
      case "delete-event-from-modal": deleteEvent(id); break;
      case "close-modal": closeModal(); break;
      case "backdrop-close": if (event.target === actionButton) closeModal(); break;
      case "calendar-prev": changeCalendar(-1); renderPage(); break;
      case "calendar-next": changeCalendar(1); renderPage(); break;
      case "calendar-today": state.calendarDate = new Date(); state.calendarPreferredDay = state.calendarDate.getDate(); renderPage(); break;
      case "select-calendar-day": state.calendarDate = dateFromKey(actionButton.dataset.date); state.calendarPreferredDay = state.calendarDate.getDate(); openModal("event", null, actionButton.dataset.date); break;
      case "show-calendar-day": state.calendarDate = dateFromKey(actionButton.dataset.date); state.calendarPreferredDay = state.calendarDate.getDate(); state.calendarMode = "day"; renderPage(); break;
      case "focus-toggle": toggleFocusTimer(); break;
      case "apply-custom-focus": applyCustomFocusDuration(); break;
      case "focus-reset": resetFocusTimer(); break;
      case "theme": state.theme = state.theme === "dark" ? "light" : "dark"; writeJSON(STORAGE.theme, state.theme); renderShell(); break;
      case "export": exportBackup(); break;
      case "clear-search": { clearTimeout(searchTimer); const input = document.querySelector("#global-search"); state.search = ""; if (input) input.value = ""; actionButton.remove(); renderPage(); input?.focus(); break; }
      case "enable-notifications": if ("Notification" in window) Notification.requestPermission().then(permission => { showToast(permission === "granted" ? "Desktop focus notifications enabled." : "Desktop notifications were not enabled."); renderPage(); }); break;
      default: break;
    }
  });

  document.addEventListener("input", event => {
    if (Finance.handleInput(moduleCtx, event.target)) return;
    if (Documents.handleInput(moduleCtx, event.target)) return;
    if (event.target.id !== "global-search") return;
    state.search = event.target.value;
    const wrap = event.target.parentElement;
    let clear = wrap.querySelector(".search-clear");
    if (state.search && !clear) {
      clear = document.createElement("button"); clear.type = "button"; clear.className = "search-clear"; clear.dataset.action = "clear-search"; clear.setAttribute("aria-label", "Clear search"); clear.textContent = "Clear"; wrap.append(clear);
    } else if (!state.search && clear) clear.remove();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderPage, 120);
  });

  document.addEventListener("change", event => {
    if (event.target.id === "import-file") { importBackup(event.target.files?.[0]); event.target.value = ""; return; }
    if (event.target.id === "document-upload") { Documents.handleFiles(moduleCtx, event.target.files); event.target.value = ""; return; }
    if (Finance.handleChange(moduleCtx, event.target)) return;
    if (Documents.handleChange(moduleCtx, event.target)) return;
  });

  document.addEventListener("submit", event => {
    if (event.target.id === "settings-upload-limit-form") {
      event.preventDefault();
      const mb = Number(new FormData(event.target).get("maxUploadMB"));
      if (!Number.isInteger(mb) || mb < 1 || mb > 50) { showToast("Choose a limit between 1 and 50 MB."); return; }
      documentsData.settings.maxUploadBytes = mb * 1024 * 1024;
      if (saveDocuments()) { showToast(`File upload limit updated to ${mb} MB.`); renderPage(); }
      return;
    }
    if (Finance.handleSubmit(moduleCtx, event.target)) event.preventDefault();
  });

  document.addEventListener("dragover", event => { if (event.target.closest("#document-dropzone")) event.preventDefault(); });
  document.addEventListener("drop", event => { const dropzone = event.target.closest("#document-dropzone"); if (!dropzone) return; event.preventDefault(); Documents.handleFiles(moduleCtx, event.dataTransfer?.files); });

  window.addEventListener("hashchange", () => {
    const next = location.hash.slice(1) || "dashboard";
    state.route = ALL_ROUTES.includes(next) ? next : "dashboard";
    state.filter = "all";
    state.search = "";
    const search = document.querySelector("#global-search");
    if (search) { search.value = ""; search.parentElement.querySelector(".search-clear")?.remove(); }
    clearTimeout(searchTimer);
    renderPage();
  });

  // A fresh local date is calculated on every render. When the app is left open overnight,
  // this interval notices the date change; when reopened later, today's checkmarks are fresh too.
  renderShell();
  if (storageReadWarnings.length) showToast("Some saved data could not be read. Check browser storage permissions.");
  if (state.focusCompletedPending) { state.focusCompletedPending = false; persistFocus(); notifyFocusComplete(); }
  if (!readJSON(STORAGE.onboardingSeen, false)) {
    setTimeout(() => openOnboardingModal(0), 180);
  }
  window.setInterval(updateLiveTimers, 1000);
  function pauseTaskTimersForLeave() {
    if (!tasks.some(task => task.runningSince !== null)) return;
    tasks.forEach(task => stopTaskTimer(task));
    saveTasks();
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") pauseTaskTimersForLeave(); });
  window.addEventListener("pagehide", pauseTaskTimersForLeave);
  window.addEventListener("beforeunload", pauseTaskTimersForLeave);
})();
