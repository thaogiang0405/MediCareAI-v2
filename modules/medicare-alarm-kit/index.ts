import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import type { MedicationSystemAlarm } from "../../src/features/medication/alarmKitPlan";
import { alarmUuidFromSha256Hex } from "../../src/features/medication/alarmKitPlan";

type Authorization = "authorized" | "denied" | "notDetermined" | "unsupported";
type ManagedAlarm = { id: string; at: number };
type Bridge = {
  isSupported(): boolean;
  authorizationStatus(): Promise<Authorization>;
  requestAuthorization(): Promise<Authorization>;
  managedAlarms(): ManagedAlarm[];
  scheduleAlarm(id: string, atMs: number, title: string): Promise<boolean>;
  cancelAlarm(id: string): Promise<boolean>;
};

// Optional by design: Expo Go / Android / older native clients must not crash.
const native: Bridge | null = Platform.OS === "ios"
  ? requireOptionalNativeModule<Bridge>("MediCareAlarmKit") : null;
const serialQueue: { current: Promise<unknown> } = { current: Promise.resolve() };
function serial<T>(job: () => Promise<T>): Promise<T> {
  const result = serialQueue.current.then(job, job);
  serialQueue.current = result.catch(() => {});
  return result;
}
const stagingOnly = process.env.EXPO_PUBLIC_FIREBASE_MODE === "staging" ||
  process.env.EXPO_PUBLIC_FIREBASE_MODE === "emulator";
export function alarmKitSupported(): boolean {
  try { return stagingOnly && Platform.OS === "ios" && !!native?.isSupported(); }
  catch { return false; }
}
export async function alarmKitAuthorization(): Promise<Authorization> {
  if (!alarmKitSupported()) return "unsupported";
  return await native!.authorizationStatus();
}
export async function requestAlarmKitAuthorization(): Promise<Authorization> {
  if (!alarmKitSupported()) return "unsupported";
  return await native!.requestAuthorization();
}
async function stableId(uid: string, doseId: string): Promise<string> {
  const digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    "medicare-v2-alarmkit:" + uid + ":" + doseId,
  );
  return alarmUuidFromSha256Hex(digest);
}
export async function reconcileAlarmKit(
  uid: string,
  desiredAlarms: readonly MedicationSystemAlarm[] | null,
  valid: () => boolean = () => true,
): Promise<number> {
  return serial(async () => {
    if (!native || !alarmKitSupported() || !valid()) return 0;
    // null = no authoritative Firestore data; preserve what is already queued.
    if (desiredAlarms === null) return native.managedAlarms().length;
    const old = new Map(native.managedAlarms().map(item => [item.id, item]));
    const desired = new Map<string, MedicationSystemAlarm>();
    for (const entry of desiredAlarms) {
      if (!uid || !Number.isFinite(entry.at) || entry.at <= Date.now() + 2000) continue;
      desired.set(await stableId(uid, entry.dose.id), entry);
    }
    // Native alarm creation first; if it fails, the old schedule is kept.
    for (const [id, entry] of desired) {
      if (!valid()) return 0;
      if (old.get(id)?.at === entry.at) continue;
      if (old.has(id)) await native.cancelAlarm(id);
      if (entry.at <= Date.now() + 2000) continue;
      const ok = await native.scheduleAlarm(
        id, entry.at, "Đến giờ uống thuốc · " + entry.dose.time,
      );
      if (!ok) throw new Error("alarmkit-schedule-failed");
    }
    // Remove confirmed/deleted doses and alarms owned by a previous login.
    for (const [id] of old) {
      if (!valid()) return 0;
      if (!desired.has(id) && !await native.cancelAlarm(id)) {
        throw new Error("alarmkit-cancel-failed");
      }
    }
    return desired.size;
  });
}
export async function clearAlarmKit(): Promise<void> {
  if (!native || !alarmKitSupported()) return;
  await reconcileAlarmKit("", []);
}
