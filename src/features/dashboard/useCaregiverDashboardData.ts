import { useEffect, useState } from "react";
import { connectionErrorMessage, watchConnections, type ConnectionRecord } from "@/features/connection/connection";
import {
  watchDailyIntake, watchScheduleMedications, type MedicationIntakeLogRecord,
} from "@/features/medication/medication";
import { buildDoses, caregiverEscalationPlan, vietnamDate, type ScheduleMedication } from "@/features/medication/schedule";
import { useClock } from "@/features/medication/useScheduleData";
import { summarizeCaregiverSchedule } from "./caregiverDashboard";

type SeniorScheduleState =
  | { status: "loading" }
  | { status: "error" }
  | ({ status: "ready"; incompleteMedications: number; medications: ScheduleMedication[]; logs: MedicationIntakeLogRecord[] } & ReturnType<typeof summarizeCaregiverSchedule>);

export type CaregiverScheduleStatus = "loading" | "ready" | "error";

export function useCaregiverDashboardData(uid: string) {
  const [retryCount, setRetryCount] = useState(0);
  const scope = uid + ":" + retryCount;
  const [connectionSnapshot, setConnectionSnapshot] = useState<{scope: string; items: ConnectionRecord[] | null; error: string} | null>(null);
  const [scheduleSnapshot, setScheduleSnapshot] = useState<{connections: ConnectionRecord[]; date: string; items: Record<string, SeniorScheduleState>} | null>(null);
  const now = useClock();
  const today = vietnamDate(now);
  const connections = uid && connectionSnapshot?.scope === scope ? connectionSnapshot.items : null;
  const connectionError = uid && connectionSnapshot?.scope === scope ? connectionSnapshot.error : "";
  const scheduleBySenior = scheduleSnapshot && scheduleSnapshot.connections === connections && scheduleSnapshot.date === today ? scheduleSnapshot.items : {};

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const fail = (error: unknown) => {
      if (active) setConnectionSnapshot({scope, items: null, error: connectionErrorMessage(error)});
    };
    try {
      const stop = watchConnections(uid, "family", value => {
        if (active) setConnectionSnapshot({scope, items: [...new Map(value.filter(item => item.familyUid === uid && item.status === "connected").map(item => [item.seniorUid, item])).values()], error: ""});
      }, fail);
      return () => { active = false; stop(); };
    } catch (error) {
      fail(error);
      return () => { active = false; };
    }
  }, [uid, scope]);

  useEffect(() => {
    if (connections === null || connections.length === 0) return;
    let active = true;
    const stops: (() => void)[] = [];

    for (const connection of connections) {
      let medications: ScheduleMedication[] | null = null;
      let logs: MedicationIntakeLogRecord[] | null = null;
      let incompleteMedications = 0;
      let medicationFailed = false;
      let intakeFailed = false;
      const publish = () => {
        if (!active) return;
        let next: SeniorScheduleState;
        if (medicationFailed || intakeFailed) next = { status: "error" };
        else if (medications !== null && logs !== null) {
          next = { status: "ready", incompleteMedications, medications, logs, ...summarizeCaregiverSchedule(buildDoses(medications, today), logs, today) };
        } else next = { status: "loading" };
        setScheduleSnapshot(current => ({
          connections,
          date: today,
          items: {
            ...(current && current.connections === connections && current.date === today ? current.items : {}),
            [connection.seniorUid]: next,
          },
        }));
      };
      try {
        stops.push(watchScheduleMedications(connection.seniorUid, (value, incomplete) => {
        medications = value;
        incompleteMedications = incomplete;
        medicationFailed = false;
        publish();
      }, () => {
        medications = null;
        medicationFailed = true;
        publish();
      }));
      stops.push(watchDailyIntake(connection.seniorUid, today, value => {
        logs = value;
        intakeFailed = false;
        publish();
      }, () => {
        logs = null;
        intakeFailed = true;
        publish();
      }));
      } catch {
        medicationFailed = true;
        publish();
      }
    }
    return () => { active = false; stops.forEach(stop => stop()); };
  }, [connections, today]);

  let scheduleStatus: CaregiverScheduleStatus;
  if (connections === null) scheduleStatus = connectionError ? "error" : "loading";
  else if (connections.length === 0) scheduleStatus = "ready";
  else {
    const states = connections.map(item => scheduleBySenior[item.seniorUid]?.status ?? "loading");
    scheduleStatus = states.some(value => value === "error")
      ? "error"
      : states.every(value => value === "ready") ? "ready" : "loading";
  }

  const totals = scheduleStatus === "ready"
    ? connections?.reduce((sum, item) => {
        const value = scheduleBySenior[item.seniorUid];
        if (value?.status !== "ready") return sum;
        return {
          totalDoses: sum.totalDoses + value.totalDoses,
          confirmedDoses: sum.confirmedDoses + value.confirmedDoses,
          unconfirmedDoses: sum.unconfirmedDoses + value.unconfirmedDoses,
          incompleteMedications: sum.incompleteMedications + value.incompleteMedications,
        };
      }, { totalDoses: 0, confirmedDoses: 0, unconfirmedDoses: 0, incompleteMedications: 0 })
      ?? { totalDoses: 0, confirmedDoses: 0, unconfirmedDoses: 0, incompleteMedications: 0 }
    : null;

  const escalationAlerts = connections
    ? connections.flatMap(connection => {
      const value = scheduleBySenior[connection.seniorUid];
      if (value?.status !== "ready") return [];
      const confirmed = new Set(value.logs.filter(log => log.scheduledDate === today).map(log => log.id));
      return caregiverEscalationPlan(value.medications, confirmed, now)
        .filter(event => event.at <= now)
        .map(event => ({
          connection, doseId: event.dose.id, medicationName: event.dose.medication.name,
          medicationId: event.dose.medication.id, photo: event.dose.medication.photo,
          scheduledTime: event.dose.time, escalatedAt: event.at,
        }));
    }).sort((a,b) => a.escalatedAt - b.escalatedAt)
    : [];

  return {
    escalationAlerts,
    connections,
    connectionError,
    scheduleStatus,
    totalDoses: totals?.totalDoses ?? null,
    confirmedDoses: totals?.confirmedDoses ?? null,
    unconfirmedDoses: totals?.unconfirmedDoses ?? null,
    incompleteMedications: totals?.incompleteMedications ?? null,
    retry: () => setRetryCount(value => value + 1),
  };
}
