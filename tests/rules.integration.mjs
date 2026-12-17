import { before, after, beforeEach, test } from "node:test";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from "@firebase/rules-unit-testing";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
  writeBatch,
  runTransaction,
  query,
  where,
  collection,
  getDocs,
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

const db = uid =>
  env.authenticatedContext(uid, { email: uid + "@example.com" }).firestore();

const profileData = (uid, primaryRole = "elderly", displayName = "Nguyễn Văn An") => ({
  uid,
  displayName,
  phoneNumber: "0912345678",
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

const userRef = (firestore, uid) => doc(firestore, "users", uid);

test("owner creates and reads elderly and caregiver profiles", async () => {
  for (const [uid, role] of [
    ["elderly-user", "elderly"],
    ["caregiver-user", "caregiver"],
  ]) {
    const firestore = db(uid);
    await assertSucceeds(setDoc(userRef(firestore, uid), profileData(uid, role)));
    const snapshot = await assertSucceeds(getDoc(userRef(firestore, uid)));
    if (!snapshot.exists() || snapshot.data().primaryRole !== role) {
      throw new Error("Expected the created profile to be readable by its owner.");
    }
  }
});


test("new profiles require a valid phone; legacy profiles can add one from the app", async () => {
  const missingPhone = profileData("missing-phone");
  delete missingPhone.phoneNumber;
  await assertFails(setDoc(userRef(db("missing-phone"), "missing-phone"), missingPhone));

  await assertFails(setDoc(userRef(db("invalid-phone"), "invalid-phone"), {
    ...profileData("invalid-phone"),
    phoneNumber: "call-me",
  }));

  const legacyProfile = profileData("legacy-user");
  delete legacyProfile.phoneNumber;
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(userRef(context.firestore(), "legacy-user"), legacyProfile);
  });

  const legacyStore = db("legacy-user");
  await assertSucceeds(getDoc(userRef(legacyStore, "legacy-user")));
  await assertFails(updateDoc(userRef(legacyStore, "legacy-user"), {
    phoneNumber: "not-a-phone",
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(userRef(legacyStore, "legacy-user"), {
    phoneNumber: "0912345678",
    updatedAt: serverTimestamp(),
  }));
  const updated = await assertSucceeds(getDoc(userRef(legacyStore, "legacy-user")));
  assertEqual(updated.data().phoneNumber, "0912345678");
});

test("anonymous users cannot read or create profiles", async () => {
  const firestore = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(userRef(firestore, "elderly-user")));
  await assertFails(
    setDoc(userRef(firestore, "elderly-user"), profileData("elderly-user")),
  );
});

test("users cannot read, update, or create another user's profile", async () => {
  await assertSucceeds(
    setDoc(userRef(db("owner"), "owner"), profileData("owner")),
  );

  const other = db("other");
  await assertFails(getDoc(userRef(other, "owner")));
  await assertFails(
    updateDoc(userRef(other, "owner"), {
      displayName: "Tên khác",
      updatedAt: serverTimestamp(),
    }),
  );
  await assertFails(
    setDoc(userRef(other, "someone-else"), profileData("someone-else")),
  );
});

test("profile schema rejects invalid roles, mismatched role flags, and extra fields", async () => {
  const firestore = db("owner");

  await assertFails(
    setDoc(userRef(firestore, "owner"), profileData("owner", "admin")),
  );
  await assertFails(
    setDoc(userRef(firestore, "owner"), {
      ...profileData("owner"),
      roles: { elderly: false, caregiver: true },
    }),
  );
  await assertFails(
    setDoc(userRef(firestore, "owner"), {
      ...profileData("owner"),
      email: "owner@example.com",
    }),
  );
  await assertFails(
    setDoc(userRef(firestore, "owner"), {
      ...profileData("owner"),
      password: "not-allowed",
    }),
  );
  await assertFails(
    setDoc(userRef(firestore, "owner"), {
      ...profileData("owner"),
      displayName: "A",
    }),
  );
});

test("owner can update display name but cannot change role or delete profile", async () => {
  const firestore = db("owner");
  const profile = userRef(firestore, "owner");

  await assertSucceeds(setDoc(profile, profileData("owner")));
  await assertSucceeds(
    updateDoc(profile, {
      displayName: "Nguyễn Thị Bình",
      updatedAt: serverTimestamp(),
    }),
  );

  await assertFails(
    updateDoc(profile, {
      primaryRole: "caregiver",
      roles: { elderly: false, caregiver: true },
      updatedAt: serverTimestamp(),
    }),
  );
  await assertFails(
    updateDoc(profile, {
      email: "new@example.com",
      updatedAt: serverTimestamp(),
    }),
  );
  await assertFails(deleteDoc(profile));
  await assertFails(getDocs(collection(firestore, "users")));
});

test("only an elderly owner can read their own medication path", async () => {
  const elderly = db("elderly-user");
  const caregiver = db("caregiver-user");

  await assertSucceeds(
    setDoc(
      userRef(elderly, "elderly-user"),
      profileData("elderly-user", "elderly"),
    ),
  );
  await assertSucceeds(
    setDoc(
      userRef(caregiver, "caregiver-user"),
      profileData("caregiver-user", "caregiver"),
    ),
  );

  await assertSucceeds(
    getDoc(doc(elderly, "elderlyProfiles", "elderly-user", "medications", "m1")),
  );
  await assertFails(
    getDoc(doc(caregiver, "elderlyProfiles", "caregiver-user", "medications", "m1")),
  );
  await assertFails(
    getDoc(doc(caregiver, "elderlyProfiles", "elderly-user", "medications", "m1")),
  );
});

test("caregiver, invite, and unknown collections remain denied", async () => {
  const firestore = db("owner");

  await assertFails(getDoc(doc(firestore, "caregiverProfiles", "owner")));
  await assertFails(getDoc(doc(firestore, "caregiverInvites", "invite-1")));
  await assertFails(getDoc(doc(firestore, "unknownCollection", "document-1")));
});


const assertEqual = (actual, expected) => {
  if (actual !== expected) throw new Error("Expected " + expected + ", got " + actual);
};
const names = { f1: "Nguyễn Thị Bình", f2: "Trần Thị Hoa", s1: "Nguyễn Văn An", s2: "Trần Văn Nam", s3: "Lê Văn Minh" };
async function seedUsers() {
  await env.withSecurityRulesDisabled(async c => {
    for (const [uid, name] of Object.entries(names)) {
      await setDoc(userRef(c.firestore(), uid), profileData(uid, uid.startsWith("f") ? "caregiver" : "elderly", name));
    }
  });
}
const pairRef = (store, f, s) => doc(store, "connectionPairs", f, "seniors", s);
const inviteRef = (store, code) => doc(store, "connectionInvites", code);
const slotRef = (store, f) => doc(store, "connectionInviteSlots", f);
const connRef = (store, code) => doc(store, "connections", code);
const unused = () => ({ status: "active", createdAt: serverTimestamp(), updatedAt: serverTimestamp(), usedBy: null, usedAt: null, connectionId: null });
const consumed = (s, code) => ({ status: "used", usedBy: s, usedAt: serverTimestamp(), connectionId: code, updatedAt: serverTimestamp() });

function issue(f, code, actor = f) {
  const store = db(actor);
  return runTransaction(store, async tx => {
    const slot = await tx.get(slotRef(store, f));
    if (slot.exists() && slot.data().status === "active") {
      tx.update(inviteRef(store, slot.data().inviteCode), { status: "revoked", updatedAt: serverTimestamp() });
    }
    tx.set(inviteRef(store, code), { familyUid: f, familyDisplayName: names[f], ...unused() });
    tx.set(slotRef(store, f), { familyUid: f, inviteCode: code, ...unused() });
  });
}
function stageConnect(tx, store, f, s, code) {
  tx.set(connRef(store, code), { familyUid: f, seniorUid: s, familyDisplayName: names[f],
    seniorDisplayName: names[s], status: "connected", createdAt: serverTimestamp(),
    connectedAt: serverTimestamp(), disconnectedAt: null, disconnectedBy: null, updatedAt: serverTimestamp() });
  tx.update(inviteRef(store, code), consumed(s, code));
  tx.update(slotRef(store, f), consumed(s, code));
  tx.set(pairRef(store, f, s), { connectionId: code, status: "connected", updatedAt: serverTimestamp() });
}
function connect(f, s, code, actor = s) {
  const store = db(actor);
  return runTransaction(store, async tx => {
    await tx.get(inviteRef(store, code));
    await tx.get(pairRef(store, f, s));
    stageConnect(tx, store, f, s, code);
  });
}
// Deliberately skip client checks to test the server's invariants.
function forceConnect(f, s, code, actor = s) {
  const store = db(actor);
  const batch = writeBatch(store);
  stageConnect(batch, store, f, s, code);
  return batch.commit();
}
function disconnect(f, s, code, actor) {
  const store = db(actor);
  return runTransaction(store, async tx => {
    await tx.get(connRef(store, code));
    tx.update(connRef(store, code), { status: "disconnected", disconnectedAt: serverTimestamp(),
      disconnectedBy: actor, updatedAt: serverTimestamp() });
    tx.update(pairRef(store, f, s), { status: "disconnected", updatedAt: serverTimestamp() });
  });
}
async function active(uid) {
  const store = db(uid);
  const field = uid.startsWith("f") ? "familyUid" : "seniorUid";
  const snap = await assertSucceeds(getDocs(query(collection(store, "connections"), where(field, "==", uid))));
  return snap.docs.filter(d => d.data().status === "connected").map(d => d.id).sort().join(",");
}


test("only active connected participants can read each other's profile phone number", async () => {
  await seedUsers();

  await assertFails(getDoc(userRef(db("s1"), "f1")));
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));

  const seniorReadingFamily = await assertSucceeds(getDoc(userRef(db("s1"), "f1")));
  assertEqual(seniorReadingFamily.data().phoneNumber, "0912345678");
  const familyReadingSenior = await assertSucceeds(getDoc(userRef(db("f1"), "s1")));
  assertEqual(familyReadingSenior.data().phoneNumber, "0912345678");

  await assertFails(getDoc(userRef(db("f2"), "f1")));
  await assertSucceeds(disconnect("f1", "s1", "ABCD2345", "f1"));
  await assertFails(getDoc(userRef(db("s1"), "f1")));
});

const emergencyContactRef = (store, uid) => doc(store, "emergencyContacts", uid);
const emergencyContactData = (uid, familyUid, connectionId) => ({
  ownerUid: uid,
  contactUid: familyUid,
  connectionId,
  contactName: names[familyUid],
  updatedAt: serverTimestamp(),
});

test("only the elderly owner can save an active connected family member as emergency contact", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));

  const senior = db("s1");
  const reference = emergencyContactRef(senior, "s1");
  const empty = await assertSucceeds(getDoc(reference));
  if (empty.exists()) throw new Error("Expected no emergency contact before setup.");
  await assertSucceeds(setDoc(reference, emergencyContactData("s1", "f1", "ABCD2345")));
  const saved = await assertSucceeds(getDoc(reference));
  assertEqual(saved.data().contactName, names.f1);
  if ("phoneNumber" in saved.data()) throw new Error("Emergency contact must not duplicate the profile phone number.");

  await assertFails(getDoc(emergencyContactRef(db("f1"), "s1")));
  await assertFails(getDoc(emergencyContactRef(db("s3"), "s1")));
  await assertFails(setDoc(
    emergencyContactRef(db("f1"), "s1"),
    emergencyContactData("s1", "f1", "ABCD2345"),
  ));
});

test("emergency contact requires the connected relative to have a valid profile phone", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));

  const senior = db("s1");
  const reference = emergencyContactRef(senior, "s1");

  const legacyFamilyProfile = profileData("f1", "caregiver", names.f1);
  delete legacyFamilyProfile.phoneNumber;
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(userRef(context.firestore(), "f1"), legacyFamilyProfile);
  });

  await assertFails(setDoc(reference, emergencyContactData("s1", "f1", "ABCD2345")));
  await assertSucceeds(updateDoc(userRef(db("f1"), "f1"), {
    phoneNumber: "0912345678",
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(reference, emergencyContactData("s1", "f1", "ABCD2345")));

  await assertFails(setDoc(reference, emergencyContactData("s1", "f2", "EFGH6789")));
  await assertSucceeds(disconnect("f1", "s1", "ABCD2345", "f1"));
  await assertFails(setDoc(reference, emergencyContactData("s1", "f1", "ABCD2345")));
});

test("family creates a code using actual client transaction reads; senior can preview, others cannot list", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1","ABCD2345"));
  assertEqual((await assertSucceeds(getDoc(inviteRef(db("s1"),"ABCD2345")))).data().familyDisplayName,names.f1);
  await assertFails(getDoc(inviteRef(db("f2"),"ABCD2345")));
  await assertFails(getDocs(collection(db("s1"),"connectionInvites")));
  await assertFails(issue("s1","EFGH6789"));
  await assertFails(forceConnect("f1","s1","ABCD2345","f1"));
});
test("many-to-many: two caregivers for one senior and one caregiver for two seniors", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1","ABCD2345"));
  await assertSucceeds(connect("f1","s1","ABCD2345"));
  await assertSucceeds(issue("f2","EFGH6789"));
  await assertSucceeds(connect("f2","s1","EFGH6789"));
  await assertSucceeds(issue("f1","JKLM2345"));
  await assertSucceeds(connect("f1","s2","JKLM2345"));
  assertEqual(await active("s1"),"ABCD2345,EFGH6789");
  assertEqual(await active("f1"),"ABCD2345,JKLM2345");
  assertEqual(await active("s2"),"JKLM2345");
  assertEqual(await active("f2"),"EFGH6789");
});
test("duplicate pair and consumed code cannot be accepted, even with direct writes", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1","ABCD2345"));
  await assertSucceeds(connect("f1","s1","ABCD2345"));
  await assertFails(forceConnect("f1","s2","ABCD2345"));
  await assertFails(getDoc(inviteRef(db("s2"),"ABCD2345")));
  await assertSucceeds(issue("f1","EFGH6789"));
  await assertFails(forceConnect("f1","s1","EFGH6789"));
  assertEqual((await assertSucceeds(getDoc(inviteRef(db("f1"),"EFGH6789")))).data().status,"active");
  await assertSucceeds(connect("f1","s2","EFGH6789"));
});
test("either side disconnects exactly one pair; reconnect preserves previous history", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1","ABCD2345"));
  await assertSucceeds(connect("f1","s1","ABCD2345"));
  await assertSucceeds(issue("f2","EFGH6789"));
  await assertSucceeds(connect("f2","s1","EFGH6789"));
  await assertSucceeds(issue("f1","JKLM2345"));
  await assertSucceeds(connect("f1","s2","JKLM2345"));
  await assertSucceeds(disconnect("f1","s1","ABCD2345","s1"));
  assertEqual(await active("s1"),"EFGH6789");
  assertEqual(await active("f1"),"JKLM2345");
  await assertSucceeds(issue("f1","NPQR6789"));
  await assertSucceeds(connect("f1","s1","NPQR6789"));
  assertEqual(await active("s1"),"EFGH6789,NPQR6789");
  await assertSucceeds(disconnect("f1","s1","NPQR6789","f1"));
  assertEqual(await active("f1"),"JKLM2345");
  assertEqual(await active("s1"),"EFGH6789");
  assertEqual((await assertSucceeds(getDoc(connRef(db("s1"),"ABCD2345")))).data().disconnectedBy,"s1");
  assertEqual((await assertSucceeds(getDoc(connRef(db("f1"),"NPQR6789")))).data().disconnectedBy,"f1");
});
test("unrelated users cannot read/list/write pair, history, profiles or health records", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1","ABCD2345"));
  await assertSucceeds(connect("f1","s1","ABCD2345"));
  const stranger = db("s3");
  await assertFails(getDoc(connRef(stranger,"ABCD2345")));
  await assertFails(getDoc(pairRef(stranger,"f1","s1")));
  await assertFails(getDocs(query(collection(stranger,"connections"),where("familyUid","==","f1"))));
  await assertFails(getDocs(collection(db("f1"),"connections")));
  await assertSucceeds(getDoc(userRef(db("f1"),"s1")));
  await assertFails(getDoc(userRef(db("f2"),"s1")));
  await assertFails(getDoc(doc(db("f2"),"elderlyProfiles","s1","medications","m1")));
  await assertFails(disconnect("f1","s1","ABCD2345","s3"));
  await assertFails(setDoc(pairRef(db("s1"),"f2","s1"),{ connectionId:"ABCD2345",status:"connected",updatedAt:serverTimestamp() }));
  await assertFails(setDoc(pairRef(db("s1"),"f1","s3"),{ connectionId:"ABCD2345",status:"connected",updatedAt:serverTimestamp() }));
  await assertFails(updateDoc(connRef(db("s1"),"ABCD2345"),{ familyUid:"f2",updatedAt:serverTimestamp() }));
  await assertFails(updateDoc(connRef(db("s1"),"ABCD2345"),{ status:"disconnected",disconnectedAt:serverTimestamp(),disconnectedBy:"s1",updatedAt:serverTimestamp() }));
  await assertFails(updateDoc(pairRef(db("s1"),"f1","s1"),{ status:"disconnected",updatedAt:serverTimestamp() }));
});
test("replacement invalidates old code and collision cannot overwrite another invite", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1","ABCD2345"));
  await assertFails(issue("f2","ABCD2345"));
  await assertSucceeds(issue("f1","EFGH6789"));
  await assertFails(getDoc(inviteRef(db("s1"),"ABCD2345")));
  await assertFails(forceConnect("f1","s1","ABCD2345"));
  await assertSucceeds(connect("f1","s1","EFGH6789"));
});
test("expired code is denied by server time without waiting 15 minutes", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1","ABCD2345"));
  await env.withSecurityRulesDisabled(async c => {
    const store = c.firestore();
    const past = Timestamp.fromMillis(Date.now()-16*60000);
    await updateDoc(inviteRef(store,"ABCD2345"),{createdAt:past});
    await updateDoc(slotRef(store,"f1"),{createdAt:past});
  });
  await assertFails(getDoc(inviteRef(db("s1"),"ABCD2345")));
  await assertFails(forceConnect("f1","s1","ABCD2345"));
});
test("concurrent acceptance allows exactly one senior per invite", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1","ABCD2345"));
  const results = await Promise.allSettled([forceConnect("f1","s1","ABCD2345"),forceConnect("f1","s2","ABCD2345")]);
  assertEqual(results.filter(r => r.status === "fulfilled").length,1);
  assertEqual(await active("f1"),"ABCD2345");
});
test("partial connection or invite writes cannot bypass atomic workflow", async () => {
  await seedUsers();
  const store = db("f1");
  await assertFails(setDoc(inviteRef(store,"ABCD2345"),{familyUid:"f1",familyDisplayName:names.f1,...unused()}));
  await assertSucceeds(issue("f1","ABCD2345"));
  await assertFails(updateDoc(inviteRef(db("s1"),"ABCD2345"),consumed("s1","ABCD2345")));
  await assertFails(setDoc(pairRef(db("s1"),"f1","s1"),{connectionId:"ABCD2345",status:"connected",updatedAt:serverTimestamp()}));
});


function medicationData(uid, actor) {
  return {
    ownerUid: uid,
    name: "Paracetamol",
    strengthText: "500 mg",
    dosage: "1",
    dosageUnit: "viên",
    dosageForm: "tablet",
    frequency: 2,
    intakeTimes: ["08:30", "20:00"],
    directionsText: "Theo chỉ định của bác sĩ.",
    startDate: "2026-11-27",
    endDate: "",
    notes: "",
    imageId: null,
    status: "active",
    createdByUid: actor,
    updatedByUid: actor,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    deletedAt: null,
    revision: 1,
  };
}

test("Phase 04: senior can create, update and soft-delete a medication", async () => {
  await seedUsers();
  const store = db("s1");
  const ref = doc(store, "elderlyProfiles", "s1", "medications", "med-1");
  const legacyMedication = medicationData("s1", "s1");
  delete legacyMedication.imageId;
  await assertSucceeds(setDoc(ref, legacyMedication));
  await assertSucceeds(updateDoc(ref, {
    imageId: "medication-photo-1",
    updatedByUid: "s1",
    updatedAt: serverTimestamp(),
    revision: 2,
  }));
  await assertSucceeds(updateDoc(ref, {
    dosage: "2",
    updatedByUid: "s1",
    updatedAt: serverTimestamp(),
    revision: 3,
  }));
  await assertSucceeds(updateDoc(ref, {
    status: "deleted",
    deletedAt: serverTimestamp(),
    updatedByUid: "s1",
    updatedAt: serverTimestamp(),
    revision: 4,
  }));
  await assertFails(updateDoc(ref, {
    status: "active",
    deletedAt: null,
    updatedByUid: "s1",
    updatedAt: serverTimestamp(),
    revision: 4,
  }));
  await assertFails(deleteDoc(ref));
});

function medicationProposal(overrides = {}) {
  return {
    name: "Paracetamol",
    strengthText: "500 mg",
    dosage: "1",
    dosageUnit: "viên",
    dosageForm: "tablet",
    frequency: 2,
    intakeTimes: ["08:30", "20:00"],
    directionsText: "Theo chỉ định chuyên môn.",
    startDate: "2026-11-27",
    endDate: "",
    notes: "",
    imageId: null,
    ...overrides,
  };
}

function medicationRequestData(ownerUid, requestedByUid, requestType = "update", medicationId = "med-1") {
  return {
    ownerUid,
    medicationId: requestType === "create" ? null : medicationId,
    medicationName: "Paracetamol",
    requestType,
    proposedData: requestType === "create" || requestType === "update" ? medicationProposal() : null,
    requestedByUid,
    reason: "Đề xuất hỗ trợ cập nhật thông tin theo đơn.",
    status: "pending",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    reviewedByUid: null,
    reviewedAt: null,
    reviewNote: "",
  };
}

function medicationIntakeLogData(ownerUid, medicationId, medicationName, actorUid, actorRole) {
  return {
    ownerUid,
    medicationId,
    medicationName,
    recordedByUid: actorUid,
    recordedByRole: actorRole,
    takenAt: serverTimestamp(),
    note: "Đã ghi nhận uống thuốc.",
    createdAt: serverTimestamp(),
  };
}

function medicationNotificationData(
  ownerUid, eventType, medicationId, medicationName,
  actorUid, actorName, actorRole, requestId = null, requestType = null, decision = null,
) {
  return {
    ownerUid,
    eventType,
    medicationId,
    medicationName,
    actorUid,
    actorName,
    actorRole,
    requestId,
    requestType,
    decision,
    createdAt: serverTimestamp(),
  };
}

test("Phase 04: connected caregiver can read medications and submit proposals, but cannot mutate the official list", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));

  const senior = db("s1");
  const caregiver = db("f1");
  const medicationRef = doc(senior, "elderlyProfiles", "s1", "medications", "med-1");
  await assertSucceeds(setDoc(medicationRef, medicationData("s1", "s1")));

  const caregiverMedicationRef = doc(caregiver, "elderlyProfiles", "s1", "medications", "med-1");
  await assertSucceeds(getDoc(caregiverMedicationRef));
  await assertSucceeds(getDocs(collection(caregiver, "elderlyProfiles", "s1", "medications")));

  await assertFails(setDoc(
    doc(caregiver, "elderlyProfiles", "s1", "medications", "caregiver-created"),
    medicationData("s1", "f1"),
  ));
  await assertFails(updateDoc(caregiverMedicationRef, {
    notes: "Người chăm sóc tự sửa trái phép.",
    updatedByUid: "f1",
    updatedAt: serverTimestamp(),
    revision: 2,
  }));
  await assertFails(deleteDoc(caregiverMedicationRef));

  const requestRef = doc(caregiver, "elderlyProfiles", "s1", "medicationRequests", "request-1");
  const proposalWithPhoto = medicationRequestData("s1", "f1");
  proposalWithPhoto.proposedData = medicationProposal({ imageId: "caregiver-medication-photo-1" });
  await assertSucceeds(setDoc(requestRef, proposalWithPhoto));
  await assertSucceeds(getDoc(requestRef));
  await assertSucceeds(getDocs(query(
    collection(caregiver, "elderlyProfiles", "s1", "medicationRequests"),
    where("requestedByUid", "==", "f1"),
  )));
  await assertFails(updateDoc(requestRef, {
    status: "approved",
    reviewedByUid: "f1",
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    reviewNote: "",
  }));
  await assertFails(updateDoc(requestRef, {
    reason: "Người chăm sóc sửa đề xuất đã gửi.",
  }));
  await assertFails(deleteDoc(requestRef));
  await assertFails(getDocs(query(
    collection(caregiver, "elderlyProfiles", "s1", "medicationRequests"),
    where("requestedByUid", "==", "f2"),
  )));

  const ownerRequestRef = doc(senior, "elderlyProfiles", "s1", "medicationRequests", "request-1");
  await assertSucceeds(getDoc(ownerRequestRef));
  await assertSucceeds(getDocs(query(
    collection(senior, "elderlyProfiles", "s1", "medicationRequests"),
    where("ownerUid", "==", "s1"),
  )));
  await assertSucceeds(updateDoc(ownerRequestRef, {
    status: "approved",
    reviewedByUid: "s1",
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    reviewNote: "Đã xem và đồng ý.",
  }));

  await assertFails(getDoc(doc(db("f2"), "elderlyProfiles", "s1", "medications", "med-1")));
  await assertSucceeds(disconnect("f1", "s1", "ABCD2345", "f1"));
  await assertFails(getDoc(caregiverMedicationRef));
  await assertFails(getDoc(requestRef));
  await assertFails(setDoc(
    doc(caregiver, "elderlyProfiles", "s1", "medicationRequests", "after-disconnect"),
    medicationRequestData("s1", "f1", "create", null),
  ));
});

test("Phase 04: owner approval applies a caregiver proposal atomically; rejection leaves the official list unchanged", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));
  await assertSucceeds(issue("f2", "EFGH6789"));
  await assertSucceeds(connect("f2", "s1", "EFGH6789"));

  const senior = db("s1");
  const caregiver = db("f1");
  const caregiverTwo = db("f2");
  const medicationRef = doc(senior, "elderlyProfiles", "s1", "medications", "med-1");
  await assertSucceeds(setDoc(medicationRef, medicationData("s1", "s1")));

  const updateRequestRef = doc(caregiver, "elderlyProfiles", "s1", "medicationRequests", "update-request");
  const ownerUpdateRequestRef = doc(senior, "elderlyProfiles", "s1", "medicationRequests", "update-request");
  await assertSucceeds(setDoc(updateRequestRef, medicationRequestData("s1", "f1", "update", "med-1")));
  await assertSucceeds(runTransaction(senior, async transaction => {
    const requestSnapshot = await transaction.get(ownerUpdateRequestRef);
    const medicationSnapshot = await transaction.get(medicationRef);
    const current = medicationSnapshot.data();
    const proposed = medicationProposal({ dosage: "2", notes: "Người cao tuổi đã duyệt." });
    transaction.update(medicationRef, {
      ...proposed,
      ownerUid: "s1",
      createdByUid: current.createdByUid,
      updatedByUid: "s1",
      status: current.status,
      deletedAt: null,
      createdAt: current.createdAt,
      updatedAt: serverTimestamp(),
      revision: current.revision + 1,
    });
    transaction.update(ownerUpdateRequestRef, {
      status: "approved",
      reviewedByUid: "s1",
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      reviewNote: "Đã đồng ý.",
    });
    transaction.set(
      doc(senior, "elderlyProfiles", "s1", "medicationNotifications", "review-update-request"),
      medicationNotificationData("s1", "proposal_reviewed", "med-1", "Paracetamol", "s1", names.s1, "elderly", "update-request", "update", "approved"),
    );
    if (!requestSnapshot.exists()) throw new Error("Expected pending request.");
  }));
  const updatedMedication = (await assertSucceeds(getDoc(medicationRef))).data();
  assertEqual(updatedMedication.dosage, "2");
  assertEqual(updatedMedication.revision, 2);
  assertEqual((await assertSucceeds(getDoc(doc(senior, "elderlyProfiles", "s1", "medicationRequests", "update-request")))).data().status, "approved");
  await assertSucceeds(getDoc(doc(caregiver, "elderlyProfiles", "s1", "medicationNotifications", "review-update-request")));
  await assertSucceeds(getDoc(doc(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications", "review-update-request")));

  const createRequestRef = doc(caregiver, "elderlyProfiles", "s1", "medicationRequests", "create-request");
  const ownerCreateRequestRef = doc(senior, "elderlyProfiles", "s1", "medicationRequests", "create-request");
  await assertSucceeds(setDoc(createRequestRef, medicationRequestData("s1", "f1", "create", null)));
  const newMedicationRef = doc(senior, "elderlyProfiles", "s1", "medications", "med-from-request");
  await assertSucceeds(runTransaction(senior, async transaction => {
    const requestSnapshot = await transaction.get(ownerCreateRequestRef);
    transaction.set(newMedicationRef, {
      ...medicationProposal(),
      ownerUid: "s1",
      createdByUid: "s1",
      updatedByUid: "s1",
      status: "active",
      deletedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      revision: 1,
    });
    transaction.update(ownerCreateRequestRef, {
      status: "approved",
      reviewedByUid: "s1",
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      reviewNote: "Đã xem xét và đồng ý.",
    });
    transaction.set(
      doc(senior, "elderlyProfiles", "s1", "medicationNotifications", "review-create-request"),
      medicationNotificationData("s1", "proposal_reviewed", null, "Paracetamol", "s1", names.s1, "elderly", "create-request", "create", "approved"),
    );
    if (!requestSnapshot.exists()) throw new Error("Expected pending create request.");
  }));
  assertEqual((await assertSucceeds(getDoc(newMedicationRef))).data().createdByUid, "s1");
  await assertSucceeds(getDoc(doc(caregiver, "elderlyProfiles", "s1", "medicationNotifications", "review-create-request")));
  await assertSucceeds(getDoc(doc(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications", "review-create-request")));

  const rejectedRequestRef = doc(caregiver, "elderlyProfiles", "s1", "medicationRequests", "rejected-request");
  const ownerRejectedRequestRef = doc(senior, "elderlyProfiles", "s1", "medicationRequests", "rejected-request");
  await assertSucceeds(setDoc(rejectedRequestRef, medicationRequestData("s1", "f1", "update", "med-1")));
  const rejectBatch = writeBatch(senior);
  rejectBatch.update(ownerRejectedRequestRef, {
    status: "rejected",
    reviewedByUid: "s1",
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    reviewNote: "Không đồng ý.",
  });
  rejectBatch.set(
    doc(senior, "elderlyProfiles", "s1", "medicationNotifications", "review-rejected-request"),
    medicationNotificationData("s1", "proposal_reviewed", "med-1", "Paracetamol", "s1", names.s1, "elderly", "rejected-request", "update", "rejected"),
  );
  await assertSucceeds(rejectBatch.commit());
  assertEqual((await assertSucceeds(getDoc(medicationRef))).data().dosage, "2");
  await assertSucceeds(getDoc(doc(caregiver, "elderlyProfiles", "s1", "medicationNotifications", "review-rejected-request")));
  await assertSucceeds(getDoc(doc(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications", "review-rejected-request")));

  const stopRequestRef = doc(caregiver, "elderlyProfiles", "s1", "medicationRequests", "stop-request");
  const ownerStopRequestRef = doc(senior, "elderlyProfiles", "s1", "medicationRequests", "stop-request");
  await assertSucceeds(setDoc(stopRequestRef, medicationRequestData("s1", "f1", "stop", "med-1")));
  await assertSucceeds(runTransaction(senior, async transaction => {
    const requestSnapshot = await transaction.get(ownerStopRequestRef);
    const medicationSnapshot = await transaction.get(medicationRef);
    transaction.update(medicationRef, {
      status: "inactive",
      deletedAt: null,
      updatedByUid: "s1",
      updatedAt: serverTimestamp(),
      revision: medicationSnapshot.data().revision + 1,
    });
    transaction.update(ownerStopRequestRef, {
      status: "approved",
      reviewedByUid: "s1",
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      reviewNote: "Đã duyệt ngừng thuốc.",
    });
    transaction.set(
      doc(senior, "elderlyProfiles", "s1", "medicationNotifications", "approved-stop-proposal"),
      medicationNotificationData("s1", "proposal_reviewed", "med-1", "Paracetamol", "s1", names.s1, "elderly", "stop-request", "stop", "approved"),
    );
    transaction.set(
      doc(senior, "elderlyProfiles", "s1", "medicationNotifications", "approved-stop-history"),
      medicationNotificationData("s1", "medication_stopped", "med-1", "Paracetamol", "s1", names.s1, "elderly"),
    );
    if (!requestSnapshot.exists()) throw new Error("Expected pending stop request.");
  }));
  assertEqual((await assertSucceeds(getDoc(medicationRef))).data().status, "inactive");
  await assertSucceeds(getDoc(doc(caregiver, "elderlyProfiles", "s1", "medicationNotifications", "approved-stop-proposal")));
  await assertSucceeds(getDoc(doc(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications", "approved-stop-proposal")));
  await assertSucceeds(getDoc(doc(caregiver, "elderlyProfiles", "s1", "medicationNotifications", "approved-stop-history")));
  await assertSucceeds(getDoc(doc(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications", "approved-stop-history")));
});

test("Phase 04: caregiver proposals create shared notifications for the owner and every connected caregiver", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));
  await assertSucceeds(issue("f2", "EFGH6789"));
  await assertSucceeds(connect("f2", "s1", "EFGH6789"));

  const senior = db("s1");
  const caregiverOne = db("f1");
  const caregiverTwo = db("f2");
  const requestRef = doc(caregiverOne, "elderlyProfiles", "s1", "medicationRequests", "request-notify");
  const ownerNotificationRef = doc(senior, "elderlyProfiles", "s1", "medicationNotifications", "proposal-request-notify");
  const caregiverNotificationRef = doc(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications", "proposal-request-notify");
  const batch = writeBatch(caregiverOne);
  batch.set(requestRef, medicationRequestData("s1", "f1", "create", null));
  batch.set(doc(caregiverOne, "elderlyProfiles", "s1", "medicationNotifications", "proposal-request-notify"),
    medicationNotificationData("s1", "proposal_submitted", null, "Paracetamol", "f1", names.f1, "caregiver", "request-notify", "create"));
  await assertSucceeds(batch.commit());

  await assertSucceeds(getDoc(ownerNotificationRef));
  await assertSucceeds(getDoc(caregiverNotificationRef));
  await assertSucceeds(getDocs(collection(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications")));
  await assertFails(getDoc(doc(caregiverTwo, "elderlyProfiles", "s1", "medicationRequests", "request-notify")));
  await assertFails(getDocs(collection(db("s3"), "elderlyProfiles", "s1", "medicationNotifications")));

  const fakeBatch = writeBatch(caregiverTwo);
  fakeBatch.set(
    doc(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications", "forged-proposal"),
    medicationNotificationData("s1", "proposal_submitted", null, "Thuốc giả", "f2", names.f2, "caregiver", "missing-request", "create"),
  );
  await assertFails(fakeBatch.commit());

  await assertSucceeds(disconnect("f1", "s1", "ABCD2345", "s1"));
  await assertFails(getDoc(doc(caregiverOne, "elderlyProfiles", "s1", "medicationNotifications", "proposal-request-notify")));
});

test("Phase 04: senior stop and reactivation create shared status history notifications", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));
  await assertSucceeds(issue("f2", "EFGH6789"));
  await assertSucceeds(connect("f2", "s1", "EFGH6789"));

  const senior = db("s1");
  const caregiverOne = db("f1");
  const caregiverTwo = db("f2");
  const medicationRef = doc(senior, "elderlyProfiles", "s1", "medications", "med-1");
  await assertSucceeds(setDoc(medicationRef, medicationData("s1", "s1")));

  const stopBatch = writeBatch(senior);
  stopBatch.update(medicationRef, {
    status: "inactive",
    deletedAt: null,
    updatedByUid: "s1",
    updatedAt: serverTimestamp(),
    revision: 2,
  });
  stopBatch.set(
    doc(senior, "elderlyProfiles", "s1", "medicationNotifications", "stop-med-1"),
    medicationNotificationData("s1", "medication_stopped", "med-1", "Paracetamol", "s1", names.s1, "elderly"),
  );
  await assertSucceeds(stopBatch.commit());
  await assertSucceeds(getDoc(doc(caregiverOne, "elderlyProfiles", "s1", "medicationNotifications", "stop-med-1")));
  await assertSucceeds(getDoc(doc(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications", "stop-med-1")));

  const restoreBatch = writeBatch(senior);
  restoreBatch.update(medicationRef, {
    status: "active",
    deletedAt: null,
    updatedByUid: "s1",
    updatedAt: serverTimestamp(),
    revision: 3,
  });
  restoreBatch.set(
    doc(senior, "elderlyProfiles", "s1", "medicationNotifications", "restore-med-1"),
    medicationNotificationData("s1", "medication_reactivated", "med-1", "Paracetamol", "s1", names.s1, "elderly"),
  );
  await assertSucceeds(restoreBatch.commit());
  await assertSucceeds(getDoc(doc(caregiverOne, "elderlyProfiles", "s1", "medicationNotifications", "restore-med-1")));
  await assertSucceeds(getDoc(doc(caregiverTwo, "elderlyProfiles", "s1", "medicationNotifications", "restore-med-1")));

  const events = await assertSucceeds(getDocs(collection(senior, "elderlyProfiles", "s1", "medicationNotifications")));
  assertEqual(events.size, 2);
  assertEqual((await assertSucceeds(getDoc(medicationRef))).data().status, "active");
});

test("Phase 04: connected caregiver and senior can append immutable medication intake logs", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));

  const senior = db("s1");
  const caregiver = db("f1");
  const medicationRef = doc(senior, "elderlyProfiles", "s1", "medications", "med-1");
  await assertSucceeds(setDoc(medicationRef, medicationData("s1", "s1")));

  const seniorLogRef = doc(senior, "elderlyProfiles", "s1", "medicationIntakeLogs", "senior-log");
  const caregiverLogRef = doc(caregiver, "elderlyProfiles", "s1", "medicationIntakeLogs", "caregiver-log");
  await assertSucceeds(setDoc(seniorLogRef, medicationIntakeLogData("s1", "med-1", "Paracetamol", "s1", "elderly")));
  await assertSucceeds(setDoc(caregiverLogRef, medicationIntakeLogData("s1", "med-1", "Paracetamol", "f1", "caregiver")));

  await assertSucceeds(getDoc(seniorLogRef));
  await assertSucceeds(getDoc(doc(senior, "elderlyProfiles", "s1", "medicationIntakeLogs", "caregiver-log")));
  await assertSucceeds(getDocs(query(
    collection(caregiver, "elderlyProfiles", "s1", "medicationIntakeLogs"),
  )));
  await assertFails(updateDoc(caregiverLogRef, { note: "Sửa lịch sử." }));
  await assertFails(deleteDoc(caregiverLogRef));
  await assertFails(updateDoc(seniorLogRef, { note: "Chủ hồ sơ sửa lịch sử." }));
  await assertFails(deleteDoc(seniorLogRef));
  await assertFails(setDoc(
    doc(db("f2"), "elderlyProfiles", "s1", "medicationIntakeLogs", "stranger-log"),
    medicationIntakeLogData("s1", "med-1", "Paracetamol", "f2", "caregiver"),
  ));

  await assertSucceeds(disconnect("f1", "s1", "ABCD2345", "s1"));
  await assertFails(setDoc(
    doc(caregiver, "elderlyProfiles", "s1", "medicationIntakeLogs", "after-disconnect"),
    medicationIntakeLogData("s1", "med-1", "Paracetamol", "f1", "caregiver"),
  ));
  await assertFails(getDocs(query(
    collection(caregiver, "elderlyProfiles", "s1", "medicationIntakeLogs"),
  )));
});

test("Phase 04: legal representative permissions are not inferred from family connection", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));
  const caregiver = db("f1");
  const authorizationRef = doc(
    caregiver,
    "elderlyProfiles", "s1", "legalRepresentativeAuthorizations", "authorization-1",
  );
  await assertFails(getDoc(authorizationRef));
  await assertFails(setDoc(authorizationRef, {
    ownerUid: "s1",
    representativeUid: "f1",
    verificationStatus: "verified",
    grantedAt: serverTimestamp(),
  }));
});

test("Phase 04: invalid medication schema and cross-owner writes are denied", async () => {
  await seedUsers();
  const store = db("s1");
  const invalid = medicationData("s1", "s1");
  invalid.frequency = 3;
  await assertFails(setDoc(doc(store, "elderlyProfiles", "s1", "medications", "bad-1"), invalid));
  await assertFails(setDoc(
    doc(store, "elderlyProfiles", "s2", "medications", "bad-2"),
    medicationData("s2", "s1"),
  ));
});


test("Phase 05: one immutable confirmation per scheduled dose; connected caregivers only", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));
  const senior = db("s1"), family = db("f1");
  const date = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  await assertSucceeds(setDoc(doc(senior, "elderlyProfiles", "s1", "medications", "med-dose"),
    { ...medicationData("s1", "s1"), startDate: "", endDate: "" }));
  const key = time => "dose_" + date + "_" + time + "_med-dose";
  const ref = (store, time) => doc(store, "elderlyProfiles", "s1", "medicationIntakeLogs", key(time));
  const data = (actor, role, time) => ({
    ownerUid: "s1", medicationId: "med-dose", medicationName: "Paracetamol",
    scheduledDate: date, scheduledTime: time, dosage: "1", dosageUnit: "viên", strengthText: "500 mg",
    recordedByUid: actor, recordedByRole: role, takenAt: serverTimestamp(), createdAt: serverTimestamp(), note: "",
  });
  await assertSucceeds(setDoc(ref(senior, "08:30"), data("s1", "elderly", "08:30")));
  await assertFails(setDoc(ref(family, "08:30"), data("f1", "caregiver", "08:30")));
  await assertFails(setDoc(ref(family, "12:00"), data("f1", "caregiver", "12:00")));
  await assertFails(setDoc(ref(family, "20:00"), data("s1", "elderly", "20:00")));
  await assertFails(setDoc(ref(db("f2"), "20:00"), data("f2", "caregiver", "20:00")));
  await assertFails(setDoc(doc(family, "elderlyProfiles", "s1", "medicationIntakeLogs", "random-id"), data("f1", "caregiver", "20:00")));
  await assertSucceeds(setDoc(ref(family, "20:00"), data("f1", "caregiver", "20:00")));
  await assertFails(deleteDoc(ref(senior, "08:30")));
  await assertSucceeds(getDoc(ref(senior, "20:00")));
  await assertSucceeds(disconnect("f1", "s1", "ABCD2345", "f1"));
  await assertFails(getDoc(ref(family, "20:00")));
});


test("Phase 05: concurrent transactions converge; schedule rejects expired or other-profile doses", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1","ABCD2345"));
  await assertSucceeds(connect("f1","s1","ABCD2345"));
  const senior=db("s1"), family=db("f1");
  const date=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  const medRef=doc(senior,"elderlyProfiles","s1","medications","concurrent-med");
  await assertSucceeds(setDoc(medRef,{...medicationData("s1","s1"),startDate:"",endDate:""}));
  const ref=(store,time)=>doc(store,"elderlyProfiles","s1","medicationIntakeLogs","dose_"+date+"_"+time+"_concurrent-med");
  const data=(actor,role,time)=>({ownerUid:"s1",medicationId:"concurrent-med",medicationName:"Paracetamol",
    scheduledDate:date,scheduledTime:time,dosage:"1",dosageUnit:"viên",strengthText:"500 mg",
    recordedByUid:actor,recordedByRole:role,takenAt:serverTimestamp(),createdAt:serverTimestamp(),note:""});
  const record=(store,actor,role)=>runTransaction(store,async tx=>{
    const log=ref(store,"08:30");
    if((await tx.get(log)).exists())return "existing";
    tx.set(log,data(actor,role,"08:30"));return "created";
  });
  const outcomes=await Promise.all([record(senior,"s1","elderly"),record(family,"f1","caregiver")]);
  assertEqual(outcomes.filter(value=>value==="created").length,1);
  assertEqual(outcomes.filter(value=>value==="existing").length,1);
  const stored=(await assertSucceeds(getDoc(ref(senior,"08:30")))).data();
  if(!["s1","f1"].includes(stored.recordedByUid))throw new Error("Unexpected recorder");
  await assertFails(setDoc(ref(family,"20:00"),{...data("f1","caregiver","20:00"),ownerUid:"s2"}));
  await assertFails(setDoc(ref(family,"20:00"),{...data("f1","caregiver","20:00"),dosage:"9"}));
  await assertSucceeds(updateDoc(medRef,{endDate:"2000-01-01",updatedByUid:"s1",updatedAt:serverTimestamp(),revision:2}));
  await assertFails(setDoc(ref(family,"20:00"),data("f1","caregiver","20:00")));
});


const healthRecordData = (uid, actor = uid, overrides = {}) => ({
  ownerUid: uid,
  type: "bloodPressure",
  value: 120,
  secondaryValue: 80,
  unit: "mmHg",
  measuredAt: Timestamp.fromDate(new Date(Date.now() - 60_000)),
  note: "",
  createdByUid: actor,
  updatedByUid: actor,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...overrides,
});

test("Phase 08: owner creates and edits health records; connected caregiver is read-only", async () => {
  await seedUsers();
  await assertSucceeds(issue("f1", "ABCD2345"));
  await assertSucceeds(connect("f1", "s1", "ABCD2345"));

  const senior = db("s1");
  const caregiver = db("f1");
  const stranger = db("f2");
  const ownerRef = doc(senior, "elderlyProfiles", "s1", "healthRecords", "bp-1");
  const caregiverRef = doc(caregiver, "elderlyProfiles", "s1", "healthRecords", "bp-1");
  const strangerRef = doc(stranger, "elderlyProfiles", "s1", "healthRecords", "bp-1");

  await assertSucceeds(setDoc(ownerRef, healthRecordData("s1")));
  await assertSucceeds(getDoc(caregiverRef));
  await assertSucceeds(getDocs(collection(caregiver, "elderlyProfiles", "s1", "healthRecords")));
  await assertFails(getDoc(strangerRef));
  await assertFails(setDoc(
    doc(caregiver, "elderlyProfiles", "s1", "healthRecords", "caregiver-write"),
    healthRecordData("s1", "f1"),
  ));
  await assertFails(updateDoc(caregiverRef, {
    value: 125,
    updatedByUid: "f1",
    updatedAt: serverTimestamp(),
  }));
  await assertFails(deleteDoc(ownerRef));

  await assertSucceeds(updateDoc(ownerRef, {
    value: 125,
    secondaryValue: 82,
    updatedByUid: "s1",
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(disconnect("f1", "s1", "ABCD2345", "f1"));
  await assertFails(getDoc(caregiverRef));
});

test("Phase 08: health rules reject invalid schema, values, units and immutable-field changes", async () => {
  await seedUsers();
  const senior = db("s1");
  const base = collection(senior, "elderlyProfiles", "s1", "healthRecords");

  await assertFails(setDoc(doc(base, "invalid-pressure"), healthRecordData("s1", "s1", {
    value: 70,
    secondaryValue: 80,
  })));
  await assertFails(setDoc(doc(base, "invalid-unit"), healthRecordData("s1", "s1", {
    unit: "kPa",
  })));
  await assertFails(setDoc(doc(base, "invalid-type"), healthRecordData("s1", "s1", {
    type: "diagnosis",
  })));
  await assertFails(setDoc(doc(base, "invalid-extra"), healthRecordData("s1", "s1", {
    diagnosis: "not-allowed",
  })));
  await assertFails(setDoc(doc(base, "future-time"), healthRecordData("s1", "s1", {
    measuredAt: Timestamp.fromDate(new Date(Date.now() + 60_000)),
  })));

  const record = doc(base, "immutable");
  await assertSucceeds(setDoc(record, healthRecordData("s1")));
  await assertFails(updateDoc(record, {
    ownerUid: "s2",
    updatedByUid: "s1",
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(record, {
    createdByUid: "f1",
    updatedByUid: "s1",
    updatedAt: serverTimestamp(),
  }));
});
