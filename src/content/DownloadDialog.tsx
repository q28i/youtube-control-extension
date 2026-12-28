import React, { useEffect, useState } from "react";
import type {
  AudioFormat,
  DownloadMode,
  ExtensionSettings,
  VideoContainer,
} from "../shared/settings";

export type AvailableQuality = {
  height: number;
  fps: number;
  vcodec: string;
  hdr: string;
  filesize: number;
};

export type FormatProbeResult = {
  ok: boolean;
  title?: string;
  author?: string;
  duration?: number;
  qualities?: AvailableQuality[];
  subtitles?: string[];
  error?: string;
};

export type DownloadConfirmOptions = {
  mode: DownloadMode;
  quality: string;
  container: VideoContainer;
  audioFormat: AudioFormat;
  customFilename: string;
  embedMetadata: boolean;
  embedThumbnail: boolean;
  includeChapters: boolean;
  subtitleLang: string;
  alwaysAskFormat: boolean;
  alwaysAsk: boolean;
};

type DialogProps = {
  videoId: string;
  initialTitle: string;
  initialAuthor: string;
  settings: ExtensionSettings;
  onCancel: () => void;
  onConfirm: (opts: DownloadConfirmOptions) => void;
};

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h > 0
    ? `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`
    : `${m}:${s.toString().padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `~${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `~${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `~${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function resolutionLabel(h: number): string {
  if (h >= 4320) return "8K";
  if (h >= 2160) return "4K";
  if (h >= 1440) return "1440p";
  if (h >= 1080) return "1080p";
  if (h >= 720) return "720p";
  if (h >= 480) return "480p";
  if (h >= 360) return "360p";
  if (h >= 240) return "240p";
  return `${h}p`;
}

export default function DownloadDialog({
  videoId,
  initialTitle,
  initialAuthor,
  settings,
  onCancel,
  onConfirm,
}: DialogProps) {
  const [probe, setProbe] = useState<FormatProbeResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<DownloadMode>(settings.downloadMode);
  const [selectedQuality, setSelectedQuality] = useState<string>("highest");
  const [container, setContainer] = useState<VideoContainer>(settings.videoContainer);
  const [audioFormat, setAudioFormat] = useState<AudioFormat>(settings.audioFormat);
  const [customFilename, setCustomFilename] = useState("");
  const [embedMetadata, setEmbedMetadata] = useState(settings.embedMetadata);
  const [embedThumbnail, setEmbedThumbnail] = useState(settings.embedThumbnail);
  const [includeChapters, setIncludeChapters] = useState(settings.includeChapters);
  const [subtitleLang, setSubtitleLang] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [alwaysAskFormat, setAlwaysAskFormat] = useState(settings.alwaysAskFormat);
  const [alwaysAsk, setAlwaysAsk] = useState(settings.alwaysAsk);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  useEffect(() => {
    let mounted = true;
    const watchUrl = videoId
      ? `https://www.youtube.com/watch?v=${videoId}`
      : window.location.href;
    if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage(
        { type: "native-fetch-formats", url: watchUrl },
        (resp?: FormatProbeResult) => {
          if (!mounted) return;
          setLoading(false);
          if (resp?.ok) {
            setProbe(resp);
            const first1080 = resp.qualities?.find((q) => q.height === 1080);
            if (first1080) setSelectedQuality("1080");
          } else {
            setProbe({ ok: false, error: resp?.error || "Could not inspect formats" });
          }
        },
      );
    } else {
      queueMicrotask(() => {
        if (mounted) setLoading(false);
      });
    }
    return () => {
      mounted = false;
    };
  }, [videoId]);

  const title = probe?.title || initialTitle || "YouTube Video";
  const author = probe?.author || initialAuthor || "";
  const durationStr = probe?.duration ? formatDuration(probe.duration) : "";
  const qualities = probe?.qualities ?? [];
  const activeFormatLabel =
    mode === "audio" ? audioFormat.toUpperCase() : container.toUpperCase();
  const activeQualityLabel =
    mode === "audio"
      ? selectedQuality === "highest"
        ? "Best"
        : `${selectedQuality} kbps`
      : selectedQuality === "highest"
        ? "Best"
        : `${selectedQuality}p`;

  return (
    <div
      className="yt-dlg-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Download Configuration"
      onClick={onCancel}
    >
      <div className="yt-dlg-card" onClick={(e) => e.stopPropagation()}>
        <div className="yt-dlg-header">
          <div className="yt-dlg-brand">
            <span className="yt-dlg-badge">YT</span>
            <div>
              <div className="yt-dlg-brand-title">
                YouTube<span className="yt-dlg-red">Control</span>
              </div>
              <div className="yt-dlg-brand-sub">Download configuration</div>
            </div>
          </div>
          <button
            type="button"
            className="yt-dlg-close"
            onClick={onCancel}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>

        <div className="yt-dlg-media">
          {videoId && (
            <img
              src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
              alt=""
              className="yt-dlg-thumb"
            />
          )}
          <div className="yt-dlg-meta">
            <div className="yt-dlg-title">{title}</div>
            <div className="yt-dlg-sub">
              {[author, durationStr].filter(Boolean).join(" · ")}
            </div>
          </div>
        </div>

        <div className="yt-dlg-seg">
          <button
            type="button"
            className={`yt-dlg-seg-btn ${mode === "video" ? "is-active" : ""}`}
            onClick={() => {
              setMode("video");
              setSelectedQuality("highest");
            }}
          >
            Video
          </button>
          <button
            type="button"
            className={`yt-dlg-seg-btn ${mode === "audio" ? "is-active" : ""}`}
            onClick={() => {
              setMode("audio");
              setSelectedQuality("highest");
            }}
          >
            Audio only
          </button>
        </div>

        <div className="yt-dlg-section-head">
          <span>Quality</span>
          <span className="yt-dlg-muted">
            {loading ? "Inspecting formats..." : probe?.ok ? "Available streams" : "Default presets"}
          </span>
        </div>

        <div className="yt-dlg-list">
          {loading ? (
            <div className="yt-dlg-skeleton">Fetching available resolutions &amp; codecs...</div>
          ) : mode === "video" ? (
            <>
              <button
                type="button"
                className={`yt-dlg-row ${selectedQuality === "highest" ? "is-selected" : ""}`}
                onClick={() => setSelectedQuality("highest")}
              >
                <span>Best available</span>
                <span className="yt-dlg-muted">Highest quality</span>
              </button>
              {qualities.map((q) => {
                const val = String(q.height);
                const details = [
                  q.fps >= 50 ? `${q.fps}fps` : "",
                  q.hdr,
                  q.vcodec,
                  formatBytes(q.filesize),
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <button
                    key={q.height}
                    type="button"
                    className={`yt-dlg-row ${selectedQuality === val ? "is-selected" : ""}`}
                    onClick={() => setSelectedQuality(val)}
                  >
                    <span>{resolutionLabel(q.height)}</span>
                    <span className="yt-dlg-muted">{details || "Video"}</span>
                  </button>
                );
              })}
            </>
          ) : (
            <>
              {[
                ["highest", "Best", "Original audio quality"],
                ["320", "320 kbps", "High bitrate"],
                ["192", "192 kbps", "Standard"],
                ["128", "128 kbps", "Compact"],
              ].map(([val, label, desc]) => (
                <button
                  key={val}
                  type="button"
                  className={`yt-dlg-row ${selectedQuality === val ? "is-selected" : ""}`}
                  onClick={() => setSelectedQuality(val)}
                >
                  <span>{label}</span>
                  <span className="yt-dlg-muted">{desc}</span>
                </button>
              ))}
            </>
          )}
        </div>

        <div className="yt-dlg-grid2">
          <div>
            <label className="yt-dlg-label">File format</label>
            {mode === "video" ? (
              <select
                value={container}
                onChange={(e) => setContainer(e.target.value as VideoContainer)}
                className="yt-dlg-select"
              >
                <option value="mp4">MP4</option>
                <option value="webm">WebM</option>
                <option value="mkv">MKV</option>
              </select>
            ) : (
              <select
                value={audioFormat}
                onChange={(e) => setAudioFormat(e.target.value as AudioFormat)}
                className="yt-dlg-select"
              >
                <option value="m4a">M4A</option>
                <option value="mp3">MP3</option>
                <option value="opus">Opus</option>
                <option value="flac">FLAC</option>
                <option value="wav">WAV</option>
              </select>
            )}
          </div>
          <div>
            <label className="yt-dlg-label">Destination</label>
            <div className="yt-dlg-dest">
              {alwaysAsk ? "Ask where to save" : `${settings.downloadPath}/`}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="yt-dlg-adv-toggle"
          onClick={() => setShowAdvanced((v) => !v)}
        >
          <span>Advanced options</span>
          <span>{showAdvanced ? "▲" : "▼"}</span>
        </button>

        {showAdvanced && (
          <div className="yt-dlg-adv-box">
            <input
              type="text"
              placeholder="Custom filename (optional)"
              value={customFilename}
              onChange={(e) => setCustomFilename(e.target.value)}
              className="yt-dlg-input"
            />
            <label className="yt-dlg-check">
              <input
                type="checkbox"
                checked={embedMetadata}
                onChange={(e) => setEmbedMetadata(e.target.checked)}
              />
              <span>Embed metadata</span>
            </label>
            <label className="yt-dlg-check">
              <input
                type="checkbox"
                checked={embedThumbnail}
                onChange={(e) => setEmbedThumbnail(e.target.checked)}
              />
              <span>Embed thumbnail where supported</span>
            </label>
            <label className="yt-dlg-check">
              <input
                type="checkbox"
                checked={includeChapters}
                onChange={(e) => setIncludeChapters(e.target.checked)}
              />
              <span>Include chapters</span>
            </label>
            {(probe?.subtitles?.length ?? 0) > 0 && (
              <select
                value={subtitleLang}
                onChange={(e) => setSubtitleLang(e.target.value)}
                className="yt-dlg-select"
              >
                <option value="">No subtitles</option>
                {probe?.subtitles?.map((lang) => (
                  <option key={lang} value={lang}>
                    Subtitles: {lang}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        <div className="yt-dlg-checks">
          <label className="yt-dlg-check">
            <input
              type="checkbox"
              checked={alwaysAskFormat}
              onChange={(e) => setAlwaysAskFormat(e.target.checked)}
            />
            <span>Always ask quality and format</span>
          </label>
          <label className="yt-dlg-check">
            <input
              type="checkbox"
              checked={alwaysAsk}
              onChange={(e) => setAlwaysAsk(e.target.checked)}
            />
            <span>Always ask where to save</span>
          </label>
        </div>

        <div className="yt-dlg-actions">
          <button type="button" className="yt-dlg-cancel" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="yt-dlg-submit"
            onClick={() =>
              onConfirm({
                mode,
                quality: selectedQuality,
                container,
                audioFormat,
                customFilename,
                embedMetadata,
                embedThumbnail,
                includeChapters,
                subtitleLang,
                alwaysAskFormat,
                alwaysAsk,
              })
            }
          >
            Download {activeQualityLabel} · {activeFormatLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
