import { before, after, beforeEach, test } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import {
  collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc,
} from "firebase/firestore";

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-medicare-ai",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

after(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

const db = uid => env.authenticatedContext(uid).firestore();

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
    await setDoc(doc(store, "users", "f2"), profileData("f2", "caregiver"));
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

async function disconnectCaregiver() {
  await env.withSecurityRulesDisabled(async context => {
    const store = context.firestore();
    await setDoc(doc(store, "connectionPairs", "f1", "seniors", "s1"), {
      connectionId: "ABCD2345", status: "disconnected", updatedAt: serverTimestamp(),
    });
    await setDoc(doc(store, "connections", "ABCD2345"), {
      familyUid: "f1", seniorUid: "s1", status: "disconnected",
      createdAt: serverTimestamp(), connectedAt: serverTimestamp(),
      disconnectedAt: serverTimestamp(), disconnectedBy: "f1", updatedAt: serverTimestamp(),
    });
  });
}

function prescriptionRef(store, ownerUid, id) {
  return doc(store, "elderlyProfiles", ownerUid, "prescriptions", id);
}

function chunkRef(store, ownerUid, id, index = 0) {
  return doc(store, "elderlyProfiles", ownerUid, "prescriptions", id, "imageChunks",
    String(index).padStart(4, "0"));
}

function prescriptionData(ownerUid, id, uploaderUid, role, source = "camera", imageKind = null) {
  const caregiver = role === "caregiver";
  return {
    ownerUid,
    contentType: "image/jpeg",
    sizeBytes: 3,
    imageChunkCount: 1,
    encoding: "base64",
    uploadedByUid: uploaderUid,
    uploadedByRole: role,
    source,
    ...(imageKind ? { imageKind } : {}),
    width: 1200,
    height: 1800,
    linkedMedicationIds: caregiver ? [] : ["med-1"],
    linkedRequestIds: caregiver ? ["request-1"] : [],
    createdAt: serverTimestamp(),
    status: "uploading",
  };
}

function chunkData(ownerUid, prescriptionId, uploaderUid, index = 0, base64 = "////") {
  return {
    ownerUid,
    prescriptionId,
    uploadedByUid: uploaderUid,
    index,
    base64,
    createdAt: serverTimestamp(),
  };
}

async function createAndActivate(store, ownerUid, id, uploaderUid, role, source = "camera") {
  const parent = prescriptionRef(store, ownerUid, id);
  await assertSucceeds(setDoc(parent, prescriptionData(ownerUid, id, uploaderUid, role, source)));
  await assertSucceeds(setDoc(chunkRef(store, ownerUid, id), chunkData(ownerUid, id, uploaderUid)));
  await assertSucceeds(updateDoc(parent, { status: "active" }));
  return parent;
}

test("Phase 06: owner and connected caregiver can read Firestore prescription image chunks", async () => {
  await seedConnectedPair();

  await createAndActivate(db("s1"), "s1", "owner-image", "s1", "elderly");
  await createAndActivate(db("f1"), "s1", "caregiver-image", "f1", "caregiver", "library");

  const ownerReadsCaregiverChunk = await assertSucceeds(getDoc(chunkRef(db("s1"), "s1", "caregiver-image")));
  const caregiverReadsOwnerChunk = await assertSucceeds(getDoc(chunkRef(db("f1"), "s1", "owner-image")));
  const caregiverListsChunks = await assertSucceeds(getDocs(collection(
    db("f1"), "elderlyProfiles", "s1", "prescriptions", "owner-image", "imageChunks",
  )));
  if (!ownerReadsCaregiverChunk.exists() || !caregiverReadsOwnerChunk.exists() || caregiverListsChunks.size !== 1) {
    throw new Error("Expected the owner and connected caregiver to read the active prescription chunks.");
  }
});


test("Phase 06: medication-photo manifests are readable only by the owner and connected caregiver", async () => {
  await seedConnectedPair();
  const caregiver = db("f1");
  const senior = db("s1");
  const parent = prescriptionRef(caregiver, "s1", "medication-photo");
  await assertSucceeds(setDoc(parent, prescriptionData("s1", "medication-photo", "f1", "caregiver", "camera", "medication")));
  await assertSucceeds(setDoc(
    chunkRef(caregiver, "s1", "medication-photo"),
    chunkData("s1", "medication-photo", "f1"),
  ));
  await assertSucceeds(updateDoc(parent, { status: "active" }));
  const manifest = await assertSucceeds(getDoc(prescriptionRef(senior, "s1", "medication-photo")));
  if (manifest.data().imageKind !== "medication") throw new Error("Expected a medication image manifest.");
  await assertSucceeds(getDoc(chunkRef(senior, "s1", "medication-photo")));
  await assertFails(getDoc(prescriptionRef(db("s2"), "s1", "medication-photo")));
});

test("Phase 06: unrelated and disconnected accounts cannot read prescription metadata or chunks", async () => {
  await seedConnectedPair();
  await createAndActivate(db("s1"), "s1", "private-image", "s1", "elderly");

  await assertFails(getDoc(prescriptionRef(db("s2"), "s1", "private-image")));
  await assertFails(getDoc(chunkRef(db("s2"), "s1", "private-image")));
  await assertFails(getDocs(collection(
    db("s2"), "elderlyProfiles", "s1", "prescriptions", "private-image", "imageChunks",
  )));

  await disconnectCaregiver();
  await assertFails(getDoc(prescriptionRef(db("f1"), "s1", "private-image")));
  await assertFails(getDoc(chunkRef(db("f1"), "s1", "private-image")));
  await assertFails(getDocs(collection(
    db("f1"), "elderlyProfiles", "s1", "prescriptions", "private-image", "imageChunks",
  )));
  await assertSucceeds(getDoc(prescriptionRef(db("s1"), "s1", "private-image")));
  await assertSucceeds(getDoc(chunkRef(db("s1"), "s1", "private-image")));
});

test("Phase 06: incomplete uploads stay private and cannot be activated after disconnect", async () => {
  await seedConnectedPair();
  const family = db("f1");
  const senior = db("s1");
  const parent = prescriptionRef(family, "s1", "staged-image");

  await assertSucceeds(setDoc(parent, prescriptionData("s1", "staged-image", "f1", "caregiver")));
  await assertSucceeds(setDoc(
    chunkRef(family, "s1", "staged-image"),
    chunkData("s1", "staged-image", "f1"),
  ));
  await assertSucceeds(getDoc(chunkRef(family, "s1", "staged-image")));
  await assertFails(getDoc(chunkRef(senior, "s1", "staged-image")));

  await disconnectCaregiver();
  await assertFails(updateDoc(parent, { status: "active" }));

  // The uploader can remove only their own incomplete staging archive, even
  // after the family connection has been disconnected.
  await assertSucceeds(deleteDoc(chunkRef(family, "s1", "staged-image")));
  await assertSucceeds(deleteDoc(parent));
  const removedManifest = await assertSucceeds(getDoc(prescriptionRef(senior, "s1", "staged-image")));
  if (removedManifest.exists()) throw new Error("Expected the incomplete upload manifest to be removed.");
});

test("Phase 06: chunk schema, size limits, and active archive immutability are enforced", async () => {
  await seedConnectedPair();
  const owner = db("s1");
  const stranger = db("f2");
  const parent = prescriptionRef(owner, "s1", "validated-image");

  await assertFails(setDoc(
    prescriptionRef(stranger, "s1", "forged-image"),
    prescriptionData("s1", "forged-image", "f2", "caregiver"),
  ));
  await assertSucceeds(setDoc(parent, prescriptionData("s1", "validated-image", "s1", "elderly")));

  await assertFails(setDoc(
    chunkRef(owner, "s1", "validated-image"),
    chunkData("s1", "validated-image", "s1", 0, "A".repeat(716804)),
  ));
  await assertFails(setDoc(
    chunkRef(owner, "s1", "validated-image", 1),
    chunkData("s1", "validated-image", "s1", 1),
  ));

  const validChunk = chunkRef(owner, "s1", "validated-image");
  await assertSucceeds(setDoc(validChunk, chunkData("s1", "validated-image", "s1")));
  await assertFails(updateDoc(parent, { status: "active", sizeBytes: 4 }));
  await assertSucceeds(updateDoc(parent, { status: "active" }));

  await assertFails(updateDoc(validChunk, { base64: "AAAA" }));
  await assertFails(deleteDoc(validChunk));
  await assertFails(deleteDoc(parent));
});
