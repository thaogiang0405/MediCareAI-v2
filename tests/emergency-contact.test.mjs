import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidPhoneNumber,
  normalizePhoneNumber,
} from "../src/features/profile/phone.ts";

test("normalizes common Vietnamese phone number formatting", () => {
  assert.equal(normalizePhoneNumber("0912 345 678"), "0912345678");
  assert.equal(normalizePhoneNumber("(0912) 345-678"), "0912345678");
  assert.equal(normalizePhoneNumber("00 84 912 345 678"), "+84912345678");
});

test("accepts valid local and international phone number forms", () => {
  assert.equal(isValidPhoneNumber("0912345678"), true);
  assert.equal(isValidPhoneNumber("+84912345678"), true);
  assert.equal(isValidPhoneNumber("84912345678"), true);
});

test("rejects short, long, and non-numeric phone numbers", () => {
  for (const value of ["", "12345", "0912ABC678", "12345678901234567", "++84912345678"]) {
    assert.equal(isValidPhoneNumber(value), false);
  }
});
