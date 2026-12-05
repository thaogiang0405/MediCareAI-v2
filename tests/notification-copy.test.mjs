import { test } from "node:test";
import assert from "node:assert/strict";
import { seniorReminderCopy, caregiverReminderCopy } from "../src/features/medication/notificationCopy.ts";

test("senior default copy is respectful and private", () => {
  const copy = seniorReminderCopy("08:30", 0, 5, true, null);
  assert.match(copy.title, /MediCare AI/);
  assert.match(copy.title, /1\/5/);
  assert.match(copy.body, /08:30/);
  assert.match(copy.body, /sau khi đã dùng thuốc/);
  assert.doesNotMatch(copy.body, /chưa uống|quên uống|bỏ liều/);
});
test("senior detailed copy only reveals medicine name with explicit opt-in", () => {
  const copy = seniorReminderCopy("12:00", 1, 5, true,
    { name: "Thuốc thử A", dosage: "1", dosageUnit: "viên" });
  assert.match(copy.body, /Thuốc thử A/);
  assert.match(copy.body, /1 viên/);
});
test("caregiver message is a verification request, not a medical judgement", () => {
  const copy = caregiverReminderCopy("09:00", 0, 5);
  assert.match(copy.title, /Cần liên hệ người thân/);
  assert.match(copy.body, /chưa có xác nhận/);
  assert.match(copy.body, /09:00/);
  assert.doesNotMatch(copy.title + copy.body, /chưa uống|bỏ liều|khẩn cấp|cấp cứu/);
});
test("caregiver follow-up copy is explicitly labeled and no private name on lock screen", () => {
  const copy = caregiverReminderCopy("13:45", 3, 5);
  assert.match(copy.title, /4\/5/);
  assert.doesNotMatch(copy.body, /Nguyễn|thuốc thử A/);
});
