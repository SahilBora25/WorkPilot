"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../core.js");

test("overall and today's task progress use separate populations", () => {
  const now = new Date(2026, 1, 28, 12);
  const tasks = [
    { completed: true, dueAt: new Date(2026, 1, 28, 8).toISOString() },
    { completed: false, dueAt: new Date(2026, 1, 28, 18).toISOString() },
    { completed: true, dueAt: null },
    { completed: false, dueAt: new Date(2026, 1, 27).toISOString() }
  ];
  assert.deepEqual(core.overallProgress(tasks), { total: 4, completed: 2, pending: 2, percent: 50 });
  assert.deepEqual(core.todayProgress(tasks, now), { total: 2, completed: 1, pending: 1, percent: 50 });
  assert.equal(core.todayProgress([], now).total, 0);
});

test("month navigation clamps month-end dates and preserves leap days", () => {
  const jan31 = new Date(2025, 0, 31);
  assert.equal(core.dateKey(core.changeMonthDate(jan31, 1)), "2025-02-28");
  assert.equal(core.dateKey(core.changeMonthDate(new Date(2024, 0, 31), 1)), "2024-02-29");
  assert.equal(core.dateKey(core.changeMonthDate(new Date(2024, 1, 29), 1)), "2024-03-29");
  assert.equal(core.dateKey(core.changeMonthDate(new Date(2024, 1, 29), -1)), "2024-01-29");
  const febAfterJan31 = core.changeMonthDate(new Date(2025, 0, 31), 1, 31);
  assert.equal(core.dateKey(core.changeMonthDate(febAfterJan31, 1, 31)), "2025-03-31");
});

test("event default rounds today forward and uses 9 AM for a future day", () => {
  const now = new Date(2026, 11, 23, 9, 53);
  assert.equal(core.nextEventStart(now, now), "2026-12-23T10:00");
  assert.equal(core.nextEventStart(new Date(2026, 11, 24), now), "2026-12-24T09:00");
});

test("event ranges require a valid end after the start", () => {
  assert.equal(core.validEventRange("2026-12-23T10:00:00Z", "2026-12-23T11:00:00Z"), true);
  assert.equal(core.validEventRange("2026-12-23T10:00:00Z", "2026-12-23T10:00:00Z"), false);
  assert.equal(core.validEventRange("bad date", "2026-12-23T11:00:00Z"), false);
});

test("multi-day event includes every local date from start through end", () => {
  const event = { startAt: new Date(2026, 0, 31, 10).toISOString(), endAt: new Date(2026, 1, 2, 9).toISOString() };
  assert.equal(core.eventCoversDate(event, "2026-01-31"), true);
  assert.equal(core.eventCoversDate(event, "2026-02-01"), true);
  assert.equal(core.eventCoversDate(event, "2026-02-02"), true);
  assert.equal(core.eventCoversDate(event, "2026-02-03"), false);
});

test("task time uses persisted checkpoints and never adds time after crash recovery", () => {
  const task = { elapsedSeconds: 90, runningSince: 1_000, lastHeartbeatAt: 1_000 };
  assert.equal(core.elapsedTaskSeconds(task, 6_500), 95);
  const recovered = core.pauseRecoveredTask(task);
  assert.equal(recovered.elapsedSeconds, 90);
  assert.equal(recovered.runningSince, null);
  assert.equal(core.elapsedTaskSeconds(recovered, 600_000), 90);
});

test("routine schedules and global search match on their date and category fields", () => {
  assert.equal(core.routineScheduled([1, 3, 5], new Date(2026, 0, 5)), true);
  assert.equal(core.routineScheduled([1, 3, 5], new Date(2026, 0, 6)), false);
  assert.equal(core.matchesSearch("personal", "Professional", "Personal"), true);
  assert.equal(core.matchesSearch("meeting", "Deep work", "Calendar"), false);
  assert.equal(core.matchesSearch("", "anything"), true);
});

test("focus timer reconciles paused, running and expired sessions by timestamp", () => {
  const now = 10_000;
  assert.deepEqual(core.reconcileFocus({ mode: "short", durationSeconds: 300, remainingSeconds: 250, running: false }, now), {
    mode: "short", durationSeconds: 300, customDurationSeconds: 1500, remainingSeconds: 250, endsAt: null, running: false, completed: false
  });
  assert.equal(core.reconcileFocus({ mode: "custom", durationSeconds: 420, customDurationSeconds: 720, remainingSeconds: 400, running: false }, now).customDurationSeconds, 720);
  assert.equal(core.reconcileFocus({ mode: "focus", durationSeconds: 1500, remainingSeconds: 300, endsAt: 12_000, running: true }, now).remainingSeconds, 2);
  const ended = core.reconcileFocus({ mode: "focus", durationSeconds: 1500, remainingSeconds: 10, endsAt: 9_000, running: true }, now);
  assert.equal(ended.running, false);
  assert.equal(ended.remainingSeconds, 0);
  assert.equal(ended.completed, true);
});

test("backup validation rejects wrong versions and malformed records", () => {
  const empty = { app: "WorkPilot", version: 1, tasks: [], dailyTasks: [], events: [] };
  assert.equal(core.validateBackup(empty), null);
  const validBackup = {
    ...empty,
    tasks: [{ id: "t1", title: "Write report", category: "Professional", priority: "High", dueAt: null, estimateMinutes: 30, elapsedSeconds: 0, completed: false }],
    dailyTasks: [{ id: "r1", title: "Read", completedDates: ["2026-02-28"], daysOfWeek: [1, 3, 5], paused: false, archived: false }],
    events: [{ id: "e1", title: "Review", category: "Personal", startAt: "2026-02-28T10:00:00Z", endAt: "2026-02-28T11:00:00Z" }]
  };
  assert.equal(core.validateBackup(validBackup), null);
  assert.match(core.validateBackup({ ...empty, version: 2 }), /version/);
  assert.match(core.validateBackup({ ...empty, tasks: [{ title: "Broken" }] }), /row 1/);
  assert.match(core.validateBackup({ ...empty, dailyTasks: [{ id: "r", title: "Read", completedDates: ["2026-02-30"] }] }), /row 1/);
  assert.match(core.validateBackup({ ...empty, events: [{ id: "e", title: "bad", category: "Personal", startAt: "2026-01-02T11:00:00Z", endAt: "2026-01-02T10:00:00Z" }] }), /row 1/);
});

test("storage transaction restores all previous values after a failed write", () => {
  const data = new Map([["a", "old-a"], ["b", "old-b"]]);
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      if (key === "b" && value === "[2]") throw new Error("quota");
      data.set(key, value);
    },
    removeItem: key => data.delete(key)
  };
  const result = core.writeTransaction(storage, [["a", [1]], ["b", [2]]]);
  assert.equal(result.ok, false);
  assert.equal(data.get("a"), "old-a");
  assert.equal(data.get("b"), "old-b");
});

test("finance totals and category totals use only the requested month", () => {
  const transactions = [
    { amount: 250, category: "Food", date: "2026-12-05" },
    { amount: 100, category: "Travel", date: "2026-12-20" },
    { amount: 900, category: "Rent", date: "2026-11-30" }
  ];
  const income = [{ amount: 2000, date: "2026-12-01" }, { amount: 500, date: "2026-11-01" }];
  assert.deepEqual(core.financeTotals(transactions, income, "2026-12"), { income: 2000, expenses: 350, remaining: 1650, count: 3 });
  assert.deepEqual(core.categoryTotals(transactions, "2026-12"), { Food: 250, Travel: 100 });
});

test("decimal money helpers avoid floating-point drift", () => {
  assert.equal(core.sumMoney([0.1, 0.2]), 0.3);
  assert.equal(core.roundMoney(19.995), 20);
  assert.equal(core.financeMonthKey("2026-12-01"), "2026-12");
  assert.equal(core.shiftMonthKey("2026-12", 1), "2027-01");
  assert.equal(core.shiftMonthKey("2026-01", -1), "2025-12");
  assert.equal(core.weekStartKey("2026-12-27"), "2026-12-21");
});

test("budgetStatus detects normal, warning, and exceeded states", () => {
  assert.deepEqual(core.budgetStatus(500, 1000), { spent: 500, limit: 1000, remaining: 500, rawRemaining: 500, percent: 50, exceeded: false, warning: false });
  assert.equal(core.budgetStatus(850, 1000).warning, true);
  assert.equal(core.budgetStatus(850, 1000).exceeded, false);
  const over = core.budgetStatus(1250.5, 1000);
  assert.equal(over.exceeded, true);
  assert.equal(over.warning, false);
  assert.equal(over.remaining, 0);
  assert.equal(over.rawRemaining, -250.5);
});

test("recurring next due dates advance accurately and clamp month ends", () => {
  assert.equal(core.nextRecurringDate("2025-01-31", "Monthly"), "2025-02-28");
  assert.equal(core.nextRecurringDate("2024-01-31", "Monthly"), "2024-02-29");
  assert.equal(core.nextRecurringDate("2026-12-20", "Weekly"), "2026-12-27");
  assert.equal(core.nextRecurringDate("2026-12-01", "Bi-weekly"), "2026-12-15");
  assert.equal(core.nextRecurringDate("2026-11-30", "Quarterly"), "2027-02-28");
  assert.equal(core.nextRecurringDate("2024-02-29", "Yearly"), "2025-02-28");
  assert.equal(core.nextRecurringDate("2026-12-20", "One-time"), null);
});

test("savings goal summary separates contributions and prevents double counting", () => {
  const goal = { id: "g1", title: "Laptop", target: 1000, contributed: 999 };
  const contribs = [
    { id: "c1", goalId: "g1", amount: 250.25, date: "2026-12-01" },
    { id: "c2", goalId: "g1", amount: 149.75, date: "2026-12-15" },
    { id: "c3", goalId: "g2", amount: 500, date: "2026-12-10" }
  ];
  assert.deepEqual(core.savingsGoalSummary(goal, contribs), { saved: 400, target: 1000, remaining: 600, percent: 40, completed: false });
  assert.equal(core.savingsGoalSummary(goal, []).saved, 999);
});

test("category protection and CSV formula-injection escaping work properly", () => {
  assert.equal(core.isCategoryInUse("food", [{ category: "Food" }], [], []), true);
  assert.equal(core.isCategoryInUse("Pets", [{ category: "Food" }], [], []), false);
  assert.equal(core.csvEscape('=SUM(A1:A2)'), '"\'=SUM(A1:A2)"');
  assert.equal(core.csvEscape('Lunch, "Cafe"'), '"Lunch, ""Cafe"""');
  assert.equal(core.csvEscape(123.45), "123.45");
});

test("document sanitization, duplicate naming, and signature validation work safely", () => {
  assert.equal(core.sanitizeFilename("../../secret/report?.pdf"), "report_.pdf");
  assert.equal(core.uniqueFilename("report.pdf", ["Report.pdf", "report (1).pdf"]), "report (2).pdf");
  assert.equal(core.isDangerousExtension("svg"), true);
  assert.equal(core.isDangerousExtension("exe"), true);
  assert.equal(core.isDangerousExtension("pdf"), false);
  assert.equal(core.validateDocumentSignature("pdf", new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])).valid, true);
  assert.equal(core.validateDocumentSignature("pdf", new Uint8Array([0x4d, 0x5a, 0x90, 0x00])).valid, false);
  assert.equal(core.validateDocumentSignature("png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])).valid, true);
  assert.equal(core.validateDocumentSignature("txt", new Uint8Array([0x48, 0x65, 0x00, 0x6c])).valid, false);
  assert.equal(core.validateDocumentSignature("html", new Uint8Array([0x3c, 0x68])).valid, false);
});

test("folder cycle detection, non-empty protection, and mergeById preserve existing data", () => {
  const folders = [
    { id: "a", parentId: null },
    { id: "b", parentId: "a" },
    { id: "c", parentId: "b" }
  ];
  assert.equal(core.wouldCreateFolderCycle("a", "c", folders), true);
  assert.equal(core.wouldCreateFolderCycle("c", "a", folders), false);
  assert.equal(core.folderHasContents("a", [], folders), true);
  assert.equal(core.folderHasContents("c", [{ folderId: "c" }], folders), true);
  assert.equal(core.folderHasContents("c", [], folders), false);
  const merged = core.mergeById([{ id: "1", v: "old" }], [{ id: "1", v: "new" }, { id: "2", v: "added" }]);
  assert.deepEqual(merged, { items: [{ id: "1", v: "old" }, { id: "2", v: "added" }], added: 1, skipped: 1 });
});

test("validateBackup supports legacy backups and validates finance/documents sections", () => {
  const full = {
    app: "WorkPilot",
    version: 1,
    tasks: [],
    dailyTasks: [],
    events: [],
    finance: {
      transactions: [{ id: "tx1", amount: 120.5, category: "Food", date: "2026-12-10" }],
      income: [{ id: "in1", amount: 5000, source: "Salary", date: "2026-12-01" }],
      budgets: [{ id: "b1", month: "2026-12", category: "Total budget", amount: 3000 }],
      savings: [{ id: "s1", title: "Emergency", target: 10000 }],
      savingsContributions: [{ id: "sc1", goalId: "s1", amount: 500, date: "2026-12-05" }],
      recurring: [{ id: "r1", title: "Rent", amount: 1500, dueDate: "2027-01-01" }],
      categories: ["Pets"]
    },
    documents: {
      folders: [{ id: "f1", name: "Projects", category: "WORK", parentId: null }],
      files: [{ id: "d1", name: "spec.pdf", size: 2048, category: "WORK" }],
      settings: { maxUploadBytes: 10 * 1024 * 1024 }
    }
  };
  assert.equal(core.validateBackup(full), null);
  assert.match(core.validateBackup({ ...full, finance: { ...full.finance, transactions: [{ id: "tx1", amount: -10, category: "Food", date: "2026-12-10" }] } }), /finance\.transactions/);
  assert.match(core.validateBackup({ ...full, documents: { ...full.documents, files: [{ id: "d1", name: "a.pdf", size: 10, category: "INVALID" }] } }), /documents\.files/);
});
