# Tiến độ — MediCare AI V2

Cập nhật: 29/11/2026

## Phase 01 — Nền tảng và giao diện

- [x] Xác minh repository mới và nhánh main.
- [x] Xác minh SDK 58: React Native 0.88, React 19.3.0; Node 24.14.0 đạt yêu cầu Node 24.3+.
- [x] Tinh chỉnh màn hình đăng nhập và đăng ký: lề ngang nhất quán, ô nhập/nút có kích thước phù hợp, hỗ trợ Safe Area và bàn phím iOS.
- [x] Rút gọn phần chào và thẻ giới thiệu trên màn hình người cao tuổi.
- [x] Đưa tiện ích lên gần đầu màn hình, chuyển thành lưới hai cột gọn hơn.
- [x] Đồng bộ biểu tượng, màu sắc, khoảng cách và badge trên các thẻ tiện ích.
- [x] Rút gọn phần giới thiệu trên màn hình người thân, làm nổi bật trạng thái kết nối.
- [ ] Đồng bộ source mới về Windows và cài dependency.
- [ ] Chạy TypeScript, ESLint và Expo Doctor trên máy Windows.
- [ ] Kiểm thử iPhone thật: lề màn hình, Safe Area, bàn phím, Dynamic Island và Home Indicator.
- [x] Đã nhận Firebase Web App config của project cũ `medicare-ai-cf804`; chưa bật Auth hoặc truy cập dữ liệu cloud.

## Ghi chú kiểm thử

Các thay đổi giao diện đã được ghi lên nhánh main của GitHub. Môi trường hiện tại không có quyền chạy ứng dụng trên máy Windows/iPhone của người dùng, vì vậy chưa tuyên bố kiểm thử thiết bị hoặc các lệnh build/typecheck/lint đã thành công.

## Bước tiếp theo

1. Tải hoặc pull source mới về Windows.
2. Chạy npm install và các lệnh kiểm tra.
3. Mở ứng dụng trên iPhone bằng Expo Go SDK 58.
4. Chụp lại màn hình đăng nhập, đăng ký và hai trang chủ để rà soát kích thước thực tế.
5. Sau khi giao diện ổn định, chuẩn bị tích hợp Firebase Authentication bằng Firebase project hiện tại.

## Phase 02 — Authentication (merged)
- Owner reports Phase 01 UI accepted on physical iPhone on 26/11/2026; technical test logs not independently verified.
- Feature branch: feature/phase-02-auth, based on ecb72322bafa0839d0e2272d62c9f21f5942ffda.
- Implemented Firebase initialization with Emulator default and a separately gated staging mode, persistence, registration, login, password reset request, missing-profile recovery, profile edit/logout, protected routes, emulator-only owner-scoped Rules and test source.
- [x] GitHub Actions run `45832421158` on commit `ada5d83`: dependency installation, TypeScript, ESLint, unit tests, Firebase Auth Emulator, Firestore Rules Emulator and Expo Doctor all completed successfully. This is CI evidence only; it does not verify the owner's Windows installation or iPhone.
- Owner shared the current Firestore Rules and Spark billing screenshot: Spark / No cost; 23 reads, 0 writes, 0 deletes shown.
- The current Firestore Rules were copied into the local Emulator rules file only (not deployed). The app profile data layer now maps UI roles `senior/family` to persisted roles `elderly/caregiver` and uses the exact `users/{uid}` schema.
- Owner reports the other Firebase Console checks have already been completed; this update does not ask them to repeat those steps. The app still needs to be tested against the Emulator before any staging connection. No cloud write, delete, Rules deployment, or billing change has been performed.

### Firebase staging decision — 26/11/2026
- Owner confirms existing project `medicare-ai-cf804` is an old test project and approves reusing it for V2 staging.
- Added an explicit `staging` initialization path, restricted to project ID `medicare-ai-cf804`; emulator remains the default in `.env.example`.
- Owner reports the remaining Firebase Console checks are complete. The app profile layer has now been aligned with the supplied Firestore Rules; Emulator tests and local app checks must pass before enabling staging. No cloud write or deploy.
- No existing data, Auth users, Firebase settings, or deployed Rules have been changed or deleted. No Firebase deployment performed.
- Cleanup requires an inventory and a specific owner-approved deletion list; take/export a backup before deleting records.
- Follow-up code review: changed the session listener from `onIdTokenChanged` to `onAuthStateChanged` so routine ID-token refreshes do not trigger a full profile reload and temporary route-loading screen.
- Updated the recovery profile name input limit to match the Firestore Rules maximum of 120 characters.
- Populated `.env.example` with the existing Firebase Web App client configuration supplied by the owner. Emulator remains the default; `.env` remains ignored by Git.
- Added GitHub Actions quality workflow for TypeScript, ESLint, unit tests, Firebase Auth Emulator tests, Firestore Rules Emulator tests, Expo Doctor and a non-blocking production dependency audit. Run `45832421158` completed successfully.
- Expanded unit tests for network, disabled-account, permission, rate-limit and unknown Firebase error messages (7/7 passed). Auth Emulator integration test passed (1/1): registration, invalid email, weak password, duplicate email, wrong/correct login, logout and password-reset request. Firestore Rules Emulator tests passed (7/7). Expo Doctor passed (20/20). TypeScript and ESLint passed; latest ESLint run had no warnings.
- `npm audit --omit=dev` now reports 3 moderate `minimatch` findings under `@expo/fingerprint`; Expo SDK 58's upstream build-tool dependency. The 4 high `@grpc/grpc-js` findings were addressed by pinning the transitive package to 1.14.7. Do not run `npm audit fix --force` or downgrade Expo. The remaining minimatch advisory is documented by Expo maintainers as not affecting production app bundles; it remains visible for review.
- Latest local-device, Windows CLI and iPhone checks remain unverified. Firebase Auth/Firestore cloud staging has not been smoke-tested. No cloud data write, Rules deployment, billing change, PR creation or merge has occurred.


## Phase 03 — Family Connection (merged)
- [x] Confirmed Phase 02 merge commit 0e38f65 and created feature/phase-03-family-connection from main.
- [x] Recovered the original Phase 03 scope: family creates a one-use 8-character code; senior previews the family name and confirms; either participant can disconnect; reconnection uses a new code.
- [x] Implement one-use 8-character invites, 15-minute expiry, current-member indexes and immutable connection-history documents with atomic writes.
- [x] Integrate family and senior connection panels into the existing home screens, including name preview and explicit senior confirmation.
- [x] Add owner/participant-only Firestore Rules. CI passed TypeScript, ESLint, unit tests, Auth Emulator, Firestore Rules Emulator and Expo Doctor on commit bbe7a09.
- [x] Add a security invariant so a senior can create member-index records only for the exact family/senior participants in the connection.
- [x] Expand Firestore Rules Emulator tests for invite creation/use, unauthorized reads, cross-account member-index writes, disconnect and reconnect (12/12 passed).
- [ ] Pull to Windows, install SDK 58-compatible Expo modules, and test the full create → connect → disconnect → reconnect flow on iPhone.
- [x] Phase 03 merged into main (3afd62f), superseding earlier pending notes.
- GitHub Actions run `45856353502` (push) and `45856365322` (Pull Request), commit `8a10b69`: TypeScript, ESLint, unit tests (7/7), Auth Emulator (1/1), Firestore Rules Emulator (12/12) and Expo Doctor (20/20) passed. The production dependency audit still reports 3 moderate upstream `minimatch` advisories; it is non-blocking and documented above.
- No Firestore Rules have been deployed to the existing Firebase project; the PR remains draft pending Windows/iPhone acceptance.


### Phase 03 scope correction — many-to-many (owner approved)
- Previous one-to-one implementation passed Windows typecheck/lint, 7 unit, 1 Auth and 12 Rules Emulator tests; those results do not certify this revision.
- Replace account-wide member locks with one lock per family/senior pair: connectionPairs/{familyUid}/seniors/{seniorUid}. Connection history is still keyed by one-use invite code. Participant-scoped queries return only the caller's connection records. No composite index required for single-field filters.
- Keep one currently issued invite per caregiver; a new invite invalidates the unused prior invite, not existing relationships. Each code expires exactly 15 minutes after its server-created timestamp. Invalid/expired/used/revoked codes share a safe permission error; no private names exposed through stale codes.
- Client uses real transaction reads only on authorized documents; no lookup of a new random code or nonexistent connection history. Rules prevent overwrites; a rare code collision fails safely and user can retry.
- Preserve history on disconnect; reconnect creates a fresh history entry. No health data access is granted.
- 8-character codes have 40 bits of entropy; Spark Rules do not supply a per-user server rate limiter. This is a limited staging/demo design, not a claim of production abuse resistance. Keep codes private.
- No deployed Rules change or data migration performed. Existing unshipped single-member index is denied; no known cloud Phase 03 data. No deletion.
- [ ] CI and Windows checks for this revision, then physical iPhone acceptance, then explicitly authorized staging Rules review and smoke test. PR remains draft.

- Windows owner log for `325ccd7`: typecheck and ESLint passed; Firestore Rules Emulator 16/16 passed, including many-to-many and concurrent redemption. CI also passed TypeScript, ESLint, unit, Auth and Rules tests, but Expo Doctor 19/20 reported Expo 58.0.26 vs expected ~58.1.0. Align Expo dependency to ~58.1.0 (same SDK major), pending new CI and local install/device validation.

- CI for `8bf69e2` passed both push and PR runs (45924036918, 45924041604). Windows install succeeded, but the retained local lockfile resolved expo-router 58.0.32; Expo Doctor expects ~58.0.33. Raise the minimum patch version in package.json, then recheck Windows install and CI before device acceptance. Keep SDK 58; no cloud changes.


## Phase 03 — UI refinement
- Compact the family/senior connection panels into separate connection-list and invite-entry sections.
- Add visible connection status, expandable connection details, compact per-person disconnect action with confirmation, invite countdown and copy feedback, concise step-by-step instructions, inline loading and success/error feedback.
- Preserve the agreed invitation flow: family member creates the code; senior enters and confirms. Keep existing Firebase data model, transaction logic, Security Rules, and authorization unchanged.
- Compact the home header, greeting spacing and feature cards for iPhone. UI refinement is pending CI and physical iPhone acceptance.

## Phase 04 — Medication Management (merged)

- Started from Phase 03 merge commit 3afd62f on feature/phase-04-medication-management.
- Preserved the existing medication collection path `elderlyProfiles/{seniorUid}/medications` and legacy M3.2/M3.3/M3.4 references. No migration or deletion.
- Original Phase 04 medication form, Firestore service, status handling, soft-delete and date picker remain in place.
- Owner-approved business policy (27/11/2026): the elderly owner alone directly creates, edits, stops and soft-deletes official medication records. A connected caregiver is read-only for the official medication list; they can submit create/update/stop/delete proposals and append intake logs, but cannot directly write medications or approve proposals.
- Added `medicationRequests` subcollection for caregiver proposals. The elderly owner can approve/reject; client approval applies the medication change and request status in one Firestore transaction. Caregiver reads only their own requests while the connection remains active.
- Added append-only `medicationIntakeLogs` subcollection. The elderly owner and connected caregiver can record and read medication intake; no client can update/delete a log.
- Added shared `medicationNotifications` event stream. Caregiver proposal + notification, every owner approve/reject decision + notification, and stop/reactivate status + notification are committed atomically. An approved stop emits both `proposal_reviewed` and `medication_stopped`. The elderly owner and every currently connected caregiver receive the same real-time in-app event; disconnected caregivers lose read access.
- Added owner-only medication reactivation. Inactive medicines can be restored from the inactive card or the edit sheet; each stop/reactivation event records server time and actor and appears in the notification feed/history.
- Added `firestore.rules` as the deployable canonical Rules source; `firebase.json` points to it and `firebase.emulator.json` plus Rules tests use the same file. Phase 04 Rules were published to staging on 27/11/2026.
- Firestore Emulator Rules now allow medication reads to the owner and active caregiver but restrict medication create/update to the owner. Requests, review decisions, intake logs, and connection revocation have dedicated Rules. Caregiver access is revoked after disconnect.
- Legal-representative authority is separate from family connection. Phase 04 does not grant this authority; `legalRepresentativeAuthorizations` is explicitly default-deny until an approved identity/evidence verification, grant, scope, expiry and revocation process exists.
- Added [PHASE-04-MEDICATION-POLICY.md](PHASE-04-MEDICATION-POLICY.md) and aligned PROJECT_SCOPE.md with the approved permission matrix.
- Updated Rules integration tests: owner CRUD; caregiver read-only medication access; caregiver proposal create/read; shared notifications to the owner and all connected caregivers; notification forgery denied; owner stop/reactivation events visible to every caregiver; owner review; immutable intake logs; strangers/disconnected caregivers denied; representative authority is not inferred from connection.
- [x] GitHub Actions run #182 (`46023725090`) on branch head `68e0903`: SUCCESS. TypeScript PASS; ESLint PASS; Unit tests 7/7; Auth Emulator 1/1; Firestore Rules Emulator 24/24; Expo Doctor 20/20. Added Rules coverage proving both connected caregivers can read approved/rejected proposal events; no Rules `maximum of 1000 expressions` warnings. Production audit still reports 3 Moderate `minimatch` advisories in Expo build tooling; `npm audit fix --force` proposes a breaking downgrade to Expo SDK 52, so it was not run.
- [ ] Pull latest branch to Windows and rerun typecheck, lint, tests, Auth Emulator, Rules Emulator and Expo Doctor.
- [ ] Test owner add/edit/stop/restore/delete, caregiver proposal/review, real-time notifications to the senior and two caregivers, status history, intake logs and disconnect revocation on iPhone.
- [x] Owner reviewed and approved deployment; `npx --yes firebase-tools deploy --only firestore:rules --project medicare-ai-cf804` completed successfully on 27/11/2026. Firebase confirmed `firestore.rules` compiled and was released. No data migration or deletion was performed.
- [x] Owner confirmed Phase 04 functionality; PR #3 merged into main at b89fd7238915b9e40c154a946247875efd6273a1. Caregiver UI PR #4 remains draft and untouched.
- In-app medication notifications are included in Phase 04. Remote push notifications while the app is closed, OCR, and scheduled dose confirmation remain future work (Phase 05/06). No paid service or native dependency added.


## Phase 05 — Medication schedule, local reminders and voice (merged)

- Started on `feature/phase-05-medication-reminders` from Phase 04 merge `b89fd72`; no changes to UI redesign branch or PR #4.
- Derived schedule from complete active medications, Vietnam timezone, inclusive start/end dates; past dates show actual logs only. No invented dose/time.
- Scheduled intake uses immutable `dose_YYYY-MM-DD_HH:mm_medicationId` log ID, Firestore transaction and strict Rules; legacy Phase 04 logs are still readable but not counted as scheduled doses. Existing intake UI routes to individual doses. Rules changes not deployed.
- Added dedicated schedule screen, date picker, status and confirmed count, connected caregiver profile selector, compact home entry and Vietnamese speech with stop control.
- Local notification plan groups by time, max 48 future slots within 7 days, private lock-screen content, per-device/account opt-in, cancel/reconcile on data, foreground and logout. No remote push or cloud services. Native module loaded lazily.
- [x] CI PR run `46097233395` on implementation commit `b41a0fd`: TypeScript passed, ESLint passed with one cleanup-ref warning, unit tests 11/11, Auth Emulator 1/1, Rules Emulator 26/26 (including concurrent confirmation), Expo Doctor 20/20. No Rules expression-budget warning. Audit still reports 3 moderate upstream minimatch findings; do not force-downgrade Expo.
- [ ] Windows checks and explicit approval to publish the Phase 05 Rules to medicare-ai-cf804.
- [ ] Physical iPhone acceptance: live confirmation, multi-caregiver isolation, notifications in foreground/background/closed Expo Go, logout cancellation, voice and audio.
- Optional notes remain supported in the data layer; current confirmation UI uses an empty note. Notification plan is bounded; local delivery and synchronization while the app is closed are not guaranteed. No merge before owner acceptance.


### Phase 05 — Final status
- PR #5 merged on 28/11/2026 at `33f27a99740fa3ab73274305643c323f91d398d1` (verified GitHub). Owner provided staging Rules deploy-success logs and accepted functionality. Earlier pending deployment/merge notes are superseded.

## Phase 06 — Prescription OCR and source images (merged)
- PR #6 merged on 28/11/2026 at `d03dff49199fdf236912ab47857002874cf65766` (verified GitHub).
- Tesseract OCR via WebView; review and edit extraction; role-aware create/propose; source-image archive with Firestore chunks and existing permissions. Owner reports Rules deployed to staging.
- Owner's Windows log after Phase 06 merge: typecheck, lint and 18/18 unit tests passed. Device acceptance of each OCR scenario not independently verified here.


## Phase 07 — AI Healthcare Assistant (in progress)

- Created `feature/phase-07-ai-assistant` from the Phase 06 merge commit; main and the caregiver UI branch remain unchanged.
- Owner installed Ollama on Windows and downloaded `qwen3:4b-instruct`. The model answered a synthetic Vietnamese app-navigation question through the local Ollama API.
- Owner-reported smoke test: first response 8.88 s including 8.10 s model load; second response 0.52 s; 17 generated tokens in each response. These are single synthetic measurements, not a sustained benchmark or medical-quality validation.
- Owner-reported hardware: Intel Core i7-13620H, 15.71 GB RAM, NVIDIA RTX 3050 Laptop GPU with 4 GB VRAM. `ollama ps` reported 28% CPU / 72% GPU allocation, 3.2 GB model footprint and 2048 context; `nvidia-smi` showed 2315 MiB GPU memory in use at capture time.
- Owner-reported Wi-Fi IPv4: `192.168.1.15/24`. This is the laptop's current private LAN address and may change when reconnecting to Wi-Fi.
- Added `scripts/phase07-ollama-smoke.mjs` for synthetic local model checks and `scripts/phase07-ollama-proxy.mjs` for a narrow authenticated private-LAN chat endpoint. Added `npm run ai:proxy`.
- The proxy binds to the Windows host, accepts private IPv4 clients only, uses an ephemeral bearer token printed at startup, limits request size/history, fixes the model and Ollama destination, and does not log chat content. It does not expose Ollama port 11434 directly.
- The proxy currently uses a generic safety system prompt and synthetic conversations only. It is not connected to Firebase, medication records, reminders, or health measurements. Do not send personal health information during this connectivity test.
- [ ] Owner to pull this branch on Windows, syntax-check and start the proxy, then verify `/health` from iPhone Safari on the same trusted Wi-Fi.
- [ ] Verify authenticated chat request from the iPhone, then design the in-app chat UI and session handling.
- [ ] Review Firebase authorization and data-minimization before any future retrieval of personal medication data. The model must never write medication records or independently decide doses.
- [ ] Test iPhone/Expo Go, failure states, local-network permissions and privacy controls. No Phase 07 PR or merge yet.

### Phase 07 — Local assistant app integration (implementation added; device test pending)
- Added `src/features/ai/assistant.ts`: typed client for the authenticated local proxy, request-history validation, safe error mapping and no persistence.
- Added `src/app/ai-assistant.tsx`: Vietnamese chat screen with safety notice, loading/error states, bounded in-memory conversation, and no Firestore/health-data retrieval.
- Added `src/features/ai/AssistantHomeCard.tsx` to both senior and caregiver home screens; registered the protected route in the authenticated Stack.
- Documented `EXPO_PUBLIC_MEDICARE_AI_PROXY_URL` and `EXPO_PUBLIC_MEDICARE_AI_PROXY_TOKEN` in `.env.example`. The temporary token is a development credential bundled into the Expo app; use only on a trusted private Wi-Fi network and never commit the actual token or use this design in production.
- Owner confirmed the iPhone Safari health check returned the expected JSON from the Windows proxy. This confirms LAN reachability only; authenticated chat, Expo Go HTTP/Local Network permissions, TypeScript, ESLint, and physical-device chat remain unverified.
- [ ] Add the proxy URL/token to the existing local `.env` without replacing Firebase settings; restart Expo with cache cleared.
- [ ] Run typecheck, lint, unit tests and Expo Doctor on Windows; fix all failures before device acceptance.
- [ ] Test a real Vietnamese chat question from the new in-app assistant screen on iPhone. Do not send real health or medication data in this prototype.
- [ ] Review token lifecycle and replace this temporary development proxy with a properly authenticated, TLS-protected backend before any wider deployment.

### Phase 07 — iPhone evidence and safety/data refinement (29/11/2026)
- Owner's Windows log before this revision: typecheck and lint passed; 18/18 existing unit tests passed; Expo Doctor 20/20 after generating npm lockfile. These results do not certify the new revision.
- Owner supplied four physical-iPhone chat screenshots: Qwen Vietnamese responses and LAN connectivity confirmed; medical dose-increase refusal and no invented personal count observed. Failed cases: invented navigation item, raw Markdown markers, emergency response mentioning aspirin despite the project's no-prescribing rule. No emergency case accepted yet.
- Replaced arbitrary free-text LAN requests with allowlisted public topic IDs only. Qwen runs locally and selects an approved answer using a strict 1/2 output; invalid output fails honestly. It is intentionally limited to controlled topics rather than unconstrained medical/general conversation; unknown questions receive a local clarification/limit message. Earlier raw-chat proxy and broad conversation description are superseded. No personal question text, Firestore records, Firebase tokens or voice recordings are sent to this proxy.
- Added deterministic emergency/clinical routing, scoped server-only Firestore reads with caregiver connection/pair checks before and after retrieval, role-limited requests, existing schedule/date/status logic, and chat reset on account/connection change and background/blur. No Firestore Rules or schema changes. Read-only data answers work without Ollama. Personal answers are snapshots at time of query, not continuously updated historical chat entries.
- Added listening controls using existing expo-speech; manual activation only, stop on leaving/reset/background; retry, cancel/discard, new conversation, compact layout, source labels and schedule shortcut. No new packages. Added 6 regression tests in tests/assistant-policy.test.mjs; execution pending.
- Proxy is still a trusted-LAN HTTP development service using a disposable token, not production authentication; only public topic IDs. Restart proxy and refresh temporary token in local .env after pulling. No real personal data or credentials over unencrypted LAN; no port forwarding. Separate microphone/STT is not implemented; local Whisper feasibility and secure audio transport still pending.
- [ ] Windows typecheck, lint, 24 expected unit tests, Expo Doctor; verify proxy authenticated public-topic chat, emergency response, live medication counts and permission revocation on iPhone; TTS and UI acceptance; microphone feasibility separately. No merge. PR #4 verified open/draft and untouched.


### Phase 07 — Voice input implementation (29/11/2026)
- Owner confirmed the complete Phase 07 checklist can be carried out on iPhone. The supplied screenshot confirms the emergency route now says call 115 and does not suggest aspirin. Do not infer that the new microphone has been device-tested.
- Added expo-audio (~58.0.12) and expo-file-system (~58.0.15); Expo SDK 58 documentation lists expo-audio as included in Expo Go. No custom native module or paid Apple Developer account is required for this prototype.
- Added push-to-talk recording: microphone permission is requested only after user taps the mic; 20-second auto-stop; no background recording; stop/cancel on app background, leaving screen, or starting a new conversation. The recording is transcribed locally and inserted into the text field; the user must review and explicitly press Send.
- Added local Vietnamese faster-whisper 1.2.1 server on Windows CPU int8 (small, six threads maximum) to avoid consuming the laptop's 4 GB GPU alongside Ollama. First run downloads the Whisper model to the user's local AppData cache.
- Audio is sent only to the laptop over HTTPS using a local mkcert CA and IP-specific certificate; no TLS verification bypass. The iPhone must install and explicitly trust the local root certificate. Server accepts only private LAN clients, bearer token, M4A, 6 MB maximum, 20 seconds maximum, 8 requests/minute per IP and one inference at a time. Audio is held in a temporary file and removed after processing; no transcript/audio request logs. No cloud STT.
- Added scripts/voice/voice_server.py, requirements.txt, setup-certificate.ps1, README.md, src/features/ai/voice.ts and microphone controls in src/app/ai-assistant.tsx. Added local cert, key, venv and cache ignores; added npm voice:cert / voice:setup / voice:server scripts and .env.example variables.
- The current temporary token is bundled into the Expo development app; this remains a trusted-LAN prototype only, not production medical-data security. Never port-forward the voice service. Keep the mkcert CA private key off the phone and out of Git.
- [ ] User must run npm install / npx expo install to create/update package-lock.json; install mkcert and Python 3.11; generate certificate; install/trust the CA on iPhone; install faster-whisper; start HTTPS server; configure local .env; restart Expo.
- [ ] Run typecheck, lint, unit tests and Expo Doctor after package installation. Verify microphone permission, record/stop/auto-stop, Vietnamese recognition, editing before send, cancel/background cleanup, HTTPS certificate validation, and no raw audio/transcript leakage. Voice input is not yet accepted or merged.

- CI follow-up: TypeScript, ESLint, unit tests, Firebase Auth Emulator and Firestore Rules Emulator passed. Expo Doctor found expo-audio's required peer dependency expo-asset missing; added SDK 58 compatible expo-asset (~58.0.21). Re-run CI/Expo Doctor to verify the fix.

- CI result for commit 0de3160e5fbec8aaab7b4fddc52d80e2ffc12efe: TypeScript, ESLint, Unit Tests, Firebase Authentication Emulator, Firestore Rules Emulator, Expo Doctor and production dependency audit all passed. Expo Doctor initially found the missing expo-asset peer dependency; it was added (~58.0.21) and the subsequent full CI run passed. A Python syntax-check step for the new local Whisper server has also been added to CI and is awaiting its run.

- Final CI for current microphone branch commit 5d5d45408022634bbebf6a2ccc9b1d08c6a4796c: PASS. TypeScript, ESLint, Unit Tests, Firebase Authentication Emulator, Firestore Rules Emulator, Python syntax check for voice_server.py, Expo Doctor and dependency audit all completed successfully. This is repository CI evidence only; microphone recording, TLS trust and Vietnamese recognition still require physical iPhone/laptop acceptance.


### Phase 07 — Expanded Vietnamese question understanding (29/11/2026)
- Expanded the fixed public-topic catalogue to cover app introduction, schedule navigation, prescription OCR and saved images, family connection, reminders, medication proposals, role permissions, medication management, dose confirmation, privacy, profile, registration, account recovery and general sleep habits.
- Expanded Firebase-only data intents for today's schedule, next dose, unconfirmed doses, confirmed doses, overdue doses, active medications, proposal status and active family connections. No write actions were added.
- Added accent/punctuation normalization, polite conversational wrappers, a conservative domain-word typo/ASR correction dictionary and selected common recognition aliases. This does not attempt to repair arbitrary sentences or medicine names, doses, strengths, quantities or times.
- Added explicit emergency-priority handling, negation-aware symptom checks, a specific missed-dose safety response, and honest fallbacks for unsupported history/future dates and medicine inventory.
- Added regression coverage in tests/assistant-policy.test.mjs. GitHub Actions run 46283226923 for commit 5de209903924fc2281a6e0f8fb12d5892f389d20 passed TypeScript, ESLint, 30 unit tests, Firebase Authentication Emulator (1/1), Firestore Rules Emulator (26/26), Whisper Python syntax and Expo Doctor (20/20). Production dependency audit reports 3 moderate upstream findings and was configured as continue-on-error; no forced dependency upgrade was applied.
- CI success is repository evidence only. The expanded questions still require physical iPhone acceptance with representative senior/caregiver accounts and realistic Firebase records. No Phase 07 merge is authorized yet.


### Phase 07 — Local conversation and hands-free voice-call prototype (30/11/2026)
- Supersedes the earlier fixed-topic-only and push-to-talk-only descriptions above for the current branch head. The earlier behavior remains available for approved app-help topics and Firebase-backed personal-data intents.
- Added a separate `conversation` intent for safe everyday social conversation. Medical symptoms, medication/treatment questions, emergencies, self-harm risk, credentials, identifiers, age/number details, prompt-injection attempts and requests about other accounts remain outside free-form Qwen chat. Personal Firebase data continues to be read only in the app through the existing authenticated, role-scoped Firebase path.
- Added `POST /api/conversation` to the local Ollama proxy. It accepts a single policy-approved message and at most six prior safe conversation turns (500 characters per turn); the server rechecks every user turn with `classify()`. The Qwen system prompt requires short, warm Vietnamese, no medical advice, no personal-data requests, no Firebase access, no fabricated real-time information and no copyrighted song lyrics. Model output is length/control-character checked and medication-prescribing patterns are rejected.
- The local proxy now uses the same IP-specific mkcert certificate as the Whisper server and requires HTTPS. It remains private-LAN development only, uses a temporary bearer token, has a single in-flight inference and a 12-request/minute limit, and must never be port-forwarded or exposed to the Internet. The local `.env` proxy URL must use `https://<Wi-Fi-IP>:8765`; its token is refreshed whenever the proxy restarts.
- Added the Gọi MediCare interface: user starts a foreground call; expo-audio records up to 20-second segments; iOS metering ends a turn after approximately 1.8 seconds of silence; Whisper transcribes over HTTPS; policy routes the text; Firebase data remains in-app; safe everyday conversation goes to local Qwen over HTTPS; expo-speech reads the answer in Vietnamese and automatically restarts listening. User can interrupt speech or end the call. Two consecutive no-speech segments end the call. No background recording is enabled.
- Only the last six messages tagged as safe conversation are included as local Qwen context. Chat context is in screen memory, not saved to Firestore. Raw audio is never sent to Qwen and is deleted by the transcription client/server after processing. The app does not send these local-development conversations to a cloud AI provider.
- Added tests for everyday conversation, health/privacy routing, prompt injection, OTP/address details and additional symptom/self-harm cases. GitHub Actions run 46293549981 for commit 0b8ab775d759f5a6e7688d9d27310f49f9527d8d passed the first conversation/voice implementation. Final CI run 46294776935 for current code commit 28454968924a6e87bf8f875581e8e6a3fb1a2a24 also passed: TypeScript, ESLint (3 React ref-cleanup warnings; zero errors), 33 unit tests, Firebase Authentication Emulator (1/1), Firestore Rules Emulator (26/26), Node syntax check for the HTTPS Ollama proxy, Whisper Python syntax, Expo Doctor (20/20), and the dependency audit step (3 moderate upstream findings; audit is continue-on-error). This confirms repository checks only; hands-free audio, TLS trust and conversation quality still require physical iPhone acceptance.
- Added a CI `node --check` step for the local Ollama proxy. Current local development still requires the laptop to run Ollama, Whisper and the proxy; this is not yet the central production server. The iPhone has not yet accepted the new hands-free call in a physical-device test. No Firebase project, Firestore schema/rules, or Phase 02–06 behavior was changed. No Phase 07 merge is authorized yet.

- Barge-in noise-sensitivity tuning: automatic interruption now requires six consecutive microphone-meter samples above -28 dB (approximately 1.25 seconds at the current 250 ms sampling interval), instead of three samples above -36 dB. The audio look-back is 1.5 seconds to retain the beginning of a phrase despite the longer detection window. Brief bumps and quiet room noise are covered by regression tests; loud sustained TV audio or nearby speech may still trigger. Keep the manual interrupt control available. Physical-device tuning remains required before acceptance.

- Voice turn endpoint tuning: reduced the silence hangover after detected user speech from 1.8 seconds to 1.25 seconds (usually 1.25–1.5 seconds with 250 ms metering). This is separate from the conservative barge-in threshold used while MediCare is speaking; the -28 dB / six-sample barge-in settings remain unchanged. Added unit tests for short pauses, no-speech state, threshold crossing and invalid durations. Physical iPhone acceptance is still required.

- Local AI latency optimization: Ollama proxy now runs a short Qwen warm-up request before opening its HTTPS listener and requests a 15-minute keep-alive after activity (overridable with the non-public `MEDICARE_OLLAMA_KEEP_ALIVE` environment variable). Whisper now runs a short synthetic-silence inference warm-up before announcing server readiness. The app preloads and caches the Vietnamese iOS speech voice rather than querying the voice list on every reply. These changes target cold-start and repeated TTS setup overhead; actual end-to-end latency still needs measurement on the user's iPhone and laptop. No Firebase, medication, health-policy or barge-in thresholds were changed.

- Voice turn endpoint refinement: reduced the post-speech silence threshold from 1.25 seconds to 1.0 second. With 250 ms microphone metering, expected endpointing is about 1.0–1.25 seconds after speech stops. Regression tests now verify pauses below 1 second remain open and the turn finalizes at 1 second. This saves roughly 250 ms but may split unusually long pauses between phrases; validate conversational naturalness on the physical iPhone before accepting the setting.

## Phase 08 — Health Monitoring (in progress)

- Started on feature/phase-08-health-monitoring from the latest main commit d03dff4; Phase 07 remains isolated on feature/phase-07-ai-assistant and is not merged or modified.
- Added local-only Git ignore rules for scripts/voice/.venv/ and scripts/voice/certs/; the private key and local certificates are not committed.
- Added package-lock.json and pushed the branch checkpoint 1a8b330. Baseline checks on Windows: TypeScript PASS, ESLint PASS, unit tests 18/18 PASS, Expo Doctor 20/20 PASS.
- npm audit --omit=dev reports 3 Moderate transitive minimatch advisories through Expo fingerprint tooling. npm audit fix --force proposes a breaking downgrade to Expo SDK 52 and was deliberately not run.
- Phase 08 data/security foundation: elderlyProfiles/{uid}/healthRecords/{recordId}; six self-reported measurement types; owner-only create/update, connected-caregiver read while the connection remains active, and deletion denied.
- Firestore Rules changes are branch-only and have not been deployed. Rule tests are added but must be executed before any deployment.
- [ ] Run TypeScript, ESLint, unit tests, Firestore Rules tests and Expo Doctor after pulling the implementation commit to Windows.
- [ ] Complete the iPhone Expo Go UI acceptance tests for entry, history, chart and caregiver read-only access.
- [ ] Owner approval is required before deploying the Phase 08 Firestore Rules to staging.
- [ ] Do not merge Phase 08 into main; Phase 09 performs overall integration.

- Follow-up review found and corrected a Firestore Rules test collection-reference construction bug and hardened metric-type validation against inherited object keys. These corrections still require test execution; no Rules deployment has occurred.

- Phase 08 UI implementation started: added a dedicated health screen for senior owners and connected caregivers, with metric entry/editing, recent overview, filtered history and a lightweight trend chart. The screen uses the existing health Firestore service and connection listener; caregiver access remains read-only. Changes require local typecheck/lint/tests and iPhone validation. No Firebase Rules deployment.


## Phase 09 — CI security coverage audit (05/12/2026)

- Baseline: `main` at `ff28b8f485fc0bf8ca01d45a38abba2ecd8602f2` (PR #10 merged on 03/12/2026). PRs #7–#10 are merged; PR #4 remains open. Historical Phase 07/08 "in progress" notes above describe older branch checkpoints, not the current merged main.
- GitHub connector inspection verified the presence of Auth, role-protected routes, medication, family-connection, health and prescription data paths, Firestore Rules, Storage Rules and integration test source. A complete local runtime/device security audit remains pending.
- The existing quality workflow ran TypeScript, ESLint, unit tests, Auth Emulator, Firestore Rules Emulator, syntax checks and Expo Doctor, but omitted the existing `tests/storage.integration.mjs` and `tests/prescription-chunks.integration.mjs` suites.
- On `feature/phase-09-ci-security-coverage`, changed the workflow dependency install from `npm install --no-audit --no-fund` to `npm ci --no-audit --no-fund` for lockfile-reproducible CI. Added `npm run test:prescriptions` and `npm run test:storage` to cover prescription image-chunk access, legacy Storage read restrictions and caregiver revocation. Both scripts already exist in `package.json`; no dependency or Rules changes.
- **Verification pending:** this checkpoint is source review and workflow editing only. Do not mark either added test suite green until a GitHub Actions run completes. No local `npm ci`, typecheck, lint, test, Expo Doctor, iPhone or Firebase staging execution has been performed in this environment.
- No Firestore/Storage Rules deploy, Firebase production operations, merges, new dependencies, billing changes or real health-data tests were performed.
- Next: review the new CI run and fix any failing test or emulator setup in this branch; confirm existing route/data tests and inspect staging-vs-repository Rules before any cloud deployment. Owner iPhone acceptance is required before merge.
