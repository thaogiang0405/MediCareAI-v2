import { buildDoses, shiftDate, vietnamDate, type Dose, type ScheduleMedication } from "./schedule.ts";

export const MAX_PENDING_ALARMKIT = 32;
export type MedicationSystemAlarm = { dose: Dose; at: number };

/** One OS-managed full alarm per unconfirmed scheduled dose, not 20
 * simultaneous AlarmKit alerts. No confirmation is inferred from Stop.
 * Bound queue size; refresh on foreground and authoritative Firestore updates.
 */
export function alarmKitPlan(
  medications: readonly ScheduleMedication[],
  confirmedIds: ReadonlySet<string>,
  now = Date.now(),
  cap = MAX_PENDING_ALARMKIT,
): MedicationSystemAlarm[] {
  if (!Number.isFinite(now) || !Number.isInteger(cap) || cap <= 0) return [];
  const today = vietnamDate(now);
  return Array.from({ length: 7 }, (_, day) =>
    buildDoses(medications, shiftDate(today, day))).flat()
    .filter(dose => !confirmedIds.has(dose.id) && dose.at > now + 2000)
    .sort((a,b) => a.at - b.at || a.id.localeCompare(b.id))
    .slice(0, Math.min(MAX_PENDING_ALARMKIT, cap))
    .map(dose => ({dose, at: dose.at}));
}

/** Turn a stable 256-bit digest into a 128-bit UUID. Same caregiver-independent
 * dose ID and senior UID always produce the same native alarm identifier.
 */
export function alarmUuidFromSha256Hex(hex: string): string {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("invalid-alarm-hash");
  const raw = hex.toLowerCase();
  return [raw.slice(0,8),raw.slice(8,12),"5"+raw.slice(13,16),
    "8"+raw.slice(17,20),raw.slice(20,32)].join("-");
}
