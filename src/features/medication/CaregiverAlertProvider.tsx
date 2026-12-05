import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/features/auth/AuthProvider";
import { watchConnections, type ConnectionRecord } from "@/features/connection/connection";
import { watchDailyIntake, watchScheduleMedications, type MedicationIntakeLogRecord } from "./medication";
import { caregiverEscalationPlan, DAY_MS, REMINDER_TEST_MODE, type ScheduleMedication } from "./schedule";
import {
  caregiverNotificationPermission, clearCaregiverAlerts, reconcileCaregiverAlerts,
  silenceCaregiverDoseNotifications, supportsReminders, type CaregiverAlertRequest,
} from "./reminders";
import { services } from "@/lib/firebase";
import { useToday } from "./useScheduleData";

type CaregiverAlertSettings = {
  supported: boolean;
  enabled: boolean;
  busy: boolean;
  status: string;
  silencedDoseIds: readonly string[];
  silenceDose: (doseId: string) => Promise<void>;
  silenceDoses: (doseIds: readonly string[]) => Promise<void>;
  toggle: () => Promise<void>;
};
const Context = createContext<CaregiverAlertSettings>({
  supported: false, enabled: false, busy: false, status: "", silencedDoseIds: [],
  silenceDose: async () => {}, silenceDoses: async () => {}, toggle: async () => {},
});
const key = (uid: string) => "medicare-caregiver-test-alerts:" + uid;
const mutedKey = (uid: string) => "medicare-caregiver-test-silenced:" + uid;
function readMuted(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const now = Date.now();
    return Object.fromEntries(Object.entries(value).filter(([id, timestamp]) =>
      id.startsWith("dose_") && typeof timestamp === "number" && Number.isFinite(timestamp)
      && timestamp > now - 2 * DAY_MS && timestamp <= now));
  } catch { return {}; }
}

type SeniorData = {
  connection: ConnectionRecord;
  medications: ScheduleMedication[] | null;
  logs: MedicationIntakeLogRecord[] | null;
};

export function CaregiverAlertProvider({ children }: { children: ReactNode }) {
  const session = useAuth();
  const uid = session.status === "ready" && session.profile?.role === "family" ? session.user?.uid ?? "" : "";
  const today = useToday();
  const [pref, setPref] = useState<{ uid: string; enabled: boolean } | null>(null);
  const [silenced, setSilenced] = useState<{uid: string; values: Record<string, number>} | null>(null);
  const [connections, setConnections] = useState<{ uid: string; items: ConnectionRecord[] } | null>(null);
  const [records, setRecords] = useState<{ uid: string; date: string; items: Record<string, SeniorData> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ uid: string; text: string } | null>(null);
  const enabled = uid !== "" && pref?.uid === uid && pref.enabled;
  const ready = pref?.uid === uid;
  const valid = () => !!uid && services?.auth.currentUser?.uid === uid;

  useEffect(() => {
    if (!REMINDER_TEST_MODE || !uid) {
      if (session.status !== "loading") void clearCaregiverAlerts().catch(() => {});
      return;
    }
    let alive = true;
    void AsyncStorage.multiGet([key(uid), mutedKey(uid)]).then(entries => {
      if (alive && valid()) {
        setPref({ uid, enabled: entries[0]?.[1] === "true" });
        setSilenced({ uid, values: readMuted(entries[1]?.[1] ?? null) });
      }
    }).catch(() => {
      if (alive && valid()) {
        setPref({ uid, enabled: false });
        setSilenced({ uid, values: {} });
        setStatus({ uid, text: "Chưa đọc được cài đặt cảnh báo người thân." });
      }
    });
    return () => { alive = false; };
  }, [uid, session.status]);

  useEffect(() => {
    if (!REMINDER_TEST_MODE || !uid || !enabled) return;
    let alive = true;
    const stop = watchConnections(uid, "family", items => {
      if (alive && valid()) setConnections({
        uid, items: items.filter(item => item.familyUid === uid && item.status === "connected"),
      });
    }, () => {
      if (alive && valid()) setStatus({ uid, text: "Không thể đồng bộ kết nối với người cao tuổi." });
    });
    return () => { alive = false; stop(); };
  }, [uid, enabled]);

  const links = uid !== "" && connections?.uid === uid ? connections.items : null;
  useEffect(() => {
    if (!REMINDER_TEST_MODE || !uid || !enabled || links === null) return;
    let alive = true;
    const stops: Array<() => void> = [];
    const map: Record<string, SeniorData> = {};
    for (const connection of links) {
      map[connection.seniorUid] = { connection, medications: null, logs: null };
    }
    const publish = () => {
      if (alive && valid()) {
        setRecords({ uid, date: today, items: Object.fromEntries(Object.entries(map).map(([id, data]) =>
          [id, { ...data }])) });
      }
    };
    publish();
    for (const connection of links) {
      const seniorUid = connection.seniorUid;
      stops.push(watchScheduleMedications(seniorUid, medications => {
        map[seniorUid].medications = medications;
        publish();
      }, () => {
        map[seniorUid].medications = null;
        publish();
      }));
      stops.push(watchDailyIntake(seniorUid, today, logs => {
        map[seniorUid].logs = logs;
        publish();
      }, () => {
        map[seniorUid].logs = null;
        publish();
      }));
    }
    return () => { alive = false; stops.forEach(stop => stop()); };
  }, [uid, enabled, links, today]);

  useEffect(() => {
    const silencedValues: Record<string, number> = silenced?.uid === uid ? silenced.values : {};
    if (!REMINDER_TEST_MODE || !uid || !ready || silenced?.uid !== uid) return;
    let alive = true;
    const check = () => alive && services?.auth.currentUser?.uid === uid;
    const inform = (text: string) => { if (check()) setStatus({ uid, text }); };
    async function sync() {
      if (!enabled) {
        await reconcileCaregiverAlerts(uid, [], check);
        return;
      }
      if (!await caregiverNotificationPermission()) {
        await reconcileCaregiverAlerts(uid, [], check);
        inform("Cần cho phép thông báo trên máy người thân.");
        return;
      }
      if (!links || !records || records.uid !== uid || records.date !== today) return;
      const all: CaregiverAlertRequest[] = [];
      for (const connection of links) {
        const entry = records.items[connection.seniorUid];
        if (!entry || !entry.medications || !entry.logs) {
          inform("Chưa đủ dữ liệu xác minh để đặt cảnh báo cho người thân.");
          return;
        }
        const confirmed = new Set(entry.logs.filter(log => log.scheduledDate === today).map(log => log.id));
        for (const candidate of caregiverEscalationPlan(entry.medications, confirmed)) {
          if (silencedValues[candidate.dose.id]) continue;
          all.push({
            seniorUid: connection.seniorUid,
            seniorName: connection.seniorDisplayName,
            doseId: candidate.dose.id,
            scheduledTime: candidate.dose.time,
            at: candidate.at,
          });
        }
      }
      await reconcileCaregiverAlerts(uid, all, check);
      inform("Đã lập cảnh báo thử nghiệm: tối đa 5 hồi chuông, cách nhau 10 giây, từ mốc +50 giây. Có thể tắt chuông cho từng liều.");
    }
    void sync().catch(() => inform("Không thể lên lịch cảnh báo. Hãy kiểm tra quyền thông báo và kết nối."));
    return () => { alive = false; };
  }, [uid, ready, enabled, links, records, today, silenced]);

  async function silenceDoses(doseIds: readonly string[]) {
    if (!REMINDER_TEST_MODE || !valid() || silenced?.uid !== uid) return;
    const selected = [...new Set(doseIds)].filter(id => id.startsWith("dose_"));
    if (!selected.length) return;
    const now = Date.now();
    // One storage transaction for a batch: concurrent per-dose writes would
    // overwrite each other and allow already-muted chimes to be rescheduled.
    const next = Object.fromEntries(
      Object.entries({ ...silenced.values, ...Object.fromEntries(selected.map(id => [id, now])) })
        .filter(([, timestamp]) => timestamp > now - 2 * DAY_MS).slice(-100),
    );
    await AsyncStorage.setItem(mutedKey(uid), JSON.stringify(next));
    if (!valid()) return;
    setSilenced({ uid, values: next });
    for (const id of selected) {
      if (!valid()) return;
      await silenceCaregiverDoseNotifications(uid, id);
    }
    if (valid()) setStatus({
      uid, text: selected.length === 1
        ? "Đã tắt âm báo cho liều này. Trạng thái chưa xác nhận vẫn được giữ."
        : "Đã tắt âm báo cho " + selected.length + " liều. Hãy tiếp tục kiểm tra những liều chưa xác nhận.",
    });
  }
  async function silenceDose(doseId: string) {
    await silenceDoses([doseId]);
  }

  async function toggle() {
    if (!valid() || !ready || busy || !REMINDER_TEST_MODE || !supportsReminders) return;
    setBusy(true);
    try {
      const next = !enabled;
      if (next && !await caregiverNotificationPermission(true)) {
        setStatus({ uid, text: "Bạn chưa cấp quyền thông báo cho máy người thân." });
        return;
      }
      if (!next) await reconcileCaregiverAlerts(uid, []);
      await AsyncStorage.setItem(key(uid), String(next));
      if (valid()) setPref({ uid, enabled: next });
    } catch {
      if (valid()) setStatus({ uid, text: "Không lưu được lựa chọn. Hãy thử lại." });
    } finally {
      setBusy(false);
    }
  }

  return <Context.Provider value={{
    supported: REMINDER_TEST_MODE && supportsReminders,
    enabled, busy: busy || !ready,
    status: status?.uid === uid ? status.text : "",
    silencedDoseIds: silenced?.uid === uid ? Object.keys(silenced.values) : [],
    silenceDose, silenceDoses, toggle,
  }}>{children}</Context.Provider>;
}
export function useCaregiverAlertSettings() { return useContext(Context); }
