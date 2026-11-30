export const BARGE_IN_THRESHOLD_DB = -28;
export const BARGE_IN_REQUIRED_SAMPLES = 6;
export const BARGE_IN_LOOKBACK_MS = 1500;

export type BargeInDetector = {
  push(meteringDb: number | undefined): boolean;
  reset(): void;
};

export function createBargeInDetector(
  thresholdDb = BARGE_IN_THRESHOLD_DB,
  requiredSamples = BARGE_IN_REQUIRED_SAMPLES
): BargeInDetector {
  let consecutiveSamples = 0;

  return {
    push(meteringDb) {
      if (typeof meteringDb !== "number" || !Number.isFinite(meteringDb) || meteringDb <= thresholdDb) {
        consecutiveSamples = 0;
        return false;
      }

      consecutiveSamples += 1;
      if (consecutiveSamples < requiredSamples) return false;

      consecutiveSamples = 0;
      return true;
    },
    reset() {
      consecutiveSamples = 0;
    },
  };
}

export function getBargeInStartMs(elapsedMs: number, lookbackMs = BARGE_IN_LOOKBACK_MS): number {
  if (!Number.isFinite(elapsedMs) || !Number.isFinite(lookbackMs)) return 0;
  return Math.max(0, Math.floor(elapsedMs - Math.max(0, lookbackMs)));
}
