import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidEmergencyPhone,
  normalizeEmergencyPhone,
} from "../src/features/emergency/emergencyContact.ts";

test("normalizes common Vietnamese phone number formatting", () => {
  assert.equal(normalizeEmergencyPhone("0912 345 678"), "0912345678");
  assert.equal(normalizeEmergencyPhone("(0912) 345-678"), "0912345678");
  assert.equal(normalizeEmergencyPhone("00 84 912 345 678"), "+84912345678");
});

test("accepts valid local and international phone number forms", () => {
  assert.equal(isValidEmergencyPhone("0912345678"), true);
  assert.equal(isValidEmergencyPhone("+84912345678"), true);
  assert.equal(isValidEmergencyPhone("84912345678"), true);
});

test("rejects short, long, and non-numeric phone numbers", () => {
  for (const value of ["", "12345", "0912ABC678", "12345678901234567", "++84912345678"]) {
    assert.equal(isValidEmergencyPhone(value), false);
  }
});
