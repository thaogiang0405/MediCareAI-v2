# MediCare local voice transcription (development only)

- iPhone records a short M4A clip with expo-audio (included in Expo Go for SDK 58).
- The user taps Stop; the app sends the clip over HTTPS to the Windows laptop.
- faster-whisper transcribes Vietnamese on CPU (small, int8); no audio or transcript is sent to a cloud API.
- The app puts the transcript into the text field. The user reviews and presses Send. Audio is deleted from the app cache and from the laptop's temporary directory after transcription.
- Maximum clip: 20 seconds. Maximum upload: 6 MB. No background recording.

## Windows setup

1. Install Python 3.11 (64-bit) if py -3.11 --version does not work.
2. Install mkcert: winget install -e --id FiloSottile.mkcert.
3. Run npm run voice:cert. It creates a local CA and an IP-specific certificate under scripts/voice/certs/.
4. Transfer only scripts/voice/certs/medicare-local-rootCA.cer to the iPhone using OneDrive, iCloud Drive, or email to yourself. Install the downloaded profile, then enable full trust at Settings > General > About > Certificate Trust Settings. Never transfer the CA private key.
5. Run npm run voice:setup once from Windows CMD. This creates scripts/voice/.venv and installs the Python dependencies.
6. Run npm run voice:server. The first run downloads the Whisper small model. Keep the terminal open.
7. Copy the HTTPS URL and temporary token printed by the server into the local .env:
   - EXPO_PUBLIC_MEDICARE_VOICE_URL=https://<Wi-Fi-IP>:8766
   - EXPO_PUBLIC_MEDICARE_VOICE_TOKEN=<temporary-token>
8. Keep Ollama and its existing chat proxy running separately. Restart Expo with npx expo start --lan --clear.

## Security notes

- Use only a trusted private Wi-Fi network. The certificate is issued for the laptop's current LAN IP and must be regenerated if that IP changes.
- Do not expose port 8766 to the Internet or configure router port forwarding.
- The temporary bearer token is bundled into the development app and is not production authentication.
- Never commit scripts/voice/certs/, private keys, .env, recordings, or transcripts.
- Do not bypass TLS verification. If the iPhone does not trust the certificate, fix the certificate/profile setup instead.
- The iPhone microphone is never left recording in the background. Permission can be revoked in iOS Settings.
- Voice transcription is not a medical instruction system. Always review the recognized text before sending it to the assistant.
- This local development prototype is not a production medical-data transport.
