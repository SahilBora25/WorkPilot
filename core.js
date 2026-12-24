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
    const validDateKey = value => {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const [year, month, day] = value.split("-").map(Number);
      const date = new Date(Date.UTC(year, month - 1, day));
      return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    };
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
  return { dateKey, changeMonthDate, todayProgress, overallProgress, nextEventStart, eventCoversDate, validEventRange, routineScheduled, matchesSearch, elapsedTaskSeconds, pauseRecoveredTask, reconcileFocus, validateBackup, writeTransaction };
});
