/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 mally
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { mprisFormat, parseMac, parseMpris } from "./platforms";
import { existsSync } from "fs";
import { ChildProcess, execFile, spawn } from "child_process";
import { IpcMainInvokeEvent, type Session, session } from "electron";
import { appendFile, mkdir, rename, stat } from "fs/promises";
import { join } from "path";

const appDataDir = join(process.env.APPDATA || process.env.XDG_STATE_HOME || join(process.env.HOME ?? process.cwd(), ".local", "state"), "DiscordLyrics");
const debugLogPath = join(appDataDir, "debug.log");
const DEBUG_LOG_MAX_BYTES = 1024 * 1024;
const FETCH_TIMEOUT_MS = 10000;

// Requests go through Chromium's network stack (an Electron session), not Node's fetch: Node ignores the Windows
// system proxy, so where LRCLIB is blocked and a VPN client works as a system proxy (Clash, v2rayN, ...),
// Discord itself loads but lyrics didn't. The session follows the system proxy like Discord does, or a proxy
// set in the plugin settings.
let netSession: Session | undefined;
let netSessionProxy: string | undefined;

function proxyConfig(proxy: string): Electron.ProxyConfig {
    const value = String(proxy ?? "").trim();
    if (value === "direct") return { mode: "direct" };
    if (/^(https?|socks[45]?):\/\/[\w.-]+:\d{1,5}$/i.test(value)) return { proxyRules: value, proxyBypassRules: "<local>" };
    return { mode: "system" };
}

async function getNetSession(proxy: string) {
    netSession ??= session.fromPartition("discordlyrics-net"); // in-memory: no cache or cookies on disk
    const key = JSON.stringify(proxyConfig(proxy));
    if (key !== netSessionProxy) {
        await netSession.setProxy(proxyConfig(proxy));
        netSessionProxy = key;
    }
    return netSession;
}

async function fetchWithTimeout(url: string, init: RequestInit, proxy: string) {
    const ses = await getNetSession(proxy);
    // Covers the body too (callers read it after this returns); aborting a finished request is a no-op.
    const controller = new AbortController();
    setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS).unref?.();
    return ses.fetch(url, { ...init, signal: controller.signal });
}

export async function fetchJson(_: IpcMainInvokeEvent, url: string, proxy = "") {
    try {
        const parsed = new URL(url);
        if (parsed.origin !== "https://lrclib.net") {
            return { status: 400, data: { error: "Only LRCLIB requests are allowed" } };
        }

        const response = await fetchWithTimeout(parsed.href, {
            headers: {
                Accept: "application/json",
                "User-Agent": "Vencord SpotifyLyricsStatus"
            }
        }, proxy);

        if (response.status === 404) return { status: 404, data: null };

        const text = await response.text();
        return {
            status: response.status,
            data: text ? JSON.parse(text) : null
        };
    } catch (error) {
        return {
            status: -1,
            data: { error: String(error) }
        };
    }
}

function cleanQueryPart(value: string) {
    return String(value || "").replace(/\s+/g, " ").trim();
}

function comparableQueryPart(value: string) {
    // \p{L}\p{N} instead of a-z0-9: otherwise Cyrillic/Japanese/etc. titles become "" and every result ties.
    return cleanQueryPart(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function scoreAlbumImageResult(result: { trackName?: string; artistName?: string; collectionName?: string; }, track: { title: string; artist: string; album: string; }) {
    let score = 0;
    const title = comparableQueryPart(track.title);
    const artist = comparableQueryPart(track.artist.split(",")[0] || track.artist);
    const album = comparableQueryPart(track.album);
    const resultTitle = comparableQueryPart(result.trackName || "");
    const resultArtist = comparableQueryPart(result.artistName || "");
    const resultAlbum = comparableQueryPart(result.collectionName || "");

    if (title && resultTitle === title) score += 4;
    else if (title && resultTitle.includes(title)) score += 2;

    if (artist && resultArtist === artist) score += 4;
    else if (artist && resultArtist.includes(artist)) score += 2;

    if (album && resultAlbum === album) score += 2;

    return score;
}

export async function searchAlbumImage(_: IpcMainInvokeEvent, title: string, artist: string, album: string, proxy = "") {
    const query = [cleanQueryPart(title), cleanQueryPart(artist.split(",")[0] || artist), cleanQueryPart(album)].filter(Boolean).join(" ");
    if (!query) return "";

    try {
        const response = await fetchWithTimeout(`https://itunes.apple.com/search?${new URLSearchParams({
            term: query,
            media: "music",
            entity: "song",
            limit: "8"
        })}`, {
            headers: {
                Accept: "application/json",
                "User-Agent": "DiscordLyrics"
            }
        }, proxy);
        if (!response.ok) return "";

        const data = await response.json() as {
            results?: Array<{
                trackName?: string;
                artistName?: string;
                collectionName?: string;
                artworkUrl100?: string;
            }>;
        };
        const track = { title, artist, album };
        const best = data.results
            ?.filter(result => result.artworkUrl100)
            .map(result => ({ result, score: scoreAlbumImageResult(result, track) }))
            .sort((a, b) => b.score - a.score)[0];

        // Without at least a title or artist match the cover would belong to a random song.
        if (!best || best.score < 4) return "";
        return best.result.artworkUrl100?.replace(/\/\d+x\d+bb\./, "/600x600bb.") || "";
    } catch {
        return "";
    }
}

// ---- Windows media watcher ----
// One long-lived PowerShell process prints Rustify and Spotify media sessions as a JSON line every second, instead of
// spawning a fresh PowerShell every poll. The position is extrapolated from LastUpdatedTime because each player only
// refreshes the timeline every few seconds.

const WINDOWS_MEDIA_SCRIPT = String.raw`
$ErrorActionPreference = "SilentlyContinue"
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.IsGenericMethod } | Select-Object -First 1
function Await($Operation, [Type]$ResultType) {
  $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($Operation)).GetAwaiter().GetResult()
}
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$propsType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
# Core Audio peak levels only. No audio samples are captured.
$meterReady = $false
$lastAudible = ""
$holdUntil = 0
try {
  Add-Type -ErrorAction Stop -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Collections.Generic;
[ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator {}
[ComImport,Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Devices { void Skip(); void GetDefaultAudioEndpoint(int flow,int role,out Device device); }
[ComImport,Guid("D666063F-1587-4E43-81F1-B948E807363F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Device { void Activate(ref Guid iid,int ctx,IntPtr p,[MarshalAs(UnmanagedType.IUnknown)]out object result); }
[ComImport,Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Manager { void S1();void S2();void GetSessionEnumerator(out Sessions list); }
[ComImport,Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Sessions {void GetCount(out int n);void GetSession(int i,[MarshalAs(UnmanagedType.IUnknown)]out object s);}
[ComImport,Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Control {void State(out int state);void S2();void S3();void S4();void S5();void S6();void S7();void S8();void S9();void S10();void S11();void ProcessId(out uint pid);}
[ComImport,Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Meter { void GetPeakValue(out float peak); }
public static class AudioCheck {
 public static string Active(){
 var e=(Devices)new Enumerator();Device d;e.GetDefaultAudioEndpoint(0,1,out d);
 Guid iid=typeof(Manager).GUID; object m;d.Activate(ref iid,23,IntPtr.Zero,out m);
 Sessions list;((Manager)m).GetSessionEnumerator(out list);int n;list.GetCount(out n);
 var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
 for(int i=0;i<n;i++){object s;list.GetSession(i,out s);
 try{uint pid;int state;((Control)s).ProcessId(out pid);((Control)s).State(out state);
 if(pid==0||state!=1)continue;
 string name=System.Diagnostics.Process.GetProcessById((int)pid).ProcessName;
 if(!name.Equals("Spotify",StringComparison.OrdinalIgnoreCase)&&!name.Equals("Rustify",StringComparison.OrdinalIgnoreCase))continue;
 float peak;((Meter)s).GetPeakValue(out peak);
 if(peak>0.00001f)names.Add(name);
 }catch{}finally{Marshal.ReleaseComObject(s);}}
 Marshal.ReleaseComObject(list);Marshal.ReleaseComObject(m);Marshal.ReleaseComObject(d);Marshal.ReleaseComObject(e);
 return names.Count==1?System.Linq.Enumerable.First(names):"";
 }}
'@
  $meterReady = $true
} catch {}
$manager = $null
try { $manager = Await ($managerType::RequestAsync()) $managerType } catch {}
while ($true) {
  $tracks = @()
  if ($manager) {
    try {
      $active = $null
      try { $active = $manager.GetCurrentSession().SourceAppUserModelId } catch {}
      foreach ($session in $manager.GetSessions()) {
       try {
        $app = $session.SourceAppUserModelId -as [string]
        if ($app -match "(^|[\\/!])Rustify([.]exe)?$") { $player = "Rustify" }
        elseif ($app -match "(^|[\\/!])Spotify([.]exe)?$|^SpotifyAB[.]SpotifyMusic_") { $player = "Spotify" }
        else { continue }
        $props = Await ($session.TryGetMediaPropertiesAsync()) $propsType
        if (-not $props.Title) { continue }
        $timeline = $session.GetTimelineProperties()
        if (!$timeline) { continue }
        $status = $session.GetPlaybackInfo().PlaybackStatus.ToString()
        $sampled = [DateTimeOffset]::UtcNow
        $position = $timeline.Position.TotalMilliseconds
        if ($status -eq "Playing" -and $timeline.LastUpdatedTime.Year -gt 2000) {
          $position += ($sampled - $timeline.LastUpdatedTime).TotalMilliseconds
        }
        $duration = $timeline.EndTime.TotalMilliseconds
        if ($duration -gt 0 -and $position -gt $duration) { $position = $duration }
        $tracks += [ordered]@{
          player = $player
          current = ($app -eq $active)
          title = $props.Title
          artist = $props.Artist
          album = $props.AlbumTitle
          status = $status
          sampledAtMs = $sampled.ToUnixTimeMilliseconds()
          positionMs = [int64][math]::Max(0, $position)
          durationMs = [int64][math]::Max(0, $duration)
        }
       } catch { continue }
      }
    } catch { $manager = $null }
  } else {
    try { $manager = Await ($managerType::RequestAsync()) $managerType } catch {}
  }
  if ($meterReady -and @($tracks | Where-Object { $_.status -eq "Playing" }).Count -gt 1) {
    $audible = ""
    try { $audible = [AudioCheck]::Active() } catch {}
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($audible) { $lastAudible = $audible; $holdUntil = $now + 4000 }
    if ($now -lt $holdUntil) {
      foreach ($track in $tracks) { $track["audible"] = ($track.player -eq $lastAudible) }
    }
  } else { $holdUntil = 0 }
  $spotifyRunning = $false
  if (-not ($tracks | Where-Object { $_.player -eq "Spotify" -or $_.status -eq "Playing" })) { $spotifyRunning = [bool](Get-Process -Name Spotify -ErrorAction SilentlyContinue | Select-Object -First 1) }
  $json = [ordered]@{ sessions = $tracks; spotifyRunning = $spotifyRunning } | ConvertTo-Json -Compress -Depth 4
  try { [Console]::Out.WriteLine($json); [Console]::Out.Flush() } catch { exit }
  Start-Sleep -Milliseconds 500
}
`;

const WATCHER_IDLE_MS = 60000;

interface WatcherState {
    sessions: unknown[];
    spotifyRunning: boolean;
}

let watcher: ChildProcess | undefined;
let watcherState: WatcherState | undefined;
let watcherStateAt = 0;
let watcherWantedAt = 0;
let watcherRestarts = 0;
let watcherRestartTimer: ReturnType<typeof setTimeout> | undefined;
let watcherIdleTimer: ReturnType<typeof setInterval> | undefined;

function startWatcher() {
    if (watcher || watcherRestartTimer || process.platform !== "win32") return;

    let child: ChildProcess;
    try {
        child = spawn("powershell.exe", [
            "-NoLogo", "-NoProfile", "-NonInteractive",
            "-EncodedCommand", Buffer.from(WINDOWS_MEDIA_SCRIPT, "utf16le").toString("base64")
        ], {
            windowsHide: true,
            stdio: ["ignore", "pipe", "ignore"]
        });
    } catch {
        scheduleWatcherRestart();
        return;
    }

    watcher = child;
    watcherState = undefined;
    watcherStateAt = 0;

    let buffer = "";
    child.stdout!.setEncoding("utf8");
    child.stdout!.on("data", (chunk: string) => {
        buffer += chunk;
        let index: number;
        while ((index = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, index).replace(/^\uFEFF/, "").trim();
            buffer = buffer.slice(index + 1);
            if (!line) continue;
            try {
                watcherState = JSON.parse(line);
                watcherStateAt = Date.now();
                watcherRestarts = 0;
            } catch {
                void 0;
            }
        }
        if (buffer.length > 64 * 1024) buffer = "";
    });

    const onGone = () => {
        if (watcher !== child) return;
        watcher = undefined;
        scheduleWatcherRestart();
    };
    child.on("exit", onGone);
    child.on("error", onGone);

    watcherIdleTimer ??= setInterval(() => {
        if (Date.now() - watcherWantedAt > WATCHER_IDLE_MS) stopMediaWatcher();
    }, 10000);
}

function scheduleWatcherRestart() {
    if (watcherRestartTimer || Date.now() - watcherWantedAt > WATCHER_IDLE_MS) return;
    const delay = Math.min(60000, 2000 * 2 ** Math.min(watcherRestarts, 5));
    watcherRestarts++;
    watcherRestartTimer = setTimeout(() => {
        watcherRestartTimer = undefined;
        if (Date.now() - watcherWantedAt < WATCHER_IDLE_MS) startWatcher();
    }, delay);
}

export function stopMediaWatcher() {
    if (watcherIdleTimer) clearInterval(watcherIdleTimer);
    if (watcherRestartTimer) clearTimeout(watcherRestartTimer);
    watcherIdleTimer = undefined;
    watcherRestartTimer = undefined;

    const child = watcher;
    watcher = undefined;
    watcherState = undefined;
    watcherStateAt = 0;
    try {
        child?.kill();
    } catch {
        void 0;
    }
}

// Only fixed executables and arguments. Player metadata never enters a shell.
let retryHelperAt = 0;
function portableState(mac: boolean) {
    const helper = mac ? "media-control" : "playerctl";
    if (Date.now() < retryHelperAt) return { ready: true, ageMs: 0, sessions: [], connectFallback: true, helper };
    const dirs = mac ? ["/opt/homebrew/bin", "/usr/local/bin"] : ["/usr/bin", "/usr/local/bin"];
    const command = dirs.map(dir => join(dir, helper)).find(path => existsSync(path)) ?? helper;
    const args = mac ? ["get", "--now", "--no-artwork"] :
        ["--all-players", "--player=rustify,spotify", "--format", mprisFormat, "metadata"];
    return new Promise<object>(resolve => {
        execFile(command, args, { timeout: 2500, maxBuffer: 128 * 1024, encoding: "utf8" }, (error, output) => {
            const missing = (error as NodeJS.ErrnoException | null)?.code === "ENOENT";
            if (missing) retryHelperAt = Date.now() + 30000;
            const sessions = error ? [] : mac ? parseMac(output) : parseMpris(output);
            resolve({ ready: true, ageMs: 0, sessions, connectFallback: true, helper: missing ? helper : undefined });
        });
    });
}

export function getMediaState() {
    if (process.platform !== "win32") return portableState(process.platform === "darwin");

    watcherWantedAt = Date.now();
    startWatcher();

    if (!watcherState) return { ready: false };
    return { ready: true, ageMs: Date.now() - watcherStateAt, ...watcherState };
}

// ---- Debug log (only called when the "debugLogging" setting is on) ----

let logDirReady = false;

export async function logDebug(_: IpcMainInvokeEvent, message: string) {
    if (!logDirReady) {
        await mkdir(appDataDir, { recursive: true });
        logDirReady = true;
    }

    const size = await stat(debugLogPath).then(info => info.size, () => 0);
    if (size > DEBUG_LOG_MAX_BYTES) await rename(debugLogPath, `${debugLogPath}.old`).catch(() => void 0);

    await appendFile(debugLogPath, `${new Date().toISOString()} ${message}\n`, "utf8");
}

export async function plainLyrics(_: IpcMainInvokeEvent, artist: string, title: string, proxy = "") {
    if (!artist || !title) return "";
    try {
        const res = await fetchWithTimeout(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`,{ redirect:"error" },proxy);
        if (!res.ok) return "";
        const data = await res.json() as { lyrics?: string; };
        return typeof data.lyrics === "string" ? data.lyrics.slice(0, 100000) : "";
    } catch { return ""; }
}

export async function coverBytes(_: IpcMainInvokeEvent, url: string, proxy = "") {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !/^(i\.scdn\.co|is\d+-ssl\.mzstatic\.com)$/.test(parsed.host)) return "";
    const res = await fetchWithTimeout(url,{redirect:"error"},proxy);
    const mime = res.headers.get("content-type")?.split(";")[0];
    if (!res.ok || !mime || !/^image\/(jpeg|png|webp)$/.test(mime) || Number(res.headers.get("content-length")) > 1000000) return "";
    const buffer = Buffer.from(await res.arrayBuffer());
    return buffer.length<=1000000 ? `data:${mime};base64,${buffer.toString("base64")}` : "";
}
