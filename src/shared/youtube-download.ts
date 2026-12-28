import type { DownloadMode, DownloadQuality } from "./settings";

const ALLOWED_MEDIA_HOST_SUFFIXES = [
  "googlevideo.com",
  "youtube.com",
  "ytimg.com",
] as const;

const ALLOWED_PAGE_HOST_SUFFIXES = ["youtube.com"] as const;

const WINDOWS_RESERVED_NAMES = new Set([
  "con", "prn", "aux", "nul",
  "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9",
  "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
]);

export type YouTubeFormat = {
  itag?: number;
  url?: string;
  mimeType?: string;
  bitrate?: number;
  width?: number;
  height?: number;
  qualityLabel?: string;
  audioQuality?: string;
};

export type YouTubeMediaRecord = {
  videoId: string;
  title: string;
  author: string;
  playlistTitle?: string;
  formats: YouTubeFormat[];
  adaptiveFormats: YouTubeFormat[];
};

export type SelectedYouTubeMedia = {
  url: string;
  extension: "mp4" | "m4a" | "webm";
  mode: DownloadMode;
  qualityLabel: string;
  title: string;
  author: string;
  playlistTitle?: string;
};

function isIpLiteralHostname(hostname: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname.includes(":") || (hostname.startsWith("[") && hostname.endsWith("]"))) {
    return true;
  }
  return false;
}

function matchesDomainSuffix(hostname: string, suffixes: readonly string[]): boolean {
  const normalized = hostname.toLowerCase().replace(/\.+$/, "");
  if (!normalized || isIpLiteralHostname(normalized)) return false;
  return suffixes.some(
    (suffix) => normalized === suffix || normalized.endsWith(`.${suffix}`),
  );
}

export function isAllowedYouTubeMediaUrl(value: string): boolean {
  if (typeof value !== "string" || value.length === 0 || value.length > 8192) {
    return false;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username !== "" || parsed.password !== "") return false;
    return matchesDomainSuffix(parsed.hostname, ALLOWED_MEDIA_HOST_SUFFIXES);
  } catch {
    return false;
  }
}

export function isAllowedYouTubePageUrl(value: string): boolean {
  if (typeof value !== "string" || value.length === 0 || value.length > 4096) {
    return false;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username !== "" || parsed.password !== "") return false;
    return matchesDomainSuffix(parsed.hostname, ALLOWED_PAGE_HOST_SUFFIXES);
  } catch {
    return false;
  }
}

export function sanitizeSegment(value: string | undefined, maxLength: number): string {
  if (typeof value !== "string") return "";
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"/\\|?*]+/g, "_")
    .replace(/\.+/g, ".")
    .replace(/\s+/g, " ")
    .replace(/^[\s._-]+|[\s._-]+$/g, "")
    .slice(0, maxLength);
  if (!cleaned || WINDOWS_RESERVED_NAMES.has(cleaned.toLowerCase())) {
    return "";
  }
  return cleaned;
}

export function sanitizeDownloadSubpath(rawPath: string | undefined): string {
  if (typeof rawPath !== "string") return "";
  return rawPath
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\\+/g, "/")
    .split("/")
    .map((seg) => sanitizeSegment(seg, 32))
    .filter((seg) => seg.length > 0)
    .slice(0, 4)
    .join("/");
}

/**
 * Builds a relative Chrome download path:
 * <downloadPath>/<PlaylistName or CreatorName>/<title>.<ext>
 */
export function buildYouTubeDownloadPath(options: {
  title: string;
  author: string;
  playlistTitle?: string;
  videoId: string;
  extension: "mp4" | "m4a" | "webm";
  downloadPath?: string;
  organizeByFolder?: boolean;
}): string {
  const parts: string[] = [];
  const base = sanitizeDownloadSubpath(options.downloadPath);
  if (base) {
    parts.push(base);
  }
  if (options.organizeByFolder !== false) {
    const folder =
      sanitizeSegment(options.playlistTitle, 48) ||
      sanitizeSegment(options.author, 48);
    if (folder) {
      parts.push(folder);
    }
  }
  const safeTitle =
    sanitizeSegment(options.title, 72) ||
    sanitizeSegment(options.videoId, 24) ||
    "youtube_media";
  parts.push(`${safeTitle}.${options.extension}`);
  return parts.join("/");
}

export function selectYouTubeMediaCandidate(
  record: YouTubeMediaRecord,
  mode: DownloadMode,
  quality: DownloadQuality,
): SelectedYouTubeMedia | null {
  if (mode === "audio") {
    const audioCandidates = record.adaptiveFormats.filter(
      (f) =>
        typeof f.url === "string" &&
        isAllowedYouTubeMediaUrl(f.url) &&
        typeof f.mimeType === "string" &&
        f.mimeType.toLowerCase().startsWith("audio/"),
    );
    if (audioCandidates.length === 0) return null;

    // Prefer audio/mp4 (m4a) for universal playback, sorted by bitrate.
    const sorted = [...audioCandidates].sort((a, b) => {
      const aM4a = a.mimeType?.toLowerCase().includes("audio/mp4") ? 1 : 0;
      const bM4a = b.mimeType?.toLowerCase().includes("audio/mp4") ? 1 : 0;
      if (aM4a !== bM4a) return bM4a - aM4a;
      return (b.bitrate ?? 0) - (a.bitrate ?? 0);
    });

    const chosen =
      quality === "compact"
        ? sorted[sorted.length - 1]
        : sorted[0];
    const isMp4 = chosen.mimeType?.toLowerCase().includes("audio/mp4");
    return {
      url: chosen.url!,
      extension: isMp4 ? "m4a" : "webm",
      mode: "audio",
      qualityLabel: chosen.audioQuality ?? "Audio",
      title: record.title,
      author: record.author,
      playlistTitle: record.playlistTitle,
    };
  }

  // Video mode: prefer video/mp4, fall back to video/webm (both supported).
  const muxed = record.formats.filter(
    (f) =>
      typeof f.url === "string" &&
      isAllowedYouTubeMediaUrl(f.url) &&
      typeof f.mimeType === "string" &&
      (f.mimeType.toLowerCase().startsWith("video/mp4") ||
        f.mimeType.toLowerCase().startsWith("video/webm")),
  );

  if (muxed.length > 0) {
    const sorted = [...muxed].sort(
      (a, b) => {
        const aLive = a.qualityLabel?.startsWith("itag-") ? 1 : 0;
        const bLive = b.qualityLabel?.startsWith("itag-") ? 1 : 0;
        if (aLive !== bLive) return bLive - aLive;
        const aMp4 = a.mimeType?.toLowerCase().startsWith("video/mp4") ? 1 : 0;
        const bMp4 = b.mimeType?.toLowerCase().startsWith("video/mp4") ? 1 : 0;
        if (aMp4 !== bMp4) return bMp4 - aMp4;
        return (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0) ||
          (b.bitrate ?? 0) - (a.bitrate ?? 0);
      },
    );
    let chosen = sorted[0];
    if (quality === "compact") {
      chosen = sorted[sorted.length - 1];
    } else if (quality === "balanced") {
      chosen =
        sorted.find((f) => (f.height ?? 0) <= 720) ?? sorted[0];
    }
    const isWebm = chosen.mimeType?.toLowerCase().startsWith("video/webm");
    return {
      url: chosen.url!,
      extension: isWebm ? "webm" : "mp4",
      mode: "video",
      qualityLabel: chosen.qualityLabel ?? `${chosen.height ?? 360}p`,
      title: record.title,
      author: record.author,
      playlistTitle: record.playlistTitle,
    };
  }

  return null;
}
