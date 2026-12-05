# Phase 08 — iOS 26+ AlarmKit proof of concept (staging only)

**Branch:** `feature/medication-repeat-reminders-staging` · **PR:** #12 (Draft) · **Status:** source implementation, not physically accepted. No Firebase deploy and no merge to main.

## Goal and free-cost boundary

Provide a genuine OS-managed alarm on iOS 26.5 for seniors at each scheduled medication time. AlarmKit can present a prominent lock-screen alarm, play while the app is closed, and ignore ordinary Silent Mode/Focus subject to the user's **separate AlarmKit authorization**. Use Apple's **default** alarm sound. No paid push, server, Firebase Cloud Functions, new Firebase project, SMS, or App Store membership is needed to write the code.

**Free physical iPhone testing still requires access to a Mac with Xcode 26+**, a free Apple Account (Personal Team), and a signed native build installed through Xcode. Apple's free provisioning profiles expire after roughly 7 days and require reinstallation. Windows alone cannot run Xcode or produce that signed iPhone build; Expo Go cannot load this module. EAS/other distribution workflows may involve developer-program credentials or charges — **do not initiate them without owner approval**.

## Files and native design

- `modules/medicare-alarm-kit/` — a zero-dependency local Expo Modules bridge automatically discovered by Expo Autolinking. It uses the system `AlarmKit` framework in Swift under `#available(iOS 26.0, *)`. Native deployment target stays at 16.4, so older devices retain the `expo-notifications` fallback.
- `app.json` — adds `expo.ios.infoPlist.NSAlarmKitUsageDescription`, required for the AlarmKit authorization dialog. No App Groups, new entitlements, billing, or cloud services were added.
- `src/features/medication/alarmKitPlan.ts` — schedules **one native alarm per canonical future dose**, at most 32 queued in 7 days. Stable per-senior/dose identifiers derive from SHA-256. A Stop action has **no Firebase side effects**.
- `src/features/medication/ReminderProvider.tsx` — adds the explicit per-device/per-senior opt-in switch and authorization request; reuses existing Firestore-authoritative medication and intake observers. Removes OS local notification duplicates after AlarmKit successfully schedules. Cancels native alarms upon confirmation, medication edits, disabling, and logout when the app has authoritative data. If the native module is missing, retains the existing notification fallback.
- `src/app/medication-schedule.tsx` — large senior-friendly switch and plain-language explanation.

## Semantics and known limits

The first native version **only offers Apple's system Stop control**; it does **not** auto-mark a dose as taken, auto-call a caregiver, or implement the system Snooze control. AlarmKit Snooze requires the proper countdown/Live Activity integration and a separately tested native extension. A caregiver's view of `medicationIntakeLogs` remains authoritative. If a user stops the alarm but does not confirm medication, the dose remains `chưa xác nhận`.

Turning on AlarmKit replaces the **senior's local 10-second x5 test notifications** with **one real AlarmKit alarm per dose**. The 50-second caregiver test escalation remains based on elapsed time and the absence of confirmation; it does not assert that five actual notification banners were delivered. In production, separate 3-minute local reminder behavior remains the fallback when AlarmKit is disabled or unavailable.

Alarms already stored by the OS will ring with the app closed; **the app cannot contact Firestore while terminated** to stop one after a remote caregiver confirmation. When next opened and server data loads, the app reconciles/cancels stale alarms. AlarmKit permission can be denied or revoked by the user; schedule failures are never reported as successes.

## No-cost test procedure (Mac required)

1. Clone/pull the Draft branch, set `.env` to Firebase **Emulator or the already authorized staging mode**. Use test users/medicines only. Set `EXPO_PUBLIC_MEDICATION_CUSTOM_SOUND=false` to avoid the previously seen missing-WAV error.
2. Run `npm ci`, `npm run typecheck`, `npm test`, `npx expo-doctor`.
3. On a **Mac with Xcode 26+**, run `npx expo prebuild --platform ios` then open `ios/*.xcworkspace` in Xcode. Sign the app with your free Apple Account **Personal Team** (enable automatic signing), connect your own iPhone iOS 26.5, and Build & Run. Do not publish or use a paid build service.
4. On the iPhone sign into a **Senior test account**, open **Lịch uống thuốc**, find **Báo thức iPhone · iOS 26+**, turn it on, and explicitly grant AlarmKit access. Create a **fake test medication** whose next dose is in the near future and wait for the authoritative Firestore schedule.
5. Lock the screen or force-close the app, then check whether the native system alarm appears and rings. Tap **Dừng chuông**, reopen MediCare AI, verify that the dose remains **chưa xác nhận** until explicitly marked taken. Repeat after marking the dose taken before its time: the remaining native alarm should be canceled at the next sync.
6. Test concurrent medications, logging out, switching senior accounts, editing/deleting schedule, offline reopening, denial of AlarmKit authorization and app restart. Compare with normal `expo-notifications` fallback after turning AlarmKit OFF.

**Verification gap:** GitHub Actions on Linux can type-check TypeScript and run pure unit tests, but **cannot compile Swift against the iOS 26 AlarmKit SDK or certify audio/Lock Screen behavior**. A real Mac/Xcode build and iPhone test are required before this PR may be merged. `main` remains unchanged.
