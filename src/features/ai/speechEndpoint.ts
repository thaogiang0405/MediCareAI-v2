export const SPEECH_END_SILENCE_MS = 1000;
export const SPEECH_SAMPLE_INTERVAL_MS = 250;
export const SPEECH_NOISE_CALIBRATION_MS = 1000;
export const SPEECH_NOISE_FLOOR_INITIAL_DB = -36;
export const SPEECH_START_MIN_DB = -28;
export const SPEECH_END_MIN_DB = -30;
export const SPEECH_START_MARGIN_DB = 5.5;
export const SPEECH_END_MARGIN_DB = 5;
export const SPEECH_NOISE_CALIBRATION_MAX_DB = -18;

export type SpeechEndpointState = {
  speechDetected: boolean;
  speechStarted: boolean;
  shouldFinalize: boolean;
  silenceDurationMs: number;
  noiseFloorDb: number;
  startThresholdDb: number;
  endThresholdDb: number;
};

export function shouldFinalizeSpeechTurn(
  speechDetected: boolean,
  silenceDurationMs: number
): boolean {
  return speechDetected
    && Number.isFinite(silenceDurationMs)
    && silenceDurationMs >= SPEECH_END_SILENCE_MS;
}

export function createSpeechEndpointDetector() {
  let elapsedMs = 0;
  let noiseFloorDb = SPEECH_NOISE_FLOOR_INITIAL_DB;
  let speechDetected = false;
  let speechCandidateSamples = 0;
  let silenceDurationMs = 0;

  const snapshot = (speechStarted = false): SpeechEndpointState => ({
    speechDetected,
    speechStarted,
    shouldFinalize: shouldFinalizeSpeechTurn(speechDetected, silenceDurationMs),
    silenceDurationMs,
    noiseFloorDb,
    startThresholdDb: Math.max(SPEECH_START_MIN_DB, noiseFloorDb + SPEECH_START_MARGIN_DB),
    endThresholdDb: Math.max(SPEECH_END_MIN_DB, noiseFloorDb + SPEECH_END_MARGIN_DB),
  });

  return {
    push(meteringDb: number | undefined): SpeechEndpointState {
      elapsedMs += SPEECH_SAMPLE_INTERVAL_MS;
      if (typeof meteringDb !== "number" || !Number.isFinite(meteringDb)) {
        return snapshot();
      }

      if (!speechDetected) {
        if (elapsedMs <= SPEECH_NOISE_CALIBRATION_MS) {
          // Learn the room noise first. Loud samples are deliberately excluded so
          // speech that starts immediately cannot raise the estimated noise floor.
          if (meteringDb < SPEECH_NOISE_CALIBRATION_MAX_DB) {
            noiseFloorDb += (meteringDb - noiseFloorDb) * 0.35;
          }
          return snapshot();
        }

        const startThresholdDb = Math.max(
          SPEECH_START_MIN_DB,
          noiseFloorDb + SPEECH_START_MARGIN_DB
        );
        if (meteringDb >= startThresholdDb) {
          speechCandidateSamples += 1;
          if (speechCandidateSamples >= 2) {
            speechDetected = true;
            speechCandidateSamples = 0;
            silenceDurationMs = 0;
            return snapshot(true);
          }
        } else {
          speechCandidateSamples = 0;
          // Track only a quieter room floor; never chase a rising voice/noise level.
          if (meteringDb < noiseFloorDb) {
            noiseFloorDb += (meteringDb - noiseFloorDb) * 0.05;
          }
        }
        return snapshot();
      }

      const endThresholdDb = Math.max(
        SPEECH_END_MIN_DB,
        noiseFloorDb + SPEECH_END_MARGIN_DB
      );
      if (meteringDb < endThresholdDb) {
        silenceDurationMs += SPEECH_SAMPLE_INTERVAL_MS;
      } else {
        silenceDurationMs = 0;
      }
      return snapshot();
    },

    markSpeechDetected(): void {
      elapsedMs = Math.max(elapsedMs, SPEECH_NOISE_CALIBRATION_MS);
      speechDetected = true;
      speechCandidateSamples = 0;
      silenceDurationMs = 0;
    },

    reset(): void {
      elapsedMs = 0;
      noiseFloorDb = SPEECH_NOISE_FLOOR_INITIAL_DB;
      speechDetected = false;
      speechCandidateSamples = 0;
      silenceDurationMs = 0;
    },
  };
}
