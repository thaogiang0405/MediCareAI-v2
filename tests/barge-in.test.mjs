import test from "node:test";
import assert from "node:assert/strict";
import {
  BARGE_IN_THRESHOLD_DB,
  createBargeInDetector,
  getBargeInStartMs,
} from "../src/features/ai/bargeIn.ts";

test("barge-in requires consecutive loud microphone samples", () => {
  const detector = createBargeInDetector();
  assert.equal(detector.push(BARGE_IN_THRESHOLD_DB + 1), false);
  assert.equal(detector.push(BARGE_IN_THRESHOLD_DB + 2), false);
  assert.equal(detector.push(BARGE_IN_THRESHOLD_DB + 3), true);
});

test("quiet samples reset a possible false trigger", () => {
  const detector = createBargeInDetector();
  assert.equal(detector.push(-30), false);
  assert.equal(detector.push(-45), false);
  assert.equal(detector.push(-30), false);
  assert.equal(detector.push(-30), false);
  assert.equal(detector.push(-30), true);
});

test("missing and non-finite metering values are ignored safely", () => {
  const detector = createBargeInDetector();
  assert.equal(detector.push(undefined), false);
  assert.equal(detector.push(Number.NaN), false);
  assert.equal(detector.push(Number.POSITIVE_INFINITY), false);
  assert.equal(detector.push(-30), false);
  detector.reset();
  assert.equal(detector.push(-30), false);
});

test("trim start keeps a short look-back to preserve the first syllable", () => {
  assert.equal(getBargeInStartMs(2400), 1950);
  assert.equal(getBargeInStartMs(200), 0);
  assert.equal(getBargeInStartMs(Number.NaN), 0);
});
