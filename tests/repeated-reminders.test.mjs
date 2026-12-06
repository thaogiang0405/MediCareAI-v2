import { test } from "node:test";
import assert from "node:assert/strict";
import {
  doseId, doseTime, repeatedReminderPlan, REMINDER_REPEAT_MS,
  REMINDER_WINDOW_MS, MAX_PENDING_MEDICATION_NOTIFICATIONS,
  PRODUCTION_REMINDER_TIMING, DEMO_REMINDER_TIMING, caregiverEscalationPlan, caregiverNotificationTimes,
} from "../src/features/medication/schedule.ts";

const date = "2026-12-06";
const at = doseTime(date, "08:00");
const medicine = (id = "medA", time = "08:00") => ({
  id, ownerUid: "senior-1", name: "Thuốc thử " + id, strengthText: "", dosage: "1",
  dosageUnit: "viên", directionsText: "", startDate: date, endDate: date,
  frequency: 1, intakeTimes: [time], status: "active",
});
const plan = (medications, now = at - 60_000, confirmed = new Set(), snoozed = {}, limit) =>
  repeatedReminderPlan(medications, confirmed, snoozed, now, limit);

test("20 independent events every three minutes, never at minute 60", () => {
  const items = plan([medicine()]);
  assert.equal(items.length, 20);
  assert.equal(items[0].at, at);
  assert.equal(items[1].at - items[0].at, REMINDER_REPEAT_MS);
  assert.equal(items.at(-1).at, at + 57 * 60_000);
  assert.equal(items[0].dose.id, doseId("medA", date, "08:00"));
  assert.ok(items.every(event => event.at < at + REMINDER_WINDOW_MS));
});
test("already delivered reminders are not recreated when app resumes", () => {
  const items = plan([medicine()], at + 4 * 60_000);
  assert.equal(items[0].at, at + 6 * 60_000);
  assert.equal(items.length, 18);
});
test("confirmed canonical dose never receives a reminder", () => {
  assert.deepEqual(plan([medicine()], at - 60_000, new Set([doseId("medA", date, "08:00")])), []);
});
test("after sixty minutes no additional reminders are scheduled", () => {
  assert.deepEqual(plan([medicine()], at + REMINDER_WINDOW_MS), []);
  assert.deepEqual(plan([medicine()], at + REMINDER_WINDOW_MS + 10_000), []);
});
test("snooze restarts cadence exactly ten minutes after user action, not from original slot", () => {
  const id = doseId("medA", date, "08:00");
  const actionAt = at + 4 * 60_000;
  const until = actionAt + 10 * 60_000;
  const items = plan([medicine()], actionAt, new Set(), { [id]: until });
  assert.equal(items[0].at, until);
  assert.equal(items[1].at, until + REMINDER_REPEAT_MS);
  assert.ok(items.every(event => event.at < at + REMINDER_WINDOW_MS));
  // The snooze remains anchored at 08:14 even if the app reopens after 08:15.
  const resumed = plan([medicine()], at + 15 * 60_000, new Set(), { [id]: until });
  assert.equal(resumed[0].at, at + 17 * 60_000);
});
test("snooze never extends an expired original reminder window", () => {
  const id = doseId("medA", date, "08:00");
  assert.deepEqual(plan([medicine()], at + 55 * 60_000, new Set(), { [id]: at + 65 * 60_000 }), []);
});
test("multiple medications at the same time have separate canonical IDs", () => {
  const items = plan([medicine("medA"), medicine("medB")]);
  assert.equal(items.length, 40);
  assert.equal(new Set(items.map(item => item.dose.id)).size, 2);
  assert.equal(items.filter(item => item.at === at).length, 2);
  assert.equal(items.filter(item => item.dose.id === doseId("medA", date, "08:00")).length, 20);
});
test("bounded plan prioritizes one next event per dose, then repeats", () => {
  const items = plan([medicine("medA"), medicine("medB")], at - 60_000, new Set(), {}, 3);
  assert.equal(items.length, 3);
  assert.equal(items.filter(event => event.at === at).length, 2);
  assert.equal(items[2].at, at + REMINDER_REPEAT_MS);
});
test("different times and end dates never coalesce or repeat past expiry", () => {
  const items = plan([medicine("medA"), medicine("medB", "08:06")]);
  assert.equal(items.length, 40);
  assert.equal(items.filter(item => item.dose.id === doseId("medB", date, "08:06")).length, 20);
  assert.equal(items.at(-1).at, doseTime(date, "08:06") + 57 * 60_000);
});
test("default plan remains safely below the iOS pending request cap", () => {
  const items = plan(Array.from({length: 10}, (_, i) => medicine("med" + i)));
  assert.equal(items.length, MAX_PENDING_MEDICATION_NOTIFICATIONS);
  assert.ok(items.every(item => item.at < item.dose.at + REMINDER_WINDOW_MS));
});
test("invalid cap returns no events instead of silently creating extras", () => {
  assert.deepEqual(plan([medicine()], at - 60_000, new Set(), {}, 0), []);
  assert.deepEqual(plan([medicine()], at - 60_000, new Set(), {}, -1), []);
});

test("near-midnight dose stops at the same-day confirmation boundary", () => {
  const late = medicine("medLate", "23:50");
  const start = doseTime(date, "23:50");
  const items = plan([late], start - 60_000);
  assert.deepEqual(items.map(event => event.at), [0, 3, 6, 9].map(minutes => start + minutes * 60_000));
  assert.ok(items.every(event => event.at < doseTime("2026-12-07", "00:00")));
});

test("default timing always uses three-minute reminders for up to sixty minutes", () => {
  assert.deepEqual(PRODUCTION_REMINDER_TIMING, {
    intervalMs: REMINDER_REPEAT_MS,
    attempts: 20,
    escalationDelayMs: REMINDER_WINDOW_MS,
  });
  const actual = plan([medicine()], at - 2_000);
  assert.deepEqual(actual.map(item => item.at - at),
    Array.from({length: 20}, (_, i) => i * 3 * 60_000));
});
test("one caregiver escalation is due exactly sixty minutes after a scheduled dose", () => {
  const alerts = caregiverEscalationPlan([medicine()], new Set(), at - 60_000);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].at, at + REMINDER_WINDOW_MS);
  assert.equal(alerts[0].dose.id, doseId("medA", date, "08:00"));
});
test("caregiver escalation never mislabels a confirmed or not-yet-overdue dose", () => {
  const confirmed = new Set([doseId("medA", date, "08:00")]);
  assert.deepEqual(caregiverEscalationPlan([medicine()], confirmed, at + REMINDER_WINDOW_MS), []);
  const scheduled = caregiverEscalationPlan([medicine()], new Set(), at);
  assert.equal(scheduled[0].at > at, true);
});
test("concurrent medicines produce distinct caregiver escalation identities", () => {
  const alerts = caregiverEscalationPlan([medicine("medA"), medicine("medB")], new Set(), at);
  assert.equal(alerts.length, 2);
  assert.equal(new Set(alerts.map(a => a.dose.id)).size, 2);
  assert.ok(alerts.every(a => a.at === at + REMINDER_WINDOW_MS));
});
test("late-night dose does not schedule an out-of-day caregiver notification", () => {
  const late = medicine("night", "23:59");
  const items = caregiverEscalationPlan([late], new Set(), doseTime(date,"23:59"));
  assert.deepEqual(items, []);
});
test("demo has five scheduled senior reminders exactly five seconds apart", () => {
  assert.deepEqual(DEMO_REMINDER_TIMING,
    { intervalMs: 5_000, attempts: 5, escalationDelayMs: 25_000 });
  const items = repeatedReminderPlan([medicine()], new Set(), {}, at - 2_000, 60, DEMO_REMINDER_TIMING);
  assert.deepEqual(items.map(item => item.at - at), [0, 5, 10, 15, 20].map(n => n * 1000));
  assert.deepEqual(items.map(item => item.attempt), [0, 1, 2, 3, 4]);
  assert.deepEqual(repeatedReminderPlan([medicine()], new Set(), {}, at + 25_000, 60, DEMO_REMINDER_TIMING), []);
});
test("caregiver escalation begins at T+25 seconds and skips confirmed doses", () => {
  const items = caregiverEscalationPlan([medicine()], new Set(), at - 1_000, DEMO_REMINDER_TIMING);
  assert.deepEqual(items.map(item => item.at), [at + 25_000]);
  const confirmed = new Set([doseId("medA", date, "08:00")]);
  assert.deepEqual(caregiverEscalationPlan([medicine()], confirmed, at + 25_000, DEMO_REMINDER_TIMING), []);
});
test("demo caregiver has five chimes in 5-second intervals, normal has only one", () => {
  assert.deepEqual(caregiverNotificationTimes(at + 25_000, true),
    [25, 30, 35, 40, 45].map(n => at + n * 1000));
  assert.deepEqual(caregiverNotificationTimes(at + REMINDER_WINDOW_MS, false), [at + REMINDER_WINDOW_MS]);
  assert.deepEqual(caregiverNotificationTimes(Number.NaN, true), []);
});
test("user-facing screens and notification copy contain no visible demo notices", async () => {
  const fs = await import("node:fs");
  for (const path of [
    "src/features/medication/ScheduleHomeCard.tsx",
    "src/features/medication/notificationCopy.ts",
    "src/features/medication/ReminderProvider.tsx",
    "src/features/medication/CaregiverAlertProvider.tsx",
    "src/app/home/family.tsx",
    "src/app/medication-schedule.tsx",
  ]) {
    const source = fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");
    assert.doesNotMatch(source, /thông báo thử nghiệm|Thử chuông 5 giây|CHẾ ĐỘ KIỂM THỬ|TEST: 10 giây\/lần/i);
  }
});
