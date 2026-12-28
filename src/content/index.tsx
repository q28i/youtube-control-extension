import React from "react";
import { createRoot, type Root } from "react-dom/client";
import DownloadDialog, { type DownloadConfirmOptions } from "./DownloadDialog";
import HUD, { type HudActions } from "./HUD";
import {
  downloadActiveYouTubeMedia,
  type YouTubeDownloadState,
} from "./downloader";
import { clampSeekTime, isEditableTarget, selectActiveCandidate } from "./logic";
import {
  DEFAULT_SETTINGS,
  clamp,
  normalizeSettings,
  type DownloadMode,
  type ExtensionSettings,
  type SettingsPatch,
} from "../shared/settings";
import {
  extensionContextAvailable,
  readSettings,
  subscribeToSettings,
  writeSettings,
} from "../shared/storage";

declare global {
  interface Window {
    __youtubeControlCleanup__?: () => void;
  }
}

type VideoMetric = {
  intersectionRatio: number;
  visibleArea: number;
  centerDistance: number;
};

const HUD_ATTRIBUTE = "data-youtube-control-root";
const trackedVideos = new Set<HTMLVideoElement>();
const metrics = new Map<HTMLVideoElement, VideoMetric>();
const videoIds = new WeakMap<HTMLVideoElement, number>();
const downloadStates = new WeakMap<HTMLVideoElement, YouTubeDownloadState>();
const activeDownloadControllers = new Set<AbortController>();
const IDLE_DOWNLOAD_STATE: YouTubeDownloadState = { status: "idle" };

let nextVideoId = 1;
let hudPopKey = 0;
let activeVideo: HTMLVideoElement | null = null;
let dialogOpen = false;
let settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
let hudContainer: HTMLDivElement | null = null;
let reactRoot: Root | null = null;
let intersectionObserver: IntersectionObserver | null = null;
let mutationObserver: MutationObserver | null = null;
let activeResizeObserver: ResizeObserver | null = null;
let positionFrame: number | null = null;
let contextTimer: number | null = null;
let stopped = false;
let hoveringVideo = false;
let hoveringHud = false;
let lastHudLeft = 0;
let lastHudTop = 0;
let unsubscribeSettings: () => void = () => undefined;

function warn(message: string, error?: unknown) {
  if (error === undefined) console.warn(`[YouTube Control] ${message}`);
  else console.warn(`[YouTube Control] ${message}`, error);
}

function videoId(video: HTMLVideoElement) {
  let id = videoIds.get(video);
  if (!id) {
    id = nextVideoId++;
    videoIds.set(video, id);
  }
  return id;
}

function measureVideo(video: HTMLVideoElement): VideoMetric {
  const rect = video.getBoundingClientRect();
  const left = Math.max(0, rect.left);
  const top = Math.max(0, rect.top);
  const right = Math.min(window.innerWidth, rect.right);
  const bottom = Math.min(window.innerHeight, rect.bottom);
  const visibleArea = Math.max(0, right - left) * Math.max(0, bottom - top);
  const totalArea = Math.max(1, rect.width * rect.height);
  const viewportDiagonal = Math.max(1, Math.hypot(window.innerWidth, window.innerHeight));
  const centerDistance =
    Math.hypot(
      rect.left + rect.width / 2 - window.innerWidth / 2,
      rect.top + rect.height / 2 - window.innerHeight / 2,
    ) / viewportDiagonal;

  return {
    intersectionRatio: visibleArea / totalArea,
    visibleArea,
    centerDistance,
  };
}

function selectActiveVideo() {
  const candidates = Array.from(trackedVideos, (video) => {
    const metric = measureVideo(video);
    metrics.set(video, metric);
    return {
      value: video,
      connected: video.isConnected,
      intersectionRatio: metric.intersectionRatio,
      visibleArea: metric.visibleArea,
      centerDistance: metric.centerDistance,
      playing: !video.paused && !video.ended,
    };
  });

  setActiveVideo(selectActiveCandidate(candidates, activeVideo));
}

function schedulePosition() {
  if (positionFrame !== null || stopped) return;
  positionFrame = window.requestAnimationFrame(() => {
    positionFrame = null;
    positionHud();
  });
}

function positionHud() {
  if (!activeVideo?.isConnected || !hudContainer) return;
  const rect = activeVideo.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    hudContainer.style.visibility = "hidden";
    return;
  }

  const dx = lastHudLeft ? clamp(lastHudLeft - rect.left, -18, 18) : 0;
  const dy = lastHudTop ? clamp(lastHudTop - rect.top, -14, 14) : -6;
  lastHudLeft = rect.left;
  lastHudTop = rect.top;
  hudContainer.style.setProperty("--yt-slide-x", `${Math.round(dx)}px`);
  hudContainer.style.setProperty("--yt-slide-y", `${Math.round(dy)}px`);

  Object.assign(hudContainer.style, {
    display: "block",
    visibility: "visible",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
}

function ensureHudRoot() {
  if (hudContainer?.isConnected && reactRoot) return;
  document.querySelectorAll<HTMLElement>(`[${HUD_ATTRIBUTE}]`).forEach((el) => el.remove());
  hudContainer = document.createElement("div");
  hudContainer.setAttribute(HUD_ATTRIBUTE, "");
  hudContainer.className = "yt-hud-container";
  Object.assign(hudContainer.style, {
    position: "fixed",
    pointerEvents: "none",
    zIndex: "2147483647",
    left: "0px",
    top: "0px",
    width: "0px",
    height: "0px",
    isolation: "isolate",
  });
  hudContainer.addEventListener("pointerenter", () => {
    hoveringHud = true;
    renderHud();
  });
  hudContainer.addEventListener("pointerleave", () => {
    hoveringHud = false;
    renderHud();
  });
  document.documentElement.appendChild(hudContainer);
  reactRoot = createRoot(hudContainer);
}

function applyVideoSettings(video: HTMLVideoElement) {
  if (!video.isConnected) return;
  try {
    video.playbackRate = settings.defaultSpeed;
    video.volume = settings.defaultVolume;
    video.muted = settings.isMuted;
  } catch (error) {
    warn("Could not apply playback settings.", error);
  }
}

function seekVideo(video: HTMLVideoElement, seconds: number) {
  if (!video.isConnected || activeVideo !== video) return;
  const end = video.seekable.length > 0 ? video.seekable.end(video.seekable.length - 1) : undefined;
  const nextTime = clampSeekTime(seconds, video.duration, end);
  if (nextTime === null) return;
  video.currentTime = nextTime;
}

function togglePlayback(video: HTMLVideoElement) {
  if (!video.isConnected || activeVideo !== video) return;
  if (video.paused || video.ended) {
    void video.play().catch(() => undefined);
  } else {
    video.pause();
  }
}

function updateSettings(patch: SettingsPatch, persist = true) {
  settings = normalizeSettings({ ...settings, ...patch });
  if (activeVideo) applyVideoSettings(activeVideo);
  renderHud();
  if (persist) {
    void writeSettings(patch).catch((error) => warn("Could not save settings.", error));
  }
}

async function executeDownload(
  video: HTMLVideoElement,
  opts: Partial<DownloadConfirmOptions> & { mode: DownloadMode },
) {
  if (!video.isConnected || stopped) return;
  const current = downloadStates.get(video);
  if (current?.status === "loading") return;

  const controller = new AbortController();
  activeDownloadControllers.add(controller);
  downloadStates.set(video, { status: "loading" });
  renderHud();

  try {
    await downloadActiveYouTubeMedia(
      {
        mode: opts.mode,
        quality: (opts.quality as ExtensionSettings["downloadQuality"]) ?? settings.downloadQuality,
        container: opts.container ?? settings.videoContainer,
        audioFormat: opts.audioFormat ?? settings.audioFormat,
        alwaysAsk: opts.alwaysAsk ?? settings.alwaysAsk,
        downloadPath: settings.downloadPath,
        organizeByFolder: settings.organizeByFolder,
        embedMetadata: opts.embedMetadata ?? settings.embedMetadata,
        embedThumbnail: opts.embedThumbnail ?? settings.embedThumbnail,
        includeChapters: opts.includeChapters ?? settings.includeChapters,
        rateLimit: settings.rateLimit,
      },
      controller.signal,
    );
    if (stopped || controller.signal.aborted) return;
    downloadStates.set(video, { status: "success" });
    renderHud();
    window.setTimeout(() => {
      if (!stopped) {
        downloadStates.set(video, IDLE_DOWNLOAD_STATE);
        renderHud();
      }
    }, 1800);
  } catch (error) {
    if (stopped || controller.signal.aborted) return;
    const message = error instanceof Error ? error.message : "Download failed";
    warn("YouTube download failed.", error);
    downloadStates.set(video, { status: "error", error: message });
    renderHud();
    window.setTimeout(() => {
      if (!stopped) {
        downloadStates.set(video, IDLE_DOWNLOAD_STATE);
        renderHud();
      }
    }, 2600);
  } finally {
    activeDownloadControllers.delete(controller);
  }
}

async function downloadMedia(video: HTMLVideoElement, mode: DownloadMode) {
  if (!video.isConnected || stopped) return;
  if (settings.alwaysAskFormat) {
    dialogOpen = true;
    renderHud();
    return;
  }
  await executeDownload(video, { mode });
}

function hudActionsFor(video: HTMLVideoElement): HudActions {
  return {
    downloadMedia: (mode) => {
      void downloadMedia(video, mode);
    },
    setDownloadMode: (mode) => updateSettings({ downloadMode: mode }),
  };
}

function renderHud() {
  if (!activeVideo) {
    reactRoot?.render(null);
    if (hudContainer) hudContainer.style.visibility = "hidden";
    return;
  }

  ensureHudRoot();
  const video = activeVideo;
  const currentVideoId = new URLSearchParams(window.location.search).get("v") || "";
  const currentTitle = document.title.replace(/\s*-\s*YouTube$/, "").trim();
  const currentAuthor =
    document.querySelector("#owner #channel-name a, ytd-channel-name a")?.textContent?.trim() || "";

  reactRoot?.render(
    <>
      <HUD
        key={`${videoId(video)}-${hudPopKey}`}
        settings={settings}
        actions={hudActionsFor(video)}
        downloadState={downloadStates.get(video) ?? IDLE_DOWNLOAD_STATE}
        isHovered={hoveringVideo || hoveringHud}
      />
      {dialogOpen && (
        <DownloadDialog
          videoId={currentVideoId}
          initialTitle={currentTitle}
          initialAuthor={currentAuthor}
          settings={settings}
          onCancel={() => {
            dialogOpen = false;
            renderHud();
          }}
          onConfirm={(opts) => {
            dialogOpen = false;
            updateSettings({
              downloadMode: opts.mode,
              videoContainer: opts.container,
              audioFormat: opts.audioFormat,
              embedMetadata: opts.embedMetadata,
              embedThumbnail: opts.embedThumbnail,
              includeChapters: opts.includeChapters,
              alwaysAskFormat: opts.alwaysAskFormat,
              alwaysAsk: opts.alwaysAsk,
            });
            void executeDownload(video, opts);
          }}
        />
      )}
    </>,
  );
  schedulePosition();
}

function setActiveVideo(video: HTMLVideoElement | null) {
  if (activeVideo === video) {
    if (video) schedulePosition();
    return;
  }
  activeResizeObserver?.disconnect();
  activeVideo = video;
  if (video) {
    hudPopKey += 1;
    activeResizeObserver?.observe(video);
    applyVideoSettings(video);
  }
  renderHud();
}

function observeVideo(video: HTMLVideoElement) {
  if (trackedVideos.has(video)) return;
  trackedVideos.add(video);
  metrics.set(video, measureVideo(video));
  intersectionObserver?.observe(video);
}

function forgetVideo(video: HTMLVideoElement) {
  if (!trackedVideos.delete(video)) return;
  intersectionObserver?.unobserve(video);
  metrics.delete(video);
  if (activeVideo === video) setActiveVideo(null);
}

function handlePointerMove(event: PointerEvent) {
  if (!activeVideo?.isConnected) return;
  const rect = activeVideo.getBoundingClientRect();
  const inside =
    rect.width > 0 &&
    rect.height > 0 &&
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
  if (inside !== hoveringVideo) {
    hoveringVideo = inside;
    renderHud();
  }
}

function handleKeyDown(event: KeyboardEvent) {
  if (
    !settings.hotkeysEnabled ||
    event.repeat ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    isEditableTarget(event.target)
  ) {
    return;
  }
  if (!activeVideo) return;
  if (event.key === ">") {
    updateSettings({ defaultSpeed: clamp(settings.defaultSpeed + 0.25, 0.5, 2) });
  } else if (event.key === "<") {
    updateSettings({ defaultSpeed: clamp(settings.defaultSpeed - 0.25, 0.5, 2) });
  }
}

function cleanup() {
  if (stopped) return;
  stopped = true;
  for (const c of activeDownloadControllers) c.abort();
  activeDownloadControllers.clear();
  if (contextTimer !== null) window.clearInterval(contextTimer);
  if (positionFrame !== null) window.cancelAnimationFrame(positionFrame);
  intersectionObserver?.disconnect();
  mutationObserver?.disconnect();
  activeResizeObserver?.disconnect();
  unsubscribeSettings();
  document.removeEventListener("keydown", handleKeyDown, true);
  document.removeEventListener("pointermove", handlePointerMove, true);
  window.removeEventListener("resize", schedulePosition);
  window.removeEventListener("scroll", schedulePosition, true);
  reactRoot?.unmount();
  hudContainer?.remove();
  trackedVideos.clear();
  metrics.clear();
  activeVideo = null;
  reactRoot = null;
  hudContainer = null;
}

async function initialize() {
  window.__youtubeControlCleanup__?.();
  window.__youtubeControlCleanup__ = cleanup;

  settings = await readSettings();
  if (stopped || !extensionContextAvailable()) {
    cleanup();
    return;
  }

  intersectionObserver = new IntersectionObserver(
    () => {
      if (!extensionContextAvailable()) {
        cleanup();
        return;
      }
      selectActiveVideo();
    },
    { threshold: [0, 0.12, 0.5, 1] },
  );

  mutationObserver = new MutationObserver(() => {
    document.querySelectorAll<HTMLVideoElement>("video").forEach(observeVideo);
    for (const v of trackedVideos) {
      if (!v.isConnected) forgetVideo(v);
    }
    selectActiveVideo();
  });
  mutationObserver.observe(document.body, { childList: true, subtree: true });
  activeResizeObserver = new ResizeObserver(schedulePosition);
  document.querySelectorAll<HTMLVideoElement>("video").forEach(observeVideo);

  unsubscribeSettings = subscribeToSettings((next) => {
    settings = next;
    if (activeVideo) applyVideoSettings(activeVideo);
    renderHud();
  });

  document.addEventListener("keydown", handleKeyDown, true);
  document.addEventListener("pointermove", handlePointerMove, true);
  window.addEventListener("resize", schedulePosition);
  window.addEventListener("scroll", schedulePosition, true);
  window.addEventListener("yt-navigate-finish", selectActiveVideo);

  contextTimer = window.setInterval(() => {
    if (!extensionContextAvailable()) cleanup();
  }, 5000);

  selectActiveVideo();
}

void initialize().catch((error) => {
  warn("Initialization failed.", error);
  cleanup();
});
