import type { User } from "firebase/auth";
import {
  doc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { services } from "@/lib/firebase";
import type { Profile } from "@/features/profile/profile";
import type { ConnectionRecord } from "@/features/connection/connection";
import { isValidPhoneNumber, normalizePhoneNumber } from "@/features/profile/phone";

export type EmergencyContact = {
  ownerUid: string;
  contactUid: string;
  connectionId: string;
  contactName: string;
  updatedAt: unknown;
};
export type ActiveEmergencyContact = EmergencyContact & { phoneNumber: string };

function database() {
  if (!services) throw new Error("Firebase chưa sẵn sàng.");
  return services.db;
}
function assertSenior(user: User, profile: Profile) {
  if (
    !services ||
    services.auth.currentUser?.uid !== user.uid ||
    profile.uid !== user.uid ||
    profile.role !== "senior"
  ) throw new Error("Chỉ tài khoản người cao tuổi mới được cài đặt liên hệ khẩn cấp.");
}

async function readPhoneForActiveConnection(
  seniorUid: string,
  connectionId: string,
  familyUid: string,
  familyDisplayName: string,
): Promise<string | null> {
  const connectionSnapshot = await getDocFromServer(doc(database(), "connections", connectionId));
  if (!connectionSnapshot.exists()) return null;
  const connection = connectionSnapshot.data();
  if (
    connection.status !== "connected" ||
    connection.seniorUid !== seniorUid ||
    connection.familyUid !== familyUid ||
    connection.familyDisplayName !== familyDisplayName
  ) return null;

  const familyProfileSnapshot = await getDocFromServer(doc(database(), "users", familyUid));
  if (!familyProfileSnapshot.exists()) return null;
  const familyProfile = familyProfileSnapshot.data();
  if (
    familyProfile.uid !== familyUid ||
    familyProfile.primaryRole !== "caregiver" ||
    familyProfile.displayName !== familyDisplayName
  ) return null;

  const phoneNumber =
    typeof familyProfile.phoneNumber === "string"
      ? normalizePhoneNumber(familyProfile.phoneNumber)
      : "";
  return isValidPhoneNumber(phoneNumber) ? phoneNumber : null;
}

export async function getConnectedFamilyPhone(
  user: User,
  profile: Profile,
  connection: ConnectionRecord,
): Promise<string | null> {
  assertSenior(user, profile);
  if (
    connection.status !== "connected" ||
    connection.seniorUid !== user.uid ||
    !connection.familyUid ||
    !connection.id ||
    !connection.familyDisplayName.trim()
  ) return null;

  return readPhoneForActiveConnection(
    user.uid,
    connection.id,
    connection.familyUid,
    connection.familyDisplayName,
  );
}

export async function saveEmergencyContact(
  user: User,
  profile: Profile,
  connection: ConnectionRecord,
): Promise<void> {
  assertSenior(user, profile);
  const phoneNumber = await getConnectedFamilyPhone(user, profile, connection);
  if (!phoneNumber) {
    throw new Error("Người thân này chưa cập nhật số điện thoại hợp lệ trong Hồ sơ. Vui lòng nhờ họ bổ sung trước.");
  }

  await setDoc(doc(database(), "emergencyContacts", user.uid), {
    ownerUid: user.uid,
    contactUid: connection.familyUid,
    connectionId: connection.id,
    contactName: connection.familyDisplayName.trim(),
    updatedAt: serverTimestamp(),
  });
}

export function watchEmergencyContact(
  uid: string,
  onValue: (value: EmergencyContact | null) => void,
  onError: (error: Error) => void,
  onUnverified?: () => void,
): Unsubscribe {
  return onSnapshot(
    doc(database(), "emergencyContacts", uid),
    { includeMetadataChanges: true },
    snapshot => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
        onUnverified?.();
        return;
      }
      onValue(snapshot.exists() ? snapshot.data() as EmergencyContact : null);
    },
    onError,
  );
}

export async function getActiveEmergencyContact(
  user: User,
  profile: Profile,
): Promise<ActiveEmergencyContact | null> {
  assertSenior(user, profile);
  const contactSnapshot = await getDocFromServer(doc(database(), "emergencyContacts", user.uid));
  if (!contactSnapshot.exists()) return null;

  const contact = contactSnapshot.data() as EmergencyContact;
  if (
    contact.ownerUid !== user.uid ||
    typeof contact.contactUid !== "string" ||
    typeof contact.connectionId !== "string" ||
    typeof contact.contactName !== "string" ||
    !contact.contactName.trim()
  ) return null;

  const phoneNumber = await readPhoneForActiveConnection(
    user.uid,
    contact.connectionId,
    contact.contactUid,
    contact.contactName,
  );
  if (!phoneNumber) return null;
  return { ...contact, phoneNumber };
}
