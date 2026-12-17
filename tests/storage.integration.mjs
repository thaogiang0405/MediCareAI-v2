import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { deleteField, doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes, uploadString, getBytes, deleteObject } from "firebase/storage";
import { buildDoses } from "../src/features/medication/schedule.ts";

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-medicare-ai",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
    storage: { rules: readFileSync("storage.rules", "utf8") },
  });
});

after(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
});

const db = uid => env.authenticatedContext(uid).firestore();
const bucket = uid => env.authenticatedContext(uid).storage();
const pathFor = (seniorUid, id) => "elderlyProfiles/" + seniorUid + "/prescriptions/" + id + "/original.jpg";
const profileData = (uid, role) => ({
  uid,
  displayName: uid === "s1" ? "Nguyễn Văn An" : "Người dùng " + uid,
  primaryRole: role,
  roles: { elderly: role === "elderly", caregiver: role === "caregiver" },
  locale: "vi",
  timeZone: "Asia/Ho_Chi_Minh",
  onboardingCompleted: true,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});

async function seedConnectedPair() {
  await env.withSecurityRulesDisabled(async context => {
    const store = context.firestore();
    await setDoc(doc(store, "users", "s1"), profileData("s1", "elderly"));
    await setDoc(doc(store, "users", "f1"), profileData("f1", "caregiver"));
    await setDoc(doc(store, "users", "s2"), profileData("s2", "elderly"));
    await setDoc(doc(store, "connections", "ABCD2345"), {
      familyUid: "f1", seniorUid: "s1", status: "connected",
      createdAt: serverTimestamp(), connectedAt: serverTimestamp(),
      disconnectedAt: null, disconnectedBy: null, updatedAt: serverTimestamp(),
    });
    await setDoc(doc(store, "connectionPairs", "f1", "seniors", "s1"), {
      connectionId: "ABCD2345", status: "connected", updatedAt: serverTimestamp(),
    });
  });
}

async function seedLegacyStorageObject(path, bytes, metadata) {
  await env.withSecurityRulesDisabled(async context => {
    await uploadBytes(ref(context.storage(), path), bytes, {
      contentType: "image/jpeg",
      customMetadata: metadata,
    });
  });
}

async function seedLegacyPrescriptionMetadata(ownerUid, id, uploaderUid, role, source = "camera") {
  await env.withSecurityRulesDisabled(async context => {
    const store = context.firestore();
    await setDoc(
      doc(store, "elderlyProfiles", ownerUid, "prescriptions", id),
      prescriptionData(ownerUid, id, uploaderUid, role, source),
    );
  });
}

function customMetadata(ownerUid, uploaderUid, prescriptionId, source = "camera") {
  return { ownerUid, uploadedByUid: uploaderUid, prescriptionId, source };
}

function prescriptionData(ownerUid, id, uploaderUid, role, source = "camera") {
  const caregiver = role === "caregiver";
  return {
    ownerUid,
    storagePath: pathFor(ownerUid, id),
    contentType: "image/jpeg",
    sizeBytes: 4,
    uploadedByUid: uploaderUid,
    uploadedByRole: role,
    source,
    width: 1200,
    height: 1800,
    linkedMedicationIds: caregiver ? [] : ["med-1"],
    linkedRequestIds: caregiver ? ["request-1"] : [],
    createdAt: serverTimestamp(),
    status: "active",
  };
}

test("legacy Storage images remain readable by the owner and active caregiver", async () => {
  await seedConnectedPair();
  const bytes = new Uint8Array([255, 216, 255, 217]);
  const ownerPath = pathFor("s1", "owner-image");
  await seedLegacyStorageObject(ownerPath, bytes, customMetadata("s1", "s1", "owner-image"));
  await seedLegacyPrescriptionMetadata("s1", "owner-image", "s1", "elderly");

  const caregiverPath = pathFor("s1", "caregiver-image");
  await seedLegacyStorageObject(caregiverPath, bytes, customMetadata("s1", "f1", "caregiver-image", "library"));
  await seedLegacyPrescriptionMetadata("s1", "caregiver-image", "f1", "caregiver", "library");

  const ownerReadsCaregiverImage = await assertSucceeds(getBytes(ref(bucket("s1"), caregiverPath)));
  const caregiverReadsCaregiverImage = await assertSucceeds(getBytes(ref(bucket("f1"), caregiverPath)));
  const caregiverReadsOwnerImage = await assertSucceeds(getBytes(ref(bucket("f1"), ownerPath)));
  // Firebase Storage getBytes() returns an ArrayBuffer, which uses byteLength.
  const actualLengths = {
    ownerReadsCaregiverImage: ownerReadsCaregiverImage.byteLength,
    caregiverReadsCaregiverImage: caregiverReadsCaregiverImage.byteLength,
    caregiverReadsOwnerImage: caregiverReadsOwnerImage.byteLength,
  };
  if (Object.values(actualLengths).some(length => length !== 4)) {
    throw new Error(
      "Expected each participant to read the exact 4 uploaded bytes. Actual lengths: "
      + JSON.stringify(actualLengths),
    );
  }
});

test("unconnected users and disconnected caregivers cannot read prescription images", async () => {
  await seedConnectedPair();
  const path = pathFor("s1", "shared-image");
  await seedLegacyStorageObject(path, new Uint8Array([1, 2, 3, 4]), customMetadata("s1", "s1", "shared-image"));
  await seedLegacyPrescriptionMetadata("s1", "shared-image", "s1", "elderly");
  await assertFails(getBytes(ref(bucket("s2"), path)));
  await assertSucceeds(env.withSecurityRulesDisabled(async context => {
    const store = context.firestore();
    await setDoc(doc(store, "connectionPairs", "f1", "seniors", "s1"), {
      connectionId: "ABCD2345", status: "disconnected", updatedAt: serverTimestamp(),
    });
    await setDoc(doc(store, "connections", "ABCD2345"), {
      familyUid: "f1", seniorUid: "s1", status: "disconnected",
      createdAt: serverTimestamp(), connectedAt: serverTimestamp(),
      disconnectedAt: serverTimestamp(), disconnectedBy: "f1", updatedAt: serverTimestamp(),
    });
  }));
  await assertFails(getBytes(ref(bucket("f1"), path)));
  await assertSucceeds(getBytes(ref(bucket("s1"), path)));
});

test("new prescription uploads are disabled in Storage after migration to Firestore chunks", async () => {
  await seedConnectedPair();
  const bytes = new Uint8Array([1, 2, 3, 4]);
  await assertFails(uploadBytes(ref(bucket("s1"), pathFor("s1", "png-image")), bytes, {
    contentType: "image/png",
    customMetadata: customMetadata("s1", "s1", "png-image"),
  }));
  await assertFails(uploadBytes(ref(bucket("s1"), pathFor("s2", "wrong-owner")), bytes, {
    contentType: "image/jpeg",
    customMetadata: customMetadata("s2", "s1", "wrong-owner"),
  }));
  const tooLarge = new Uint8Array(8 * 1024 * 1024 + 1);
  await assertFails(uploadBytes(ref(bucket("s1"), pathFor("s1", "too-large")), tooLarge, {
    contentType: "image/jpeg",
    customMetadata: customMetadata("s1", "s1", "too-large"),
  }));
});

test("caregiver may clean up only their own orphan upload before a Firestore record exists", async () => {
  await seedConnectedPair();
  const orphanPath = pathFor("s1", "orphan-image");
  await seedLegacyStorageObject(orphanPath, new Uint8Array([1, 2, 3, 4]), customMetadata("s1", "f1", "orphan-image"));
  await assertSucceeds(deleteObject(ref(bucket("f1"), orphanPath)));
});

const photoPath = (medicationId, photoId, uid = "s1") =>
  ["elderlyProfiles", uid, "medications", medicationId, "photos", photoId + ".jpg"].join("/");
const jpegOnly = { contentType: "image/jpeg" };
const firstPhotoId = "A".repeat(20);
const secondPhotoId = "B".repeat(20);

function medicationData(name) {
  return {
    ownerUid: "s1", name, strengthText: "", dosage: "1", dosageUnit: "viên",
    dosageForm: "tablet", frequency: 1, intakeTimes: ["08:00"], directionsText: "",
    startDate: "", endDate: "", notes: "", status: "active", createdByUid: "s1",
    updatedByUid: "s1", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    deletedAt: null, revision: 1,
  };
}

test("two medications at the same time retrieve their own uploaded photos using the notification dose ID", async () => {
  await seedConnectedPair();
  const owner = db("s1");
  const files = bucket("s1");
  const ids = ["med-1", "med-2"];
  const photos = ids.map(id => photoPath(id, firstPhotoId));
  const documents = ids.map(id => doc(owner, "elderlyProfiles", "s1", "medications", id));
  const bytes = [[255, 216, 65, 255, 217], [255, 216, 66, 255, 217]];

  for (const [index, document] of documents.entries()) {
    const object = ref(files, photos[index]);
    await assertSucceeds(uploadString(object, Buffer.from(bytes[index]).toString("base64"), "base64", jpegOnly));
    await assertFails(getBytes(object));
    await assertSucceeds(setDoc(document, {
      ...medicationData(document.id), imageStoragePath: photos[index],
    }));
  }

  const records = await Promise.all(documents.map(async document => ({ ...(await getDoc(document)).data(), id: document.id })));
  const doses = buildDoses(records, "2026-12-17");
  for (const [index, id] of ids.entries()) {
    const dose = doses.find(item => item.id === "dose_2026-12-17_08:00_" + id);
    assert.equal(dose?.medication.imageStoragePath, photos[index]);
    const downloaded = await assertSucceeds(getBytes(ref(files, dose.medication.imageStoragePath), 2 * 1024 * 1024));
    assert.deepEqual(Array.from(new Uint8Array(downloaded)), bytes[index]);
  }
  await assertFails(getBytes(ref(bucket("s2"), photos[0])));
  await assertFails(getBytes(ref(bucket("f1"), photos[0])));
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), photos[0])));
  await assertFails(setDoc(doc(owner, "elderlyProfiles", "s1", "medications", "wrong-link"), {
    ...medicationData("Sai đường dẫn"), imageStoragePath: photos[0],
  }));
});

test("editing without a new photo preserves it, while replacing and clearing it allow unlinked cleanup", async () => {
  await seedConnectedPair();
  const owner = db("s1");
  const files = bucket("s1");
  const record = doc(owner, "elderlyProfiles", "s1", "medications", "med-edit");
  const firstPath = photoPath(record.id, firstPhotoId);
  const replacementPath = photoPath(record.id, secondPhotoId);
  const first = ref(files, firstPath);
  const replacement = ref(files, replacementPath);
  const bytes = new Uint8Array([255, 216, 255, 217]);
  const update = (revision, values) => updateDoc(record, { updatedAt: serverTimestamp(), revision, ...values });

  await assertSucceeds(setDoc(record, medicationData("Thuốc")));
  assert.equal((await getDoc(record)).data().imageStoragePath, undefined);
  await assertSucceeds(uploadBytes(first, bytes, jpegOnly));
  await assertSucceeds(update(2, { imageStoragePath: firstPath }));
  await assertSucceeds(update(3, { notes: "Cập nhật" }));
  assert.equal((await getDoc(record)).data().imageStoragePath, firstPath);
  await assertFails(deleteObject(first));
  await assertFails(uploadBytes(first, bytes, jpegOnly));

  await assertFails(update(4, { imageStoragePath: photoPath(record.id, secondPhotoId, "s2") }));
  await assertSucceeds(uploadBytes(replacement, bytes, jpegOnly));
  await assertSucceeds(update(4, { imageStoragePath: replacementPath }));
  await assertFails(getBytes(first));
  await assertSucceeds(deleteObject(first));
  await assertSucceeds(getBytes(replacement));

  await assertSucceeds(update(5, { imageStoragePath: deleteField() }));
  assert.equal((await getDoc(record)).data().imageStoragePath, undefined);
  await assertFails(getBytes(replacement));
  await assertSucceeds(deleteObject(replacement));
});

test("medication photo uploads reject other users, invalid image metadata and oversize files", async () => {
  await seedConnectedPair();
  const path = photoPath("med-upload-check", firstPhotoId);
  const ownerObject = ref(bucket("s1"), path);
  const bytes = new Uint8Array([255, 216, 255, 217]);
  await assertFails(uploadBytes(ref(bucket("s2"), path), bytes, jpegOnly));
  await assertFails(uploadBytes(ref(bucket("f1"), path), bytes, jpegOnly));
  await assertFails(uploadBytes(ownerObject, bytes, { contentType: "image/png" }));
  await assertFails(uploadBytes(ownerObject, new Uint8Array(2 * 1024 * 1024 + 1), jpegOnly));
  await assertFails(uploadBytes(ref(bucket("s1"), photoPath("med-upload-check", "invalid-id")), bytes, jpegOnly));
  await assertSucceeds(uploadBytes(ownerObject, bytes, jpegOnly));
  await assertSucceeds(deleteObject(ownerObject));
});
