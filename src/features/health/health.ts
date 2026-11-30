import type { User } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { services } from "@/lib/firebase";
import type { Profile } from "@/features/profile/profile";
import {
  validateHealthRecordDraft,
  type HealthRecordDraft,
  type HealthMetricType,
} from "./validation";

export type HealthRecord = {
  id: string;
  ownerUid: string;
  type: HealthMetricType;
  value: number;
  secondaryValue: number | null;
  unit: string;
  measuredAt: Timestamp;
  note: string;
  createdByUid: string;
  updatedByUid: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

function database() {
  if (!services) throw new Error("Firebase chưa sẵn sàng.");
  return services.db;
}

function assertSeniorOwner(user: User, profile: Profile) {
  if (
    !services ||
    services.auth.currentUser?.uid !== user.uid ||
    profile.uid !== user.uid ||
    profile.role !== "senior"
  ) {
    throw new Error("Chỉ người cao tuổi mới được quản lý bản ghi sức khỏe của mình.");
  }
}

function assertValidDraft(input: HealthRecordDraft) {
  const message = validateHealthRecordDraft(input);
  if (message) throw new Error(message);
}

function recordCollection(ownerUid: string) {
  if (!ownerUid.trim()) throw new Error("Thiếu hồ sơ người cao tuổi.");
  return collection(database(), "elderlyProfiles", ownerUid, "healthRecords");
}

function unitFor(type: HealthMetricType): string {
  switch (type) {
    case "bloodPressure": return "mmHg";
    case "heartRate": return "lần/phút";
    case "bloodGlucose": return "mmol/L";
    case "weight": return "kg";
    case "temperature": return "°C";
    case "oxygenSaturation": return "%";
  }
}

export async function createHealthRecord(
  user: User,
  profile: Profile,
  input: HealthRecordDraft,
): Promise<string> {
  assertSeniorOwner(user, profile);
  assertValidDraft(input);

  const reference = await addDoc(recordCollection(user.uid), {
    ownerUid: user.uid,
    type: input.type,
    value: input.value,
    secondaryValue: input.secondaryValue,
    unit: unitFor(input.type),
    measuredAt: Timestamp.fromDate(input.measuredAt),
    note: input.note.trim(),
    createdByUid: user.uid,
    updatedByUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return reference.id;
}

export async function updateHealthRecord(
  user: User,
  profile: Profile,
  recordId: string,
  input: HealthRecordDraft,
): Promise<void> {
  assertSeniorOwner(user, profile);
  assertValidDraft(input);
  if (!recordId.trim() || recordId.includes("/")) throw new Error("Bản ghi không hợp lệ.");

  await updateDoc(doc(database(), "elderlyProfiles", user.uid, "healthRecords", recordId), {
    type: input.type,
    value: input.value,
    secondaryValue: input.secondaryValue,
    unit: unitFor(input.type),
    measuredAt: Timestamp.fromDate(input.measuredAt),
    note: input.note.trim(),
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  });
}

export function watchHealthRecords(
  ownerUid: string,
  onValue: (records: HealthRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const recordsQuery = query(
    recordCollection(ownerUid),
    orderBy("measuredAt", "desc"),
    limit(100),
  );

  return onSnapshot(
    recordsQuery,
    { includeMetadataChanges: true },
    snapshot => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      onValue(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as HealthRecord));
    },
    onError,
  );
}
