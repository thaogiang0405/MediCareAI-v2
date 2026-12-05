import { Platform } from "react-native";
import Constants from "expo-constants";
import { medicationSoundPolicy } from "./medicationSoundPolicy";
import { CAREGIVER_CHIME_COUNT, caregiverChimeTimes, REMINDER_TEST_MODE, type ReminderEvent } from "./schedule";
import { caregiverReminderCopy, seniorReminderCopy } from "./notificationCopy";

const namespace = "medicare-ai-v2-medication";
const category = "medicare-medication-actions-v1";
// Native version alone is NOT proof that an OTA-updated binary contains the WAV.
// Use the default OS tone unless a freshly rebuilt staging binary is explicitly
// opted in; Expo Go and old native versions always fall back to "default".
const verifiedNativeSoundOptIn =
  process.env.EXPO_PUBLIC_MEDICATION_CUSTOM_SOUND === "true" &&
  (process.env.EXPO_PUBLIC_FIREBASE_MODE === "staging" ||
    process.env.EXPO_PUBLIC_FIREBASE_MODE === "emulator");
const seniorSound = medicationSoundPolicy(
  Constants.nativeAppVersion,
  Constants.appOwnership === "expo",
  verifiedNativeSoundOptIn,
);
const channel = seniorSound.channel;
const seniorSoundRevision = seniorSound.revision;
export const REMINDER_ACTION_TAKEN = "MEDICATION_TAKEN";
export const REMINDER_ACTION_SNOOZE = "MEDICATION_SNOOZE_10";
export const supportsReminders = Platform.OS === "ios" || Platform.OS === "android";

let native: Promise<typeof import("expo-notifications")> | undefined;
function loadNotifications() {
  if (!native) {
    native = import("expo-notifications").then(module => {
      module.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      return module;
    }).catch(error => { native = undefined; throw error; });
  }
  return native;
}
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work, work);
  queue = result.catch(() => {});
  return result;
}
export type MedicationNotificationAction = {
  ownerUid: string;
  doseId: string;
  action: "taken" | "snooze";
  responseId: string;
};

function parseResponse(response: import("expo-notifications").NotificationResponse): MedicationNotificationAction | null {
  const data = response.notification.request.content.data;
  if (data?.namespace !== namespace || typeof data.ownerUid !== "string" || typeof data.doseId !== "string") return null;
  const action = response.actionIdentifier === REMINDER_ACTION_TAKEN
    ? "taken" : response.actionIdentifier === REMINDER_ACTION_SNOOZE ? "snooze" : null;
  if (!action) return null; // Tapping/dismissing the notification must never mark a dose taken.
  return {
    ownerUid: data.ownerUid,
    doseId: data.doseId,
    action,
    responseId: response.notification.request.identifier + ":" + response.actionIdentifier,
  };
}

export async function subscribeToMedicationActions(onAction: (action: MedicationNotificationAction) => void) {
  if (!supportsReminders) return () => {};
  const Notifications = await loadNotifications();
  let alive = true;
  const subscription = Notifications.addNotificationResponseReceivedListener(response => {
    if (!alive) return;
    const action = parseResponse(response);
    if (action) onAction(action);
  });
  const last = await Notifications.getLastNotificationResponseAsync();
  if (alive && last) {
    const action = parseResponse(last);
    if (action) onAction(action);
  }
  return () => { alive = false; subscription.remove(); };
}

export async function clearLastMedicationNotificationResponse() {
  if (!supportsReminders) return;
  const Notifications = await loadNotifications();
  await Notifications.clearLastNotificationResponseAsync();
}

export async function exactAlarmPermission(ask = false): Promise<boolean> {
  if (!supportsReminders || Platform.OS !== "android") return true;
  const Notifications = await loadNotifications();
  let permission = await Notifications.getExactAlarmPermissionsAsync();
  if (ask && !permission.granted && permission.canAskAgain) {
    permission = await Notifications.requestExactAlarmPermissionsAsync();
  }
  return permission.granted;
}

export async function notificationPermission(ask = false): Promise<boolean> {
  if (!supportsReminders) return false;
  const Notifications = await loadNotifications();
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(channel, {
      name: "Nhắc uống thuốc",
      importance: Notifications.AndroidImportance.HIGH,
      sound: seniorSound.sound,
      vibrationPattern: [0, 450, 150, 450, 150, 450],
      enableVibrate: true,
    });
  }
  await Notifications.setNotificationCategoryAsync(category, [
    { identifier: REMINDER_ACTION_TAKEN, buttonTitle: "Đã uống thuốc", options: { opensAppToForeground: true } },
    ...(!REMINDER_TEST_MODE ? [
      { identifier: REMINDER_ACTION_SNOOZE, buttonTitle: "Nhắc lại sau 10 phút", options: { opensAppToForeground: true } },
    ] : []),
  ]);
  let permission = await Notifications.getPermissionsAsync();
  if (ask && !permission.granted && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync();
  }
  return permission.granted;
}

function notificationId(uid: string, event: ReminderEvent) {
  return namespace + ":" + uid + ":" + event.dose.id + ":" + event.at;
}
function notificationContent(uid: string, event: ReminderEvent, showDetails: boolean) {
  const m = event.dose.medication;
  return {
    ...seniorReminderCopy(
      event.dose.time, event.attempt, REMINDER_TEST_MODE ? 5 : 20,
      REMINDER_TEST_MODE, showDetails ? { name: m.name, dosage: m.dosage, dosageUnit: m.dosageUnit } : null,
    ),
    data: {
      namespace, ownerUid: uid, doseId: event.dose.id,
      medicationId: m.id, date: event.dose.date, time: event.dose.time,
      soundRevision: seniorSoundRevision,
    },
    categoryIdentifier: category,
    // Native local notifications can sound when JS is suspended or terminated.
    // iOS Focus/Silent settings may still suppress the tone; this is NOT AlarmKit.
    sound: seniorSound.sound,
    ...(Platform.OS === "ios" ? {
      interruptionLevel: event.attempt === 0 ? "timeSensitive" as const : "active" as const,
    } : {}),
  };
}

/**
 * Reconcile every pending request owned by this app's medication namespace.
 * A null plan means Firestore has not supplied authoritative data yet: preserve
 * this account's pending notifications rather than deleting them while offline.
 */
export function reconcileMedicationReminders(
  uid: string,
  events: ReminderEvent[] | null,
  showDetails = false,
  active: () => boolean = () => true,
) {
  return serial(async () => {
    if (!supportsReminders || !active()) return 0;
    const Notifications = await loadNotifications();
    const scheduled = (await Notifications.getAllScheduledNotificationsAsync())
      .filter(item => item.content.data?.namespace === namespace);
    const desired = events === null ? null : new Map(events
      .filter(event => event.at > Date.now() + 1000)
      .map(event => [notificationId(uid, event), { event, content: notificationContent(uid, event, showDetails) }]));
    const existing = new Set<string>();
    for (const item of scheduled) {
      if (!active()) return 0;
      const target = desired?.get(item.identifier);
      const keep = item.content.data?.ownerUid === uid && (
        desired === null || !!target && item.content.body === target.content.body
          && item.content.title === target.content.title
          && item.content.data?.soundRevision === seniorSoundRevision
      );
      if (keep) existing.add(item.identifier);
      else await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
    if (!desired || !uid) return 0;
    let count = 0;
    for (const [identifier, value] of desired) {
      if (!active()) return count;
      if (value.event.at <= Date.now() + 1000) continue;
      if (!existing.has(identifier)) {
        await Notifications.scheduleNotificationAsync({
          identifier,
          content: value.content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: new Date(value.event.at),
            channelId: channel,
          },
        });
      }
      count++;
    }
    return count;
  });
}
export function clearMedicationReminders() {
  return reconcileMedicationReminders("", []);
}


// Caregiver alerts are LOCAL notifications on the connected family device.
// They cannot wake an unregistered/offline caregiver device remotely.
// The authoritative shared Firestore schedule and intake logs determine state.
const caregiverNamespace = "medicare-ai-v2-caregiver-test-alert";
const caregiverChannel = "medication-family-repeat-test-v2";

export type CaregiverAlertRequest = {
  seniorUid: string;
  seniorName: string;
  doseId: string;
  scheduledTime: string;
  at: number;
};

export async function caregiverNotificationPermission(ask = false): Promise<boolean> {
  if (!supportsReminders) return false;
  const Notifications = await loadNotifications();
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(caregiverChannel, {
      name: "Cảnh báo thuốc cần gọi kiểm tra (thử nghiệm)",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
      vibrationPattern: [0, 450, 200, 450, 200, 450],
      enableVibrate: true,
    });
  }
  let permission = await Notifications.getPermissionsAsync();
  if (ask && !permission.granted && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync();
  }
  return permission.granted;
}

function caregiverRequestId(familyUid: string, item: CaregiverAlertRequest) {
  return caregiverNamespace + ":" + familyUid + ":" + item.seniorUid + ":" + item.doseId + ":" + item.at;
}
export function reconcileCaregiverAlerts(
  familyUid: string,
  alerts: readonly CaregiverAlertRequest[] | null,
  active: () => boolean = () => true,
) {
  return serial(async () => {
    if (!supportsReminders || !active()) return 0;
    const Notifications = await loadNotifications();
    const scheduled = (await Notifications.getAllScheduledNotificationsAsync())
      .filter(item => item.content.data?.namespace === caregiverNamespace);
    // Keep a margin below iOS's 64 pending notification request ceiling.
    // Five independent chimes at T+50..T+90 seconds in the opt-in fast test.
    // The OS controls actual delivery; spacing is not a continuous ringtone.
    const desired = alerts === null ? null : new Map(
      alerts.flatMap(item => caregiverChimeTimes(item.at).map((at, attempt) => ({
        ...item, at, attempt, escalationAt: item.at,
      })))
        .sort((a, b) => a.at - b.at || a.doseId.localeCompare(b.doseId))
        .filter(item => item.at > Date.now() + 1000)
        .slice(0, 60)
        .map(item => [caregiverRequestId(familyUid, item), item]));
    const existing = new Set<string>();
    for (const item of scheduled) {
      if (!active()) return 0;
      const target = desired?.get(item.identifier);
      const copy = target ? caregiverReminderCopy(target.scheduledTime, target.attempt, CAREGIVER_CHIME_COUNT) : null;
      const keep = item.content.data?.familyUid === familyUid
        && (desired === null || !!target && item.content.title === copy?.title && item.content.body === copy.body);
      if (keep) existing.add(item.identifier);
      else await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
    if (desired === null || !familyUid) return 0;
    let count = 0;
    for (const [identifier, item] of desired) {
      if (!active()) return count;
      if (item.at <= Date.now() + 1000) continue;
      if (!existing.has(identifier)) {
        const copy = caregiverReminderCopy(item.scheduledTime, item.attempt, CAREGIVER_CHIME_COUNT);
        await Notifications.scheduleNotificationAsync({
          identifier,
          content: {
            ...copy,
            data: {
              namespace: caregiverNamespace,
              familyUid, seniorUid: item.seniorUid,
              doseId: item.doseId, at: item.at,
              escalationAt: item.escalationAt,
            },
            sound: "default",
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: new Date(item.at),
            channelId: caregiverChannel,
          },
        });
      }
      count++;
    }
    return count;
  });
}
export function clearCaregiverAlerts() {
  return reconcileCaregiverAlerts("", []);
}


// A caregiver may silence a specific alert without claiming that the senior
// took medication. Cancel only this dose's follow-up requests and presented
// notifications; never dismiss unrelated user/app notifications.
export function silenceCaregiverDoseNotifications(familyUid: string, doseId: string) {
  return serial(async () => {
    if (!supportsReminders || !familyUid || !doseId) return;
    const Notifications = await loadNotifications();
    const belongs = (data: Record<string, unknown> | undefined) =>
      data?.namespace === caregiverNamespace && data?.familyUid === familyUid &&
      data?.doseId === doseId;
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of pending) {
      if (belongs(item.content.data as Record<string, unknown> | undefined)) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
    const presented = await Notifications.getPresentedNotificationsAsync();
    for (const item of presented) {
      if (belongs(item.request.content.data as Record<string, unknown> | undefined)) {
        await Notifications.dismissNotificationAsync(item.request.identifier);
      }
    }
  });
}
