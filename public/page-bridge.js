"use strict";
(() => {
  // src/shared/youtube-download.ts
  var ALLOWED_MEDIA_HOST_SUFFIXES = [
    "googlevideo.com",
    "youtube.com",
    "ytimg.com"
  ];
  var ALLOWED_PAGE_HOST_SUFFIXES = ["youtube.com"];
  function isIpLiteralHostname(hostname) {
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
    if (hostname.includes(":") || hostname.startsWith("[") && hostname.endsWith("]")) {
      return true;
    }
    return false;
  }
  function matchesDomainSuffix(hostname, suffixes) {
    const normalized = hostname.toLowerCase().replace(/\.+$/, "");
    if (!normalized || isIpLiteralHostname(normalized)) return false;
    return suffixes.some(
      (suffix) => normalized === suffix || normalized.endsWith(`.${suffix}`)
    );
  }
  function isAllowedYouTubeMediaUrl(value) {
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
  function isAllowedYouTubePageUrl(value) {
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

  // src/content/page-bridge.ts
  var BRIDGE_CHANNEL = "youtube-control-bridge-v1";
  var capturedVideoUrls = /* @__PURE__ */ new Map();
  var capturedAudioUrls = /* @__PURE__ */ new Map();
  function cleanVideoplaybackUrl(rawUrl) {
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
  function recordCapturedStream(rawUrl) {
    const cleanUrl = cleanVideoplaybackUrl(rawUrl);
    if (!cleanUrl || !isAllowedYouTubeMediaUrl(cleanUrl)) return;
    try {
      const parsed = new URL(cleanUrl);
      const mime = (parsed.searchParams.get("mime") || "").toLowerCase();
      const itag = Number(parsed.searchParams.get("itag") || 0) || void 0;
      const clen = Number(parsed.searchParams.get("clen") || 0);
      const videoId = new URLSearchParams(window.location.search).get("v") || "current";
      const fmt = {
        itag,
        url: cleanUrl,
        mimeType: mime || void 0,
        bitrate: clen > 0 ? clen : void 0,
        qualityLabel: itag ? `itag-${itag}` : void 0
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
    }
  }
  function extractFormats(rawList) {
    if (!Array.isArray(rawList)) return [];
    const results = [];
    for (const item of rawList) {
      if (!item || typeof item !== "object") continue;
      const f = item;
      const url = typeof f.url === "string" ? f.url : void 0;
      if (!url || !isAllowedYouTubeMediaUrl(url)) continue;
      results.push({
        itag: typeof f.itag === "number" ? f.itag : void 0,
        url,
        mimeType: typeof f.mimeType === "string" ? f.mimeType : void 0,
        bitrate: typeof f.bitrate === "number" ? f.bitrate : void 0,
        width: typeof f.width === "number" ? f.width : void 0,
        height: typeof f.height === "number" ? f.height : void 0,
        qualityLabel: typeof f.qualityLabel === "string" ? f.qualityLabel : void 0,
        audioQuality: typeof f.audioQuality === "string" ? f.audioQuality : void 0
      });
    }
    return results;
  }
  function getPlaylistTitleFromDom() {
    const selectors = [
      "ytd-playlist-panel-renderer #header-description h3 yt-formatted-string",
      "ytd-playlist-panel-renderer .title",
      "#playlist .header h3"
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const text = el?.textContent?.trim();
      if (text) return text;
    }
    return void 0;
  }
  function getCurrentPlayerResponse() {
    const moviePlayer = document.getElementById("movie_player");
    if (moviePlayer && typeof moviePlayer.getPlayerResponse === "function") {
      try {
        const resp = moviePlayer.getPlayerResponse();
        if (resp && typeof resp === "object") return resp;
      } catch {
      }
    }
    if (window.ytInitialPlayerResponse && typeof window.ytInitialPlayerResponse === "object") {
      return window.ytInitialPlayerResponse;
    }
    return null;
  }
  async function fetchEmbeddedPlayerResponse(videoId) {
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
              gl: "US"
            },
            thirdParty: {
              embedUrl: "https://www.youtube.com/"
            }
          }
        })
      });
      if (!resp.ok) return null;
      const json = await resp.json();
      return json && typeof json === "object" ? json : null;
    } catch {
      return null;
    }
  }
  async function resolveYouTubeRecord() {
    const resp = getCurrentPlayerResponse();
    const urlVideoId = new URLSearchParams(window.location.search).get("v") || "";
    const videoDetails = resp?.videoDetails && typeof resp.videoDetails === "object" ? resp.videoDetails : {};
    const videoId = typeof videoDetails.videoId === "string" ? videoDetails.videoId : urlVideoId;
    let streamingData = resp?.streamingData && typeof resp.streamingData === "object" ? resp.streamingData : {};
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
    if (formats.length === 0 && adaptiveFormats.length === 0 && videoId) {
      const embResp = await fetchEmbeddedPlayerResponse(videoId);
      if (embResp?.streamingData && typeof embResp.streamingData === "object") {
        streamingData = embResp.streamingData;
        formats = extractFormats(streamingData.formats);
        adaptiveFormats = extractFormats(streamingData.adaptiveFormats);
      }
    }
    const title = typeof videoDetails.title === "string" ? videoDetails.title : document.title.replace(/\s*-\s*YouTube$/, "").trim() || "youtube_video";
    const author = typeof videoDetails.author === "string" ? videoDetails.author : document.querySelector("#owner #channel-name a, ytd-channel-name a")?.textContent?.trim() || "";
    const playlistTitle = new URLSearchParams(window.location.search).has("list") ? getPlaylistTitleFromDom() : void 0;
    return {
      videoId,
      title,
      author,
      playlistTitle,
      formats,
      adaptiveFormats
    };
  }
  function initializeBridge() {
    window.__youtubeControlBridgeCleanup__?.();
    if (!isAllowedYouTubePageUrl(window.location.href)) return;
    const originalFetch = window.fetch;
    const originalXhrOpen = window.XMLHttpRequest.prototype.open;
    const wrappedFetch = function wrappedFetch2(input, init) {
      const requestUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (requestUrl.includes("googlevideo.com/videoplayback")) {
        recordCapturedStream(requestUrl);
      }
      return originalFetch.call(this ?? window, input, init);
    };
    window.fetch = wrappedFetch;
    const wrappedOpen = function wrappedOpen2(method, url, async, username, password) {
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
        password ?? null
      );
    };
    window.XMLHttpRequest.prototype.open = wrappedOpen;
    const handleMessage = (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || typeof data !== "object" || data.channel !== BRIDGE_CHANNEL || data.type !== "resolve-youtube" || typeof data.requestId !== "string") {
        return;
      }
      void resolveYouTubeRecord().then((record) => {
        window.postMessage(
          {
            channel: BRIDGE_CHANNEL,
            type: "resolve-youtube-result",
            requestId: data.requestId,
            record
          },
          window.location.origin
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
})();
