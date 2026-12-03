import type { Dose } from "../medication/schedule";

export type DailyIntakeConfirmation = { id: string; scheduledDate?: string };
export type CaregiverDailyScheduleSummary = {
  totalDoses: number;
  confirmedDoses: number;
  unconfirmedDoses: number;
};

export function summarizeCaregiverSchedule(
  doses: readonly Dose[],
  logs: readonly DailyIntakeConfirmation[],
  date: string,
): CaregiverDailyScheduleSummary {
  const confirmedIds = new Set(logs.filter(log => log.scheduledDate === date).map(log => log.id));
  const confirmedDoses = doses.filter(dose => confirmedIds.has(dose.id)).length;
  return {
    totalDoses: doses.length,
    confirmedDoses,
    unconfirmedDoses: doses.length - confirmedDoses,
  };
}
