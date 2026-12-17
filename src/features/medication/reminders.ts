import { Platform } from "react-native";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { medicationSoundPolicy } from "./medicationSoundPolicy";
import { caregiverNotificationTimes, type ReminderEvent } from "./schedule";
import { caregiverReminderCopy, seniorReminderCopy } from "./notificationCopy";
import { loadMedicationPhoto, medicationPhotoKey } from "./medicationPhotoStorage";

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
  action: "open" | "taken" | "snooze";
  responseId: string;
};

function parseResponse(response: import("expo-notifications").NotificationResponse, defaultAction: string): MedicationNotificationAction | null {
  const data = response.notification.request.content.data;
  if (data?.namespace !== namespace || typeof data.ownerUid !== "string" || typeof data.doseId !== "string") return null;
  const action = response.actionIdentifier === REMINDER_ACTION_TAKEN
    ? "taken" : response.actionIdentifier === REMINDER_ACTION_SNOOZE ? "snooze"
      : response.actionIdentifier === defaultAction ? "open" : null;
  if (!action) return null;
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
    const action = parseResponse(response, Notifications.DEFAULT_ACTION_IDENTIFIER);
    if (action) onAction(action);
  });
  const last = await Notifications.getLastNotificationResponseAsync();
  if (alive && last) {
    const action = parseResponse(last, Notifications.DEFAULT_ACTION_IDENTIFIER);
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
    { identifier: REMINDER_ACTION_SNOOZE, buttonTitle: "Nhắc lại sau 10 phút", options: { opensAppToForeground: true } },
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
      event.dose.time, showDetails ? { name: m.name, dosage: m.dosage, dosageUnit: m.dosageUnit } : null,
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
  showDetails?: boolean,
  active: () => boolean = () => true,
) {
  return serial(async () => {
    if (!supportsReminders || !active()) return 0;
    const Notifications = await loadNotifications();
    const scheduled = (await Notifications.getAllScheduledNotificationsAsync())
      .filter(item => item.content.data?.namespace === namespace);
    const desired = events === null ? null : new Map(events
      .filter(event => event.at > Date.now() + 1000)
      .map(event => {
        const photo = event.dose.medication.photo;
        const photoKey = Platform.OS === "ios" && showDetails && photo?.kind === "firestore" ? medicationPhotoKey(photo) : "";
        return [notificationId(uid, event), { event, content: notificationContent(uid, event, showDetails === true), photoKey }];
      }));
    function schedule(identifier: string, at: number, content: import("expo-notifications").NotificationContentInput) {
      return Notifications.scheduleNotificationAsync({
        identifier, content,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: channel },
      });
    }
    const existing = new Set<string>();
    const attached = new Set<string>();
    for (const item of scheduled) {
      if (!active()) return 0;
      const target = desired?.get(item.identifier);
      const currentPhoto = item.content.data?.photoAttachmentKey;
      if (desired === null && showDetails === false && item.content.data?.ownerUid === uid
        && typeof item.content.data?.time === "string") {
        const copy = seniorReminderCopy(item.content.data.time, null);
        const at = Number(item.identifier.slice(item.identifier.lastIndexOf(":") + 1));
        if ((currentPhoto || copy.body !== item.content.body) && at > Date.now()) {
          await schedule(item.identifier, at, {
            ...copy, categoryIdentifier: category, sound: seniorSound.sound,
            data: { ...item.content.data, photoAttachmentKey: "" },
          });
        }
      }
      const keep = item.content.data?.ownerUid === uid && (
        desired === null || !!target && item.content.body === target.content.body
          && item.content.title === target.content.title
          && item.content.data?.soundRevision === seniorSoundRevision
          && (!currentPhoto || currentPhoto === target.photoKey)
      );
      if (keep) {
        existing.add(item.identifier);
        if (currentPhoto) attached.add(item.identifier);
      }
      else await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
    if (!desired || !uid) return 0;
    let count = 0;
    for (const [identifier, value] of desired) {
      if (!active()) return count;
      if (value.event.at <= Date.now() + 1000) continue;
      if (!existing.has(identifier)) {
        await schedule(identifier, value.event.at, value.content);
      }
      count++;
    }
    // Submit the timed reminders before attempting any optional image downloads.
    const candidates = Array.from(desired).filter(([id, item]) => item.photoKey && !attached.has(id)
      && item.event.at > Date.now() + 3000);
    const photos = new Map<string, Promise<string | null>>();
    for (const [, { event }] of candidates) {
      const medication = event.dose.medication;
      if (!active()) return count;
      if (!photos.has(medication.id) && medication.photo) {
        photos.set(medication.id, loadMedicationPhoto(uid, uid, medication.id, medication.photo).catch(() => null));
      }
    }
    if (!photos.size) return count;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const loaded = await Promise.race([
      Promise.all(photos.values()).then(() => true),
      new Promise<boolean>(resolve => { timeout = setTimeout(() => resolve(false), 4000); }),
    ]).finally(() => clearTimeout(timeout));
    if (!loaded) return count;
    for (const [identifier, { event, content, photoKey }] of candidates) {
      const uri = await photos.get(event.dose.medication.id);
      if (!active()) return count;
      if (!uri || event.at <= Date.now() + 3000) continue;
      const file = new File(Paths.cache, "medicare-notification-" + randomUUID() + ".jpg");
      try {
        await file.write(uri.slice(uri.indexOf(",") + 1), { encoding: "base64" });
        if (!active() || event.at <= Date.now() + 1000) continue;
        await schedule(identifier, event.at, {
          ...content,
          data: { ...content.data, photoAttachmentKey: photoKey },
          attachments: [{ identifier: "medication-photo", url: file.uri, type: null }],
        });
      } catch {
        // A text reminder with this identifier is already scheduled.
      } finally {
        try { if (file.exists) file.delete(); } catch { /* The OS may have moved the attachment. */ }
      }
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
// Retain the legacy namespace to cancel old 10-second test notifications
// on next reconciliation. New OS channel uses a real-world label.
const caregiverNamespace = "medicare-ai-v2-caregiver-test-alert";
const caregiverChannel = "medication-family-overdue-v1";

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
      name: "Cảnh báo thuốc chưa xác nhận",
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
    // Local caregiver notifications: one in real time, five at five-second
    // intervals for the opt-in demo. Same namespace cancels stale requests.
    const desired = alerts === null ? null : new Map(
      alerts.flatMap(item => caregiverNotificationTimes(item.at).map(at => ({
        ...item, at, escalationAt: item.at,
      })))
        .filter(item => item.at > Date.now() + 1000)
        .sort((a, b) => a.at - b.at || a.doseId.localeCompare(b.doseId))
        .slice(0, 60)
        .map(item => [caregiverRequestId(familyUid, item), item]),
    );
    const existing = new Set<string>();
    for (const item of scheduled) {
      if (!active()) return 0;
      const target = desired?.get(item.identifier);
      const copy = target ? caregiverReminderCopy(target.scheduledTime) : null;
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
        const copy = caregiverReminderCopy(item.scheduledTime);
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
