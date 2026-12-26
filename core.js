(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WorkPilotCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function pad(value) { return String(value).padStart(2, "0"); }
  function dateKey(date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
  function changeMonthDate(date, step, preferredDay = date.getDate()) {
    const target = new Date(date.getFullYear(), date.getMonth() + step, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(preferredDay, lastDay));
    return target;
  }
  function todayProgress(tasks, now = new Date()) {
    const dueToday = tasks.filter(task => task.dueAt && dateKey(new Date(task.dueAt)) === dateKey(now));
    const completed = dueToday.filter(task => task.completed).length;
    return { total: dueToday.length, completed, pending: dueToday.length - completed, percent: dueToday.length ? Math.round(completed / dueToday.length * 100) : 0 };
  }
  function overallProgress(tasks) {
    const completed = tasks.filter(task => task.completed).length;
    return { total: tasks.length, completed, pending: tasks.length - completed, percent: tasks.length ? Math.round(completed / tasks.length * 100) : 0 };
  }
  function nextEventStart(selectedDate, now = new Date(), intervalMinutes = 30) {
    const result = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate(), 9, 0, 0, 0);
    if (dateKey(selectedDate) === dateKey(now)) {
      result.setTime(now.getTime());
      result.setSeconds(0, 0);
      const remainder = result.getMinutes() % intervalMinutes;
      result.setMinutes(result.getMinutes() + (remainder ? intervalMinutes - remainder : intervalMinutes));
    }
    return `${result.getFullYear()}-${pad(result.getMonth() + 1)}-${pad(result.getDate())}T${pad(result.getHours())}:${pad(result.getMinutes())}`;
  }
  function eventCoversDate(event, key) {
    if (!event.startAt) return false;
    const start = dateKey(new Date(event.startAt));
    const end = event.endAt ? dateKey(new Date(event.endAt)) : start;
    return key >= start && key <= end;
  }
  function validEventRange(startAt, endAt) {
    const start = new Date(startAt).getTime();
    const end = new Date(endAt).getTime();
    return Number.isFinite(start) && Number.isFinite(end) && end > start;
  }
  function routineScheduled(daysOfWeek, date = new Date()) {
    const value = date instanceof Date ? date : new Date(`${date}T00:00:00`);
    return !Number.isNaN(value.getTime()) && Array.isArray(daysOfWeek) && daysOfWeek.includes(value.getDay());
  }
  function matchesSearch(query, ...fields) {
    const normalized = String(query || "").trim().toLowerCase();
    return !normalized || fields.some(field => String(field ?? "").toLowerCase().includes(normalized));
  }
  function roundMoney(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }
  function sumMoney(values = []) {
    const paise = values.reduce((total, value) => {
      const num = Number(value);
      return Number.isFinite(num) ? total + Math.round(num * 100) : total;
    }, 0);
    return paise / 100;
  }
  function validDateKey(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }
  function validMonthKey(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value)) return false;
    const month = Number(value.slice(5, 7));
    return month >= 1 && month <= 12;
  }
  function shiftMonthKey(monthKey, delta) {
    const base = validMonthKey(monthKey) ? monthKey : financeMonthKey(new Date());
    const [year, month] = base.split("-").map(Number);
    const date = new Date(year, month - 1 + Number(delta || 0), 1);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
  }
  function weekStartKey(key) {
    if (!validDateKey(key)) return key;
    const [year, month, day] = key.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    const offset = (date.getDay() + 6) % 7;
    date.setDate(date.getDate() - offset);
    return dateKey(date);
  }
  function financeMonthKey(value) {
    if (typeof value === "string" && /^\d{4}-\d{2}/.test(value)) return value.slice(0, 7);
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
  }
  function financeTotals(transactions = [], income = [], month = financeMonthKey(new Date())) {
    const inMonth = item => String(item?.date || "").slice(0, 7) === month;
    const expenses = transactions.filter(item => inMonth(item) && Number(item.amount) > 0);
    const earnings = income.filter(item => inMonth(item) && Number(item.amount) > 0);
    const expenseTotal = sumMoney(expenses.map(item => item.amount));
    const incomeTotal = sumMoney(earnings.map(item => item.amount));
    return { income: incomeTotal, expenses: expenseTotal, remaining: roundMoney(incomeTotal - expenseTotal), count: expenses.length + earnings.length };
  }
  function categoryTotals(transactions = [], month = financeMonthKey(new Date())) {
    const grouped = transactions.filter(item => (!month || String(item?.date || "").slice(0, 7) === month) && Number(item.amount) > 0).reduce((totals, item) => {
      const category = String(item.category || "Other");
      if (!totals[category]) totals[category] = [];
      totals[category].push(Number(item.amount) || 0);
      return totals;
    }, {});
    return Object.fromEntries(Object.entries(grouped).map(([key, list]) => [key, sumMoney(list)]));
  }
  function budgetStatus(spent, limit) {
    const safeSpent = roundMoney(Math.max(0, Number(spent) || 0));
    const safeLimit = roundMoney(Math.max(0, Number(limit) || 0));
    const rawRemaining = roundMoney(safeLimit - safeSpent);
    const percent = safeLimit > 0 ? Math.round((safeSpent / safeLimit) * 100) : 0;
    const exceeded = safeLimit > 0 && safeSpent > safeLimit;
    const warning = safeLimit > 0 && !exceeded && percent >= 80;
    return { spent: safeSpent, limit: safeLimit, remaining: Math.max(0, rawRemaining), rawRemaining, percent, exceeded, warning };
  }
  function nextRecurringDate(dueKey, frequency = "Monthly") {
    if (!validDateKey(dueKey)) return dueKey;
    const [year, month, day] = dueKey.split("-").map(Number);
    if (frequency === "One-time") return null;
    if (frequency === "Weekly" || frequency === "Bi-weekly") {
      const next = new Date(year, month - 1, day);
      next.setDate(next.getDate() + (frequency === "Weekly" ? 7 : 14));
      return dateKey(next);
    }
    const monthStep = frequency === "Quarterly" ? 3 : frequency === "Yearly" ? 12 : 1;
    const target = new Date(year, month - 1 + monthStep, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(day, lastDay));
    return dateKey(target);
  }
  function savingsGoalSummary(goal, contributions = []) {
    const target = roundMoney(Math.max(0, Number(goal?.target) || 0));
    const goalContribs = Array.isArray(contributions) ? contributions.filter(item => item && item.goalId === goal?.id && Number(item.amount) > 0) : [];
    const saved = goalContribs.length ? sumMoney(goalContribs.map(item => item.amount)) : roundMoney(Math.max(0, Number(goal?.contributed) || 0));
    const remaining = roundMoney(Math.max(0, target - saved));
    const percent = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;
    return { saved, target, remaining, percent, completed: target > 0 && saved >= target };
  }
  function isCategoryInUse(categoryName, transactions = [], budgets = [], recurring = []) {
    const normalized = String(categoryName || "").trim().toLowerCase();
    if (!normalized) return false;
    return transactions.some(item => String(item?.category || "").trim().toLowerCase() === normalized)
      || budgets.some(item => String(item?.category || "").trim().toLowerCase() === normalized)
      || recurring.some(item => String(item?.category || "").trim().toLowerCase() === normalized);
  }
  function csvEscape(value) {
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }
  function sanitizeFilename(name, fallback = "document") {
    let cleaned = String(name || "").replace(/\0/g, "");
    cleaned = cleaned.replace(/^.*[\\/]/, "");
    cleaned = cleaned.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
    cleaned = cleaned.replace(/\.{2,}/g, ".");
    cleaned = cleaned.trim().replace(/^[.\s]+|[.\s]+$/g, "");
    if (!cleaned) cleaned = fallback;
    if (cleaned.length > 180) {
      const dot = cleaned.lastIndexOf(".");
      if (dot > 0 && cleaned.length - dot <= 12) {
        const ext = cleaned.slice(dot);
        cleaned = `${cleaned.slice(0, 180 - ext.length)}${ext}`;
      } else cleaned = cleaned.slice(0, 180);
    }
    return cleaned;
  }
  function uniqueFilename(filename, existingNames = []) {
    const safe = sanitizeFilename(filename);
    const taken = new Set(existingNames.map(name => String(name || "").toLowerCase()));
    if (!taken.has(safe.toLowerCase())) return safe;
    const dot = safe.lastIndexOf(".");
    const base = dot > 0 ? safe.slice(0, dot) : safe;
    const ext = dot > 0 ? safe.slice(dot) : "";
    let counter = 1;
    let candidate = `${base} (${counter})${ext}`;
    while (taken.has(candidate.toLowerCase()) && counter < 9999) {
      counter++;
      candidate = `${base} (${counter})${ext}`;
    }
    return candidate;
  }
  const ALLOWED_DOCUMENT_EXTENSIONS = ["pdf", "doc", "docx", "txt", "xls", "xlsx", "csv", "jpg", "jpeg", "png"];
  const DANGEROUS_EXTENSIONS = ["html", "htm", "xhtml", "svg", "xml", "js", "mjs", "cjs", "ts", "jsx", "tsx", "exe", "msi", "bat", "cmd", "ps1", "sh", "vbs", "jar", "php", "py", "scr", "com", "dll"];
  function isDangerousExtension(ext) {
    return DANGEROUS_EXTENSIONS.includes(String(ext || "").replace(/^\./, "").toLowerCase());
  }
  function validateDocumentSignature(ext, headerBytes) {
    const normalized = String(ext || "").replace(/^\./, "").toLowerCase();
    if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(normalized) || isDangerousExtension(normalized)) {
      return { valid: false, reason: "Unsupported or blocked file type." };
    }
    const bytes = headerBytes instanceof Uint8Array ? headerBytes : new Uint8Array(headerBytes || []);
    if (!bytes.length) return { valid: true };
    const startsWith = sig => sig.every((b, i) => bytes.length > i && bytes[i] === b);
    // Reject obvious executable binaries masquerading as documents
    if (startsWith([0x4d, 0x5a]) || startsWith([0x7f, 0x45, 0x4c, 0x46])) {
      return { valid: false, reason: "Executable file content detected." };
    }
    if (normalized === "pdf") {
      return startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]) ? { valid: true } : { valid: false, reason: "File content does not match a valid PDF." };
    }
    if (normalized === "png") {
      return startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ? { valid: true } : { valid: false, reason: "File content does not match a valid PNG image." };
    }
    if (normalized === "jpg" || normalized === "jpeg") {
      return startsWith([0xff, 0xd8, 0xff]) ? { valid: true } : { valid: false, reason: "File content does not match a valid JPEG image." };
    }
    if (normalized === "docx" || normalized === "xlsx") {
      const isZip = startsWith([0x50, 0x4b, 0x03, 0x04]) || startsWith([0x50, 0x4b, 0x05, 0x06]) || startsWith([0x50, 0x4b, 0x07, 0x08]);
      return isZip ? { valid: true } : { valid: false, reason: `File content does not match a valid ${normalized.toUpperCase()} document.` };
    }
    if (normalized === "doc" || normalized === "xls") {
      const isOle = startsWith([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
      const isZip = startsWith([0x50, 0x4b, 0x03, 0x04]);
      const isRtf = normalized === "doc" && startsWith([0x7b, 0x5c, 0x72, 0x74, 0x66]);
      if (isOle || isZip || isRtf) return { valid: true };
      // Allow plain text-based CSV/TSV saved with .xls only if no null bytes and no HTML tags
      if (normalized === "xls") {
        const sample = String.fromCharCode(...bytes.slice(0, 64));
        if (!bytes.slice(0, 64).includes(0) && !/<\s*(script|html|svg|iframe)/i.test(sample)) return { valid: true };
      }
      return { valid: false, reason: `File content does not match a valid ${normalized.toUpperCase()} file.` };
    }
    if (normalized === "txt" || normalized === "csv") {
      if (bytes.slice(0, 128).includes(0)) return { valid: false, reason: `Binary content is not allowed in a ${normalized.toUpperCase()} file.` };
      return { valid: true };
    }
    return { valid: true };
  }
  function wouldCreateFolderCycle(folderId, newParentId, folders = []) {
    if (!folderId || !newParentId) return false;
    if (folderId === newParentId) return true;
    const byId = new Map(folders.map(folder => [folder.id, folder]));
    let cursor = newParentId;
    const seen = new Set();
    while (cursor) {
      if (cursor === folderId) return true;
      if (seen.has(cursor)) return true;
      seen.add(cursor);
      cursor = byId.get(cursor)?.parentId || null;
    }
    return false;
  }
  function folderHasContents(folderId, documents = [], folders = []) {
    if (!folderId) return false;
    return documents.some(doc => doc && doc.folderId === folderId)
      || folders.some(folder => folder && folder.parentId === folderId);
  }
  function mergeById(existing = [], incoming = []) {
    const seen = new Set(existing.map(item => item?.id).filter(Boolean));
    const items = [...existing];
    let added = 0;
    let skipped = 0;
    for (const entry of incoming) {
      if (!entry || !entry.id) continue;
      if (seen.has(entry.id)) { skipped++; continue; }
      seen.add(entry.id);
      items.push(entry);
      added++;
    }
    return { items, added, skipped };
  }
  function elapsedTaskSeconds(task, now = Date.now()) {
    const active = task.runningSince === null || task.runningSince === undefined ? 0 : Math.max(0, Math.floor((now - task.runningSince) / 1000));
    return Math.max(0, Number(task.elapsedSeconds) || 0) + active;
  }
  function pauseRecoveredTask(task) { return { ...task, runningSince: null, lastHeartbeatAt: null }; }
  function reconcileFocus(saved, now = Date.now()) {
    if (!saved || typeof saved !== "object") return null;
    const mode = ["focus", "short", "long", "custom"].includes(saved.mode) ? saved.mode : "focus";
    const durationSeconds = Number.isFinite(saved.durationSeconds) && saved.durationSeconds > 0 ? Math.floor(saved.durationSeconds) : 1500;
    const customDurationSeconds = Number.isFinite(saved.customDurationSeconds) && saved.customDurationSeconds >= 60 && saved.customDurationSeconds <= 10800 ? Math.floor(saved.customDurationSeconds) : 1500;
    let remainingSeconds = Math.max(0, Math.floor(Number(saved.remainingSeconds) || 0));
    let running = Boolean(saved.running);
    if (running && Number.isFinite(saved.endsAt)) remainingSeconds = Math.max(0, Math.ceil((saved.endsAt - now) / 1000));
    if (remainingSeconds === 0) running = false;
    return { mode, durationSeconds, customDurationSeconds, remainingSeconds, endsAt: running ? now + remainingSeconds * 1000 : null, running, completed: Boolean(saved.running && remainingSeconds === 0) };
  }
  function validateBackup(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return "The backup must be a JSON object.";
    if (value.app !== "WorkPilot") return "This file is not a WorkPilot backup.";
    if (value.version !== 1) return "This backup version is not supported.";
    for (const key of ["tasks", "dailyTasks", "events"]) if (!Array.isArray(value[key])) return `The backup is missing its ${key} list.`;
    const validDate = value => {
      if (typeof value !== "string" || Number.isNaN(new Date(value).getTime())) return false;
      return validDateKey(value.slice(0, 10));
    };
    const validTask = item => {
      if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id.length || typeof item.title !== "string" || !item.title.trim().length) return false;
      if (typeof item.completed !== "boolean" || !["Personal", "Professional"].includes(item.category) || !["High", "Medium", "Low"].includes(item.priority)) return false;
      if (item.dueAt !== null && item.dueAt !== undefined && !validDate(item.dueAt)) return false;
      if (item.estimateMinutes !== null && item.estimateMinutes !== undefined && (!Number.isFinite(item.estimateMinutes) || item.estimateMinutes < 1 || item.estimateMinutes > 1440)) return false;
      if (!Number.isFinite(item.elapsedSeconds) || item.elapsedSeconds < 0) return false;
      if (item.completedAt !== null && item.completedAt !== undefined && (!Number.isFinite(item.completedAt) || item.completedAt < 0)) return false;
      if (item.completionDates !== undefined && (!Array.isArray(item.completionDates) || !item.completionDates.every(stamp => Number.isFinite(stamp) && stamp >= 0))) return false;
      return item.timeSessions === undefined || (Array.isArray(item.timeSessions) && item.timeSessions.every(session => session && validDate(session.startAt) && validDate(session.endAt) && new Date(session.endAt) > new Date(session.startAt) && Number.isFinite(session.seconds) && session.seconds > 0));
    };
    const validRoutine = item => item && typeof item === "object" && typeof item.id === "string" && item.id.length > 0 && typeof item.title === "string" && item.title.trim().length > 0 && Array.isArray(item.completedDates) && item.completedDates.every(validDateKey) && (item.daysOfWeek === undefined || (Array.isArray(item.daysOfWeek) && item.daysOfWeek.length > 0 && item.daysOfWeek.every(day => Number.isInteger(day) && day >= 0 && day <= 6))) && (item.paused === undefined || typeof item.paused === "boolean") && (item.archived === undefined || typeof item.archived === "boolean");
    const validEvent = item => {
        if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id.length || typeof item.title !== "string" || !item.title.trim().length || !["Personal", "Professional"].includes(item.category)) return false;
        const start = item.startAt ?? item.start; const end = item.endAt ?? item.end;
        return validDate(start) && (!end || (validDate(end) && new Date(end).getTime() > new Date(start).getTime()));
    };
    const checks = [["tasks", validTask], ["dailyTasks", validRoutine], ["events", validEvent]];
    for (const [key, valid] of checks) {
      const badIndex = value[key].findIndex(item => !valid(item));
      if (badIndex !== -1) return `Invalid ${key} entry at row ${badIndex + 1}; existing data was kept.`;
      if (new Set(value[key].map(item => item.id)).size !== value[key].length) return `The backup has duplicate IDs in ${key}; existing data was kept.`;
    }
    const validMoney = num => typeof num === "number" && Number.isFinite(num) && num >= 0;
    if (value.finance !== undefined) {
      if (!value.finance || typeof value.finance !== "object" || Array.isArray(value.finance)) return "The backup finance section is invalid.";
      const fin = value.finance;
      const finChecks = [
        ["transactions", item => item && typeof item.id === "string" && item.id.length > 0 && validMoney(item.amount) && validDateKey(item.date) && typeof item.category === "string" && item.category.trim().length > 0],
        ["income", item => item && typeof item.id === "string" && item.id.length > 0 && validMoney(item.amount) && validDateKey(item.date) && typeof item.source === "string" && item.source.trim().length > 0],
        ["budgets", item => item && typeof item.id === "string" && item.id.length > 0 && validMoney(item.amount) && validMonthKey(item.month) && typeof item.category === "string" && item.category.trim().length > 0],
        ["savings", item => item && typeof item.id === "string" && item.id.length > 0 && typeof item.title === "string" && item.title.trim().length > 0 && validMoney(item.target)],
        ["savingsContributions", item => item && typeof item.id === "string" && item.id.length > 0 && typeof item.goalId === "string" && item.goalId.length > 0 && validMoney(item.amount) && Number(item.amount) > 0 && validDateKey(item.date)],
        ["recurring", item => item && typeof item.id === "string" && item.id.length > 0 && typeof item.title === "string" && item.title.trim().length > 0 && validMoney(item.amount) && validDateKey(item.dueDate)]
      ];
      for (const [key, valid] of finChecks) {
        if (fin[key] === undefined) continue;
        if (!Array.isArray(fin[key])) return `The backup finance.${key} list is invalid.`;
        const badIndex = fin[key].findIndex(item => !valid(item));
        if (badIndex !== -1) return `Invalid finance.${key} entry at row ${badIndex + 1}; existing data was kept.`;
        if (new Set(fin[key].map(item => item.id)).size !== fin[key].length) return `The backup has duplicate IDs in finance.${key}; existing data was kept.`;
      }
      if (fin.categories !== undefined && (!Array.isArray(fin.categories) || !fin.categories.every(cat => typeof cat === "string" && cat.trim().length > 0))) {
        return "The backup finance.categories list is invalid.";
      }
    }
    if (value.documents !== undefined) {
      if (!value.documents || typeof value.documents !== "object" || Array.isArray(value.documents)) return "The backup documents section is invalid.";
      const docs = value.documents;
      if (docs.folders !== undefined) {
        if (!Array.isArray(docs.folders)) return "The backup documents.folders list is invalid.";
        const badIndex = docs.folders.findIndex(folder => !folder || typeof folder.id !== "string" || !folder.id.length || typeof folder.name !== "string" || !folder.name.trim().length);
        if (badIndex !== -1) return `Invalid documents.folders entry at row ${badIndex + 1}; existing data was kept.`;
        if (new Set(docs.folders.map(folder => folder.id)).size !== docs.folders.length) return "The backup has duplicate IDs in documents.folders; existing data was kept.";
      }
      if (docs.files !== undefined) {
        if (!Array.isArray(docs.files)) return "The backup documents.files list is invalid.";
        const badIndex = docs.files.findIndex(doc => !doc || typeof doc.id !== "string" || !doc.id.length || typeof doc.name !== "string" || !doc.name.trim().length || !validMoney(doc.size) || !["WORK", "PERSONAL", "OTHER", "TRASH"].includes(doc.category));
        if (badIndex !== -1) return `Invalid documents.files entry at row ${badIndex + 1}; existing data was kept.`;
        if (new Set(docs.files.map(doc => doc.id)).size !== docs.files.length) return "The backup has duplicate IDs in documents.files; existing data was kept.";
      }
      if (docs.settings !== undefined && (!docs.settings || typeof docs.settings !== "object" || (docs.settings.maxUploadBytes !== undefined && (!Number.isFinite(Number(docs.settings.maxUploadBytes)) || Number(docs.settings.maxUploadBytes) < 1024 * 1024)))) {
        return "The backup documents.settings object is invalid.";
      }
    }
    return null;
  }
  function writeTransaction(storage, records) {
    const before = records.map(([key]) => [key, storage.getItem(key)]);
    try {
      for (const [key, value] of records) storage.setItem(key, JSON.stringify(value));
      return { ok: true };
    } catch (error) {
      for (const [key, value] of before) {
        try { if (value === null) storage.removeItem(key); else storage.setItem(key, value); } catch (_) { /* best effort rollback */ }
      }
      return { ok: false, error };
    }
  }
  return {
    dateKey, changeMonthDate, todayProgress, overallProgress, nextEventStart, eventCoversDate, validEventRange,
    routineScheduled, matchesSearch, roundMoney, sumMoney, validDateKey, validMonthKey, shiftMonthKey, weekStartKey,
    financeMonthKey, financeTotals, categoryTotals, budgetStatus, nextRecurringDate, savingsGoalSummary,
    isCategoryInUse, csvEscape, ALLOWED_DOCUMENT_EXTENSIONS, sanitizeFilename, uniqueFilename, isDangerousExtension,
    validateDocumentSignature, wouldCreateFolderCycle, folderHasContents, mergeById,
    elapsedTaskSeconds, pauseRecoveredTask, reconcileFocus, validateBackup, writeTransaction
  };
});
