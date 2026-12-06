/**
 * A local foreground alarm is a *fresh observation* of an overdue dose,
 * not a countdown from the original medication time. The home screen uses
 * this after receiving server-authoritative intake/schedule snapshots.
 *
 * The returned IDs are deduplicated. The caller marks them heard before
 * playback to prevent one ringtone per medicine in a multi-dose batch.
 */
export function newCaregiverRingDoseIds(
  caregiverUid: string,
  audibleDoseIds: readonly string[],
  heardInSession: ReadonlySet<string>,
): string[] {
  if (!caregiverUid) return [];
  return [...new Set(audibleDoseIds)]
    .filter(id => id.startsWith("dose_") && !heardInSession.has(caregiverUid + ":" + id));
}
