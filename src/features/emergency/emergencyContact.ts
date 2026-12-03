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

export type EmergencyContact = {
  ownerUid: string;
  contactUid: string;
  connectionId: string;
  contactName: string;
  phoneNumber: string;
  updatedAt: unknown;
};

function database() {
  if (!services) throw new Error("Firebase chưa sẵn sàng.");
  return services.db;
}

export function normalizeEmergencyPhone(value: string): string {
  const compact = value.trim().replace(/[\s().-]/g, "");
  return compact.startsWith("00") ? "+" + compact.slice(2) : compact;
}

export function isValidEmergencyPhone(value: string): boolean {
  return /^\+?[0-9]{9,15}$/.test(normalizeEmergencyPhone(value));
}

function assertSenior(user: User, profile: Profile) {
  if (
    !services ||
    services.auth.currentUser?.uid !== user.uid ||
    profile.uid !== user.uid ||
    profile.role !== "senior"
  ) {
    throw new Error("Chỉ tài khoản người cao tuổi mới được cài đặt liên hệ khẩn cấp.");
  }
}

export async function saveEmergencyContact(
  user: User,
  profile: Profile,
  connection: ConnectionRecord,
  rawPhone: string,
): Promise<void> {
  assertSenior(user, profile);

  const phoneNumber = normalizeEmergencyPhone(rawPhone);
  if (!isValidEmergencyPhone(phoneNumber)) {
    throw new Error("Số điện thoại chưa hợp lệ. Vui lòng kiểm tra lại.");
  }
  if (
    connection.status !== "connected" ||
    connection.seniorUid !== user.uid ||
    !connection.familyUid ||
    !connection.id ||
    !connection.familyDisplayName.trim()
  ) {
    throw new Error("Người thân này không còn kết nối. Vui lòng chọn người khác.");
  }

  await setDoc(doc(database(), "emergencyContacts", user.uid), {
    ownerUid: user.uid,
    contactUid: connection.familyUid,
    connectionId: connection.id,
    contactName: connection.familyDisplayName.trim(),
    phoneNumber,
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
): Promise<EmergencyContact | null> {
  assertSenior(user, profile);

  const contactSnapshot = await getDocFromServer(
    doc(database(), "emergencyContacts", user.uid),
  );
  if (!contactSnapshot.exists()) return null;

  const contact = contactSnapshot.data() as EmergencyContact;
  if (
    contact.ownerUid !== user.uid ||
    typeof contact.contactUid !== "string" ||
    typeof contact.connectionId !== "string" ||
    typeof contact.contactName !== "string" ||
    typeof contact.phoneNumber !== "string" ||
    !isValidEmergencyPhone(contact.phoneNumber)
  ) {
    return null;
  }

  const connectionSnapshot = await getDocFromServer(
    doc(database(), "connections", contact.connectionId),
  );
  if (!connectionSnapshot.exists()) return null;

  const connection = connectionSnapshot.data();
  if (
    connection.status !== "connected" ||
    connection.seniorUid !== user.uid ||
    connection.familyUid !== contact.contactUid ||
    connection.familyDisplayName !== contact.contactName
  ) {
    return null;
  }

  return contact;
}
