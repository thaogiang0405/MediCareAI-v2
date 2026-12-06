# Phase 05 — Lịch uống thuốc, nhắc nhở và giọng nói

- Múi giờ theo hồ sơ hiện có: Asia/Ho_Chi_Minh (UTC+7). Lịch hiện tại/tương lai dẫn xuất từ thuốc active, đủ dữ liệu, nằm trong ngày bắt đầu/kết thúc (bao gồm hai mốc).
- Lịch quá khứ chỉ là nhật ký thực tế, không hồi tố thuốc hiện tại. Nhật ký Phase 04 không có giờ theo lịch nên không suy đoán hoặc tính vào số liều theo lịch.
- Một liều là bộ (medicationId, scheduledDate, scheduledTime). Document ID cố định dose_YYYY-MM-DD_HH:mm_medicationId. Transaction đọc bản ghi trước khi tạo; Firestore chỉ cho create, không update/delete. Xác nhận chỉ trong ngày hiện tại theo giờ Việt Nam; xác nhận trước giờ nếu thuốc thực tế đã uống là khai báo người dùng. Quá giờ sau 60 phút chỉ có nghĩa chưa xác nhận, không suy ra bỏ liều. Nếu thuốc đổi giờ, bản ghi trước vẫn còn trong nhật ký.
- Người cao tuổi và caregiver đang kết nối xem/xác nhận, Rules kiểm tra chủ hồ sơ, giờ, ngày, người ghi nhận và trạng thái thuốc. Không cấp quyền sửa thuốc cho caregiver. Dữ liệu xác nhận không phải xác minh y tế.
- Nhắc nhở opt-in cho senior theo thiết bị/tài khoản; nội dung chung, xét tối đa 48 liều trong 7 ngày và tối đa 60 thông báo chờ. Không gửi nhắc cho liều đã xác nhận khi dữ liệu đã đồng bộ. Đồng bộ lúc mở/foreground hoặc snapshot thay đổi; nếu app đóng hoặc mất mạng, thay đổi Firestore có thể chưa phản ánh, cần mở lại ứng dụng định kỳ. Không remote push, không Cloud Functions, không EAS.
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

### Demo nhanh, giao diện như người dùng thật (2026-12-06)

**Giao diện và nội dung thông báo luôn theo phong cách sử dụng thật**: không có TEST, hộp cảnh báo demo màu vàng hay nút phát thử chuông. Demo chỉ thay thời gian của thông báo hệ điều hành trong bản staging/emulator, tuyệt đối không giả lập việc xác nhận thuốc.

- **Để demo 5 giây:** trên `.env` của cả Người cao tuổi và Người thân, đặt `EXPO_PUBLIC_FIREBASE_MODE=staging` (hoặc `emulator`) và `EXPO_PUBLIC_MEDICATION_REMINDER_TEST_MODE=true`. Khởi động lại Expo bằng `npx expo start --clear`. Dùng **tài khoản và thuốc giả**.
- **Người cao tuổi:** nhắc 5 lần ở **T+0, +5, +10, +15, +20 giây** theo liều đã đặt, nếu chưa xác nhận. Bản thường khi tắt cờ giữ 3 phút/lần, tối đa 60 phút.
- **Người thân:** cảnh báo bắt đầu ở **T+25 giây** nếu liều chưa xác nhận, với 5 thông báo hệ thống ở T+25/30/35/40/45 giây nếu đã bật nhận cảnh báo và đã đồng bộ lịch trước giờ thuốc. Âm WAV nội bộ khi màn hình Người thân đang mở được giới hạn 5 giây trong demo. Bản thường khi tắt cờ cảnh báo sau 60 phút, một thông báo hệ thống và tối đa 60 giây âm ở foreground.
- **Giao diện:** luôn hiện các mục **Nhắc uống thuốc**, **Nhắc lại sau 10 phút**, **Xác nhận đã uống**, **Nhận thông báo**, **Gọi nhắc ngay**, **Dừng âm thanh** đúng lúc; không mô tả số giây thử hay mốc thông báo giả lập trên màn hình.
- **Thao tác an toàn:** chỉ xác nhận do người dùng thực hiện mới tạo log Firebase. Tắt âm bên người thân không xác nhận thuốc; hoãn nhắc là cục bộ và không nhất thiết hoãn cảnh báo trên thiết bị khác.
- **Giới hạn:** các lời nhắc là `expo-notifications` LOCAL, không phải AlarmKit; không có remote push. Máy người thân phải tự mở ứng dụng, bật cảnh báo, cấp quyền và đồng bộ lịch trước giờ để nhận thông báo khi ứng dụng đóng. iOS có thể chặn âm bởi Focus/im lặng. Thay đổi từ thiết bị khác có thể cần mở lại app để hủy thông báo chờ. Liều quá gần nửa đêm có thể không tạo đủ cảnh báo.
- **Môi trường thật:** giữ `EXPO_PUBLIC_MEDICATION_REMINDER_TEST_MODE=false` hoặc bỏ biến; không sử dụng nhịp demo cho thuốc của bệnh nhân. Không deploy Rules, cloud function, trả phí hay ký app iOS bên ngoài.

### Âm thanh hệ thống và sửa lỗi file WAV native

Ứng dụng chọn `sound: "default"` làm mặc định, tránh lỗi `Custom sound 'caregiver-alert.wav' not found in native app`. Cờ `EXPO_PUBLIC_MEDICATION_CUSTOM_SOUND` để `false` (hoặc bỏ qua). File WAV chỉ được dùng làm **âm thông báo senior** nếu được chọn rõ ràng trên bản native mới đã kiểm tra có đóng gói âm thanh; khởi động lại Metro không tự thêm WAV vào ứng dụng iPhone đã cài. Âm WAV caregiver khi đang mở màn hình không phải âm liên tục ở nền.

**Sau khi cập nhật:** Đặt `EXPO_PUBLIC_MEDICATION_REMINDER_TEST_MODE=true` ở bản demo staging/emulator, `EXPO_PUBLIC_MEDICATION_CUSTOM_SOUND=false`; chạy `npx expo start --clear`. Kết nối Firebase, tắt/bật lại nhắc thuốc trên máy Người cao tuổi để cập nhật hàng đợi cũ. Bật nhận thông báo trên máy Người thân trước giờ hẹn. Khi xong demo, đổi cờ về `false` và đồng bộ lại.


**Nghiệm thu tiếp:** demo T+0/5/10/15/20 và cảnh báo T+25, sau đó tắt cờ để kiểm tra lịch 3 phút/60 phút, xác nhận thuốc, hủy lịch sau Firebase sync, nhiều liều, màn hình khóa, quyền thông báo và tắt chuông. Các thay đổi trên nhánh chỉ được coi là qua kiểm thử tự động; nghiệm thu iPhone vật lý vẫn chưa thực hiện.
