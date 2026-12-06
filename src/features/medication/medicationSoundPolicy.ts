/**
 * Custom notification sounds are baked into the installed native app.
 * Neither Metro nor an OTA JavaScript update can add a missing WAV asset.
 *
 * Do not infer the asset is present from the version string alone: an old
 * development binary may have been rebuilt without running the config plugin.
 * The default OS sound is always safe. The explicit flag is for freshly built
 * staging/emulator binaries whose native assets were verified on device.
 */
export const MEDICATION_SOUND_NATIVE_VERSION = "1.0.1";
export const MEDICATION_CUSTOM_SOUND = "caregiver-alert.wav";
export const MEDICATION_DEFAULT_CHANNEL = "medication-repeating-v1";
export const MEDICATION_CUSTOM_CHANNEL = "medication-alarm-sound-v2";

export function hasBundledMedicationSound(
  installedNativeVersion: string | null | undefined,
  isExpoGo: boolean,
  explicitlyEnabled = false,
): boolean {
  return explicitlyEnabled && !isExpoGo && installedNativeVersion === MEDICATION_SOUND_NATIVE_VERSION;
}

export function medicationSoundPolicy(
  installedNativeVersion: string | null | undefined,
  isExpoGo: boolean,
  explicitlyEnabled = false,
) {
  const hasCustomSound = hasBundledMedicationSound(installedNativeVersion, isExpoGo, explicitlyEnabled);
  return {
    hasCustomSound,
    sound: hasCustomSound ? MEDICATION_CUSTOM_SOUND : "default",
    channel: hasCustomSound ? MEDICATION_CUSTOM_CHANNEL : MEDICATION_DEFAULT_CHANNEL,
    revision: hasCustomSound ? MEDICATION_CUSTOM_CHANNEL : "medication-default-v2",
  };
}
