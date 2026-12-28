// Background script for YouTube Control & Downloader Extension
// Initializes settings defaults, refreshes open YouTube tabs,
// and executes strictly validated YouTube media downloads.

const ALLOWED_MEDIA_HOST_SUFFIXES = ['googlevideo.com', 'youtube.com', 'ytimg.com'];
const ALLOWED_PAGE_HOST_SUFFIXES = ['youtube.com'];
const WINDOWS_RESERVED_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9'
]);

function isIpLiteralHostname(hostname) {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname.includes(':') || (hostname.startsWith('[') && hostname.endsWith(']'))) return true;
  return false;
}

function matchesAllowedDomain(hostname, suffixes) {
  const normalized = String(hostname || '').toLowerCase().replace(/\.+$/, '');
  if (!normalized || isIpLiteralHostname(normalized)) return false;
  return suffixes.some((suffix) => normalized === suffix || normalized.endsWith(`.${suffix}`));
}

function isAllowedYouTubePageUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 4096) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username !== '' || parsed.password !== '') return false;
    return matchesAllowedDomain(parsed.hostname, ALLOWED_PAGE_HOST_SUFFIXES);
  } catch {
    return false;
  }
}

function isAllowedYouTubeMediaUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 8192) return false;
  if (rawUrl.startsWith('blob:https://')) {
    return isAllowedYouTubePageUrl(rawUrl.slice('blob:'.length));
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username !== '' || parsed.password !== '') return false;
    return matchesAllowedDomain(parsed.hostname, ALLOWED_MEDIA_HOST_SUFFIXES);
  } catch {
    return false;
  }
}

function sanitizeYouTubeFilename(rawFilename) {
  const normalized = typeof rawFilename === 'string' ? rawFilename.replace(/\\+/g, '/') : '';
  const segments = normalized
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.' && s !== '..');
  const baseInput = segments.pop() || '';
  const extMatch = baseInput.match(/\.(mp4|m4a|webm)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';
  const withoutExt = baseInput.replace(/\.(mp4|m4a|webm)$/i, '');
  const cleaned = withoutExt
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\.+/g, '.')
    .replace(/^[\s._-]+|[\s._-]+$/g, '')
    .slice(0, 96);
  const safeStem = !cleaned || WINDOWS_RESERVED_NAMES.has(cleaned.toLowerCase())
    ? 'youtube_media'
    : cleaned;
  const safeDirs = segments
    .slice(0, 5)
    .map((dir) =>
      dir
        .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 48),
    )
    .filter((dir) => dir.length > 0 && !WINDOWS_RESERVED_NAMES.has(dir.toLowerCase()));
  return safeDirs.length > 0 ? `${safeDirs.join('/')}/${safeStem}.${ext}` : `${safeStem}.${ext}`;
}

function reportRuntimeError(context) {
  if (!chrome.runtime.lastError) return false;
  console.error(`YouTube Control ${context}:`, chrome.runtime.lastError.message);
  return true;
}

function injectIntoOpenYouTubeTabs() {
  chrome.tabs.query({ url: ['https://*.youtube.com/*'] }, (tabs) => {
    if (reportRuntimeError('could not find open YouTube tabs')) return;

    for (const tab of tabs) {
      if (tab.id === undefined) continue;
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['page-bridge.js'],
        world: 'MAIN'
      }, () => {
        reportRuntimeError(`could not refresh page bridge in tab ${tab.id}`);
      });
      chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ['content.css']
      }, () => {
        if (reportRuntimeError(`could not refresh styles in tab ${tab.id}`)) return;
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        }, () => {
          reportRuntimeError(`could not refresh controls in tab ${tab.id}`);
        });
      });
    }
  });
}

function startValidatedDownload(url, filename, sendResponse) {
  if (!chrome.downloads?.download) {
    sendResponse({ ok: false, error: 'Downloads API unavailable' });
    return;
  }

  chrome.downloads.download({
    url,
    filename,
    saveAs: false,
    conflictAction: 'uniquify'
  }, (downloadId) => {
    if (chrome.runtime.lastError || downloadId === undefined) {
      sendResponse({
        ok: false,
        error: chrome.runtime.lastError?.message || 'Failed to start download'
      });
      return;
    }

    let settled = false;
    let timer = null;

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      chrome.downloads.onChanged.removeListener(onChanged);
      sendResponse(payload);
    };

    const onChanged = (delta) => {
      if (delta.id !== downloadId || !delta.state?.current) return;
      if (delta.state.current === 'complete') {
        finish({ ok: true, downloadId });
      } else if (delta.state.current === 'interrupted') {
        const errorCode = delta.error?.current || 'INTERRUPTED';
        finish({
          ok: false,
          canceled: errorCode === 'USER_CANCELED',
          error: `Download interrupted (${errorCode})`
        });
      }
    };

    chrome.downloads.onChanged.addListener(onChanged);

    timer = setTimeout(() => {
      chrome.downloads.search({ id: downloadId }, (items) => {
        if (chrome.runtime.lastError || !items?.length) {
          finish({ ok: false, error: 'Download status unknown' });
          return;
        }
        const item = items[0];
        if (item.state === 'complete' || item.state === 'in_progress') {
          finish({ ok: true, downloadId });
        } else {
          finish({
            ok: false,
            canceled: item.error === 'USER_CANCELED',
            error: `Download failed (${item.error || item.state})`
          });
        }
      });
    }, 30_000);
  });
}

const tabStreams = new Map();

function cleanVideoplaybackUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.endsWith('.googlevideo.com') || !parsed.pathname.includes('/videoplayback')) {
      return null;
    }
    parsed.searchParams.delete('range');
    parsed.searchParams.delete('rn');
    parsed.searchParams.delete('rbuf');
    parsed.searchParams.delete('ump');
    parsed.searchParams.delete('srfvp');
    return parsed.toString();
  } catch {
    return null;
  }
}

if (chrome.webRequest?.onBeforeRequest) {
  chrome.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (details.tabId < 0) return;
      const cleanUrl = cleanVideoplaybackUrl(details.url);
      if (!cleanUrl) return;
      try {
        const parsed = new URL(cleanUrl);
        const mime = (parsed.searchParams.get('mime') || '').toLowerCase();
        const itag = Number(parsed.searchParams.get('itag') || 0) || 0;
        const clen = Number(parsed.searchParams.get('clen') || 0) || 0;
        if (!mime.startsWith('video/') && !mime.startsWith('audio/')) return;
        const entry = tabStreams.get(details.tabId) || { video: [], audio: [] };
        const bucket = mime.startsWith('audio/') ? entry.audio : entry.video;
        if (!bucket.some((item) => item.itag === itag && item.mime === mime)) {
          bucket.push({ url: cleanUrl, mime, itag, clen });
          if (bucket.length > 16) bucket.shift();
        }
        tabStreams.set(details.tabId, entry);
      } catch {}
    },
    { urls: ['https://*.googlevideo.com/videoplayback*'] },
  );
}

chrome.tabs?.onRemoved?.addListener((tabId) => {
  tabStreams.delete(tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') {
    return false;
  }

  if (message.type === 'native-fetch-formats') {
    if (sender.id !== chrome.runtime.id || sender.tab?.id === undefined) {
      sendResponse({ ok: false, error: 'Unauthorized sender' });
      return false;
    }
    const senderUrl = sender.url || sender.tab?.url || '';
    if (!isAllowedYouTubePageUrl(senderUrl)) {
      sendResponse({ ok: false, error: 'Invalid sender origin' });
      return false;
    }
    chrome.runtime.sendNativeMessage(
      'com.youtube_control.host',
      { action: 'formats', url: message.url },
      (response) => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        sendResponse(response || { ok: false, error: 'No response from native host' });
      },
    );
    return true;
  }

  if (message.type === 'ping-native-host') {
    if (sender.id !== chrome.runtime.id) {
      sendResponse({ ok: false, error: 'Unauthorized sender' });
      return false;
    }
    chrome.runtime.sendNativeMessage(
      'com.youtube_control.host',
      { action: 'ping' },
      (response) => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        sendResponse(response || { ok: false, error: 'No response' });
      },
    );
    return true;
  }

  if (message.type === 'get-tab-streams') {
    if (sender.id !== chrome.runtime.id || sender.tab?.id === undefined) {
      sendResponse({ video: [], audio: [] });
      return false;
    }
    sendResponse(tabStreams.get(sender.tab.id) || { video: [], audio: [] });
    return false;
  }

  if (message.type === 'native-download-youtube') {
    if (sender.id !== chrome.runtime.id || sender.tab?.id === undefined) {
      sendResponse({ ok: false, error: 'Unauthorized sender' });
      return false;
    }
    const senderUrl = sender.url || sender.tab?.url || '';
    if (!isAllowedYouTubePageUrl(senderUrl)) {
      sendResponse({ ok: false, error: 'Invalid sender origin' });
      return false;
    }

    const port = chrome.runtime.connectNative('com.youtube_control.host');
    let settled = false;

    port.onDisconnect.addListener(() => {
      if (settled) return;
      settled = true;
      const err = chrome.runtime.lastError?.message || 'Native host disconnected';
      sendResponse({ ok: false, error: err });
    });

    port.onMessage.addListener((hostMsg) => {
      if (!hostMsg || typeof hostMsg !== 'object') return;
      if (hostMsg.type === 'stage' || hostMsg.type === 'progress') {
        chrome.tabs.sendMessage(sender.tab.id, {
          type: 'yt-download-progress',
          ...hostMsg,
        }, () => {
          void chrome.runtime.lastError;
        });
        return;
      }

      if (settled) return;
      settled = true;

      if (!hostMsg.ok || !hostMsg.downloadUrl) {
        port.disconnect();
        sendResponse({ ok: false, error: hostMsg.error || 'Native download failed' });
        return;
      }

      const relParts = [];
      if (message.downloadPath) relParts.push(message.downloadPath);
      if (message.folder) relParts.push(message.folder);
      relParts.push(hostMsg.filename || 'youtube_media.mp4');
      const safeRelPath = sanitizeYouTubeFilename(relParts.join('/'));

      chrome.downloads.download({
        url: hostMsg.downloadUrl,
        filename: safeRelPath,
        saveAs: message.alwaysAsk !== false,
        conflictAction: 'uniquify',
      }, (downloadId) => {
        if (chrome.runtime.lastError || downloadId === undefined) {
          port.disconnect();
          sendResponse({
            ok: false,
            error: chrome.runtime.lastError?.message || 'Failed to start browser download',
          });
          return;
        }

        const onChanged = (delta) => {
          if (delta.id !== downloadId || !delta.state?.current) return;
          if (delta.state.current === 'complete') {
            chrome.downloads.onChanged.removeListener(onChanged);
            port.disconnect();
            sendResponse({ ok: true, downloadId });
          } else if (delta.state.current === 'interrupted') {
            chrome.downloads.onChanged.removeListener(onChanged);
            port.disconnect();
            const code = delta.error?.current || 'INTERRUPTED';
            sendResponse({
              ok: false,
              canceled: code === 'USER_CANCELED',
              error: `Download interrupted (${code})`,
            });
          }
        };
        chrome.downloads.onChanged.addListener(onChanged);
      });
    });

    port.postMessage({
      url: message.url,
      mode: message.mode,
      quality: message.quality,
      container: message.container,
      audioFormat: message.audioFormat,
      embedMetadata: message.embedMetadata,
      embedThumbnail: message.embedThumbnail,
      includeChapters: message.includeChapters,
      rateLimit: message.rateLimit,
    });
    return true;
  }

  if (message.type !== 'download-youtube') {
    return false;
  }

  if (sender.id !== chrome.runtime.id || sender.tab?.id === undefined) {
    sendResponse({ ok: false, error: 'Unauthorized download sender' });
    return false;
  }

  const senderUrl = sender.url || sender.tab?.url || '';
  if (!isAllowedYouTubePageUrl(senderUrl)) {
    sendResponse({ ok: false, error: 'Invalid sender origin' });
    return false;
  }

  if (typeof message.url !== 'string' || !isAllowedYouTubeMediaUrl(message.url)) {
    sendResponse({ ok: false, error: 'Blocked media URL' });
    return false;
  }

  const safeFilename = sanitizeYouTubeFilename(message.filename);
  startValidatedDownload(message.url, safeFilename, sendResponse);
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get([
    'hudEnabled',
    'hotkeysEnabled',
    'defaultSpeed',
    'defaultVolume',
    'isMuted',
    'downloadMode',
    'downloadQuality',
    'downloadPath',
    'organizeByFolder'
  ], (result) => {
    if (reportRuntimeError('could not read settings')) return;
    const defaults = {
      hudEnabled: true,
      hotkeysEnabled: true,
      defaultSpeed: 1.0,
      defaultVolume: 0.8,
      isMuted: false,
      downloadMode: 'video',
      downloadQuality: 'highest',
      downloadPath: 'YouTube',
      organizeByFolder: true
    };

    const updates = {};
    for (const key in defaults) {
      if (result[key] === undefined) {
        updates[key] = defaults[key];
      }
    }

    if (Object.keys(updates).length > 0) {
      chrome.storage.local.set(updates, () => {
        if (reportRuntimeError('could not initialize settings')) return;
      });
    }
  });
});

injectIntoOpenYouTubeTabs();
