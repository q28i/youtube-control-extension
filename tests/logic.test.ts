import assert from "node:assert/strict";
import test from "node:test";
import {
  buildYouTubeDownloadPath,
  isAllowedYouTubeMediaUrl,
  isAllowedYouTubePageUrl,
  selectYouTubeMediaCandidate,
} from "../src/shared/youtube-download";
import { normalizeSettings } from "../src/shared/settings";

test("YouTube URL allowlist restricts to HTTPS googlevideo/youtube/ytimg", () => {
  assert.equal(isAllowedYouTubeMediaUrl("https://rr3---sn-gwpa-qxae.googlevideo.com/videoplayback?id=1"), true);
  assert.equal(isAllowedYouTubePageUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), true);
  assert.equal(isAllowedYouTubeMediaUrl("https://evil.example/video.mp4"), false);
  assert.equal(isAllowedYouTubePageUrl("https://www.instagram.com/reels/123/"), false);
});

test("folder organization uses playlist name when present, otherwise creator name", () => {
  assert.equal(
    buildYouTubeDownloadPath({
      title: "My Cool Video!",
      author: "CreatorName",
      playlistTitle: "Chill Mix",
      videoId: "abc123",
      extension: "mp4",
      downloadPath: "YouTube",
      organizeByFolder: true,
    }),
    "YouTube/Chill Mix/My Cool Video!.mp4",
  );

  assert.equal(
    buildYouTubeDownloadPath({
      title: "My Cool Video!",
      author: "CreatorName",
      videoId: "abc123",
      extension: "m4a",
      downloadPath: "YouTube",
      organizeByFolder: true,
    }),
    "YouTube/CreatorName/My Cool Video!.m4a",
  );
});

test("selectYouTubeMediaCandidate selects Video MP4 or Audio M4A cleanly", () => {
  const record = {
    videoId: "abc123",
    title: "Test Video",
    author: "TestChannel",
    formats: [
      { url: "https://rr1.googlevideo.com/360.mp4", mimeType: 'video/mp4; codecs="avc1"', width: 640, height: 360, bitrate: 500_000, qualityLabel: "360p" },
      { url: "https://rr1.googlevideo.com/720.mp4", mimeType: 'video/mp4; codecs="avc1"', width: 1280, height: 720, bitrate: 1_500_000, qualityLabel: "720p" },
    ],
    adaptiveFormats: [
      { url: "https://rr1.googlevideo.com/audio.m4a", mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 128_000, audioQuality: "AUDIO_QUALITY_MEDIUM" },
    ],
  };

  const vid = selectYouTubeMediaCandidate(record, "video", "highest");
  assert.equal(vid?.extension, "mp4");
  assert.equal(vid?.qualityLabel, "720p");

  const aud = selectYouTubeMediaCandidate(record, "audio", "highest");
  assert.equal(aud?.extension, "m4a");
  assert.equal(aud?.mode, "audio");
});

test("settings normalization handles YouTube download defaults", () => {
  const s = normalizeSettings({ downloadMode: "audio", downloadQuality: "balanced", downloadPath: "../YouTube/Saved" });
  assert.equal(s.downloadMode, "audio");
  assert.equal(s.downloadQuality, "balanced");
  assert.equal(s.downloadPath, "YouTube/Saved");
});
