import {
  collection, doc, getDocFromServer, serverTimestamp,
  type DocumentData, type DocumentReference, type Transaction,
} from "firebase/firestore";
import { getBytes, ref } from "firebase/storage";
import { services } from "@/lib/firebase";
import { bytesToBase64 } from "@/lib/base64";
import { imageChunkId, joinImageBase64, readImageChunks, splitImageBase64 } from "@/lib/imageChunks";

export type MedicationPhotoChange =
  | { kind: "replace"; uri: string; base64: string; source: "camera" | "library" }
  | { kind: "remove" };

export type MedicationPhotoReference =
  | { kind: "firestore"; id: string; count: number }
  | { kind: "catalog"; id: string }
  | { kind: "legacy"; id: string };

export const MAX_MEDICATION_IMAGE_BYTES = 1024 * 1024;
const MAX_MEDICATION_CHUNKS = 2;
const JPEG_URI = "data:image/jpeg;base64,";
const IMAGE_ID = /^[A-Za-z0-9]{20}$/;
const CATALOG_ID = /^[A-Za-z0-9_-]{1,80}$/;

export function medicationPhotoReference(ownerUid: string, medicationId: string, data: Record<string, unknown>): MedicationPhotoReference | null {
  const image = data.image;
  if (image && typeof image === "object") {
    const { imageId, imageSource, imageChunkCount, imageMimeType } = image as Record<string, unknown>;
    return imageSource === "firestore" && imageMimeType === "image/jpeg" && typeof imageId === "string" && IMAGE_ID.test(imageId)
      && (imageChunkCount === 1 || imageChunkCount === MAX_MEDICATION_CHUNKS)
      ? { kind: "firestore", id: imageId, count: imageChunkCount }
      : null;
  }
  if (typeof data.catalogImageId === "string" && CATALOG_ID.test(data.catalogImageId)) {
    return { kind: "catalog", id: data.catalogImageId };
  }
  const directory = "elderlyProfiles/" + ownerUid + "/medications/" + medicationId + "/photos/";
  return typeof data.imageStoragePath === "string" && data.imageStoragePath.startsWith(directory)
    && /^[A-Za-z0-9]{20}\.jpg$/.test(data.imageStoragePath.slice(directory.length))
    ? { kind: "legacy", id: data.imageStoragePath }
    : null;
}

export function prepareMedicationPhoto(medication: DocumentReference, photo: Extract<MedicationPhotoChange, { kind: "replace" }>) {
  const encoded = splitImageBase64(photo.base64, MAX_MEDICATION_IMAGE_BYTES, MAX_MEDICATION_CHUNKS);
  if (!encoded || !photo.base64.startsWith("/9j/")) throw new Error("medication-photo-size");
  return { ...encoded, image: doc(collection(medication, "images")), source: photo.source };
}

export function writeMedicationPhoto(
  writer: { set(reference: DocumentReference, data: DocumentData): void }, ownerUid: string, medicationId: string,
  photo: ReturnType<typeof prepareMedicationPhoto>,
) {
  const { image, chunks, sizeBytes, source } = photo;
  writer.set(image, {
    imageId: image.id, ownerUid, medicationId, uploadedByUid: ownerUid, uploadedByRole: "elderly",
    contentType: "image/jpeg", encoding: "base64", sizeBytes, imageChunkCount: chunks.length,
    source, status: "active", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  chunks.forEach((base64, index) => writer.set(doc(image, "chunks", imageChunkId(index)), {
    ownerUid, medicationId, imageId: image.id, index, base64, createdAt: serverTimestamp(),
  }));
  return {
    imageSource: "firestore", imageId: image.id, imageChunkCount: chunks.length,
    imageMimeType: "image/jpeg", imageUpdatedAt: serverTimestamp(),
  };
}

export function deleteMedicationPhoto(transaction: Transaction, medication: DocumentReference, previous: MedicationPhotoReference | null) {
  if (previous?.kind !== "firestore") return;
  const image = doc(medication, "images", previous.id);
  for (let index = 0; index < previous.count; index++) {
    transaction.delete(doc(image, "chunks", imageChunkId(index)));
  }
  transaction.delete(image);
}

const MAX_CACHE_CHARS = 4 * 1024 * 1024;
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
let cacheOwner = "";

export function medicationPhotoKey(photo: MedicationPhotoReference | null | undefined) {
  return photo ? photo.kind + ":" + photo.id + (photo.kind === "firestore" ? ":" + photo.count : "") : "";
}

export async function loadMedicationPhoto(viewerUid: string, ownerUid: string, medicationId: string, photo: MedicationPhotoReference) {
  if (!services || services.auth.currentUser?.uid !== viewerUid) throw new Error("wrong-role");
  if (cacheOwner !== viewerUid) {
    cache.clear();
    pending.clear();
    cacheOwner = viewerUid;
  }
  const key = JSON.stringify([ownerUid, medicationId, medicationPhotoKey(photo)]);
  const outstanding = pending.get(key);
  if (outstanding) return outstanding;
  const cached = cache.get(key);
  const task = readPhoto(ownerUid, medicationId, photo, cached, viewerUid === ownerUid).then(uri => {
    if (services?.auth.currentUser?.uid !== viewerUid) throw new Error("wrong-role");
    return uri;
  });
  pending.set(key, task);
  try {
    const uri = await task;
    if (cacheOwner === viewerUid && services.auth.currentUser?.uid === viewerUid) {
      cache.delete(key);
      cache.set(key, uri);
      let size = Array.from(cache.values()).reduce((sum, item) => sum + item.length, 0);
      for (const [oldKey, oldUri] of cache) {
        if (size <= MAX_CACHE_CHARS) break;
        cache.delete(oldKey);
        size -= oldUri.length;
      }
      return uri;
    }
    throw new Error("wrong-role");
  } finally {
    if (pending.get(key) === task) pending.delete(key);
  }
}

async function readPhoto(
  ownerUid: string, medicationId: string, photo: MedicationPhotoReference, cached: string | undefined, owner: boolean,
) {
  if (!services) throw new Error("firebase-unavailable");
  if (owner && cached) return cached;
  if (photo.kind === "legacy" && services.storage && owner) {
    const bytes = await getBytes(ref(services.storage, photo.id), 2 * MAX_MEDICATION_IMAGE_BYTES);
    return JPEG_URI + bytesToBase64(new Uint8Array(bytes));
  }
  if (photo.kind !== "firestore") throw new Error("invalid-medication-photo");
  const image = doc(services.db, "elderlyProfiles", ownerUid, "medications", medicationId, "images", photo.id);
  // A caregiver reauthorizes on the server before reusing cached bytes.
  const record = (await getDocFromServer(image)).data();
  if (!record || record.ownerUid !== ownerUid || record.medicationId !== medicationId || record.imageId !== photo.id
    || record.status !== "active" || record.contentType !== "image/jpeg" || record.encoding !== "base64"
    || record.imageChunkCount !== photo.count || !Number.isInteger(record.sizeBytes)
    || record.sizeBytes < 1 || record.sizeBytes > MAX_MEDICATION_IMAGE_BYTES) {
    throw new Error("invalid-medication-photo");
  }
  if (cached) return cached;
  const chunks = await readImageChunks(collection(image, "chunks"), photo.count,
    data => data.ownerUid === ownerUid && data.medicationId === medicationId && data.imageId === photo.id,
    "invalid-medication-photo", true);
  const base64 = joinImageBase64(chunks, record.sizeBytes);
  if (!base64?.startsWith("/9j/")) throw new Error("invalid-medication-photo");
  return JPEG_URI + base64;
}
