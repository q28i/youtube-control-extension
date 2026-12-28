"use client";
import { useState, useEffect } from "react";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import {
  DEFAULT_SETTINGS,
  type AudioFormat,
  type DownloadMode,
  type DownloadQuality,
  type ExtensionSettings,
  type ThemeMode,
  type VideoContainer,
} from "@/shared/settings";
import {
  readSettings,
  subscribeToSettings,
  writeSettings,
} from "@/shared/storage";

type TabId = "home" | "downloads" | "player" | "settings";

type RecentDownload = {
  id: number;
  filename: string;
  state: string;
};

export default function Popup() {
  const [settings, setSettings] = useState<ExtensionSettings>({ ...DEFAULT_SETTINGS });
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<TabId>("home");
  const [hostStatus, setHostStatus] = useState<"checking" | "connected" | "error">("checking");
  const [recentDownloads, setRecentDownloads] = useState<RecentDownload[]>([]);

  useEffect(() => {
    let mounted = true;
    void readSettings().then((saved) => {
      if (mounted) {
        setSettings(saved);
        setReady(true);
      }
    });
    const unsubscribe = subscribeToSettings((saved) => {
      if (mounted) setSettings(saved);
    });
    if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: "ping-native-host" }, (resp?: { ok?: boolean }) => {
        if (!mounted) return;
        setHostStatus(chrome.runtime?.lastError || !resp?.ok ? "error" : "connected");
      });
    }
    if (typeof chrome !== "undefined" && chrome.downloads?.search) {
      chrome.downloads.search({ limit: 5, orderBy: ["-startTime"] }, (items) => {
        if (!mounted || !items) return;
        setRecentDownloads(
          items.map((i) => ({
            id: i.id,
            filename: i.filename.split(/[\\/]/).pop() || "YouTube Media",
            state: i.state,
          })),
        );
      });
    }
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const saveSetting = <Key extends keyof ExtensionSettings>(
    key: Key,
    value: ExtensionSettings[Key],
  ) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    void writeSettings({ [key]: value });
  };

  const isLight = settings.theme === "light";
  const bg = isLight ? "bg-zinc-50 text-zinc-900" : "bg-[#0f0f0f] text-zinc-100";
  const card = isLight
    ? "bg-white border-zinc-200"
    : "bg-[#18181b] border-zinc-800/90";
  const muted = isLight ? "text-zinc-500" : "text-zinc-400";

  return (
    <div className={`w-[340px] h-[470px] flex flex-col font-sans ${bg}`}>
      <header className="flex items-center justify-between px-4 py-3 border-b border-zinc-800/60">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#ff0033] flex items-center justify-center text-white font-bold text-xs">
            ▶
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight leading-none">
              YouTube<span className="text-[#ff0033]">Control</span>
            </h1>
            <p className={`text-[10px] mt-0.5 ${muted}`}>Media Downloader</p>
          </div>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            hostStatus === "connected"
              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
              : hostStatus === "error"
                ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                : "bg-zinc-800 text-zinc-400"
          }`}
        >
          {hostStatus === "connected" ? "Host ready" : hostStatus === "error" ? "Host missing" : "..."}
        </span>
      </header>

      <nav className="grid grid-cols-4 gap-1 px-3 py-2 border-b border-zinc-800/60">
        {(["home", "downloads", "player", "settings"] as TabId[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg py-1.5 text-[11px] font-semibold capitalize transition-colors ${
              tab === t
                ? "bg-[#ff0033] text-white"
                : `${muted} hover:bg-zinc-800/50`
            }`}
          >
            {t}
          </button>
        ))}
      </nav>

      <main className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {tab === "home" && (
          <>
            <section className={`border rounded-xl p-3 flex flex-col gap-2.5 ${card}`}>
              <div className="text-[10px] font-bold text-[#ff0033] uppercase tracking-wider">
                Quick Preferences
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(["video", "audio"] as DownloadMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={!ready}
                    onClick={() => saveSetting("downloadMode", m)}
                    className={`rounded-lg border py-1.5 text-xs font-semibold ${
                      settings.downloadMode === m
                        ? "border-[#ff0033] bg-[#ff0033]/15 text-[#ff0033]"
                        : "border-zinc-700/60 text-zinc-400"
                    }`}
                  >
                    {m === "video" ? "Video" : "Audio only"}
                  </button>
                ))}
              </div>
              <div className="flex justify-between items-center pt-1">
                <div>
                  <div className="text-xs font-semibold">Always Ask Quality &amp; Format</div>
                  <div className={`text-[10px] ${muted}`}>Show config dialog before download</div>
                </div>
                <Switch
                  disabled={!ready}
                  checked={settings.alwaysAskFormat}
                  onCheckedChange={(v) => saveSetting("alwaysAskFormat", v)}
                />
              </div>
              <div className="flex justify-between items-center">
                <div>
                  <div className="text-xs font-semibold">Always Ask Where to Save</div>
                  <div className={`text-[10px] ${muted}`}>Open Save As dialog (Ctrl+J)</div>
                </div>
                <Switch
                  disabled={!ready}
                  checked={settings.alwaysAsk}
                  onCheckedChange={(v) => saveSetting("alwaysAsk", v)}
                />
              </div>
            </section>
          </>
        )}

        {tab === "downloads" && (
          <>
            <section className={`border rounded-xl p-3 flex flex-col gap-2.5 ${card}`}>
              <div className="text-[10px] font-bold text-[#ff0033] uppercase tracking-wider">
                Defaults
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  ["highest", "Best"],
                  ["balanced", "720p"],
                  ["compact", "Compact"],
                ] as Array<[DownloadQuality, string]>).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    disabled={!ready}
                    onClick={() => saveSetting("downloadQuality", v)}
                    className={`rounded-lg border py-1 text-xs font-semibold ${
                      settings.downloadQuality === v
                        ? "border-[#ff0033] bg-[#ff0033]/15 text-[#ff0033]"
                        : "border-zinc-700/60 text-zinc-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  disabled={!ready}
                  value={settings.videoContainer}
                  onChange={(e) => saveSetting("videoContainer", e.target.value as VideoContainer)}
                  className="rounded-lg border border-zinc-700/60 bg-transparent px-2 py-1 text-xs"
                >
                  <option value="mp4">MP4</option>
                  <option value="webm">WebM</option>
                  <option value="mkv">MKV</option>
                </select>
                <select
                  disabled={!ready}
                  value={settings.audioFormat}
                  onChange={(e) => saveSetting("audioFormat", e.target.value as AudioFormat)}
                  className="rounded-lg border border-zinc-700/60 bg-transparent px-2 py-1 text-xs"
                >
                  <option value="m4a">M4A</option>
                  <option value="mp3">MP3</option>
                  <option value="opus">Opus</option>
                  <option value="flac">FLAC</option>
                  <option value="wav">WAV</option>
                </select>
              </div>
            </section>

            <section className={`border rounded-xl p-3 flex flex-col gap-2 ${card}`}>
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-bold text-[#ff0033] uppercase tracking-wider">
                  Recent Browser Downloads
                </span>
                <button
                  type="button"
                  onClick={() => chrome.downloads?.showDefaultFolder?.()}
                  className="text-[10px] text-[#ff0033] hover:underline"
                >
                  Open folder
                </button>
              </div>
              {recentDownloads.length === 0 ? (
                <p className={`text-[11px] ${muted}`}>No recent downloads yet.</p>
              ) : (
                recentDownloads.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate">{d.filename}</span>
                    <button
                      type="button"
                      onClick={() => chrome.downloads?.show?.(d.id)}
                      className="text-[10px] text-[#ff0033] shrink-0 hover:underline"
                    >
                      Show
                    </button>
                  </div>
                ))
              )}
            </section>
          </>
        )}

        {tab === "player" && (
          <section className={`border rounded-xl p-3 flex flex-col gap-3 ${card}`}>
            <div className="text-[10px] font-bold text-[#ff0033] uppercase tracking-wider">
              Playback
            </div>
            <div className="flex justify-between items-center">
              <div>
                <div className="text-xs font-semibold">HUD Controls</div>
                <div className={`text-[10px] ${muted}`}>Show hover download pill</div>
              </div>
              <Switch
                disabled={!ready}
                checked={settings.hudEnabled}
                onCheckedChange={(v) => saveSetting("hudEnabled", v)}
              />
            </div>
            <div className="flex justify-between items-center">
              <div>
                <div className="text-xs font-semibold">Speed Hotkeys</div>
                <div className={`text-[10px] ${muted}`}>&lt; and &gt; to adjust speed</div>
              </div>
              <Switch
                disabled={!ready}
                checked={settings.hotkeysEnabled}
                onCheckedChange={(v) => saveSetting("hotkeysEnabled", v)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span>Playback Speed</span>
                <span className="text-[#ff0033]">{settings.defaultSpeed.toFixed(2)}x</span>
              </div>
              <Slider
                value={[settings.defaultSpeed]}
                min={0.5}
                max={2.0}
                step={0.25}
                disabled={!ready}
                onValueChange={(v) => setSettings((p) => ({ ...p, defaultSpeed: v[0] ?? p.defaultSpeed }))}
                onValueCommit={(v) => saveSetting("defaultSpeed", v[0] ?? settings.defaultSpeed)}
              />
            </div>
          </section>
        )}

        {tab === "settings" && (
          <section className={`border rounded-xl p-3 flex flex-col gap-3 ${card}`}>
            <div className="text-[10px] font-bold text-[#ff0033] uppercase tracking-wider">
              General &amp; Theme
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(["dark", "light", "system"] as ThemeMode[]).map((tm) => (
                <button
                  key={tm}
                  type="button"
                  disabled={!ready}
                  onClick={() => saveSetting("theme", tm)}
                  className={`rounded-lg border py-1 text-xs font-semibold capitalize ${
                    settings.theme === tm
                      ? "border-[#ff0033] bg-[#ff0033]/15 text-[#ff0033]"
                      : "border-zinc-700/60 text-zinc-400"
                  }`}
                >
                  {tm}
                </button>
              ))}
            </div>
            <div className="flex justify-between items-center">
              <div>
                <div className="text-xs font-semibold">Creator / Playlist Folders</div>
                <div className={`text-[10px] ${muted}`}>Organize inside {settings.downloadPath}/</div>
              </div>
              <Switch
                disabled={!ready}
                checked={settings.organizeByFolder}
                onCheckedChange={(v) => saveSetting("organizeByFolder", v)}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setSettings({ ...DEFAULT_SETTINGS });
                void writeSettings({ ...DEFAULT_SETTINGS });
              }}
              className="mt-1 rounded-lg border border-zinc-700/60 py-1.5 text-xs font-semibold text-zinc-400 hover:text-white"
            >
              Restore defaults
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
