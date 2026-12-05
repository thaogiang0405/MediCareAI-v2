import { Platform } from "react-native";
import type { ReminderEvent } from "./schedule";

const namespace = "medicare-ai-v2-medication";
const category = "medicare-medication-actions-v1";
const channel = "medication-repeating-v1";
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
      name: "Nhắc uống thuốc định kỳ",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
      vibrationPattern: [0, 250, 150, 250],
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
    title: "Nhắc uống thuốc · " + event.dose.time,
    body: showDetails
      ? m.name + " · " + m.dosage + " " + m.dosageUnit + " · " + event.dose.time
      : "Đến giờ uống thuốc " + event.dose.time + ". Mở MediCare AI để xem và xác nhận.",
    data: {
      namespace, ownerUid: uid, doseId: event.dose.id,
      medicationId: m.id, date: event.dose.date, time: event.dose.time,
    },
    categoryIdentifier: category,
    sound: "default" as const,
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
        desired === null || !!target && item.content.body === target.content.body && item.content.title === target.content.title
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
