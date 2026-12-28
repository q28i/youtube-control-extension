<p align="center">
  <img src="./assets/banner-animated.svg" alt="YouTube Control & Downloader Banner" width="100%" />
</p>

<div align="center">
  <img src="./assets/icon-animated.svg" alt="YouTube Control Icon" width="64" height="64" />
  <h1>YouTube Control &amp; Downloader</h1>
  <p>A Manifest V3 browser extension for YouTube playback control, live <code>yt-dlp</code> format inspection, and native browser downloads.</p>
</div>

---

## Download Flow

<p align="center">
  <img src="./assets/workflow-motion.svg" alt="YouTube Control Download Flow" width="100%" />
</p>

> **12s Motion Demo:** [Watch `demo-workflow.mp4`](./assets/demo-workflow.mp4) (rendered with HyperFrames at `1920×1080 @ 30fps`).

## What It Does

- **In-Page Download Configurator**: Clicking the player download button probes actual available formats via `yt-dlp -J` (resolutions from 144p up to 8K, FPS, HDR, codecs, and file sizes) before starting any download.
- **Independent Confirmation Controls**:
  - **Always Ask Quality & Format** (default `on`): Opens the in-page configuration dialog so you can choose Video or Audio-only, resolution, container (`MP4`, `WebM`, `MKV`), or audio format (`M4A`, `MP3`, `Opus`, `FLAC`, `WAV`).
  - **Always Ask Where to Save** (default `on`): Uses the browser's native Save As dialog via `chrome.downloads`.
- **Native Browser Integration**: Completed files are delivered through `chrome.downloads` so they appear in `Ctrl+J` with real progress, cancellation, and folder/file actions.
- **4-Tab Compact Popup**: Organized into **Home**, **Downloads**, **Player**, and **Settings** with Dark, Light, and System theme support.
- **100% Local**: No telemetry, no external accounts, no third-party conversion servers.

---

## Installation

### 1. Load the Extension
1. Download or clone this repository, or extract the latest ZIP from `releases/`.
2. Open `brave://extensions` (or `chrome://extensions` / `edge://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the `out/` directory (or the extracted release folder).

### 2. Install the Native Messaging Host (Windows)
The extension uses a local Native Messaging host (`com.youtube_control.host`) to run `yt-dlp` and `ffmpeg` safely.

1. Ensure `yt-dlp` and `ffmpeg` are available on your `PATH`.
2. Run the per-user installer (no administrator privileges required):
   ```cmd
   native-host\install-host.cmd
   ```
3. Open the extension popup → **Settings** to verify the **Host ready** status.

---

## Development

```bash
# Install dependencies
npm install

# Run unit tests
npm test

# Lint & typecheck
npm run lint
npx tsc --noEmit

# Build & validate the MV3 extension into out/
npm run build-ext
npm run validate
```

---

## Privacy & Security

- Native Messaging access is restricted to the extension's pinned ID (`cbhdekpkhhfagnebadnhmbdnfeadbfoj`).
- All URLs, filenames, and arguments are validated before invoking `yt-dlp`.
- Temporary merge files are cleaned up automatically after `chrome.downloads` delivery.
