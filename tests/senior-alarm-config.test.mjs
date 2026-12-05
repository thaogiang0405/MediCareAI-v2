import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { medicationSoundPolicy, MEDICATION_SOUND_NATIVE_VERSION } from "../src/features/medication/medicationSoundPolicy.ts";

const root = resolve(import.meta.dirname, "..");
const app = JSON.parse(readFileSync(resolve(root, "app.json"), "utf8"));
const expoNotificationPlugin = app.expo.plugins.find(plugin =>
  Array.isArray(plugin) && plugin[0] === "expo-notifications"
);

test("native Expo notification plugin bundles the senior medication alert sound", () => {
  assert.ok(expoNotificationPlugin, "expo-notifications config plugin must be configured");
  assert.ok(expoNotificationPlugin[1].sounds.includes("./assets/sounds/caregiver-alert.wav"));
});

test("native alert sound is an uncompressed valid short WAV supported by iOS", () => {
  const filename = resolve(root, "assets/sounds/caregiver-alert.wav");
  const buffer = readFileSync(filename);
  assert.equal(buffer.toString("ascii", 0, 4), "RIFF");
  assert.equal(buffer.toString("ascii", 8, 12), "WAVE");
  assert.equal(buffer.toString("ascii", 12, 16), "fmt ");
  assert.equal(buffer.readUInt16LE(20), 1, "PCM encoding");
  const sampleRate = buffer.readUInt32LE(24);
  const channels = buffer.readUInt16LE(22);
  const bytesPerSample = buffer.readUInt16LE(34) / 8;
  const bytes = buffer.readUInt32LE(40);
  assert.ok(sampleRate > 0 && channels > 0 && bytesPerSample > 0);
  const seconds = bytes / (sampleRate * channels * bytesPerSample);
  assert.ok(seconds > 1 && seconds < 29, "iOS local custom notification sound must be under 30 seconds");
});

test("senior notification sound selection depends on native bundle availability", () => {
  const source = readFileSync(resolve(root, "src/features/medication/reminders.ts"), "utf8");
  assert.match(source, /medicationSoundPolicy\(/);
  assert.match(source, /Constants\.nativeAppVersion/);
  assert.match(source, /Constants\.appOwnership === "expo"/);
  assert.match(source, /sound: seniorSound\.sound/);
  assert.match(source, /soundRevision: seniorSoundRevision/);
  assert.match(source, /interruptionLevel: event.attempt === 0 \? "timeSensitive"/);
});


test("native version gate matches app config with native notification sound", () => {
  assert.equal(app.expo.version, MEDICATION_SOUND_NATIVE_VERSION);
});

test("custom notification sound is OFF by default even with native version 1.0.1", () => {
  for (const [version, expoGo] of [[null, false], [undefined, false],
    ["1.0.0", false], ["1.0.1", false], ["1.0.1", true]]) {
    const policy = medicationSoundPolicy(version, expoGo);
    assert.equal(policy.sound, "default");
    assert.equal(policy.channel, "medication-repeating-v1");
    assert.equal(policy.hasCustomSound, false);
    assert.equal(policy.revision, "medication-default-v2");
  }
});

test("explicit custom-sound request is ignored in Expo Go and older binaries", () => {
  for (const [version, expoGo] of [["1.0.1", true], ["1.0.0", false], [null, false]]) {
    const policy = medicationSoundPolicy(version, expoGo, true);
    assert.equal(policy.sound, "default");
    assert.equal(policy.hasCustomSound, false);
  }
});

test("a freshly rebuilt 1.0.1 native app can opt in to custom sound after verification", () => {
  const policy = medicationSoundPolicy("1.0.1", false, true);
  assert.equal(policy.sound, "caregiver-alert.wav");
  assert.equal(policy.channel, "medication-alarm-sound-v2");
  assert.equal(policy.hasCustomSound, true);
});
test("notification source requires explicit staging/emulator opt-in for the custom WAV", () => {
  const source = readFileSync(resolve(root, "src/features/medication/reminders.ts"), "utf8");
  assert.match(source, /EXPO_PUBLIC_MEDICATION_CUSTOM_SOUND/);
  assert.match(source, /EXPO_PUBLIC_FIREBASE_MODE === "staging"/);
  assert.match(source, /EXPO_PUBLIC_FIREBASE_MODE === "emulator"/);
  assert.match(source, /medicationSoundPolicy\([\s\S]*?verifiedNativeSoundOptIn/);
});
