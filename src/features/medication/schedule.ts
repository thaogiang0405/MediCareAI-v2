// All persisted schedule dates follow the existing profile timezone, Vietnam (UTC+7).
export const VIETNAM_OFFSET = 7 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export type ScheduleMedication = {
  id: string;
  ownerUid: string;
  name: string;
  strengthText: string;
  dosage: string;
  dosageUnit: string;
  directionsText: string;
  startDate: string;
  endDate: string;
  frequency: number;
  intakeTimes: string[];
  status: "active";
};

export type Dose = {
  id: string;
  medication: ScheduleMedication;
  date: string;
  time: string;
  at: number;
};

export function vietnamDate(now = Date.now()): string {
  return new Date(now + VIETNAM_OFFSET).toISOString().slice(0, 10);
}
export function validDate(date: string): boolean {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(date)) return false;
  const value = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === date;
}
export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(date + "T00:00:00Z") + days * DAY_MS).toISOString().slice(0, 10);
}
export function doseTime(date: string, time: string): number {
  return Date.parse(date + "T" + time + ":00+07:00");
}
export function validTime(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}
export function doseId(medicationId: string, date: string, time: string): string {
  return "dose_" + date + "_" + time + "_" + medicationId;
}

export function isScheduleMedication(value: unknown): value is ScheduleMedication {
  if (!value || typeof value !== "object") return false;
  const m = value as Partial<ScheduleMedication>;
  return typeof m.id === "string" && !!m.id
    && typeof m.ownerUid === "string" && !!m.ownerUid
    && m.status === "active"
    && typeof m.name === "string" && !!m.name.trim()
    && typeof m.strengthText === "string"
    && typeof m.dosage === "string" && !!m.dosage.trim()
    && typeof m.dosageUnit === "string" && !!m.dosageUnit.trim()
    && typeof m.directionsText === "string"
    && typeof m.startDate === "string" && (!m.startDate || validDate(m.startDate))
    && typeof m.endDate === "string" && (!m.endDate || validDate(m.endDate))
    && (!m.startDate || !m.endDate || m.endDate >= m.startDate)
    && typeof m.frequency === "number" && Number.isInteger(m.frequency)
    && m.frequency >= 1 && m.frequency <= 6
    && Array.isArray(m.intakeTimes) && m.intakeTimes.length === m.frequency
    && m.intakeTimes.every(time => typeof time === "string" && validTime(time))
    && new Set(m.intakeTimes).size === m.intakeTimes.length;
}

export function buildDoses(medications: readonly ScheduleMedication[], date: string): Dose[] {
  if (!validDate(date)) return [];
  return medications.filter(m => isScheduleMedication(m)
    && (!m.startDate || date >= m.startDate) && (!m.endDate || date <= m.endDate))
    .flatMap(medication => medication.intakeTimes.map(time => ({
      id: doseId(medication.id, date, time), medication, date, time, at: doseTime(date, time),
    }))).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
export function doseStatus(dose: Dose, confirmed: boolean, now = Date.now()): string {
  if (confirmed) return "Đã uống";
  const reminderWindow = 60 * 60 * 1000;
  if (now < dose.at - reminderWindow) return "Chưa đến giờ";
  if (now < dose.at) return "Sắp đến giờ";
  if (now < dose.at + reminderWindow) return "Đến giờ uống";
  return "Quá giờ — chưa xác nhận";
}

// One private notification per time slot, bounded to avoid iOS pending-notification limits.
export function reminderPlan(medications: readonly ScheduleMedication[], confirmedIds: ReadonlySet<string>, now = Date.now()) {
  const today = vietnamDate(now);
  const slots = new Map<number, { at: number; date: string; time: string }>();
  for (let day = 0; day < 7; day++) {
    for (const dose of buildDoses(medications, shiftDate(today, day))) {
      if (dose.at > now + 1000 && !confirmedIds.has(dose.id)) {
        slots.set(dose.at, { at: dose.at, date: dose.date, time: dose.time });
      }
    }
  }
  return [...slots.values()].sort((a, b) => a.at - b.at).slice(0, 48);
}

export function spokenSchedule(date: string, doses: readonly Dose[], confirmed: ReadonlySet<string>) {
  const day = new Date(doseTime(date, "12:00")).toLocaleDateString("vi-VN", {timeZone:"Asia/Ho_Chi_Minh"});
  const parts = doses.map(dose => {
    const m = dose.medication;
    const [hour, minute] = dose.time.split(":").map(Number);
    return "Lúc " + hour + " giờ " + (minute ? minute + " phút, " : ", ")
      + [m.name, m.strengthText, m.dosage + " " + m.dosageUnit, m.directionsText,
        confirmed.has(dose.id) ? "đã được xác nhận" : "chưa được xác nhận"].filter(Boolean).join(", ") + ".";
  });
  return ["Ngày " + day + ". Có " + doses.length + " liều thuốc trong lịch. "
    + (doses.length - doses.filter(d => confirmed.has(d.id)).length) + " liều chưa xác nhận.", ...parts].join(" ");
}


// Notification delivery is owned by the OS; this pure planner only calculates future
// requests. Each occurrence uses the existing immutable scheduled-dose identity.
export const REMINDER_REPEAT_MS = 3 * 60 * 1000;
export const REMINDER_WINDOW_MS = 60 * 60 * 1000;
export const MAX_PENDING_MEDICATION_NOTIFICATIONS = 60; // below iOS 64-request limit

// Explicit opt-in for test builds only. Never silently accelerate a normal
// medication schedule. Expo inlines these static EXPO_PUBLIC_* references.
export const REMINDER_TEST_MODE =
  process.env.EXPO_PUBLIC_MEDICATION_REMINDER_TEST_MODE === "true"
  && (process.env.EXPO_PUBLIC_FIREBASE_MODE === "staging"
    || process.env.EXPO_PUBLIC_FIREBASE_MODE === "emulator");
export type ReminderTiming = {
  intervalMs: number;
  attempts: number;
  escalationDelayMs: number | null;
};
export const PRODUCTION_REMINDER_TIMING: ReminderTiming = {
  intervalMs: REMINDER_REPEAT_MS, attempts: 20, escalationDelayMs: null,
};
export const TEST_REMINDER_TIMING: ReminderTiming = {
  intervalMs: 10_000, attempts: 5, escalationDelayMs: 50_000,
};
export function reminderTiming(testMode = REMINDER_TEST_MODE): ReminderTiming {
  return testMode ? TEST_REMINDER_TIMING : PRODUCTION_REMINDER_TIMING;
}
export type ReminderEvent = { dose: Dose; at: number; attempt: number };
export type CaregiverEscalation = { dose: Dose; at: number };

// Prioritize one upcoming notification per dose before allocating extra reminders.
// This provides bounded, independent reminders without exhausting the iOS queue.
export function repeatedReminderPlan(
  medications: readonly ScheduleMedication[],
  confirmedIds: ReadonlySet<string>,
  snoozedUntil: Readonly<Record<string, number>> = {},
  now = Date.now(),
  limit = MAX_PENDING_MEDICATION_NOTIFICATIONS,
  timing: ReminderTiming = reminderTiming(),
): ReminderEvent[] {
  if (!Number.isFinite(now) || !Number.isInteger(limit) || limit <= 0) return [];
  const today = vietnamDate(now);
  const doses = Array.from({ length: 7 }, (_, day) =>
    buildDoses(medications, shiftDate(today, day)),
  ).flat()
    .filter(d => !confirmedIds.has(d.id) && d.at + REMINDER_WINDOW_MS > now)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
    .slice(0, Math.min(48, limit));
  const first: ReminderEvent[] = [];
  const remaining: ReminderEvent[] = [];
  for (const dose of doses) {
    // Canonical confirmations are restricted to the scheduled Vietnamese day
    // by the current immutable Firestore Rules. Never create unactionable
    // reminders after the day's midnight boundary.
    const end = Math.min(dose.at + REMINDER_WINDOW_MS, doseTime(shiftDate(dose.date, 1), "00:00"));
    const snooze = snoozedUntil[dose.id];
    // A snooze restarts the 3-minute cadence at the chosen resume time,
    // but it never extends the original 60-minute deadline.
    const start = Number.isFinite(snooze) && snooze > dose.at
      ? Math.max(dose.at, snooze)
      : dose.at;
    let added = false;
    for (let attempt = 0; attempt < timing.attempts && start + attempt * timing.intervalMs < end; attempt++) {
      const at = start + attempt * timing.intervalMs;
      if (at <= now + 1000) continue;
      const event = { dose, at, attempt };
      (added ? remaining : first).push(event);
      added = true;
    }
  }
  first.sort((a, b) => a.at - b.at || a.dose.id.localeCompare(b.dose.id));
  remaining.sort((a, b) => a.at - b.at || a.dose.id.localeCompare(b.dose.id));
  return [...first, ...remaining].slice(0, limit).sort(
    (a, b) => a.at - b.at || a.dose.id.localeCompare(b.dose.id),
  );
}

// A caregiver alert is based on five *scheduled* local reminders; devices do
// not provide proof that five banners were actually delivered or read. It is
// intentionally independent of client-only senior snooze state.
export function caregiverEscalationPlan(
  medications: readonly ScheduleMedication[],
  confirmedIds: ReadonlySet<string>,
  now = Date.now(),
  timing: ReminderTiming = reminderTiming(),
): CaregiverEscalation[] {
  const escalationDelayMs = timing.escalationDelayMs;
  if (escalationDelayMs === null) return [];
  const today = vietnamDate(now);
  return buildDoses(medications, today)
    .filter(dose => !confirmedIds.has(dose.id)
      && dose.at + escalationDelayMs < doseTime(shiftDate(dose.date, 1), "00:00"))
    .map(dose => ({ dose, at: dose.at + escalationDelayMs }))
    .sort((a, b) => a.at - b.at || a.dose.id.localeCompare(b.dose.id));
}

// Staging-only caregiver follow-up chimes. Distinct one-shot OS notifications
// approximate an alarm while the app is closed; they are NOT continuous audio.
export const CAREGIVER_CHIME_INTERVAL_MS = 10_000;
export const CAREGIVER_CHIME_COUNT = 5;
export const CAREGIVER_FOREGROUND_RING_MS = 60_000;
export function caregiverChimeTimes(
  escalationAt: number,
  count = CAREGIVER_CHIME_COUNT,
  intervalMs = CAREGIVER_CHIME_INTERVAL_MS,
): number[] {
  if (!Number.isFinite(escalationAt) || !Number.isInteger(count) ||
    count < 1 || count > CAREGIVER_CHIME_COUNT ||
    !Number.isFinite(intervalMs) || intervalMs <= 0) return [];
  const day = vietnamDate(escalationAt);
  return Array.from({ length: count }, (_, i) => escalationAt + i * intervalMs)
    .filter(at => vietnamDate(at) === day);
}
