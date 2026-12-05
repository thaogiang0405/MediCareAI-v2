import { test } from "node:test";
import assert from "node:assert/strict";
import {
  doseId, doseTime, repeatedReminderPlan, REMINDER_REPEAT_MS,
  REMINDER_WINDOW_MS, MAX_PENDING_MEDICATION_NOTIFICATIONS,
  TEST_REMINDER_TIMING, PRODUCTION_REMINDER_TIMING, caregiverEscalationPlan,
  caregiverChimeTimes, CAREGIVER_CHIME_INTERVAL_MS, CAREGIVER_CHIME_COUNT,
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

test("accelerated staging sequence schedules only five local reminders ten seconds apart", () => {
  const actual = repeatedReminderPlan([medicine()], new Set(), {}, at - 2_000, 60, TEST_REMINDER_TIMING);
  assert.deepEqual(actual.map(item => item.at - at), [0, 10, 20, 30, 40].map(seconds => seconds * 1000));
  assert.deepEqual(actual.map(item => item.attempt), [0, 1, 2, 3, 4]);
  assert.deepEqual(repeatedReminderPlan([medicine()], new Set(), {}, at + 50_000, 60, TEST_REMINDER_TIMING), []);
});
test("caregiver escalation threshold is exactly fifty seconds after scheduled dose", () => {
  const alerts = caregiverEscalationPlan([medicine()], new Set(), at - 60_000, TEST_REMINDER_TIMING);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].at, at + 50_000);
  assert.equal(alerts[0].dose.id, doseId("medA", date, "08:00"));
});
test("caregiver alert never appears after a confirmed dose or in normal timing", () => {
  const confirmed = new Set([doseId("medA", date, "08:00")]);
  assert.deepEqual(caregiverEscalationPlan([medicine()], confirmed, at + 51_000, TEST_REMINDER_TIMING), []);
  assert.deepEqual(caregiverEscalationPlan([medicine()], new Set(), at + 51_000, PRODUCTION_REMINDER_TIMING), []);
});
test("caregiver alerts for concurrent medicines do not share a dose ID", () => {
  const alerts = caregiverEscalationPlan([medicine("medA"), medicine("medB")], new Set(), at, TEST_REMINDER_TIMING);
  assert.equal(alerts.length, 2);
  assert.equal(new Set(alerts.map(a => a.dose.id)).size, 2);
  assert.ok(alerts.every(a => a.at === at + 50_000));
});
test("near-midnight caregiver alert stays within the same Vietnam day", () => {
  const late = medicine("night", "23:59");
  const items = caregiverEscalationPlan([late], new Set(), doseTime(date,"23:59"), TEST_REMINDER_TIMING);
  assert.equal(items.length, 1);
  assert.equal(items[0].at, doseTime(date,"23:59") + 50_000);
  assert.ok(items[0].at < doseTime("2026-12-07", "00:00"));
});

test("caregiver receives five bounded chimes after the five senior reminders", () => {
  const times = caregiverChimeTimes(at + 50_000);
  assert.deepEqual(times.map(time => time - at), [50, 60, 70, 80, 90].map(v => v * 1000));
  assert.equal(times.length, CAREGIVER_CHIME_COUNT);
  assert.equal(times[1] - times[0], CAREGIVER_CHIME_INTERVAL_MS);
});
test("caregiver follow-up series stops before the local day changes", () => {
  const time = doseTime(date, "23:59") + 50_000;
  assert.deepEqual(caregiverChimeTimes(time), [time]);
});
test("invalid caregiver chime count is rejected without an unbounded loop", () => {
  assert.deepEqual(caregiverChimeTimes(at + 50_000, 1000000), []);
  assert.deepEqual(caregiverChimeTimes(at + 50_000, 0), []);
  assert.deepEqual(caregiverChimeTimes(at + 50_000, 5, 0), []);
});
