import { doc, getDocFromServer, runTransaction, serverTimestamp, updateDoc } from "firebase/firestore";
import type { User } from "firebase/auth";
import { services } from "@/lib/firebase";
import { isRole, validName, type Role } from "@/features/auth/validation";
import { isValidPhoneNumber, normalizePhoneNumber } from "./phone";

type PersistedRole = "elderly" | "caregiver";
export type Profile = {
  uid: string;
  fullName: string;
  email: string;
  role: Role;
  phoneNumber: string | null;
};

function toPersistedRole(role: Role): PersistedRole {
  return role === "senior" ? "elderly" : "caregiver";
}
function fromPersistedRole(value: unknown): Role | null {
  if (value === "elderly") return "senior";
  if (value === "caregiver") return "family";
  return null;
}
function reference(uid: string) {
  if (!services) throw new Error("Firebase unavailable");
  return doc(services.db, "users", uid);
}

export async function readProfile(user: User): Promise<Profile | null> {
  if (!user.email) throw new Error("Authenticated account has no email.");
  const snap = await getDocFromServer(reference(user.uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  const role = fromPersistedRole(data.primaryRole);
  const validRoles =
    data.roles !== null &&
    typeof data.roles === "object" &&
    data.roles.elderly === (role === "senior") &&
    data.roles.caregiver === (role === "family");

  if (
    data.uid !== user.uid ||
    typeof data.displayName !== "string" ||
    !validName(data.displayName) ||
    !role ||
    !validRoles ||
    data.locale !== "vi" ||
    data.timeZone !== "Asia/Ho_Chi_Minh" ||
    data.onboardingCompleted !== true
  ) throw new Error("Invalid profile");

  const storedPhone =
    typeof data.phoneNumber === "string"
      ? normalizePhoneNumber(data.phoneNumber)
      : null;

  return {
    uid: data.uid,
    fullName: data.displayName,
    email: user.email,
    role,
    phoneNumber: storedPhone && isValidPhoneNumber(storedPhone) ? storedPhone : null,
  };
}

export async function completeProfile(
  user: User,
  fullName: string,
  role: Role,
  rawPhoneNumber: string,
) {
  const phoneNumber = normalizePhoneNumber(rawPhoneNumber);
  if (
    !services ||
    !user.email ||
    services.auth.currentUser?.uid !== user.uid ||
    !validName(fullName) ||
    !isRole(role) ||
    !isValidPhoneNumber(phoneNumber)
  ) throw new Error("Invalid profile");

  const ref = reference(user.uid);
  const primaryRole = toPersistedRole(role);
  await runTransaction(services.db, async transaction => {
    const existing = await transaction.get(ref);
    if (existing.exists()) return;
    transaction.set(ref, {
      uid: user.uid,
      displayName: fullName.trim(),
      phoneNumber,
      primaryRole,
      roles: {
        elderly: primaryRole === "elderly",
        caregiver: primaryRole === "caregiver",
      },
      locale: "vi",
      timeZone: "Asia/Ho_Chi_Minh",
      onboardingCompleted: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}

export async function changeProfile(
  user: User,
  fullName: string,
  rawPhoneNumber: string,
) {
  const phoneNumber = normalizePhoneNumber(rawPhoneNumber);
  if (
    !services ||
    services.auth.currentUser?.uid !== user.uid ||
    !validName(fullName) ||
    !isValidPhoneNumber(phoneNumber)
  ) throw new Error("Invalid profile");

  await updateDoc(reference(user.uid), {
    displayName: fullName.trim(),
    phoneNumber,
    updatedAt: serverTimestamp(),
  });
}
