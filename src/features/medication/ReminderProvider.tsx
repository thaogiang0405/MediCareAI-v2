import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { useAuth } from "@/features/auth/AuthProvider";
import { services } from "@/lib/firebase";
import { buildDoses, repeatedReminderPlan, REMINDER_TEST_MODE, REMINDER_WINDOW_MS, type Dose } from "./schedule";
import { alarmKitPlan } from "./alarmKitPlan";
import {
  alarmKitSupported, alarmKitAuthorization, requestAlarmKitAuthorization,
  reconcileAlarmKit, clearAlarmKit,
} from "../../../modules/medicare-alarm-kit";
import { useScheduleData, useToday } from "./useScheduleData";
import { confirmScheduledDose } from "./medication";
import {
  clearLastMedicationNotificationResponse, clearMedicationReminders, exactAlarmPermission, notificationPermission,
  reconcileMedicationReminders, subscribeToMedicationActions, supportsReminders,
  type MedicationNotificationAction,
} from "./reminders";

type State = {
  enabled: boolean; busy: boolean; message: string; supported: boolean;
  lastSyncedAt: number | null; showDetails: boolean;
  toggle: () => Promise<void>; toggleDetails: () => Promise<void>;
  snoozeDose: (dose: Dose) => Promise<void>;
  alarmKitAvailable: boolean; alarmKitEnabled: boolean; toggleAlarmKit: () => Promise<void>;
};
const Context = createContext<State>({
  enabled: false, busy: false, message: "", supported: false,
  lastSyncedAt: null, showDetails: false, toggle: async () => {},
  toggleDetails: async () => {}, snoozeDose: async () => {},
  alarmKitAvailable: false, alarmKitEnabled: false, toggleAlarmKit: async () => {},
});
const prefKey = (uid: string) => "medicare-reminders:" + uid;
const syncKey = (uid: string) => "medicare-reminders-last-sync:" + uid;
const snoozeKey = (uid: string) => "medicare-reminders-snoozed:" + uid;
const detailKey = (uid: string) => "medicare-reminders-details:" + uid;
const alarmKitKey = (uid: string) => "medicare-alarms-26:" + uid;

function readSnoozes(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const now = Date.now();
    return Object.fromEntries(Object.entries(parsed).filter(([id, until]) =>
      id.startsWith("dose_") && typeof until === "number" && Number.isFinite(until)
      && until > now - REMINDER_WINDOW_MS && until < now + 8 * 24 * 60 * 60 * 1000));
  } catch { return {}; }
}
export function ReminderProvider({ children }: { children: ReactNode }) {
  const session = useAuth();
  const uid = session.status === "ready" && session.profile?.role === "senior" ? session.user?.uid ?? "" : "";
  const loading = session.status === "loading";
  const today = useToday();
  const { medications, logs } = useScheduleData(uid, today);
  const [pref, setPref] = useState<{ uid: string; enabled: boolean; showDetails: boolean } | null>(null);
  const [snoozes, setSnoozes] = useState<{ uid: string; values: Record<string, number> } | null>(null);
  const [alarmPref, setAlarmPref] = useState<{uid: string; enabled: boolean} | null>(null);
  const [feedback, setFeedback] = useState<{ uid: string; message: string } | null>(null);
  const [lastSync, setLastSync] = useState<{ uid: string; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [foreground, setForeground] = useState(0);
  const [pendingAction, setPendingAction] = useState<MedicationNotificationAction | null>(null);
  const processedAction = useRef(new Set<string>());
  const lock = useRef(false);
  const enabled = uid && pref?.uid === uid ? pref.enabled : null;
  const alarmKitEnabled = uid && alarmPref?.uid === uid ? alarmPref.enabled : null;
  const showDetails = uid && pref?.uid === uid ? pref.showDetails : false;
  const snoozedUntil = uid && snoozes?.uid === uid ? snoozes.values : null;
  const message = feedback?.uid === uid ? feedback.message : "";
  const report = (message: string) => {
    if (uid && services?.auth.currentUser?.uid === uid) setFeedback({ uid, message });
  };

  useEffect(() => {
    if (!uid) {
      if (!loading) {
        void clearMedicationReminders().catch(() => {});
        void clearAlarmKit().catch(() => {});
      }
      return;
    }
    let active = true;
    const valid = () => active && services?.auth.currentUser?.uid === uid;
    void reconcileMedicationReminders(uid, null, false, valid).catch(() => {});
    void AsyncStorage.multiGet([prefKey(uid), syncKey(uid), snoozeKey(uid), detailKey(uid), alarmKitKey(uid)]).then(values => {
      if (!valid()) return;
      setPref({ uid, enabled: values[0]?.[1] === "true", showDetails: values[3]?.[1] === "true" });
      setSnoozes({ uid, values: readSnoozes(values[2]?.[1] ?? null) });
      setAlarmPref({ uid, enabled: values[4]?.[1] === "true" });
      const timestamp = Number(values[1]?.[1]);
      setLastSync(Number.isFinite(timestamp) && timestamp > 0 ? { uid, at: timestamp } : null);
    }).catch(() => {
      if (valid()) {
        setPref({ uid, enabled: false, showDetails: false });
        setSnoozes({ uid, values: {} });
        setAlarmPref({ uid, enabled: false });
        setFeedback({ uid, message: "Không đọc được cài đặt nhắc nhở." });
      }
    });
    return () => { active = false; };
  }, [uid, loading]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") setForeground(value => value + 1);
    });
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    let unsubscribe: (() => void) | null = null;
    void subscribeToMedicationActions(action => {
      if (!active || action.ownerUid !== uid) return;
      if (!processedAction.current.has(action.responseId)) setPendingAction(action);
    }).then(stop => {
      if (active) unsubscribe = stop;
      else stop();
    }).catch(() => {
      if (active) setFeedback({ uid, message: "Không đọc được thao tác trên thông báo." });
    });
    return () => { active = false; unsubscribe?.(); };
  }, [uid]);

  useEffect(() => {
    if (!uid || enabled === null || alarmKitEnabled === null || !supportsReminders || snoozedUntil === null) return;
    let active = true;
    const valid = () => active && services?.auth.currentUser?.uid === uid;
    const giveFeedback = (msg: string) => { if (valid()) setFeedback({ uid, message: msg }); };
    async function sync() {
      if (!enabled && !alarmKitEnabled) {
        await clearAlarmKit();
        await reconcileMedicationReminders(uid, [], showDetails, valid);
        giveFeedback("Đã tắt cả nhắc thuốc và báo thức iPhone.");
        return;
      }
      if (!medications || !logs) {
        giveFeedback("Chưa có dữ liệu Firebase được xác minh. Lịch nhắc đã đặt trước đó được giữ nguyên.");
        return;
      }
      const confirmed = new Set(logs.filter(log => log.scheduledDate === today).map(log => log.id));
      if (alarmKitEnabled) {
        try {
          if (await alarmKitAuthorization() === "authorized") {
            const count = await reconcileAlarmKit(uid, alarmKitPlan(medications, confirmed), valid);
            if (!valid()) return;
            // Native system alarms now own this schedule. Cancel duplicate local
            // banners only after AlarmKit successfully accepted the plan.
            await reconcileMedicationReminders(uid, [], showDetails, valid);
            if (!valid()) return;
            setLastSync({ uid, at: Date.now() });
            giveFeedback("Đã đặt " + count + " báo thức iPhone. Dừng chuông không xác nhận đã uống thuốc.");
            return;
          }
        } catch {
          giveFeedback("Báo thức hệ thống chưa đặt được. Hãy kiểm tra quyền AlarmKit.");
        }
        // Native scheduling may have partially succeeded. Always remove any
        // native alarms before enabling local-notification fallback, otherwise
        // the same scheduled dose could ring twice with conflicting UI.
        try { await clearAlarmKit(); }
        catch {
          giveFeedback("Chưa kiểm tra được hết báo thức iPhone. Không tạo thông báo trùng; vui lòng mở lại ứng dụng.");
          return;
        }
        // If unavailable/denied, notification fallback remains explicitly
        // opt-in and never claims an AlarmKit alarm was scheduled.
      } else {
        // Explicitly switching back to notifications removes native alarms.
        try { await clearAlarmKit(); }
        catch {
          giveFeedback("Chưa thể tắt hết báo thức iPhone. Vui lòng kiểm tra trong Cài đặt.");
          return; // do not create duplicate notifications
        }
      }
      if (!enabled) {
        await reconcileMedicationReminders(uid, [], showDetails, valid);
        giveFeedback("Không thể đặt báo thức iPhone. Bật nhắc thuốc thông thường làm dự phòng.");
        return;
      }
      if (!await notificationPermission()) {
        await reconcileMedicationReminders(uid, [], showDetails, valid);
        giveFeedback("Thiết bị chưa cấp quyền thông báo. Kiểm tra Cài đặt.");
        return;
      }
      const events = repeatedReminderPlan(medications, confirmed, snoozedUntil ?? {});
      const count = await reconcileMedicationReminders(uid, events, showDetails, valid);
      const exact = await exactAlarmPermission().catch(() => false);
      if (!valid()) return;
      const syncedAt = Date.now();
      setLastSync({ uid, at: syncedAt });
      void AsyncStorage.setItem(syncKey(uid), String(syncedAt)).catch(() => {});
      giveFeedback((REMINDER_TEST_MODE ? "TEST: 10 giây/lần, tối đa 5 lần. " : "") +
        "Đã đồng bộ " + count + " thông báo." +
        (exact ? "" : " Android chưa cấp quyền báo thức chính xác; giờ nhắc có thể trễ."));
    }
    void sync().catch(() => giveFeedback("Không thể đồng bộ nhắc nhở. Kiểm tra quyền và mở lại ứng dụng."));
    return () => { active = false; };
  }, [uid, enabled, alarmKitEnabled, showDetails, medications, logs, today, foreground, snoozedUntil]);

  async function snoozeDose(dose: Dose) {
    if (REMINDER_TEST_MODE || alarmKitEnabled) throw new Error("snooze-unavailable-in-native-alarm");
    if (!uid || !enabled || snoozedUntil === null || !medications || !logs) throw new Error("not-ready");
    if (dose.date !== today || services?.auth.currentUser?.uid !== uid) throw new Error("wrong-dose");
    const current = buildDoses(medications, today).find(item => item.id === dose.id);
    if (!current || logs.some(item => item.id === dose.id)) throw new Error("dose-changed");
    const now = Date.now();
    if (now < current.at || now >= current.at + REMINDER_WINDOW_MS) throw new Error("outside-window");
    const next = { ...snoozedUntil, [dose.id]: now + 10 * 60 * 1000 };
    await AsyncStorage.setItem(snoozeKey(uid), JSON.stringify(next));
    setSnoozes({ uid, values: next });
    report("Đã tạm hoãn liều " + dose.time + " trong 10 phút, không kéo dài giới hạn nhắc 60 phút.");
  }

  useEffect(() => {
    if (!uid || !pendingAction || pendingAction.ownerUid !== uid
      || !session.user || !session.profile || !medications || !logs || snoozedUntil === null) return;
    const action = pendingAction;
    if (processedAction.current.has(action.responseId)) {
      setPendingAction(null);
      return;
    }
    processedAction.current.add(action.responseId);
    const dose = buildDoses(medications, today).find(item => item.id === action.doseId);
    async function handle() {
      if (!dose || logs!.some(item => item.id === action.doseId)) {
        report("Liều này đã được xác nhận hoặc lịch thuốc đã thay đổi.");
      } else if (action.action === "taken") {
        // A notification action is an explicit user confirmation. Never confirm
        // when the user merely opens, swipes away, or dismisses a notification.
        await confirmScheduledDose(session.user!, session.profile!, uid, dose);
        // Cancel immediately using the newly confirmed ID, without waiting for
        // a remote snapshot. The transaction above remains the source of truth.
        const ids = new Set(logs!.map(log => log.id));
        ids.add(dose.id);
        if (alarmKitEnabled) {
          await reconcileAlarmKit(uid, alarmKitPlan(medications!, ids),
            () => services?.auth.currentUser?.uid === uid);
          await reconcileMedicationReminders(uid, [], showDetails,
            () => services?.auth.currentUser?.uid === uid);
        } else {
          await reconcileMedicationReminders(uid,
            repeatedReminderPlan(medications!, ids, snoozedUntil!), showDetails,
            () => services?.auth.currentUser?.uid === uid);
        }
        report("Đã ghi nhận uống thuốc " + dose.medication.name + ".");
      } else {
        await snoozeDose(dose);
      }
    }
    void handle().catch(() => report("Chưa thực hiện được thao tác. Hãy mở lịch thuốc và thử lại."))
      .finally(() => {
        setPendingAction(current => current?.responseId === action.responseId ? null : current);
        void clearLastMedicationNotificationResponse().catch(() => {});
      });
  }, [uid, pendingAction, session.user, session.profile, medications, logs, today, snoozedUntil, showDetails, alarmKitEnabled]);

  async function toggle() {
    if (!uid || lock.current || enabled === null || !supportsReminders) return;
    lock.current = true; setBusy(true);
    const valid = () => services?.auth.currentUser?.uid === uid;
    try {
      const next = !enabled;
      if (next && !await notificationPermission(true)) {
        report("Chưa được cấp quyền. Bạn có thể bật thông báo trong Cài đặt hệ thống.");
        return;
      }
      if (!valid()) return;
      if (!next) await reconcileMedicationReminders(uid, []);
      await AsyncStorage.setItem(prefKey(uid), String(next));
      if (valid()) { setPref(current => current?.uid === uid ? { ...current, enabled: next } : current); setForeground(value => value + 1); }
      // On Android a system-settings permission change can restart the app;
      // never block saving the user's reminder preference on its Promise.
      if (next) void exactAlarmPermission(true).then(() => {
        if (valid()) setForeground(value => value + 1);
      }).catch(() => {});
    } catch { report("Không thể thay đổi nhắc nhở. Vui lòng thử lại."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function toggleAlarmKit() {
    if (!uid || lock.current || alarmKitEnabled === null) return;
    if (!alarmKitSupported()) {
      report("Báo thức hệ thống cần iOS 26+ và bản ứng dụng native mới. Expo Go không hỗ trợ.");
      return;
    }
    lock.current = true;
    setBusy(true);
    const valid = () => services?.auth.currentUser?.uid === uid;
    try {
      const next = !alarmKitEnabled;
      if (next) {
        const status = await requestAlarmKitAuthorization();
        if (status !== "authorized") {
          report("Chưa được phép đặt báo thức iPhone. Hãy cấp quyền AlarmKit trong Cài đặt.");
          return;
        }
      } else {
        await clearAlarmKit();
      }
      if (!valid()) return;
      await AsyncStorage.setItem(alarmKitKey(uid), String(next));
      if (valid()) {
        setAlarmPref({ uid, enabled: next });
        setForeground(value => value + 1);
      }
    } catch {
      report("Không thể thay đổi chế độ báo thức iPhone. Hãy thử lại.");
    } finally { lock.current = false; setBusy(false); }
  }
  async function toggleDetails() {
    if (!uid || pref?.uid !== uid) return;
    const next = !pref.showDetails;
    try {
      await AsyncStorage.setItem(detailKey(uid), String(next));
      if (services?.auth.currentUser?.uid === uid) {
        setPref(current => current?.uid === uid ? { ...current, showDetails: next } : current);
      }
    } catch { report("Không thể lưu cài đặt nội dung thông báo."); }
  }
  return <Context.Provider value={{
    enabled: enabled === true, busy: busy || enabled === null || alarmKitEnabled === null,
    message, supported: supportsReminders,
    alarmKitAvailable: alarmKitSupported(), alarmKitEnabled: alarmKitEnabled === true,
    toggleAlarmKit,
    lastSyncedAt: lastSync?.uid === uid ? lastSync.at : null, showDetails,
    toggle, toggleDetails, snoozeDose,
  }}>{children}</Context.Provider>;
}
export function useReminderSettings() { return useContext(Context); }
