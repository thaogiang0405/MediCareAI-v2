# Phase 05 — Lịch uống thuốc, nhắc nhở và giọng nói

- Múi giờ theo hồ sơ hiện có: Asia/Ho_Chi_Minh (UTC+7). Lịch hiện tại/tương lai dẫn xuất từ thuốc active, đủ dữ liệu, nằm trong ngày bắt đầu/kết thúc (bao gồm hai mốc).
- Lịch quá khứ chỉ là nhật ký thực tế, không hồi tố thuốc hiện tại. Nhật ký Phase 04 không có giờ theo lịch nên không suy đoán hoặc tính vào số liều theo lịch.
- Một liều là bộ (medicationId, scheduledDate, scheduledTime). Document ID cố định dose_YYYY-MM-DD_HH:mm_medicationId. Transaction đọc bản ghi trước khi tạo; Firestore chỉ cho create, không update/delete. Xác nhận chỉ trong ngày hiện tại theo giờ Việt Nam; xác nhận trước giờ nếu thuốc thực tế đã uống là khai báo người dùng. Quá giờ sau 60 phút chỉ có nghĩa chưa xác nhận, không suy ra bỏ liều. Nếu thuốc đổi giờ, bản ghi trước vẫn còn trong nhật ký.
- Người cao tuổi và caregiver đang kết nối xem/xác nhận, Rules kiểm tra chủ hồ sơ, giờ, ngày, người ghi nhận và trạng thái thuốc. Không cấp quyền sửa thuốc cho caregiver. Dữ liệu xác nhận không phải xác minh y tế.
- Nhắc nhở opt-in cho senior theo thiết bị/tài khoản; nội dung chung, tối đa 48 mốc/7 ngày, nhóm cùng giờ. Không gửi nhắc cho liều đã xác nhận khi dữ liệu đã đồng bộ. Đồng bộ lúc mở/foreground hoặc snapshot thay đổi; nếu app đóng hoặc mất mạng, thay đổi Firestore có thể chưa phản ánh, cần mở lại ứng dụng định kỳ. Không remote push, không Cloud Functions, không EAS.
- TTS dùng giọng tiếng Việt có sẵn trên thiết bị, dừng khi rời màn hình. iPhone cần tắt silent mode; không tự tạo tư vấn hoặc liều lượng.
- Legacy log writer remains for backwards compatibility with Phase 04 clients; scheduled totals use only canonical scheduled log IDs. New UI routes intake to individual doses.
- Bước nghiệm thu: CI, Windows, iPhone thật, xin quyền thông báo, kiểm tra foreground/background/đóng app, đổi lịch, ngừng thuốc, xác nhận hai tài khoản, ngắt kết nối, đăng xuất, kiểm tra TTS. Chưa được coi là PASS thiết bị trước khi chủ dự án xác nhận.


## Staging feature — repeating local medication reminders (2026-12-05)

This section documents the candidate feature branch `feature/medication-repeat-reminders-staging`. It is not evidence of a production rollout, a device acceptance test, or a Firebase deploy.

- **Canonical source of truth remains unchanged:** `elderlyProfiles/{uid}/medications` with `medicationIntakeLogs/dose_YYYY-MM-DD_HH:mm_medicationId`. Existing immutable confirmation transactions and caregiver reading/writing permissions remain intact. No new Firestore collections, rules, functions, push providers, or costs.
- **Per-occurrence scheduling:** The pure planner expands an active dose into one local notification at its scheduled time, then up to 19 more every 3 minutes (through minute 57). **The series stops at local midnight if earlier**, because the existing Firestore Rules only permit same-day confirmation; it must not send unactionable post-midnight reminders. At minute 60 the existing status remains `Quá giờ — chưa xác nhận`; nothing auto-creates a taken/skipped log.
- **Notifications:** Explicit `Đã uống thuốc` and `Nhắc lại sau 10 phút` action buttons bring the application to the foreground. Only an explicit `Đã uống thuốc` action invokes the existing Firestore `confirmScheduledDose` transaction, and only after an authoritative Firestore medication/log snapshot becomes available. Opening/dismissing the notification is not confirmation. Other-device confirmations require a new Firestore snapshot to cancel the original device's local notifications.
- **Snooze:** A device-private `AsyncStorage` entry is scoped by owner UID and canonical dose ID. The reminder cadence restarts 10 minutes after the action, never later than 60 minutes after the original scheduled dose. A snooze is not recorded as drug intake.
- **Reconciliation:** Pending request IDs incorporate account, canonical dose ID and trigger timestamp. On schedule changes, confirmation, logout, foreground or app restart, pending local notifications are compared against the latest server-authoritative data; stale events are canceled. If the server data is unavailable, this account's existing alarms are preserved rather than being wiped on transient network failure. Notification body changes also cause replacement. The app never uses `setInterval` as the background delivery mechanism.
- **Privacy:** Notification details are OFF by default. Users can opt in to including medication name and dosage on a notification/lock screen; the default remains private. The `medication` Android notification channel for earlier versions is not reused; repeating reminders use `medication-repeating-v1`.
- **Bounded pending requests:** Only 60 local medication requests are queued at once (below iOS's 64 pending-local-notification ceiling); a maximum of 48 distinct near-future dose occurrences is considered. One next event per dose is prioritized before additional repeats. This means a busy medication schedule may not receive every theoretical 3-minute repeat while the app remains closed. The application replenishes requests when it next runs and obtains authoritative data.
- **Android:** SDK 58 declares `SCHEDULE_EXACT_ALARM` for native builds; the system may require a separate exact-alarm permission on Android 12+, usually disabled initially on Android 14+. Enabling medication reminders attempts to request permission; if the exact-alarm permission remains denied, timings can be approximate. Native manifest changes need a rebuilt development/standalone app, not just an OTA update. A channel requests HIGH importance, default sound and vibration, but DND, OS policies and user overrides may silence alerts.
- **iOS:** Pending local notifications can be delivered when the app is terminated, subject to system notification permissions, Focus, battery/power and scheduling limits. App code cannot query Firebase and react to remote changes while it is terminated. A local action response is processed after the app becomes available and the account is authenticated.
- **Limitations:** Neither guaranteed to-the-second delivery nor immediate remote cancellation can be promised for a terminated, offline or power-restricted app. This is not an emergency alarm or proof of drug intake. Never auto-mark missed doses.
- **Staging safety:** Firebase mode must remain emulator or the existing owner-approved staging project ID; no Firestore Rules/cloud changes. Owner permission is required for any production deploy or merge.

### Acceptance cases

1. Single active dose at 08:00: requests at 08:00, 08:03, ..., 08:57; no requests at 09:00.
2. Confirm at 08:04 on the senior device: one canonical intake log, all future events canceled; re-launch does not duplicate.
3. Snooze at 08:04: first new request 08:14, then 08:17 etc., stopping before 09:00; no automatic confirmation.
4. Multiple medicines at 08:00: each gets a different dose ID, and one confirmation does not cancel other medicines.
5. Modify, stop, soft-delete or reactivate a medicine: reconcile pending requests on the next authoritative snapshot.
6. Resume from background, re-launch, log out and change accounts: old owner request IDs are removed or preserved only while authoritative data is temporarily unavailable for the same owner.
7. Offline action: no fake Firestore success; the user must reopen the schedule and retry when connected.
8. Physical Android/iOS with screen locked, app suspended/closed, Focus/DND, notification permissions and exact-alarm settings; label device results explicitly as untested until measured.


### Test-only fast reminder + caregiver call alert (2026-12-05)

On the unmerged staging feature branch only, copy `.env.example` to a local `.env` and set `EXPO_PUBLIC_MEDICATION_REMINDER_TEST_MODE=true`. This is effective **only if** `EXPO_PUBLIC_FIREBASE_MODE=staging` or `emulator`; it never silently alters the normal 3-minute/60-minute reminder policy. Apply the flag on **both** devices before launching/rebuilding Expo. Keep the test flag false when using real medications, and do not ship a build containing the enabled flag.

**Expected test sequence, per scheduled dose (Vietnam local time):**

- At T+0, T+10s, T+20s, T+30s, T+40s: five independent local reminders on the senior's device. If the dose is confirmed, all future locally queued reminders are canceled after the authoritative confirmation arrives.
- At T+50s, if the dose remains unconfirmed in the family device's authoritative Firestore schedule/intake snapshot: the caregiver's home screen displays an orange call alert and a **Gọi nhắc ngay** button. That button uses the senior's canonical phone number (permitted only through an active connection) to open the system telephone dialer. The app **never places calls automatically**.
- A caregiver who explicitly enables **Bật thông báo thử nghiệm cho người thân** on their own phone also gets a **locally pre-scheduled** alert at T+50s. The caregiver needs to open MediCare AI while signed in, allow notifications, and successfully synchronize connected seniors' schedules **before** T+50s. The app can schedule a local alert that appears even after the app is closed, subject to OS policies.
- Fast-test mode disables the 10-minute snooze action because the 50-second escalation cannot see snooze state on the senior's device; the ordinary 10-minute snooze returns automatically when test mode is disabled.
- Alerting is triggered at the elapsed **five scheduled opportunities**, not at proof that the operating system actually displayed/delivered all five banners. The system cannot verify that a dose was swallowed. A confirmation stops/removes alerts once the caregiver device has received a server-authoritative snapshot.
- If the caregiver app was never opened/synchronized, or its notifications are disabled, there is **no remote push delivery**. If the app is closed after scheduling and a senior confirms on another device, it may show a stale local alert until next sync. In-app status requires live authenticated Firestore data. A guaranteed cross-device escalation requires a separately approved trusted backend/remote push design, Firestore Rule review and deployment, which this branch does not include.
- Do not run this test on actual patient medication adherence. Use test profiles and a fake test medicine with a scheduled time in the next minute (e.g., set 08:31 while current time is 08:30). Multiple simultaneous medicines are tracked independently. A dose near midnight may end earlier because Firestore only permits same-day confirmation.

No Firestore rules/schema updates, cloud functions, remote Expo push tokens, third-party messaging, or paid services have been added. No Firebase staging data has been modified by these source commits.


### Caregiver ringing and notification wording — staging improvement

The medication copy now says **"chưa có xác nhận"** (no recorded confirmation), never **"chưa uống"** (has not taken medication) because the app cannot verify actual intake. Senior notifications ask users to verify the prescribed schedule and confirm only after taking medication. Both roles omit private medicine/person names from lock-screen notifications by default; senior medication details remain explicit opt-in.

For `EXPO_PUBLIC_MEDICATION_REMINDER_TEST_MODE=true`, the caregiver may opt in to an audible escalation:

1. After the senior's five reminder opportunities (T+0, +10, +20, +30, +40 seconds), the caregiver receives up to **five separately scheduled local notification chimes** at T+50, +60, +70, +80, +90 seconds, subject to each device's OS notification scheduling and permissions. There is no indefinite background tone; the configured Android channel is `medication-family-repeat-test-v2`.
2. While the caregiver **has the home screen open and the app is active**, an original built-in alarm tone (`assets/sounds/caregiver-alert.wav`) loops when a verified unconfirmed-dose escalation is active. This in-app ringtone is bounded to **60 seconds after the escalation starts** (T+50 to T+110) and stops when the app backgrounds, the intake confirmation is reflected in Firestore, or the caregiver acknowledges it. The user explicitly opts in through the caregiver alert switch. This is not an emergency alarm, critical alert or permission to bypass quiet mode.
3. **Đã nhận cảnh báo · Tắt chuông** is not a medicine confirmation. It persists a dose-scoped acknowledgement in the caregiver phone's AsyncStorage (2-day retention), cancels pending local chimes and dismisses already presented chimes for this dose. Pressing the dial button opens the phone dialer and acknowledges the alert when successful. Other doses are unaffected.
4. If the caregiver phone has never synced the authoritative medication and intake snapshots, **there is no remote push or guaranteed alarm**. If the senior confirms on another phone while the caregiver app is terminated, the caregiver may still hear an already scheduled local chime until the next authoritative sync; no claims of guaranteed cancellation. iOS and Android may delay, suppress or silence locally scheduled notifications. Apple custom local notification sounds are limited to under 30 seconds; a single local notification cannot implement a reliable continuously ringing phone call.
5. Both original WAV content and repeated-notification behavior require staging Android/iOS device verification. Do not use these high-frequency test alerts with real patient medications. Revert `EXPO_PUBLIC_MEDICATION_REMINDER_TEST_MODE=false` for normal timing.
