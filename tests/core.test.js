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
