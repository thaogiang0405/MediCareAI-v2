import { deleteObject, getBytes, ref, uploadString } from "firebase/storage";
import { services } from "@/lib/firebase";
import { bytesToBase64 } from "@/lib/base64";

export type MedicationPhotoChange =
  | { kind: "replace"; uri: string; base64: string }
  | { kind: "remove" };

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function photoDirectory(ownerUid: string, medicationId: string) {
  return "elderlyProfiles/" + ownerUid + "/medications/" + medicationId + "/photos/";
}

export function medicationPhotoPath(ownerUid: string, medicationId: string, value: unknown): string | null {
  if (typeof value !== "string" || !ownerUid || !medicationId) return null;
  const directory = photoDirectory(ownerUid, medicationId);
  return value.startsWith(directory) && /^[A-Za-z0-9]{20}\.jpg$/.test(value.slice(directory.length))
    ? value
    : null;
}

function photoRef(path: string) {
  if (!services?.storage) throw new Error("storage-unavailable");
  return ref(services.storage, path);
}

export async function uploadMedicationPhoto(ownerUid: string, medicationId: string, photoId: string, base64: string) {
  const path = photoDirectory(ownerUid, medicationId) + photoId + ".jpg";
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  if (!medicationPhotoPath(ownerUid, medicationId, path) || !base64 || base64.length % 4 !== 0
    || base64.length * 3 / 4 - padding > MAX_IMAGE_BYTES) {
    throw new Error("medication-photo-size");
  }
  await uploadString(photoRef(path), base64, "base64", {
    contentType: "image/jpeg",
    cacheControl: "private, no-store",
  });
  return path;
}

export async function loadMedicationPhoto(ownerUid: string, medicationId: string, path: string) {
  if (!medicationPhotoPath(ownerUid, medicationId, path)) throw new Error("invalid-medication-photo");
  const bytes = await getBytes(photoRef(path), MAX_IMAGE_BYTES);
  return "data:image/jpeg;base64," + bytesToBase64(new Uint8Array(bytes));
}

export async function deleteUnlinkedMedicationPhoto(path: string) {
  // Storage Rules check the current Firestore document before allowing deletion.
  // Cleanup is best effort after a committed change or a failed write.
  try {
    await deleteObject(photoRef(path));
  } catch {
    // An unavailable bucket or failed cleanup must not mask the save result.
  }
}
