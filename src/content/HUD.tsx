import React from "react";
import type { DownloadMode, ExtensionSettings } from "../shared/settings";
import type { YouTubeDownloadState } from "./downloader";

export type HudActions = {
  downloadMedia: (mode: DownloadMode) => void;
  setDownloadMode: (mode: DownloadMode) => void;
};

type HudProps = {
  settings: ExtensionSettings;
  actions: HudActions;
  downloadState: YouTubeDownloadState;
  isHovered: boolean;
};

function downloadLabel(state: YouTubeDownloadState, mode: DownloadMode): string {
  switch (state.status) {
    case "loading":
      return mode === "audio" ? "Downloading Audio..." : "Downloading Video...";
    case "success":
      return mode === "audio" ? "Audio downloaded" : "Video downloaded";
    case "error":
      return state.error ? `Download failed: ${state.error}` : "Download failed";
    default:
      return mode === "audio" ? "Download Audio (M4A)" : "Download Video (MP4)";
  }
}

function DownloadIcon({ status }: { status: YouTubeDownloadState["status"] }) {
  if (status === "loading") {
    return (
      <svg className="yt-download-icon is-spinning" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.75" strokeOpacity="0.28" />
        <path d="M13.5 8a5.5 5.5 0 0 0-5.5-5.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    );
  }
  if (status === "success") {
    return (
      <svg className="yt-download-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M3.25 8.5 6.5 11.75 12.75 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (status === "error") {
    return (
      <svg className="yt-download-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8 4.8v3.9M8 11.2h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="yt-download-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 2.5v7.5m0 0 3-3m-3 3-3-3M3.25 13h9.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function HUD({ settings, actions, downloadState, isHovered }: HudProps) {
  if (!settings.hudEnabled) return null;

  const isDownloading = downloadState.status === "loading";
  const label = downloadLabel(downloadState, settings.downloadMode);

  return (
    <div
      className="yt-control-pill"
      data-hovered={isHovered ? "true" : "false"}
      data-download-state={downloadState.status}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className="yt-mode-pill"
        title="Switch Video / Audio download mode"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          actions.setDownloadMode(settings.downloadMode === "video" ? "audio" : "video");
        }}
      >
        {settings.downloadMode === "audio" ? "AUD" : "VID"}
      </button>

      <button
        type="button"
        className="yt-download-btn"
        data-download-state={downloadState.status}
        disabled={isDownloading}
        aria-busy={isDownloading}
        aria-label={label}
        title={label}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          actions.downloadMedia(settings.downloadMode);
        }}
      >
        <DownloadIcon status={downloadState.status} />
      </button>
    </div>
  );
}
