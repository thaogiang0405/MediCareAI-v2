/**
 * Expo custom notification sounds are installed during the NATIVE build.
 * An OTA/Metro JavaScript refresh cannot add missing sounds to Expo Go or
 * an older development/standalone binary. Fail safe to the default OS sound.
 *
 * The 1.0.1 version is the first app.json version with the sound plugin.
 * Bump this threshold deliberately if native sound bundling changes.
 */
export const MEDICATION_SOUND_NATIVE_VERSION = "1.0.1";
export const MEDICATION_CUSTOM_SOUND = "caregiver-alert.wav";
export const MEDICATION_DEFAULT_CHANNEL = "medication-repeating-v1";
export const MEDICATION_CUSTOM_CHANNEL = "medication-alarm-sound-v2";

export function hasBundledMedicationSound(
  installedNativeVersion: string | null | undefined,
  isExpoGo: boolean,
): boolean {
  return !isExpoGo && installedNativeVersion === MEDICATION_SOUND_NATIVE_VERSION;
}

export function medicationSoundPolicy(
  installedNativeVersion: string | null | undefined,
  isExpoGo: boolean,
) {
  const hasCustomSound = hasBundledMedicationSound(installedNativeVersion, isExpoGo);
  return {
    hasCustomSound,
    sound: hasCustomSound ? MEDICATION_CUSTOM_SOUND : "default",
    channel: hasCustomSound ? MEDICATION_CUSTOM_CHANNEL : MEDICATION_DEFAULT_CHANNEL,
    revision: hasCustomSound ? MEDICATION_CUSTOM_CHANNEL : "medication-default-v1",
  };
}
