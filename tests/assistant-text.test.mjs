import test from "node:test";
import assert from "node:assert/strict";
import { cleanAssistantText } from "../src/features/ai/text.ts";

test("removes emoji and decorative pictographs from assistant replies", () => {
  assert.equal(
    cleanAssistantText("Xin chào 😊! Tôi rất vui 😄."),
    "Xin chào! Tôi rất vui."
  );
  assert.equal(
    cleanAssistantText("Gia đình 👨‍👩‍👧‍👦, Việt Nam 🇻🇳, tuyệt vời 👍🏽."),
    "Gia đình, Việt Nam, tuyệt vời."
  );
});

test("removes keycap emoji without deleting ordinary numbers", () => {
  assert.equal(cleanAssistantText("Bước 1️⃣: mở ứng dụng. Có 2 người thân."), "Bước: mở ứng dụng. Có 2 người thân.");
});

test("preserves Vietnamese text, punctuation, and line breaks", () => {
  assert.equal(
    cleanAssistantText("Chào bạn 😊, hôm nay\ntrời đẹp 🌤️!"),
    "Chào bạn, hôm nay\ntrời đẹp!"
  );
});

test("returns an empty string when a reply contains only emoji", () => {
  assert.equal(cleanAssistantText("😊 😄 👏"), "");
});
