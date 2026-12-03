import test from "node:test";
import assert from "node:assert/strict";
import {
  BARGE_IN_THRESHOLD_DB,
  createBargeInDetector,
  getBargeInStartMs,
} from "../src/features/ai/bargeIn.ts";

test("barge-in requires sustained clear speech-level audio", () => {
  const detector = createBargeInDetector();
  for (let i = 0; i < 5; i += 1) {
    assert.equal(detector.push(BARGE_IN_THRESHOLD_DB + 1), false);
  }
  assert.equal(detector.push(BARGE_IN_THRESHOLD_DB + 1), true);
});

test("brief bumps and quiet room noise do not trigger barge-in", () => {
  const detector = createBargeInDetector();
  assert.equal(detector.push(-20), false);
  assert.equal(detector.push(-42), false);
  assert.equal(detector.push(-31), false);
  assert.equal(detector.push(-29), false);
  assert.equal(detector.push(-30), false);
  assert.equal(detector.push(-29), false);
  assert.equal(detector.push(-27), false);
  assert.equal(detector.push(-27), false);
  assert.equal(detector.push(-27), false);
  assert.equal(detector.push(-27), false);
  assert.equal(detector.push(-27), false);
  assert.equal(detector.push(-27), true);
});

test("quiet samples reset a possible false trigger", () => {
  const detector = createBargeInDetector();
  assert.equal(detector.push(-27), false);
  assert.equal(detector.push(-27), false);
  assert.equal(detector.push(-45), false);
  for (let i = 0; i < 5; i += 1) {
    assert.equal(detector.push(-27), false);
  }
  assert.equal(detector.push(-27), true);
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

test("trim start keeps enough look-back for conservative speech detection", () => {
  assert.equal(getBargeInStartMs(2400), 900);
  assert.equal(getBargeInStartMs(1000), 0);
  assert.equal(getBargeInStartMs(Number.NaN), 0);
});
