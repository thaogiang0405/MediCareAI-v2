# MediCare local voice and conversation prototype (development only)

## User experience

- The user installs/opens MediCare and starts a voice call from the assistant screen.
- The app records only while the assistant screen is active. During normal listening, iOS audio metering ends a user turn after 1.25 seconds of detected silence (typically about 1.25–1.5 seconds because metering is sampled every 250 ms); each user turn is capped at 20 seconds. Short pauses below this window do not submit the recording.
- While MediCare speaks, the microphone remains active in a temporary local recording. Call audio is routed through the iPhone earpiece to reduce speaker echo. Automatic barge-in is deliberately conservative: six consecutive metering samples above -28 dB (about 1.25 seconds) are required before TTS stops. Brief knocks and quiet room sounds should not trigger it. A 1.5-second look-back helps preserve the beginning of the user's phrase. Loud sustained TV audio or another nearby speaker can still trigger it; retain the manual interrupt control as a fallback.
- If the user does not interrupt, the temporary monitoring recording is deleted locally when TTS finishes and is never uploaded. Monitoring segments rotate every 75 seconds. If the user interrupts, the app sends the recording to the Windows laptop over HTTPS; the server skips the pre-interruption portion before transcription. Raw uploads are capped at 100 seconds and 6 MB.
- faster-whisper transcribes Vietnamese locally on CPU (small, int8). The server runs a short silent-audio inference warm-up before announcing readiness, so the first real transcription does not pay the model's initial execution setup cost.
- The transcript is passed through the MediCare policy layer. Emergency, clinical, medication, personal-data and app-data requests are handled locally in the app; they are not forwarded as free-form chat to Qwen.
- Safe everyday conversation is sent to the Qwen model running on this same laptop over the trusted LAN. Only the last six safe conversational turns are sent for context. No Firebase records, Firebase tokens, medication data, credentials or raw audio are sent to Ollama.
- The app reads the reply aloud with the phone's Vietnamese system voice, then automatically listens for the next turn. The user can interrupt the reply or end the call at any time.
- The call runs only while the assistant screen is active. There is no background recording. Two consecutive segments with no recognized speech end the call automatically.
- Audio files are deleted from the app cache after local discard or transcription, and from the laptop temporary directory after transcription. Conversation history is kept only in the current screen's memory and is cleared when the conversation is reset or the screen is left.

## Windows setup

1. Install Python 3.11 (64-bit) if `py -3.11 --version` does not work.
2. Install mkcert: `winget install -e --id FiloSottile.mkcert`.
3. Run `npm run voice:cert`. It creates a local CA and an IP-specific certificate under `scripts/voice/certs/`.
4. Transfer only `scripts/voice/certs/medicare-local-rootCA.cer` to the iPhone using OneDrive, iCloud Drive, or email to yourself. Install the downloaded profile, then enable full trust at Settings > General > About > Certificate Trust Settings. Never transfer the CA private key.
5. Run `npm run voice:setup` once from Windows CMD. This creates `scripts/voice/.venv` and installs the Python dependencies.
6. Run `npm run voice:server`. The first run downloads the Whisper small model. Keep the terminal open.
7. Copy the HTTPS URL and temporary token printed by the server into the local `.env`:
   - `EXPO_PUBLIC_MEDICARE_VOICE_URL=https://<Wi-Fi-IP>:8766`
   - `EXPO_PUBLIC_MEDICARE_VOICE_TOKEN=<temporary-token>`
8. Keep Ollama running with `qwen3:4b-instruct`. In a second CMD, run `npm run ai:proxy`. The proxy warms Qwen before it starts accepting requests and asks Ollama to keep the model loaded for 15 minutes after the latest request. Wait for `Qwen warm-up complete` before opening the app. Then copy its temporary token into the local `.env`:
   - `EXPO_PUBLIC_MEDICARE_AI_PROXY_URL=https://<Wi-Fi-IP>:8765`
   - `EXPO_PUBLIC_MEDICARE_AI_PROXY_TOKEN=<temporary-token>`
9. Restart Expo with `npx expo start --lan --clear`. The iPhone and laptop must be on the same trusted Wi-Fi network.

## Security notes

- Use only a trusted private Wi-Fi network. The Whisper certificate is issued for the laptop's current LAN IP and must be regenerated if that IP changes.
- Do not expose ports 8765 or 8766 to the Internet or configure router port forwarding.
- The Ollama proxy also uses the IP-specific mkcert certificate over HTTPS and a temporary bearer token for local development only. Conversation text is encrypted in transit but remains on the trusted LAN and is processed by Ollama on the laptop; do not use this setup for production or discuss credentials, identifiers, or sensitive personal information.
- The temporary bearer tokens are bundled into the Expo development app and are not production authentication.
- Never commit `scripts/voice/certs/`, private keys, `.env`, recordings, or transcripts.
- Do not bypass TLS verification. If the iPhone does not trust the Whisper certificate, fix the certificate/profile setup instead.
- The iPhone microphone is never left recording in the background. Permission can be revoked in iOS Settings.
- Voice transcription and conversation are not a medical instruction system. Medication and health questions are routed through the app's safety policy, not free-form Qwen chat.
- This local development prototype is not a production medical-data transport. Production requires a central authenticated HTTPS service, per-user authorization, rate limits, observability without sensitive payload logging, and a privacy review.
