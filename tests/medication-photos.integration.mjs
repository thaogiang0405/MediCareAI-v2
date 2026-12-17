import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, before, beforeEach, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, collectionGroup, doc, getDocFromServer, getDocsFromServer, serverTimestamp, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { buildDoses } from "../src/features/medication/schedule.ts";

// Use the app's writer and reader with real Firestore Emulator clients.
const services = { auth: { currentUser: null }, db: null, storage: null };
globalThis.medicationPhotoTestServices = services;
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/firebase") {
      return next("data:text/javascript,export const services = globalThis.medicationPhotoTestServices;", context);
    }
    if (specifier.startsWith("@/")) return next(new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url).href, context);
    if (specifier.startsWith("./") && context.parentURL?.endsWith(".ts") && !specifier.endsWith(".ts")) {
      return next(specifier + ".ts", context);
    }
    return next(specifier, context);
  },
});
const { saveMedication } = await import("../src/features/medication/medication.ts");
const { loadMedicationPhoto, medicationPhotoReference, prepareMedicationPhoto, writeMedicationPhoto } =
  await import("../src/features/medication/medicationPhotoStorage.ts");
hook.deregister();

const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDxqiiivuz+VD//2Q==", "base64");

function imageInput(source, segments = 0, marker = 65) {
  // Valid JPEG comment segments cross chunk boundaries without relying on a device image.
  const comment = Buffer.alloc(60004, marker);
  comment.writeUInt16BE(0xfffe, 0);
  comment.writeUInt16BE(60002, 2);
  const bytes = Buffer.concat([jpeg.subarray(0, 2), ...Array(segments).fill(comment), jpeg.subarray(2)]);
  return { kind: "replace", source, base64: bytes.toString("base64"), uri: "" };
}

const owner = { uid: "s1" };
const profile = { uid: "s1", role: "senior" };
const draft = name => ({
  name, strengthText: "", dosage: "1", dosageUnit: "viên", dosageForm: "tablet",
  frequency: 1, intakeTimes: ["08:00"], startDate: "", endDate: "", directionsText: "", notes: "",
});
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-medicare-ai",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});
after(async () => { await env?.cleanup(); delete globalThis.medicationPhotoTestServices; });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await Promise.all([["s1", "elderly"], ["s2", "elderly"], ["f1", "caregiver"]].map(([uid, primaryRole]) =>
      setDoc(doc(db, "users", uid), {
        uid, displayName: uid, primaryRole, roles: { elderly: primaryRole === "elderly", caregiver: primaryRole === "caregiver" },
        locale: "vi", timeZone: "Asia/Ho_Chi_Minh", onboardingCompleted: true,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      })));
    await setDoc(doc(db, "connectionPairs", "f1", "seniors", "s1"), { status: "connected", connectionId: "ABCD2345" });
    await setDoc(doc(db, "connections", "ABCD2345"), { status: "connected", familyUid: "f1", seniorUid: "s1" });
  });
  asUser("s1");
});

function asUser(uid) {
  services.auth.currentUser = { uid };
  services.db = env.authenticatedContext(uid).firestore();
  return services.db;
}
const medications = db => collection(db, "elderlyProfiles", "s1", "medications");
const medication = (db, id) => doc(medications(db), id);
const manifest = (db, med, id) => doc(medication(db, med), "images", id);
const chunk = (db, med, id, index = "0000") => doc(manifest(db, med, id), "chunks", index);

async function readRecords(db) {
  const records = await getDocsFromServer(medications(db));
  return records.docs.map(item => ({ ...item.data(), id: item.id, photo: medicationPhotoReference("s1", item.id, item.data()) }));
}

test("camera and library write different Firestore photos for two doses at the same time; a fresh session restores both", async () => {
  const images = [imageInput("camera", 9), imageInput("library")];
  const names = ["Thuốc A", "Thuốc B"];
  for (const [index, source] of images.entries()) await saveMedication(owner, profile, "s1", null, draft(names[index]), source);

  const differentDevice = asUser("s1");
  const records = await readRecords(differentDevice);
  const doses = buildDoses(records, "2026-12-17");
  assert.equal(doses.length, 2);
  for (const [index, name] of names.entries()) {
    const record = records.find(item => item.name === name);
    assert.equal(record.base64, undefined);
    assert.equal(record.imageStoragePath, undefined);
    assert.equal(record.image.imageSource, "firestore");
    const dose = doses.find(item => item.id === "dose_2026-12-17_08:00_" + record.id);
    assert.deepEqual(dose.medication.photo, record.photo);
    const metadata = (await getDocFromServer(manifest(differentDevice, record.id, record.photo.id))).data();
    assert.equal(metadata.source, images[index].source);
    assert.equal(metadata.imageChunkCount, index === 0 ? 2 : 1);
    assert.equal(await loadMedicationPhoto("s1", "s1", record.id, dose.medication.photo), "data:image/jpeg;base64," + images[index].base64);
  }
  assert.notEqual(records[0].photo.id, records[1].photo.id);
});

test("preserving, replacing and deleting a two-chunk photo are atomic with the existing medication", async () => {
  await saveMedication(owner, profile, "s1", null, draft("Giữ ảnh"));
  const [withoutPhoto] = await readRecords(services.db);
  assert.equal(withoutPhoto.photo, null);
  await saveMedication(owner, profile, "s1", withoutPhoto, draft("Giữ ảnh"), imageInput("camera", 17));
  const [initial] = await readRecords(services.db);
  const oldId = initial.photo.id;
  await saveMedication(owner, profile, "s1", initial, { ...draft("Giữ ảnh"), notes: "Đã chỉnh" });
  const [edited] = await readRecords(services.db);
  assert.equal(edited.photo.id, oldId);
  const newPhoto = imageInput("library", 17, 66);
  await saveMedication(owner, profile, "s1", edited, draft("Giữ ảnh"), newPhoto);
  const [replaced] = await readRecords(services.db);
  assert.notEqual(replaced.photo.id, oldId);
  assert.equal(await loadMedicationPhoto("s1", "s1", replaced.id, replaced.photo), "data:image/jpeg;base64," + newPhoto.base64);
  await saveMedication(owner, profile, "s1", replaced, draft("Giữ ảnh"), { kind: "remove" });
  const [removed] = await readRecords(services.db);
  assert.equal(removed.photo, null);
  assert.equal(removed.id, initial.id);
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    for (const photo of [oldId, replaced.photo.id]) {
      assert.equal((await getDocFromServer(manifest(db, initial.id, photo))).exists(), false);
      assert.equal((await getDocsFromServer(collection(manifest(db, initial.id, photo), "chunks"))).empty, true);
    }
  });
});

for (const { name, hadPhoto, action } of [
  { name: "a stale deletion", hadPhoto: true, action: "remove" },
  { name: "a stale replacement", hadPhoto: true, action: "replace" },
  { name: "a stale first photo", hadPhoto: false, action: "replace" },
]) {
  test(name + " preserves the photo and medication saved by another device", async () => {
    const sessionA = services.db;
    const draftA = draft("Thuốc đang chỉnh sửa");
    const otherPhoto = imageInput("camera");
    await saveMedication(owner, profile, "s1", null, draftA, hadPhoto ? imageInput("camera", 9) : undefined);
    await saveMedication(owner, profile, "s1", null, draft("Thuốc cùng giờ"), otherPhoto);
    const openedInA = (await readRecords(sessionA)).find(record => record.name === draftA.name);
    const expectedImageId = openedInA.photo?.id ?? null;
    assert.equal(expectedImageId !== null, hadPhoto);

    const sessionB = asUser("s1");
    const openedInB = (await readRecords(sessionB)).find(record => record.id === openedInA.id);
    const photoB = imageInput("library", 9, 66);
    await saveMedication(owner, profile, "s1", openedInB, {
      ...draftA, name: "Tên đã lưu trên máy B", dosage: "2", notes: "Đã cập nhật trên máy B",
    }, photoB);
    const recordsAfterB = await readRecords(sessionB);
    const savedByB = recordsAfterB.find(record => record.id === openedInA.id);
    const otherMedication = recordsAfterB.find(record => record.id !== openedInA.id);
    assert.notEqual(savedByB.photo.id, expectedImageId);

    services.db = sessionA;
    const staleChange = action === "remove" ? { kind: "remove" } : imageInput("camera", 9, 67);
    await assert.rejects(saveMedication(owner, profile, "s1", openedInA, draftA, staleChange), {
      code: "medication-photo-conflict",
    });

    const recordsAfterA = await readRecords(sessionA);
    assert.deepEqual(recordsAfterA, recordsAfterB);
    assert.equal((await getDocFromServer(manifest(sessionA, savedByB.id, savedByB.photo.id))).data().status, "active");
    assert.equal(await loadMedicationPhoto("s1", "s1", savedByB.id, savedByB.photo), "data:image/jpeg;base64," + photoB.base64);
    assert.equal(await loadMedicationPhoto("s1", "s1", otherMedication.id, otherMedication.photo), "data:image/jpeg;base64," + otherPhoto.base64);
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      assert.equal((await getDocsFromServer(collectionGroup(db, "images"))).size, 2);
      assert.equal((await getDocsFromServer(collectionGroup(db, "chunks"))).size, 3);
    });
  });
}

test("a rejected save preserves the previous photo and medication and leaves no partial archive", async () => {
  const previous = imageInput("camera", 9);
  await saveMedication(owner, profile, "s1", null, draft("Ảnh ban đầu"), previous);
  const [initial] = await readRecords(services.db);
  // The server rejects this manifest after all writes are built.
  await assertFails(saveMedication(owner, profile, "s1", initial, draft("Tên mới"), imageInput("invalid", 9)));
  await assertFails(saveMedication(owner, profile, "s1", null, draft("Không được tạo"), imageInput("invalid")));
  const records = await readRecords(services.db);
  assert.equal(records.length, 1);
  assert.equal(records[0].revision, initial.revision);
  assert.equal(records[0].name, initial.name);
  assert.deepEqual(records[0].photo, initial.photo);
  assert.equal(await loadMedicationPhoto("s1", "s1", initial.id, initial.photo), "data:image/jpeg;base64," + previous.base64);
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    assert.equal((await getDocsFromServer(collectionGroup(db, "images"))).size, 1);
    assert.equal((await getDocsFromServer(collectionGroup(db, "chunks"))).size, 2);
  });
});

test("connected caregiver can reconstruct the photo, disconnected and anonymous clients cannot read its chunks", async () => {
  const input = imageInput("library", 9);
  await saveMedication(owner, profile, "s1", null, draft("Thuốc"), input);
  const [record] = await readRecords(services.db);
  const caregiverDb = asUser("f1");
  const fileChunk = chunk(caregiverDb, record.id, record.photo.id);
  await assertSucceeds(getDocFromServer(fileChunk));
  assert.equal(await loadMedicationPhoto("f1", "s1", record.id, record.photo), "data:image/jpeg;base64," + input.base64);
  await assertFails(updateDoc(fileChunk, { base64: input.base64 }));
  await assertFails(getDocFromServer(chunk(env.unauthenticatedContext().firestore(), record.id, record.photo.id)));
  await assertFails(getDocFromServer(chunk(env.authenticatedContext("s2").firestore(), record.id, record.photo.id)));

  await env.withSecurityRulesDisabled(context =>
    updateDoc(doc(context.firestore(), "connectionPairs", "f1", "seniors", "s1"), { status: "disconnected" }));
  await assertFails(getDocFromServer(fileChunk));
  await assertFails(getDocFromServer(manifest(caregiverDb, record.id, record.photo.id)));
  await assert.rejects(loadMedicationPhoto("f1", "s1", record.id, record.photo), { code: "permission-denied" });
});

test("Rules reject incomplete, unlinked, forged, or mutable archives and direct Base64 fields on medications", async () => {
  await saveMedication(owner, profile, "s1", null, draft("Có ảnh"), imageInput("library"));
  await saveMedication(owner, profile, "s1", null, draft("Không ảnh"));
  const records = await readRecords(services.db);
  const existing = records.find(item => item.photo);
  const empty = records.find(item => !item.photo);
  const db = services.db;
  const ref = medication(db, empty.id);
  const update = fields => ({ ...fields, updatedAt: serverTimestamp(), revision: empty.revision + 1 });

  await assertFails(updateDoc(ref, update({ image: { ...existing.image, imageUpdatedAt: serverTimestamp() } })));
  await assertFails(updateDoc(ref, update({ base64: jpeg.toString("base64") })));
  await assertFails(updateDoc(ref, update({ imageStoragePath: "file:///med-photo.jpg" })));
  await assertFails(updateDoc(chunk(db, existing.id, existing.photo.id), { base64: jpeg.toString("base64") }));
  await assertFails(loadMedicationPhoto("s1", "s1", empty.id, existing.photo));

  for (const defect of ["missing-chunk", "wrong-medicationId", "no-link"]) {
    const batch = writeBatch(db);
    const prepared = prepareMedicationPhoto(ref, imageInput("camera", 9));
    const writer = {
      set(target, data) {
        if (defect === "missing-chunk" && target.id === "0001") return;
        batch.set(target, defect === "wrong-medicationId" && target.id === "0000"
          ? { ...data, medicationId: existing.id } : data);
      },
    };
    const image = writeMedicationPhoto(writer, "s1", empty.id, prepared);
    if (defect !== "no-link") batch.update(ref, update({ image }));
    await assertFails(batch.commit());
  }
  await assert.rejects(saveMedication(owner, profile, "s1", empty, draft("Không ảnh"), imageInput("library", 18)),
    /medication-photo-size/);
  assert.equal((await getDocFromServer(ref)).data().image, undefined);
});
