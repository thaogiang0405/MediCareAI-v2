from __future__ import annotations

import collections
import hmac
import ipaddress
import json
import logging
import math
import os
import secrets
import ssl
import tempfile
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import av
from faster_whisper import WhisperModel

CERT_DIR = Path(__file__).resolve().parent / "certs"
PORT = int(os.environ.get("MEDICARE_VOICE_PORT", "8766"))
MODEL_NAME = os.environ.get("MEDICARE_WHISPER_MODEL", "small")
CPU_THREADS = max(2, min(6, (os.cpu_count() or 4) - 2))
MAX_AUDIO_BYTES = 6 * 1024 * 1024
MAX_AUDIO_SECONDS = 100.0
TOKEN = secrets.token_urlsafe(32)
RATE_LIMIT = 8
RATE_WINDOW = 60
RATE_LOCK = threading.Lock()
REQUESTS: dict[str, collections.deque[float]] = {}
INFERENCE_LOCK = threading.Lock()

logging.getLogger("faster_whisper").setLevel(logging.ERROR)


def is_private_client(value: str) -> bool:
    try:
        address = ipaddress.ip_address(value.split("%", 1)[0])
        if isinstance(address, ipaddress.IPv6Address):
            address = address.ipv4_mapped
        if address is None or not isinstance(address, ipaddress.IPv4Address):
            return False
        networks = (
            ipaddress.ip_network("10.0.0.0/8"),
            ipaddress.ip_network("172.16.0.0/12"),
            ipaddress.ip_network("192.168.0.0/16"),
        )
        return any(address in network for network in networks)
    except ValueError:
        return False


def send_json(handler: BaseHTTPRequestHandler, status: int, payload: dict) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("X-Content-Type-Options", "nosniff")
    handler.send_header("Connection", "close")
    handler.end_headers()
    try:
        handler.wfile.write(body)
    except (BrokenPipeError, ConnectionResetError):
        pass
    handler.close_connection = True


def find_certificate_pair() -> tuple[Path, Path, str]:
    candidates = sorted(CERT_DIR.glob("*-key.pem"), key=lambda p: p.stat().st_mtime, reverse=True)
    for key in candidates:
        ip = key.name[:-len("-key.pem")]
        cert = CERT_DIR / (ip + ".pem")
        if cert.is_file():
            return cert, key, ip
    raise SystemExit(
        "Chua co TLS certificate. Chay: npm run voice:cert\n"
        "Khong duoc bo qua TLS hoac chuyen audio qua HTTP."
    )


CERTIFICATE, PRIVATE_KEY, CERTIFICATE_IP = find_certificate_pair()

print(f"Loading Whisper '{MODEL_NAME}' on CPU (int8), {CPU_THREADS} threads...")
MODEL_CACHE = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "MediCareAI" / "whisper-models"
MODEL_CACHE.mkdir(parents=True, exist_ok=True)
MODEL = WhisperModel(
    MODEL_NAME,
    device="cpu",
    compute_type="int8",
    cpu_threads=CPU_THREADS,
    num_workers=1,
    download_root=str(MODEL_CACHE),
)


def warm_up_model() -> float:
    started = time.perf_counter()
    warmup_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(prefix="medicare-whisper-warmup-", suffix=".wav", delete=False) as temp:
            warmup_path = temp.name
        with wave.open(warmup_path, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(16000)
            audio.writeframes(bytes(16000 * 2))
        segments, _info = MODEL.transcribe(
            warmup_path,
            language="vi",
            beam_size=1,
            condition_on_previous_text=False,
            vad_filter=False,
            temperature=0.0,
        )
        list(segments)
        return time.perf_counter() - started
    finally:
        if warmup_path:
            try:
                os.remove(warmup_path)
            except OSError:
                pass


print("Warming Whisper inference engine...")
WHISPER_WARMUP_SECONDS = warm_up_model()
print(
    f"Whisper model ready. Startup inference warm-up: {WHISPER_WARMUP_SECONDS:.1f}s. "
    "Audio is processed locally; transcripts are not logged."
)


class VoiceHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, _format: str, *_args) -> None:
        # Do not log request paths, audio metadata, or transcribed health information.
        return

    def _private_network(self) -> bool:
        return is_private_client(self.client_address[0])

    def do_GET(self) -> None:
        if not self._private_network():
            send_json(self, 403, {"error": "private-network-only"})
            return
        if self.path == "/health":
            send_json(self, 200, {"ok": True, "service": "medicare-local-whisper", "language": "vi"})
            return
        send_json(self, 404, {"error": "not-found"})

    def do_POST(self) -> None:
        if not self._private_network():
            send_json(self, 403, {"error": "private-network-only"})
            return
        if self.path != "/api/transcribe":
            send_json(self, 404, {"error": "not-found"})
            return
        supplied = self.headers.get("Authorization", "")
        expected = "Bearer " + TOKEN
        if not hmac.compare_digest(supplied, expected):
            send_json(self, 401, {"error": "unauthorized"})
            return
        content_type = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        if content_type not in ("audio/mp4", "audio/m4a", "audio/x-m4a"):
            send_json(self, 415, {"error": "unsupported-audio-type"})
            return
        if self.headers.get("Transfer-Encoding"):
            send_json(self, 400, {"error": "content-length-required"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length < 1024:
            send_json(self, 400, {"error": "audio-too-small"})
            return
        if length > MAX_AUDIO_BYTES:
            send_json(self, 413, {"error": "audio-too-large"})
            return

        client_ip = self.client_address[0]
        now = time.monotonic()
        with RATE_LOCK:
            history = REQUESTS.setdefault(client_ip, collections.deque())
            while history and now - history[0] > RATE_WINDOW:
                history.popleft()
            if len(history) >= RATE_LIMIT:
                send_json(self, 429, {"error": "rate-limited"})
                return
            history.append(now)

        if not INFERENCE_LOCK.acquire(blocking=False):
            send_json(self, 429, {"error": "busy"})
            return

        temp_path: str | None = None
        request_started = time.perf_counter()
        audio_read_at = request_started
        decode_finished_at = request_started
        transcribe_started_at = request_started
        transcribe_finished_at = request_started
        try:
            audio = self.rfile.read(length)
            audio_read_at = time.perf_counter()
            if len(audio) != length:
                send_json(self, 400, {"error": "incomplete-audio"})
                return

            with tempfile.NamedTemporaryFile(prefix="medicare-voice-", suffix=".m4a", delete=False) as temp:
                temp.write(audio)
                temp_path = temp.name
            del audio

            try:
                with av.open(temp_path) as container:
                    if container.duration is None:
                        send_json(self, 422, {"error": "invalid-audio"})
                        return
                    duration = container.duration / 1_000_000
                decode_finished_at = time.perf_counter()
            except Exception:
                send_json(self, 422, {"error": "invalid-audio"})
                return

            if duration < 0.35:
                send_json(self, 422, {"error": "no-speech"})
                return
            if duration > MAX_AUDIO_SECONDS + 1:
                send_json(self, 413, {"error": "audio-too-long"})
                return

            try:
                trim_start = float(self.headers.get("X-Audio-Start-Seconds", "0"))
            except ValueError:
                send_json(self, 400, {"error": "invalid-audio-start"})
                return
            if not math.isfinite(trim_start) or trim_start < 0:
                send_json(self, 400, {"error": "invalid-audio-start"})
                return
            if trim_start > 0 and duration - trim_start < 0.35:
                send_json(self, 422, {"error": "no-speech"})
                return

            try:
                options = {
                    "language": "vi",
                    "beam_size": 3,
                    "condition_on_previous_text": False,
                    "no_speech_threshold": 0.6,
                    "log_prob_threshold": -1.0,
                    "compression_ratio_threshold": 2.4,
                    "temperature": 0.0,
                }
                if trim_start > 0:
                    # Ignore the portion containing MediCare's own spoken reply.
                    options["clip_timestamps"] = f"{trim_start:.2f}"
                else:
                    options["vad_filter"] = True
                transcribe_started_at = time.perf_counter()
                segments, _info = MODEL.transcribe(temp_path, **options)
                completed = list(segments)
                transcribe_finished_at = time.perf_counter()
                spoken = [segment.text.strip() for segment in completed
                          if segment.text.strip() and segment.no_speech_prob < 0.65]
                transcript = " ".join(spoken).strip()
            except Exception:
                send_json(self, 503, {"error": "transcription-unavailable"})
                return

            if not transcript:
                send_json(self, 422, {"error": "no-speech"})
                return
            transcript = transcript[:600].rstrip()
            print(
                "[MediCare latency] Whisper request: "
                f"upload/read={(audio_read_at - request_started) * 1000:.0f}ms, "
                f"audio-decode={(decode_finished_at - audio_read_at) * 1000:.0f}ms, "
                f"inference={(transcribe_finished_at - transcribe_started_at) * 1000:.0f}ms, "
                f"total={(transcribe_finished_at - request_started) * 1000:.0f}ms, "
                f"audio={duration:.1f}s, bytes={length}",
                flush=True,
            )
            send_json(self, 200, {
                "ok": True,
                "text": transcript,
                "language": "vi",
                "durationSeconds": round(duration, 1),
            })
        except (ConnectionResetError, BrokenPipeError):
            return
        except Exception:
            send_json(self, 503, {"error": "transcription-unavailable"})
        finally:
            if temp_path:
                try:
                    os.remove(temp_path)
                except OSError:
                    pass
            INFERENCE_LOCK.release()


def main() -> None:
    if not 1024 <= PORT <= 65535:
        raise SystemExit("MEDICARE_VOICE_PORT khong hop le.")
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(certfile=str(CERTIFICATE), keyfile=str(PRIVATE_KEY))
    server = ThreadingHTTPServer(("0.0.0.0", PORT), VoiceHandler)
    server.daemon_threads = True
    server.socket = context.wrap_socket(server.socket, server_side=True)
    print("MediCare local Whisper HTTPS server")
    print(f"Health: https://{CERTIFICATE_IP}:{PORT}/health")
    print(f"Model: {MODEL_NAME} · Vietnamese · CPU int8")
    print("Temporary token (put only in local .env; it changes on restart):")
    print(TOKEN)
    print("HTTPS only · private LAN only · max 100 seconds raw audio · temporary audio deleted after processing.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping local Whisper server...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
