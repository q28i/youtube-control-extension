import {
  isAllowedYouTubeMediaUrl,
  isAllowedYouTubePageUrl,
  type YouTubeFormat,
  type YouTubeMediaRecord,
} from "../shared/youtube-download";

declare global {
  interface Window {
    __youtubeControlBridgeCleanup__?: () => void;
    ytInitialPlayerResponse?: Record<string, unknown>;
    ytInitialData?: Record<string, unknown>;
  }
}

const BRIDGE_CHANNEL = "youtube-control-bridge-v1";

const capturedVideoUrls = new Map<string, YouTubeFormat[]>();
const capturedAudioUrls = new Map<string, YouTubeFormat[]>();

function cleanVideoplaybackUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.endsWith(".googlevideo.com") || !parsed.pathname.includes("/videoplayback")) {
      return null;
    }
    parsed.searchParams.delete("range");
    parsed.searchParams.delete("rn");
    parsed.searchParams.delete("rbuf");
    parsed.searchParams.delete("ump");
    parsed.searchParams.delete("srfvp");
    return parsed.toString();
  } catch {
    return null;
  }
}

function recordCapturedStream(rawUrl: string) {
  const cleanUrl = cleanVideoplaybackUrl(rawUrl);
  if (!cleanUrl || !isAllowedYouTubeMediaUrl(cleanUrl)) return;
  try {
    const parsed = new URL(cleanUrl);
    const mime = (parsed.searchParams.get("mime") || "").toLowerCase();
    const itag = Number(parsed.searchParams.get("itag") || 0) || undefined;
    const clen = Number(parsed.searchParams.get("clen") || 0);
    const videoId = new URLSearchParams(window.location.search).get("v") || "current";
    const fmt: YouTubeFormat = {
      itag,
      url: cleanUrl,
      mimeType: mime || undefined,
      bitrate: clen > 0 ? clen : undefined,
      qualityLabel: itag ? `itag-${itag}` : undefined,
    };

    if (mime.startsWith("audio/")) {
      const list = capturedAudioUrls.get(videoId) ?? [];
      if (!list.some((f) => f.itag === fmt.itag && f.mimeType === fmt.mimeType)) {
        list.push(fmt);
        capturedAudioUrls.set(videoId, list);
      }
    } else if (mime.startsWith("video/")) {
      const list = capturedVideoUrls.get(videoId) ?? [];
      if (!list.some((f) => f.itag === fmt.itag && f.mimeType === fmt.mimeType)) {
        list.push(fmt);
        capturedVideoUrls.set(videoId, list);
      }
    }
  } catch {
    // Ignore malformed URLs.
  }
}

function extractFormats(rawList: unknown): YouTubeFormat[] {
  if (!Array.isArray(rawList)) return [];
  const results: YouTubeFormat[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const f = item as Record<string, unknown>;
    const url = typeof f.url === "string" ? f.url : undefined;
    if (!url || !isAllowedYouTubeMediaUrl(url)) continue;
    results.push({
      itag: typeof f.itag === "number" ? f.itag : undefined,
      url,
      mimeType: typeof f.mimeType === "string" ? f.mimeType : undefined,
      bitrate: typeof f.bitrate === "number" ? f.bitrate : undefined,
      width: typeof f.width === "number" ? f.width : undefined,
      height: typeof f.height === "number" ? f.height : undefined,
      qualityLabel: typeof f.qualityLabel === "string" ? f.qualityLabel : undefined,
      audioQuality: typeof f.audioQuality === "string" ? f.audioQuality : undefined,
    });
  }
  return results;
}

function getPlaylistTitleFromDom(): string | undefined {
  const selectors = [
    "ytd-playlist-panel-renderer #header-description h3 yt-formatted-string",
    "ytd-playlist-panel-renderer .title",
    "#playlist .header h3",
  ];
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    const text = el?.textContent?.trim();
    if (text) return text;
  }
  return undefined;
}

function getCurrentPlayerResponse(): Record<string, unknown> | null {
  const moviePlayer = document.getElementById("movie_player") as
    | (HTMLElement & { getPlayerResponse?: () => Record<string, unknown> })
    | null;
  if (moviePlayer && typeof moviePlayer.getPlayerResponse === "function") {
    try {
      const resp = moviePlayer.getPlayerResponse();
      if (resp && typeof resp === "object") return resp;
    } catch {
      // Fall back to ytInitialPlayerResponse.
    }
  }
  if (window.ytInitialPlayerResponse && typeof window.ytInitialPlayerResponse === "object") {
    return window.ytInitialPlayerResponse;
  }
  return null;
}

async function fetchEmbeddedPlayerResponse(videoId: string): Promise<Record<string, unknown> | null> {
  if (!videoId) return null;
  try {
    const resp = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: "WEB_EMBEDDED_PLAYER",
            clientVersion: "1.20241201.01.00",
            hl: "en",
            gl: "US",
          },
          thirdParty: {
            embedUrl: "https://www.youtube.com/",
          },
        },
      }),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as Record<string, unknown>;
    return json && typeof json === "object" ? json : null;
  } catch {
    return null;
  }
}

async function resolveYouTubeRecord(): Promise<YouTubeMediaRecord | null> {
  const resp = getCurrentPlayerResponse();
  const urlVideoId = new URLSearchParams(window.location.search).get("v") || "";
  const videoDetails =
    resp?.videoDetails && typeof resp.videoDetails === "object"
      ? (resp.videoDetails as Record<string, unknown>)
      : {};
  const videoId =
    typeof videoDetails.videoId === "string" ? videoDetails.videoId : urlVideoId;

  let streamingData =
    resp?.streamingData && typeof resp.streamingData === "object"
      ? (resp.streamingData as Record<string, unknown>)
      : {};

  let formats = extractFormats(streamingData.formats);
  let adaptiveFormats = extractFormats(streamingData.adaptiveFormats);

  const liveVideos = capturedVideoUrls.get(videoId) ?? capturedVideoUrls.get("current") ?? [];
  const liveAudios = capturedAudioUrls.get(videoId) ?? capturedAudioUrls.get("current") ?? [];
  if (liveVideos.length > 0) {
    formats = [...liveVideos, ...formats];
  }
  if (liveAudios.length > 0) {
    adaptiveFormats = [...liveAudios, ...adaptiveFormats];
  }

  // If no direct URLs were found yet, query YouTube's same-origin embedded player endpoint.
  if (formats.length === 0 && adaptiveFormats.length === 0 && videoId) {
    const embResp = await fetchEmbeddedPlayerResponse(videoId);
    if (embResp?.streamingData && typeof embResp.streamingData === "object") {
      streamingData = embResp.streamingData as Record<string, unknown>;
      formats = extractFormats(streamingData.formats);
      adaptiveFormats = extractFormats(streamingData.adaptiveFormats);
    }
  }

  const title =
    typeof videoDetails.title === "string"
      ? videoDetails.title
      : document.title.replace(/\s*-\s*YouTube$/, "").trim() || "youtube_video";
  const author =
    typeof videoDetails.author === "string"
      ? videoDetails.author
      : document.querySelector("#owner #channel-name a, ytd-channel-name a")?.textContent?.trim() || "";

  const playlistTitle = new URLSearchParams(window.location.search).has("list")
    ? getPlaylistTitleFromDom()
    : undefined;

  return {
    videoId,
    title,
    author,
    playlistTitle,
    formats,
    adaptiveFormats,
  };
}

function initializeBridge() {
  window.__youtubeControlBridgeCleanup__?.();
  if (!isAllowedYouTubePageUrl(window.location.href)) return;

  const originalFetch = window.fetch;
  const originalXhrOpen = window.XMLHttpRequest.prototype.open;

  const wrappedFetch: typeof window.fetch = function wrappedFetch(
    this: unknown,
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const requestUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (requestUrl.includes("googlevideo.com/videoplayback")) {
      recordCapturedStream(requestUrl);
    }
    return originalFetch.call(this ?? window, input, init);
  };
  window.fetch = wrappedFetch;

  const wrappedOpen = function wrappedOpen(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ) {
    const urlStr = typeof url === "string" ? url : url.href;
    if (urlStr.includes("googlevideo.com/videoplayback")) {
      recordCapturedStream(urlStr);
    }
    return originalXhrOpen.call(
      this,
      method,
      url,
      async ?? true,
      username ?? null,
      password ?? null,
    );
  };
  window.XMLHttpRequest.prototype.open = wrappedOpen;

  const handleMessage = (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (
      !data ||
      typeof data !== "object" ||
      data.channel !== BRIDGE_CHANNEL ||
      data.type !== "resolve-youtube" ||
      typeof data.requestId !== "string"
    ) {
      return;
    }

    void resolveYouTubeRecord().then((record) => {
      window.postMessage(
        {
          channel: BRIDGE_CHANNEL,
          type: "resolve-youtube-result",
          requestId: data.requestId,
          record,
        },
        window.location.origin,
      );
    });
  };

  window.addEventListener("message", handleMessage);
  const cleanup = () => {
    window.removeEventListener("message", handleMessage);
    if (window.__youtubeControlBridgeCleanup__ === cleanup) {
      delete window.__youtubeControlBridgeCleanup__;
    }
  };
  window.__youtubeControlBridgeCleanup__ = cleanup;
}

initializeBridge();
