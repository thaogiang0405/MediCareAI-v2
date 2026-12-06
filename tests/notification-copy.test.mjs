import { test } from "node:test";
import assert from "node:assert/strict";
import { seniorReminderCopy, caregiverReminderCopy } from "../src/features/medication/notificationCopy.ts";

test("senior default lock-screen copy is private, respectful and does not look like a demo", () => {
  const copy = seniorReminderCopy("08:30", null);
  assert.equal(copy.title, "MediCare AI · Nhắc uống thuốc");
  assert.match(copy.body, /08:30/);
  assert.match(copy.body, /sau khi đã dùng thuốc/);
  assert.doesNotMatch(copy.title + copy.body, /TEST|thử nghiệm|\d+\/5|chưa uống|quên uống|bỏ liều/i);
});
test("medication details are shown only after user opts in", () => {
  const copy = seniorReminderCopy("12:00",
    { name: "Thuốc A", dosage: "1", dosageUnit: "viên" });
  assert.match(copy.body, /Thuốc A/);
  assert.match(copy.body, /1 viên/);
  assert.doesNotMatch(copy.title, /thử nghiệm|TEST|\d+\/5/i);
});
test("caregiver message reflects one real 60-minute follow-up without a medical conclusion", () => {
  const copy = caregiverReminderCopy("09:00");
  assert.match(copy.title, /Cần liên hệ người thân/);
  assert.match(copy.body, /chưa có xác nhận sau 60 phút/);
  assert.match(copy.body, /09:00/);
  assert.doesNotMatch(copy.title + copy.body, /chưa uống|bỏ liều|khẩn cấp|cấp cứu|thử nghiệm|\d+\/5/i);
});
test("caregiver notification copy never leaks the senior name or a medicine name", () => {
  const copy = caregiverReminderCopy("13:45");
  assert.doesNotMatch(copy.body, /Nguyễn|Thuốc A|thuốc thử/i);
});
