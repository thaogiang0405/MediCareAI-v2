export const SPEECH_END_SILENCE_MS = 1250;

export function shouldFinalizeSpeechTurn(
  speechDetected: boolean,
  silenceDurationMs: number
): boolean {
  return speechDetected
    && Number.isFinite(silenceDurationMs)
    && silenceDurationMs >= SPEECH_END_SILENCE_MS;
}
