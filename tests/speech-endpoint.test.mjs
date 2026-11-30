import test from "node:test";
import assert from "node:assert/strict";
import {
  SPEECH_END_SILENCE_MS,
  shouldFinalizeSpeechTurn,
} from "../src/features/ai/speechEndpoint.ts";

test("does not finalize a turn before speech has been detected", () => {
  assert.equal(shouldFinalizeSpeechTurn(false, SPEECH_END_SILENCE_MS + 500), false);
});

test("keeps listening during pauses shorter than the endpoint threshold", () => {
  for (const silenceMs of [0, 250, 500, 750, 1000]) {
    assert.equal(shouldFinalizeSpeechTurn(true, silenceMs), false);
  }
});

test("finalizes after 1.25 seconds of silence following speech", () => {
  assert.equal(SPEECH_END_SILENCE_MS, 1250);
  assert.equal(shouldFinalizeSpeechTurn(true, 1250), true);
});

test("does not finalize for invalid silence durations", () => {
  assert.equal(shouldFinalizeSpeechTurn(true, Number.NaN), false);
  assert.equal(shouldFinalizeSpeechTurn(true, Number.POSITIVE_INFINITY), false);
});
