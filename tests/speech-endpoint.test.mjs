import test from "node:test";
import assert from "node:assert/strict";
import {
  SPEECH_END_SILENCE_MS,
  createSpeechEndpointDetector,
  shouldFinalizeSpeechTurn,
} from "../src/features/ai/speechEndpoint.ts";

function calibrateQuietRoom(detector, level = -32) {
  for (let i = 0; i < 4; i += 1) detector.push(level);
}

test("does not finalize a turn before speech has been detected", () => {
  assert.equal(shouldFinalizeSpeechTurn(false, SPEECH_END_SILENCE_MS + 500), false);
});

test("keeps listening during pauses shorter than the endpoint threshold", () => {
  for (const silenceMs of [0, 250, 500, 750, 999]) {
    assert.equal(shouldFinalizeSpeechTurn(true, silenceMs), false);
  }
});

test("finalizes after 1 second of silence following speech", () => {
  assert.equal(SPEECH_END_SILENCE_MS, 1000);
  assert.equal(shouldFinalizeSpeechTurn(true, 1000), true);
});

test("does not mistake the measured quiet-room noise for speech", () => {
  const detector = createSpeechEndpointDetector();
  calibrateQuietRoom(detector, -32);
  for (const level of [-31, -30, -28.7, -27.8, -28.7, -31, -29.2, -33]) {
    const state = detector.push(level);
    assert.equal(state.speechDetected, false);
    assert.equal(state.shouldFinalize, false);
  }
});

test("detects clear speech after two sustained samples above the adaptive threshold", () => {
  const detector = createSpeechEndpointDetector();
  calibrateQuietRoom(detector, -32);
  assert.equal(detector.push(-14).speechDetected, false);
  const state = detector.push(-14);
  assert.equal(state.speechStarted, true);
  assert.equal(state.speechDetected, true);
  assert.equal(state.silenceDurationMs, 0);
});

test("detects a quieter voice that is still clearly above the calibrated room noise", () => {
  const detector = createSpeechEndpointDetector();
  calibrateQuietRoom(detector, -32);
  detector.push(-27);
  const state = detector.push(-27);
  assert.equal(state.speechStarted, true);
  assert.equal(state.speechDetected, true);
});

test("finalizes after one second of room noise following speech", () => {
  const detector = createSpeechEndpointDetector();
  calibrateQuietRoom(detector, -32);
  detector.push(-14);
  detector.push(-14);

  for (let i = 0; i < 3; i += 1) {
    const state = detector.push(-30);
    assert.equal(state.shouldFinalize, false);
  }
  const finalState = detector.push(-30);
  assert.equal(finalState.silenceDurationMs, 1000);
  assert.equal(finalState.shouldFinalize, true);
});

test("a short pause does not end the turn when speech resumes", () => {
  const detector = createSpeechEndpointDetector();
  calibrateQuietRoom(detector, -32);
  detector.push(-14);
  detector.push(-14);

  detector.push(-30);
  detector.push(-30);
  detector.push(-30);
  assert.equal(detector.push(-14).shouldFinalize, false);
  assert.equal(detector.push(-14).silenceDurationMs, 0);
  for (let i = 0; i < 3; i += 1) {
    assert.equal(detector.push(-30).shouldFinalize, false);
  }
  assert.equal(detector.push(-30).shouldFinalize, true);
});

test("barge-in can mark the endpoint as already speaking", () => {
  const detector = createSpeechEndpointDetector();
  detector.markSpeechDetected();
  assert.equal(detector.push(-32).speechDetected, true);
  assert.equal(detector.push(-32).silenceDurationMs, 500);
});

test("reset starts a fresh calibration and ignores invalid metering values", () => {
  const detector = createSpeechEndpointDetector();
  assert.equal(detector.push(undefined).speechDetected, false);
  assert.equal(detector.push(Number.NaN).speechDetected, false);
  assert.equal(detector.push(Number.POSITIVE_INFINITY).speechDetected, false);
  detector.markSpeechDetected();
  detector.reset();
  assert.equal(detector.push(-30).speechDetected, false);
});
