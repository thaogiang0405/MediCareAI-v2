import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { getBytes, ref } from "firebase/storage";
import type { User } from "firebase/auth";
import { services } from "@/lib/firebase";
import { bytesToBase64 } from "@/lib/base64";
import { IMAGE_CHUNK_BATCH_SIZE, imageChunkId, joinImageBase64, readImageChunks, splitImageBase64 } from "@/lib/imageChunks";
import type { Profile } from "@/features/profile/profile";

export type PrescriptionImageInput = {
  base64: string;
  source: "camera" | "library";
  width: number;
  height: number;
};

export type PrescriptionUpload = {
  id: string;
  ownerUid: string;
  sizeBytes: number;
  imageChunkCount: number;
  source: "camera" | "library";
  width: number;
  height: number;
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
  linkedMedicationIds: string[];
  linkedRequestIds: string[];
  createdAt: Timestamp | null;
  status: "active";
};

const MAX_PRESCRIPTION_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_CHUNKS = 16;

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
    !Number.isInteger(image.width) || image.width < 1 || image.width > 2800
    || !Number.isInteger(image.height) || image.height < 1 || image.height > 2800
    || (image.source !== "camera" && image.source !== "library")
    || !Array.isArray(linkedMedicationIds) || linkedMedicationIds.length > 10
    || !Array.isArray(linkedRequestIds) || linkedRequestIds.length > 10
  ) {
    throw new Error("invalid-prescription-image");
  }

  const encoded = splitImageBase64(image.base64, MAX_PRESCRIPTION_IMAGE_BYTES, MAX_IMAGE_CHUNKS);
  if (!encoded) throw new Error("invalid-prescription-image");
  const { chunks, sizeBytes } = encoded;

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
      linkedMedicationIds,
      linkedRequestIds,
      createdAt: serverTimestamp(),
      status: "uploading",
    });

    for (let start = 0; start < chunks.length; start += IMAGE_CHUNK_BATCH_SIZE) {
      const batch = writeBatch(db);
      const end = Math.min(start + IMAGE_CHUNK_BATCH_SIZE, chunks.length);
      for (let index = start; index < end; index += 1) {
        batch.set(doc(
          db,
          "elderlyProfiles", seniorUid, "prescriptions", recordRef.id,
          "imageChunks", imageChunkId(index),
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
    await readImageChunks(prescriptionChunks(seniorUid, recordRef.id), chunks.length,
      (data, index) => data.ownerUid === seniorUid && data.prescriptionId === recordRef.id
        && data.uploadedByUid === user.uid && data.base64 === chunks[index], "prescription-upload-incomplete");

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
      "imageChunks", imageChunkId(index),
    )),
  ));
  const batch = writeBatch(db);
  chunkSnapshots.filter(item => item.exists()).forEach(item => batch.delete(item.ref));
  batch.delete(prescriptionRef(upload.ownerUid, upload.id));
  await batch.commit();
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

    const chunks = await readImageChunks(prescriptionChunks(seniorUid, record.id), record.imageChunkCount,
      data => data.ownerUid === seniorUid && data.prescriptionId === record.id, "invalid-prescription-image");
    const base64 = joinImageBase64(chunks, record.sizeBytes);
    if (!base64) throw new Error("invalid-prescription-image");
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
