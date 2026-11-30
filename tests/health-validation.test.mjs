import test from "node:test";
import assert from "node:assert/strict";
import {
  formatHealthDateInput,
  formatHealthTimeInput,
  parseHealthMeasurementDateTime,
  parseHealthNumber,
  validateHealthRecordDraft,
} from "../src/features/health/validation.ts";

const now = new Date(2026, 10, 30, 12, 0, 0);
const validDraft = overrides => ({
  type: "bloodPressure",
  value: 120,
  secondaryValue: 80,
  measuredAt: new Date(2026, 10, 30, 11, 0, 0),
  note: "",
  ...overrides,
});

test("health number parser accepts decimal comma and dot", () => {
  assert.equal(parseHealthNumber("5,6"), 5.6);
  assert.equal(parseHealthNumber("5.6"), 5.6);
  assert.equal(parseHealthNumber("72"), 72);
});

test("health number parser rejects empty, negative, exponent and malformed input", () => {
  for (const value of ["", " ", "-5", "1e3", "1,2,3", "abc", "Infinity"]) {
    assert.equal(parseHealthNumber(value), null);
  }
});

test("measurement date/time parser validates calendar and clock values", () => {
  assert.ok(parseHealthMeasurementDateTime("30/11/2026", "08:30") instanceof Date);
  assert.equal(parseHealthMeasurementDateTime("31/02/2026", "08:30"), null);
  assert.equal(parseHealthMeasurementDateTime("30/11/2026", "24:00"), null);
  assert.equal(parseHealthMeasurementDateTime("", "08:30"), null);
});

test("date/time formatting uses Vietnamese local date and 24-hour time", () => {
  const date = new Date(2026, 10, 30, 8, 5);
  assert.equal(formatHealthDateInput(date), "30/11/2026");
  assert.equal(formatHealthTimeInput(date), "08:05");
});

test("valid blood pressure and heart rate records pass input validation", () => {
  assert.equal(validateHealthRecordDraft(validDraft(), now), null);
  assert.equal(validateHealthRecordDraft(validDraft({
    type: "heartRate", value: 72, secondaryValue: null,
  }), now), null);
});

test("blood pressure rejects reversed or out-of-range values", () => {
  assert.notEqual(validateHealthRecordDraft(validDraft({ value: 70, secondaryValue: 80 }), now), null);
  assert.notEqual(validateHealthRecordDraft(validDraft({ value: 400 }), now), null);
});

test("other metrics enforce their input units' broad technical bounds", () => {
  assert.equal(validateHealthRecordDraft(validDraft({
    type: "bloodGlucose", value: 5.6, secondaryValue: null,
  }), now), null);
  assert.equal(validateHealthRecordDraft(validDraft({
    type: "weight", value: 62.5, secondaryValue: null,
  }), now), null);
  assert.equal(validateHealthRecordDraft(validDraft({
    type: "temperature", value: 36.5, secondaryValue: null,
  }), now), null);
  assert.equal(validateHealthRecordDraft(validDraft({
    type: "oxygenSaturation", value: 98, secondaryValue: null,
  }), now), null);
  assert.notEqual(validateHealthRecordDraft(validDraft({
    type: "oxygenSaturation", value: 101, secondaryValue: null,
  }), now), null);
});

test("empty note is allowed; long note and future measurement are rejected", () => {
  assert.equal(validateHealthRecordDraft(validDraft(), now), null);
  assert.notEqual(validateHealthRecordDraft(validDraft({ note: "x".repeat(501) }), now), null);
  assert.notEqual(validateHealthRecordDraft(validDraft({
    measuredAt: new Date(now.getTime() + 120_000),
  }), now), null);
});


test("health validation rejects inherited object property names as metric types", () => {
  assert.notEqual(validateHealthRecordDraft(validDraft({ type: "toString" }), now), null);
  assert.notEqual(validateHealthRecordDraft(validDraft({ type: "constructor" }), now), null);
});
