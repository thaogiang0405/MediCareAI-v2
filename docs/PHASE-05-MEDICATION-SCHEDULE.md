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
