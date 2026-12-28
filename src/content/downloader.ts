import type { DownloadMode, DownloadQuality } from "../shared/settings";
import {
  buildYouTubeDownloadPath,
  isAllowedYouTubeMediaUrl,
  isAllowedYouTubePageUrl,
  selectYouTubeMediaCandidate,
  type YouTubeMediaRecord,
} from "../shared/youtube-download";

const BRIDGE_CHANNEL = "youtube-control-bridge-v1";
const BRIDGE_TIMEOUT_MS = 4000;

export type DownloadStatus = "idle" | "loading" | "success" | "error";

export type YouTubeDownloadState = {
  status: DownloadStatus;
  error?: string;
};

type BackgroundDownloadResponse = {
  ok: boolean;
  error?: string;
  canceled?: boolean;
};

function createRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/[^a-z0-9-]/gi, "");
  }
  return `yt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function probePageBridge(signal?: AbortSignal): Promise<YouTubeMediaRecord | null> {
  if (!isAllowedYouTubePageUrl(window.location.href)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const requestId = createRequestId();
    let settled = false;
    let timer = 0;

    const finish = (value: YouTubeMediaRecord | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };

    const onAbort = () => finish(null);

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data;
      if (
        !data ||
        typeof data !== "object" ||
        data.channel !== BRIDGE_CHANNEL ||
        data.type !== "resolve-youtube-result" ||
        data.requestId !== requestId
      ) {
        return;
      }
      const rec = data.record as YouTubeMediaRecord | null;
      finish(rec && typeof rec === "object" ? rec : null);
    };

    if (signal?.aborted) {
      resolve(null);
      return;
    }

    window.addEventListener("message", onMessage);
    signal?.addEventListener("abort", onAbort, { once: true });
    timer = window.setTimeout(() => finish(null), BRIDGE_TIMEOUT_MS);

    window.postMessage(
      {
        channel: BRIDGE_CHANNEL,
        type: "resolve-youtube",
        requestId,
      },
      window.location.origin,
    );
  });
}

async function downloadViaBackground(
  url: string,
  filename: string,
): Promise<BackgroundDownloadResponse> {
  if (
    typeof chrome === "undefined" ||
    !chrome.runtime?.id ||
    typeof chrome.runtime.sendMessage !== "function"
  ) {
    return { ok: false, error: "Extension messaging unavailable" };
  }

  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(
        { type: "download-youtube", url, filename },
        (response?: BackgroundDownloadResponse) => {
          const runtimeErr = chrome.runtime?.lastError?.message;
          if (runtimeErr) {
            resolve({ ok: false, error: runtimeErr });
            return;
          }
          if (!response || typeof response.ok !== "boolean") {
            resolve({ ok: false, error: "Invalid download response" });
            return;
          }
          resolve(response);
        },
      );
    } catch (error) {
      resolve({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

async function getTabStreams(): Promise<{
  video: Array<{ url: string; mime: string; itag: number; clen: number }>;
  audio: Array<{ url: string; mime: string; itag: number; clen: number }>;
}> {
  if (typeof chrome === "undefined" || !chrome.runtime?.id) {
    return { video: [], audio: [] };
  }
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "get-tab-streams" }, (resp) => {
      if (chrome.runtime?.lastError || !resp) {
        resolve({ video: [], audio: [] });
        return;
      }
      resolve(resp);
    });
  });
}

export async function downloadActiveYouTubeMedia(
  options: {
    mode: DownloadMode;
    quality: DownloadQuality;
    container?: string;
    audioFormat?: string;
    alwaysAsk?: boolean;
    downloadPath: string;
    organizeByFolder: boolean;
    embedMetadata?: boolean;
    embedThumbnail?: boolean;
    includeChapters?: boolean;
    rateLimit?: string;
  },
  signal?: AbortSignal,
): Promise<{ filename: string }> {
  const [record, tabStreams] = await Promise.all([
    probePageBridge(signal),
    getTabStreams(),
  ]);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (!record) {
    throw new Error("Could not read YouTube player data");
  }

  const folder = options.organizeByFolder
    ? (record.playlistTitle || record.author || "")
    : "";
  const pageUrl = new URL(window.location.href);
  const watchUrl = record.videoId
    ? `https://www.youtube.com/watch?v=${record.videoId}`
    : `${pageUrl.origin}${pageUrl.pathname}${pageUrl.search}`;

  if (typeof chrome !== "undefined" && chrome.runtime?.id) {
    const nativeResult = await new Promise<BackgroundDownloadResponse>((resolve) => {
      chrome.runtime.sendMessage(
        {
          type: "native-download-youtube",
          url: watchUrl,
          mode: options.mode,
          quality: options.quality,
          container: options.container ?? "mp4",
          audioFormat: options.audioFormat ?? "m4a",
          alwaysAsk: options.alwaysAsk !== false,
          downloadPath: options.downloadPath,
          folder,
          embedMetadata: options.embedMetadata !== false,
          embedThumbnail: Boolean(options.embedThumbnail),
          includeChapters: Boolean(options.includeChapters),
          rateLimit: options.rateLimit ?? "",
        },
        (resp?: BackgroundDownloadResponse) => {
          if (chrome.runtime?.lastError || !resp) {
            resolve({ ok: false, error: chrome.runtime?.lastError?.message || "Native host unavailable" });
            return;
          }
          resolve(resp);
        },
      );
    });
    if (nativeResult.ok) {
      return { filename: `${folder || options.downloadPath}/${record.title}` };
    }
    throw new Error(nativeResult.error || "Download failed");
  }

  for (const v of tabStreams.video) {
    record.formats.unshift({
      itag: v.itag,
      url: v.url,
      mimeType: v.mime,
      bitrate: v.clen || undefined,
      qualityLabel: `itag-${v.itag}`,
    });
  }
  for (const a of tabStreams.audio) {
    record.adaptiveFormats.unshift({
      itag: a.itag,
      url: a.url,
      mimeType: a.mime,
      bitrate: a.clen || undefined,
      audioQuality: `itag-${a.itag}`,
    });
  }

  const selected = selectYouTubeMediaCandidate(
    record,
    options.mode,
    options.quality,
  );
  if (!selected || !isAllowedYouTubeMediaUrl(selected.url)) {
    throw new Error(
      options.mode === "audio"
        ? "No direct audio stream available for this video"
        : "No direct MP4 stream available for this video",
    );
  }

  const filename = buildYouTubeDownloadPath({
    title: selected.title,
    author: selected.author,
    playlistTitle: selected.playlistTitle,
    videoId: record.videoId,
    extension: selected.extension,
    downloadPath: options.downloadPath,
    organizeByFolder: options.organizeByFolder,
  });

  const totalBytes = Number(new URL(selected.url).searchParams.get("clen") || 0);
  const chunks: Uint8Array[] = [];
  const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB byte-range chunks (matches YouTube CDN)

  if (totalBytes > 0) {
    let offset = 0;
    while (offset < totalBytes) {
      const end = Math.min(totalBytes - 1, offset + CHUNK_SIZE - 1);
      const rangeUrl = new URL(selected.url);
      rangeUrl.searchParams.set("range", `${offset}-${end}`);
      const resp = await fetch(rangeUrl.toString(), {
        method: "GET",
        credentials: "omit",
        referrerPolicy: "strict-origin-when-cross-origin",
        signal,
      });
      if (!resp.ok) {
        throw new Error(`YouTube CDN rejected chunk (${resp.status})`);
      }
      const ct = (resp.headers.get("content-type") || "").toLowerCase();
      if (ct.startsWith("text/") || ct.includes("html")) {
        throw new Error("YouTube CDN returned error text instead of media");
      }
      const buf = new Uint8Array(await resp.arrayBuffer());
      if (buf.byteLength === 0) break;
      chunks.push(buf);
      offset += buf.byteLength;
    }
  } else {
    const response = await fetch(selected.url, {
      method: "GET",
      credentials: "omit",
      referrerPolicy: "strict-origin-when-cross-origin",
      signal,
    });
    if (!response.ok) {
      throw new Error(`YouTube stream rejected (${response.status})`);
    }
    const ct = (response.headers.get("content-type") || "").toLowerCase();
    if (ct.startsWith("text/") || ct.includes("html")) {
      throw new Error("YouTube returned an error page instead of media");
    }
    chunks.push(new Uint8Array(await response.arrayBuffer()));
  }

  const mimeType = selected.mode === "audio"
    ? (selected.extension === "m4a" ? "audio/mp4" : "audio/webm")
    : "video/mp4";
  const blob = new Blob(chunks as BlobPart[], { type: mimeType });
  if (blob.size === 0) {
    throw new Error("Downloaded stream was empty");
  }

  const blobUrl = URL.createObjectURL(blob);
  try {
    const result = await downloadViaBackground(blobUrl, filename);
    if (!result.ok) {
      throw new Error(result.error || "Download failed");
    }
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  }

  return { filename };
}
