import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Timestamp,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { getBytes, ref } from "firebase/storage";
import type { User } from "firebase/auth";
import { services } from "@/lib/firebase";
import type { Profile } from "@/features/profile/profile";

export type PrescriptionImageInput = {
  base64: string;
  source: "camera" | "library";
  width: number;
  height: number;
  imageKind?: "prescription" | "medication";
};

export type PrescriptionUpload = {
  id: string;
  ownerUid: string;
  sizeBytes: number;
  imageChunkCount: number;
  source: "camera" | "library";
  width: number;
  height: number;
  imageKind: "prescription" | "medication";
};

export type PrescriptionRecord = {
  id: string;
  ownerUid: string;
  // Kept only to read images uploaded by older app versions through Firebase Storage.
  storagePath: string | null;
  contentType: "image/jpeg";
  sizeBytes: number;
  imageChunkCount: number;
  encoding: "base64" | null;
  uploadedByUid: string;
  uploadedByRole: "elderly" | "caregiver";
  source: "camera" | "library";
  width: number;
  height: number;
  imageKind: "prescription" | "medication";
  linkedMedicationIds: string[];
  linkedRequestIds: string[];
  createdAt: Timestamp | null;
  status: "active";
};

const MAX_PRESCRIPTION_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_BASE64_CHARS = 11 * 1024 * 1024;
const MAX_IMAGE_CHUNK_CHARS = 700 * 1024;
const MAX_IMAGE_CHUNKS = 16;
const CHUNK_BATCH_SIZE = 8;

function assertPrescriptionIdentity(user: User, profile: Profile, seniorUid: string) {
  if (!services || services.auth.currentUser?.uid !== user.uid || profile.uid !== user.uid) {
    throw new Error("wrong-role");
  }
  if ((profile.role === "senior" && seniorUid !== user.uid)
    || (profile.role === "family" && seniorUid === user.uid)) {
    throw new Error("wrong-role");
  }
}

function firestoreService() {
  if (!services) throw new Error("firebase-unavailable");
  return services.db;
}

function storageService() {
  if (!services?.storage) throw new Error("storage-unavailable");
  return services.storage;
}

function estimateBase64Bytes(value: string) {
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(value.length * 3 / 4) - padding);
}

function chunkDocumentId(index: number) {
  return String(index).padStart(4, "0");
}

function prescriptionRef(seniorUid: string, prescriptionId: string) {
  return doc(firestoreService(), "elderlyProfiles", seniorUid, "prescriptions", prescriptionId);
}

function prescriptionChunks(seniorUid: string, prescriptionId: string) {
  return collection(firestoreService(), "elderlyProfiles", seniorUid, "prescriptions", prescriptionId, "imageChunks");
}

export async function uploadPrescriptionImage(
  user: User,
  profile: Profile,
  seniorUid: string,
  image: PrescriptionImageInput,
  linkedMedicationIds: string[],
  linkedRequestIds: string[],
): Promise<PrescriptionUpload> {
  assertPrescriptionIdentity(user, profile, seniorUid);
  if (
    !image.base64
    || image.base64.length > MAX_BASE64_CHARS
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.base64)
    || image.base64.length % 4 !== 0
    || !Number.isInteger(image.width) || image.width < 1 || image.width > 2800
    || !Number.isInteger(image.height) || image.height < 1 || image.height > 2800
    || (image.source !== "camera" && image.source !== "library")
    || !Array.isArray(linkedMedicationIds) || linkedMedicationIds.length > 10
    || !Array.isArray(linkedRequestIds) || linkedRequestIds.length > 10
  ) {
    throw new Error("invalid-prescription-image");
  }

  const sizeBytes = estimateBase64Bytes(image.base64);
  if (sizeBytes < 1 || sizeBytes > MAX_PRESCRIPTION_IMAGE_BYTES) {
    throw new Error("invalid-prescription-image");
  }

  const chunks: string[] = [];
  for (let offset = 0; offset < image.base64.length; offset += MAX_IMAGE_CHUNK_CHARS) {
    chunks.push(image.base64.slice(offset, offset + MAX_IMAGE_CHUNK_CHARS));
  }
  if (chunks.length < 1 || chunks.length > MAX_IMAGE_CHUNKS) {
    throw new Error("invalid-prescription-image");
  }

  const db = firestoreService();
  const recordRef = doc(collection(db, "elderlyProfiles", seniorUid, "prescriptions"));
  const upload: PrescriptionUpload = {
    id: recordRef.id,
    ownerUid: seniorUid,
    sizeBytes,
    imageChunkCount: chunks.length,
    source: image.source,
    width: image.width,
    height: image.height,
    imageKind: image.imageKind ?? "prescription",
  };
  const uploadedByRole = profile.role === "senior" ? "elderly" : "caregiver";

  try {
    // A private uploading manifest is created first. Chunks are committed in
    // small batches to stay below Firestore's 10 MiB request limit.
    await setDoc(recordRef, {
      ownerUid: seniorUid,
      contentType: "image/jpeg",
      sizeBytes,
      imageChunkCount: chunks.length,
      encoding: "base64",
      uploadedByUid: user.uid,
      uploadedByRole,
      source: image.source,
      width: image.width,
      height: image.height,
      imageKind: image.imageKind ?? "prescription",
      linkedMedicationIds,
      linkedRequestIds,
      createdAt: serverTimestamp(),
      status: "uploading",
    });

    for (let start = 0; start < chunks.length; start += CHUNK_BATCH_SIZE) {
      const batch = writeBatch(db);
      const end = Math.min(start + CHUNK_BATCH_SIZE, chunks.length);
      for (let index = start; index < end; index += 1) {
        batch.set(doc(
          db,
          "elderlyProfiles", seniorUid, "prescriptions", recordRef.id,
          "imageChunks", chunkDocumentId(index),
        ), {
          ownerUid: seniorUid,
          prescriptionId: recordRef.id,
          uploadedByUid: user.uid,
          index,
          base64: chunks[index],
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    // Read back the private staging archive before it can be activated.
    for (let start = 0; start < chunks.length; start += CHUNK_BATCH_SIZE) {
      const end = Math.min(start + CHUNK_BATCH_SIZE, chunks.length);
      const stored = await getDocs(query(
        prescriptionChunks(seniorUid, recordRef.id),
        where("index", ">=", start),
        where("index", "<", end),
        orderBy("index", "asc"),
      ));
      if (stored.size !== end - start) throw new Error("prescription-upload-incomplete");
      stored.docs.forEach((item, offset) => {
        const index = start + offset;
        const data = item.data();
        if (
          item.id !== chunkDocumentId(index)
          || data.index !== index
          || data.ownerUid !== seniorUid
          || data.prescriptionId !== recordRef.id
          || data.uploadedByUid !== user.uid
          || data.base64 !== chunks[index]
        ) {
          throw new Error("prescription-upload-incomplete");
        }
      });
    }

    return upload;
  } catch (error) {
    await deleteUnlinkedPrescriptionImage(upload).catch(() => {});
    throw error;
  }
}

export async function deleteUnlinkedPrescriptionImage(upload: PrescriptionUpload) {
  const db = firestoreService();
  const chunkSnapshots = await Promise.all(Array.from(
    { length: upload.imageChunkCount },
    (_, index) => getDoc(doc(
      db,
      "elderlyProfiles", upload.ownerUid, "prescriptions", upload.id,
      "imageChunks", chunkDocumentId(index),
    )),
  ));
  const batch = writeBatch(db);
  chunkSnapshots.filter(item => item.exists()).forEach(item => batch.delete(item.ref));
  batch.delete(prescriptionRef(upload.ownerUid, upload.id));
  await batch.commit();
}

function bytesToBase64(bytes: Uint8Array) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const hasSecond = index + 1 < bytes.length;
    const hasThird = index + 2 < bytes.length;
    const second = hasSecond ? bytes[index + 1] : 0;
    const third = hasThird ? bytes[index + 2] : 0;
    output += alphabet[first >> 2];
    output += alphabet[((first & 3) << 4) | (second >> 4)];
    output += hasSecond ? alphabet[((second & 15) << 2) | (third >> 6)] : "=";
    output += hasThird ? alphabet[third & 63] : "=";
  }
  return output;
}

export function watchPrescriptions(
  seniorUid: string,
  onValue: (records: PrescriptionRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const source = query(
    collection(firestoreService(), "elderlyProfiles", seniorUid, "prescriptions"),
    orderBy("createdAt", "desc"),
    limit(50),
  );
  return onSnapshot(source, { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const records = snapshot.docs
      .filter(item => item.data().status === "active")
      .map(item => {
        const data = item.data();
        return {
          id: item.id,
          ownerUid: typeof data.ownerUid === "string" ? data.ownerUid : "",
          storagePath: typeof data.storagePath === "string" ? data.storagePath : null,
          contentType: "image/jpeg" as const,
          sizeBytes: typeof data.sizeBytes === "number" ? data.sizeBytes : 0,
          imageChunkCount: typeof data.imageChunkCount === "number" ? data.imageChunkCount : 0,
          encoding: data.encoding === "base64" ? "base64" as const : null,
          uploadedByUid: typeof data.uploadedByUid === "string" ? data.uploadedByUid : "",
          uploadedByRole: data.uploadedByRole === "caregiver" ? "caregiver" as const : "elderly" as const,
          source: data.source === "camera" ? "camera" as const : "library" as const,
          width: typeof data.width === "number" ? data.width : 0,
          height: typeof data.height === "number" ? data.height : 0,
          imageKind: data.imageKind === "medication" ? "medication" as const : "prescription" as const,
          linkedMedicationIds: Array.isArray(data.linkedMedicationIds)
            ? data.linkedMedicationIds.filter((value): value is string => typeof value === "string")
            : [],
          linkedRequestIds: Array.isArray(data.linkedRequestIds)
            ? data.linkedRequestIds.filter((value): value is string => typeof value === "string")
            : [],
          createdAt: (data.createdAt as Timestamp | undefined) ?? null,
          status: "active" as const,
        };
      })
      .filter(item => item.ownerUid === seniorUid
        && (item.imageChunkCount > 0 || item.storagePath !== null));
    onValue(records);
  }, onError);
}

export async function loadPrescriptionImage(
  user: User,
  profile: Profile,
  seniorUid: string,
  record: PrescriptionRecord,
) {
  assertPrescriptionIdentity(user, profile, seniorUid);
  if (record.ownerUid !== seniorUid || record.contentType !== "image/jpeg") {
    throw new Error("invalid-prescription-image");
  }

  if (record.imageChunkCount > 0) {
    if (
      !Number.isInteger(record.imageChunkCount)
      || record.imageChunkCount > MAX_IMAGE_CHUNKS
      || record.encoding !== "base64"
      || record.storagePath !== null
    ) {
      throw new Error("invalid-prescription-image");
    }

    const chunks: string[] = [];
    for (let start = 0; start < record.imageChunkCount; start += CHUNK_BATCH_SIZE) {
      const end = Math.min(start + CHUNK_BATCH_SIZE, record.imageChunkCount);
      const snapshot = await getDocs(query(
        prescriptionChunks(seniorUid, record.id),
        where("index", ">=", start),
        where("index", "<", end),
        orderBy("index", "asc"),
      ));
      if (snapshot.size !== end - start) throw new Error("invalid-prescription-image");
      snapshot.docs.forEach((item, offset) => {
        const index = start + offset;
        const data = item.data();
        if (
          item.id !== chunkDocumentId(index)
          || data.index !== index
          || data.ownerUid !== seniorUid
          || data.prescriptionId !== record.id
          || typeof data.base64 !== "string"
          || data.base64.length < 1
          || data.base64.length > MAX_IMAGE_CHUNK_CHARS
          || data.base64.length % 4 !== 0
          || (index < record.imageChunkCount - 1 && data.base64.length !== MAX_IMAGE_CHUNK_CHARS)
        ) {
          throw new Error("invalid-prescription-image");
        }
        chunks.push(data.base64);
      });
    }
    const base64 = chunks.join("");
    if (
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)
      || base64.length % 4 !== 0
      || estimateBase64Bytes(base64) !== record.sizeBytes
    ) {
      throw new Error("invalid-prescription-image");
    }
    return "data:image/jpeg;base64," + base64;
  }

  // Backward compatibility for prescription images saved before the Firestore
  // chunk archive was introduced. New uploads never write to Firebase Storage.
  const expectedLegacyPath = "elderlyProfiles/" + seniorUid + "/prescriptions/" + record.id + "/original.jpg";
  if (record.storagePath !== expectedLegacyPath) throw new Error("invalid-prescription-image");
  const bytes = await getBytes(ref(storageService(), expectedLegacyPath), MAX_PRESCRIPTION_IMAGE_BYTES);
  return "data:image/jpeg;base64," + bytesToBase64(new Uint8Array(bytes));
}

export function prescriptionErrorMessage(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : (error instanceof Error ? error.message : "");
  switch (code) {
    case "storage-unavailable":
      return "Firebase Storage chưa được cấu hình. Ảnh cũ có thể không tải được nếu thiếu cấu hình Storage.";
    case "storage/unauthorized":
    case "storage/unauthenticated":
    case "firestore/permission-denied":
    case "permission-denied":
      return "Bạn không còn quyền xem ảnh này. Chỉ chủ hồ sơ và người chăm sóc đang kết nối mới được truy cập.";
    case "storage/bucket-not-found":
      return "Firebase Storage chưa được khởi tạo cho dự án. Hãy kiểm tra Storage bucket của các ảnh cũ.";
    case "storage/object-not-found":
      return "Không tìm thấy ảnh đơn thuốc cũ trong kho lưu trữ.";
    case "storage/retry-limit-exceeded":
    case "firestore/unavailable":
    case "unavailable":
      return "Mạng không ổn định. Vui lòng thử tải ảnh lại.";
    case "invalid-prescription-image":
    case "prescription-upload-incomplete":
      return "Ảnh đơn thuốc chưa được lưu đầy đủ hoặc thông tin ảnh không hợp lệ. Vui lòng thử tải lại.";
    default:
      return "Chưa thể tải ảnh đơn thuốc. Vui lòng thử lại.";
  }
}
