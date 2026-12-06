import { test } from "node:test";
import assert from "node:assert/strict";
import { newCaregiverRingDoseIds } from "../src/features/medication/caregiverRingPlan.ts";

const oldDose = "dose_2026-12-05_09:42_medA";
const recentDose = "dose_2026-12-05_21:29_medB";

test("opening the home screen at night rings a previously unconfirmed morning dose", () => {
  const first = newCaregiverRingDoseIds("family-1", [oldDose], new Set());
  assert.deepEqual(first, [oldDose]);
});
test("fifteen overdue medicines start one batched ring, never fifteen independent rounds", () => {
  const doses = Array.from({length: 15}, (_, i) => "dose_2026-12-05_09:42_med" + i);
  const first = newCaregiverRingDoseIds("family-1", [...doses, ...doses], new Set());
  assert.equal(first.length, 15);
  const seen = new Set(first.map(id => "family-1:" + id));
  assert.deepEqual(newCaregiverRingDoseIds("family-1", doses, seen), []);
  assert.deepEqual(newCaregiverRingDoseIds("family-1", [...doses, recentDose], seen), [recentDose]);
});
test("caregiver ring state is scoped to the authenticated family account", () => {
  const seen = new Set(["family-1:" + oldDose]);
  assert.deepEqual(newCaregiverRingDoseIds("family-2", [oldDose], seen), [oldDose]);
  assert.deepEqual(newCaregiverRingDoseIds("", [oldDose], seen), []);
  assert.deepEqual(newCaregiverRingDoseIds("family-1", ["bad-id"], seen), []);
});
