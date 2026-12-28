import http.server
import json
import os
import re
import secrets
import shutil
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import unquote

ALLOWED_YT_URL = re.compile(
    r"^https://(?:www\.|m\.|music\.)?youtube\.com/(?:watch\?v=[A-Za-z0-9_-]{6,20}|shorts/[A-Za-z0-9_-]{6,20})"
)

PROGRESS_RE = re.compile(
    r"\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+~?\s*([\d.]+\S+)\s+at\s+([\d.]+\S+/s|\S+)\s+ETA\s+(\S+)"
)


def read_message():
    raw_length = sys.stdin.buffer.read(4)
    if not raw_length or len(raw_length) < 4:
        return None
    length = struct.unpack("<I", raw_length)[0]
    if length <= 0 or length > 2_097_152:
        return None
    data = sys.stdin.buffer.read(length)
    return json.loads(data.decode("utf-8"))


_write_lock = threading.Lock()


def send_message(payload):
    encoded = json.dumps(payload).encode("utf-8")
    with _write_lock:
        sys.stdout.buffer.write(struct.pack("<I", len(encoded)))
        sys.stdout.buffer.write(encoded)
        sys.stdout.buffer.flush()


def sanitize_segment(value, max_len=64):
    if not isinstance(value, str):
        return ""
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]', "_", value).strip(" .")
    return cleaned[:max_len]


def find_yt_dlp():
    return shutil.which("yt-dlp") or str(
        Path.home() / "AppData/Local/Programs/Python/Python314/Scripts/yt-dlp.exe"
    )


def serve_temp_file_loopback(file_path: Path, temp_dir: Path):
    """Serves a single prepared file over 127.0.0.1 with a one-time bearer token."""
    token = secrets.token_urlsafe(32)
    file_size = file_path.stat().st_size
    served_event = threading.Event()

    class SingleFileHandler(http.server.BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def do_GET(self):
            req_path = unquote(self.path.split("?", 1)[0])
            expected_prefix = f"/{token}/"
            if not req_path.startswith(expected_prefix):
                self.send_error(403, "Forbidden")
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(file_size))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                with open(file_path, "rb") as f:
                    while True:
                        chunk = f.read(256 * 1024)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
            finally:
                served_event.set()

    class LoopbackServer(socketserver.TCPServer):
        allow_reuse_address = True

    server = LoopbackServer(("127.0.0.1", 0), SingleFileHandler)
    port = server.server_address[1]

    def run_server():
        server.timeout = 1.0
        deadline = time.time() + 180
        while not served_event.is_set() and time.time() < deadline:
            server.handle_request()
        # Allow a brief grace period for the browser to finish reading.
        time.sleep(2.0)
        server.server_close()
        shutil.rmtree(temp_dir, ignore_errors=True)

    threading.Thread(target=run_server, daemon=True).start()
    safe_name = sanitize_segment(file_path.name, 96) or "youtube_media.mp4"
    return f"http://127.0.0.1:{port}/{token}/{safe_name}", served_event


def handle_formats(yt_dlp: str, url: str):
    proc = subprocess.run(
        [yt_dlp, "-J", "--no-playlist", "--no-warnings", url],
        capture_output=True,
        text=True,
        timeout=30,
        shell=False,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "Failed to fetch formats").strip().splitlines()[-1]
        send_message({"ok": False, "error": err[:180]})
        return

    info = json.loads(proc.stdout)
    formats = info.get("formats") or []
    by_height = {}
    for f in formats:
        h = f.get("height")
        vcodec = f.get("vcodec") or "none"
        if not h or vcodec == "none":
            continue
        existing = by_height.get(h)
        size = f.get("filesize") or f.get("filesize_approx") or 0
        fps = f.get("fps") or 0
        hdr = "HDR" if "hdr" in str(f.get("dynamic_range") or "").lower() else ""
        if not existing or size > existing.get("filesize", 0):
            by_height[h] = {
                "height": h,
                "fps": fps,
                "vcodec": vcodec.split(".")[0],
                "hdr": hdr,
                "filesize": size,
            }

    qualities = sorted(by_height.values(), key=lambda x: x["height"], reverse=True)
    subtitles = sorted(list((info.get("subtitles") or {}).keys()))[:20]
    send_message({
        "ok": True,
        "title": info.get("title") or "YouTube Video",
        "author": info.get("uploader") or info.get("channel") or "",
        "duration": info.get("duration") or 0,
        "qualities": qualities,
        "subtitles": subtitles,
    })


def handle_download(yt_dlp: str, msg: dict):
    url = msg.get("url", "")
    mode = msg.get("mode", "video")
    quality = str(msg.get("quality", "highest"))
    container = str(msg.get("container", "mp4")).lower()
    audio_format = str(msg.get("audioFormat", "m4a")).lower()
    embed_thumb = bool(msg.get("embedThumbnail", False))
    embed_meta = bool(msg.get("embedMetadata", True))
    embed_chapters = bool(msg.get("includeChapters", False))
    sub_lang = sanitize_segment(msg.get("subtitleLang", ""), 16)
    rate_limit = sanitize_segment(msg.get("rateLimit", ""), 16)
    custom_name = sanitize_segment(msg.get("customFilename", ""), 80)

    temp_dir = Path(tempfile.mkdtemp(prefix="ytc_"))
    stem = custom_name or "%(title).80B"
    out_template = str(temp_dir / f"{stem}.%(ext)s")

    args = [yt_dlp, "--no-playlist", "--no-warnings", "--newline", "-o", out_template]

    if rate_limit and re.match(r"^\d+[KMG]?$", rate_limit, re.I):
        args += ["-r", rate_limit]
    if embed_meta:
        args += ["--embed-metadata"]
    if embed_thumb and container in ("mp4", "mkv", "m4a", "mp3"):
        args += ["--embed-thumbnail"]
    if embed_chapters:
        args += ["--embed-chapters"]
    if sub_lang:
        args += ["--write-subs", "--sub-langs", sub_lang]
        if container in ("mp4", "mkv"):
            args += ["--embed-subs"]

    if mode == "audio":
        ext = audio_format if audio_format in ("mp3", "m4a", "opus", "wav", "flac") else "m4a"
        args += ["-f", "bestaudio/best", "-x", "--audio-format", ext]
    else:
        height_cap = ""
        if quality.isdigit():
            height_cap = f"[height<={quality}]"
        elif quality == "balanced":
            height_cap = "[height<=720]"
        elif quality == "compact":
            height_cap = "[height<=480]"
        fmt = f"bestvideo{height_cap}+bestaudio/best{height_cap}/best"
        args += ["-f", fmt]
        if container in ("mp4", "webm", "mkv"):
            args += ["--merge-output-format", container]

    args.append(url)

    send_message({"type": "stage", "stage": "Downloading video" if mode == "video" else "Downloading audio"})

    proc = subprocess.Popen(
        args,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
        shell=False,
    )

    last_line = ""
    for line in proc.stdout:
        line = line.strip()
        if not line:
            continue
        last_line = line
        m = PROGRESS_RE.search(line)
        if m:
            send_message({
                "type": "progress",
                "percent": float(m.group(1)),
                "size": m.group(2),
                "speed": m.group(3),
                "eta": m.group(4),
            })
        elif "[Merger]" in line or "Merging formats" in line:
            send_message({"type": "stage", "stage": "Merging streams"})
        elif "[ExtractAudio]" in line or "[VideoRemuxer]" in line:
            send_message({"type": "stage", "stage": "Converting format"})

    proc.wait()
    if proc.returncode != 0:
        shutil.rmtree(temp_dir, ignore_errors=True)
        send_message({"ok": False, "error": last_line[:180] or "yt-dlp failed"})
        return

    files = [p for p in temp_dir.iterdir() if p.is_file() and not p.name.endswith(".part")]
    if not files:
        shutil.rmtree(temp_dir, ignore_errors=True)
        send_message({"ok": False, "error": "No output file produced"})
        return

    output_file = max(files, key=lambda p: p.stat().st_size)
    send_message({"type": "stage", "stage": "Saving to destination"})
    download_url, served_event = serve_temp_file_loopback(output_file, temp_dir)
    send_message({
        "ok": True,
        "downloadUrl": download_url,
        "filename": output_file.name,
    })
    # Keep host alive until browser finishes fetching from loopback (max 180s).
    served_event.wait(timeout=180)
    time.sleep(2.0)


def main():
    msg = read_message()
    if not msg or not isinstance(msg, dict):
        send_message({"ok": False, "error": "Invalid native message"})
        return

    yt_dlp = find_yt_dlp()
    if msg.get("action") == "ping":
        send_message({
            "ok": Path(yt_dlp).exists(),
            "ytDlp": Path(yt_dlp).exists(),
            "ffmpeg": bool(shutil.which("ffmpeg")),
        })
        return

    url = msg.get("url", "")
    if not isinstance(url, str) or not ALLOWED_YT_URL.match(url):
        send_message({"ok": False, "error": "Blocked non-YouTube URL"})
        return

    if not Path(yt_dlp).exists():
        send_message({"ok": False, "error": "yt-dlp not found on system"})
        return

    if msg.get("action") == "formats":
        handle_formats(yt_dlp, url)
        return

    handle_download(yt_dlp, msg)


if __name__ == "__main__":
    main()
