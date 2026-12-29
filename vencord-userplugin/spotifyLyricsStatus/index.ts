/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 mally
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { saveFile } from "@utils/web";
import { Panel } from "./panel";
import { readCache, saveCache, clearDisk } from "./cache";
import { extras, checkedSettings, formatLine, parseLrc, revealed, shouldRepairEcho, roomForRepair, matchesDuration, statusToRestore } from "./extras";
import * as db from "@api/DataStore";
import { definePluginSettings } from "@api/Settings";
import { fromConnect } from "./platforms";
import { SpotifyStore } from "@plugins/spotifyControls/SpotifyStore";
import { applyFontStyle, shortenToWords } from "./fonts";
import { type Player, PlaybackClock, position, selectSession, type Session } from "./players";
import { matchControls, rpcButtons } from "./presence";
import { UserSettings } from "@api/UserSettings";
import definePlugin, { OptionType, type PluginNative } from "@utils/types";
import type { Activity } from "@vencord/discord-types";
import { ActivityFlags, ActivityStatusDisplayType, ActivityType } from "@vencord/discord-types/enums";
import { Button } from "@components/Button";
import { ApplicationAssetUtils, FluxDispatcher, React, showToast, UserSettingsActionCreators, UserStore } from "@webpack/common";

const Native = (VencordNative.pluginHelpers.DiscordLyrics ?? VencordNative.pluginHelpers.SpotifyLyricsStatus) as PluginNative<typeof import("./native")>;

const DEFAULT_SETTINGS = {
    ...extras,
    player: "auto",
    lyricOffsetMs: 0,
    updateIntervalMs: 250,
    maxStatusLength: 128,
    fontStyle: "normal",
    showWaitingDots: true,
    loadingText: "loading lyrics...",
    noLyricsText: "no synced lyrics",
    pausedPrefix: "Pause - ",
    usePlainLyricsFallback: false,
    enableRpc: true,
    rpcName: "Spotify",
    rpcShowWhenPaused: true,
    pauseClearMinutes: 5,
    rpcShowAlbumArt: true,
    rpcListenButton: true,
    rpcShowPluginButton: true,
    debugLogging: false
} as const;

const RELEASE_VERSION = "2.2.0";

type FontStyleId =
    | "normal"
    | "title"
    | "uppercase"
    | "lowercase"
    | "wide"
    | "fullwidth"
    | "mono"
    | "bold"
    | "italic"
    | "boldItalic"
    | "sans"
    | "sansItalic"
    | "sansBold"
    | "sansBoldItalic"
    | "serifBold"
    | "serifItalic"
    | "serifBoldItalic"
    | "script"
    | "scriptBold"
    | "fraktur"
    | "frakturBold"
    | "doubleStruck"
    | "smallCaps";

const FONT_OPTIONS: Array<{ label: string; value: FontStyleId; }> = [
    { label: "Normal", value: "normal" },
    { label: "Title Case", value: "title" },
    { label: "UPPERCASE", value: "uppercase" },
    { label: "Lowercase", value: "lowercase" },
    { label: "W i d e  S p a c i n g", value: "wide" },
    { label: "\u{ff26}\u{ff55}\u{ff4c}\u{ff4c}\u{ff57}\u{ff49}\u{ff44}\u{ff54}\u{ff48}", value: "fullwidth" },
    { label: "\u{1d67c}\u{1d698}\u{1d697}\u{1d698}\u{1d69c}\u{1d699}\u{1d68a}\u{1d68c}\u{1d68e}", value: "mono" },
    { label: "\u{1d401}\u{1d428}\u{1d425}\u{1d41d}", value: "bold" },
    { label: "\u{1d43c}\u{1d461}\u{1d44e}\u{1d459}\u{1d456}\u{1d450}", value: "italic" },
    { label: "\u{1d469}\u{1d490}\u{1d48d}\u{1d485} \u{1d470}\u{1d495}\u{1d482}\u{1d48d}\u{1d48a}\u{1d484}", value: "boldItalic" },
    { label: "\u{1d5b2}\u{1d5ba}\u{1d5c7}\u{1d5cc}", value: "sans" },
    { label: "\u{1d61a}\u{1d622}\u{1d62f}\u{1d634} \u{1d610}\u{1d635}\u{1d622}\u{1d62d}\u{1d62a}\u{1d624}", value: "sansItalic" },
    { label: "\u{1d5e6}\u{1d5ee}\u{1d5fb}\u{1d600} \u{1d5d5}\u{1d5fc}\u{1d5f9}\u{1d5f1}", value: "sansBold" },
    { label: "\u{1d64e}\u{1d656}\u{1d663}\u{1d668} \u{1d63d}\u{1d664}\u{1d661}\u{1d659} \u{1d644}\u{1d669}\u{1d656}\u{1d661}\u{1d65e}\u{1d658}", value: "sansBoldItalic" },
    { label: "\u{1d412}\u{1d41e}\u{1d42b}\u{1d422}\u{1d41f} \u{1d401}\u{1d428}\u{1d425}\u{1d41d}", value: "serifBold" },
    { label: "\u{1d446}\u{1d452}\u{1d45f}\u{1d456}\u{1d453} \u{1d43c}\u{1d461}\u{1d44e}\u{1d459}\u{1d456}\u{1d450}", value: "serifItalic" },
    { label: "\u{1d47a}\u{1d486}\u{1d493}\u{1d48a}\u{1d487} \u{1d469}\u{1d490}\u{1d48d}\u{1d485} \u{1d470}\u{1d495}\u{1d482}\u{1d48d}\u{1d48a}\u{1d484}", value: "serifBoldItalic" },
    { label: "\u{1d4d2}\u{1d4fe}\u{1d4fb}\u{1d4fc}\u{1d4f2}\u{1d4ff}\u{1d4ee}", value: "script" },
    { label: "\u{1d4d2}\u{1d4fe}\u{1d4fb}\u{1d4fc}\u{1d4f2}\u{1d4ff}\u{1d4ee} \u{1d4d1}\u{1d4f8}\u{1d4f5}\u{1d4ed}", value: "scriptBold" },
    { label: "\u{1d509}\u{1d52f}\u{1d51e}\u{1d528}\u{1d531}\u{1d532}\u{1d52f}", value: "fraktur" },
    { label: "\u{1d575}\u{1d597}\u{1d586}\u{1d590}\u{1d599}\u{1d59a}\u{1d597} \u{1d56d}\u{1d594}\u{1d591}\u{1d589}", value: "frakturBold" },
    { label: "\u{1d53b}\u{1d560}\u{1d566}\u{1d553}\u{1d55d}\u{1d556}-\u{1d54a}\u{1d565}\u{1d563}\u{1d566}\u{1d554}\u{1d55c}", value: "doubleStruck" },
    { label: "\u{a731}\u{1d0d}\u{1d00}\u{029f}\u{029f} \u{1d04}\u{1d00}\u{1d18}\u{a731}", value: "smallCaps" }
];

interface NormalizedTrack {
    id: string;
    title: string;
    artist: string;
    album: string;
    albumImage: string;
    contentType: string;
    description: string;
    durationMs: number;
    progressMs: number;
    isPlaying: boolean;
}

interface LyricLine {
    timeMs: number;
    text: string;
    // Start time of every word in text.split(" ") order, when the source has word-level sync.
    wordTimesMs?: number[];
    // When each of those words has finished being sung.
    wordEndTimesMs?: number[];
    // When the whole line has been sung, if the source says (Spicy end times, LRC blank-line markers).
    endTimeMs?: number;
}

interface LoadedLyrics { lines: LyricLine[]; }

interface ActiveLyricLine extends LyricLine {
    nextTimeMs?: number;
    // Progress time (includes lyricOffsetMs) at which this line leaves the status: the next line, or "..." taking over.
    visibleUntilMs?: number;
}

interface LrcLibResult {
    trackName?: string;
    artistName?: string;
    albumName?: string;
    duration?: number;
    plainLyrics?: string | null;
    syncedLyrics?: string | null;
    synced_lyrics?: string | null;
}

interface MediaState {
    ready?: boolean;
    ageMs?: number;
    sessions?: Session[];
    spotifyRunning?: boolean;
    connectFallback?: boolean;
    helper?: string;
}

// Only one tab per origin should write the account's custom status.
let webAbort: AbortController | undefined;
let releaseTab: (() => void) | undefined;
let startedAtMs=0;
let interval: ReturnType<typeof setInterval> | undefined;
let mediaState: MediaState = {};
let mediaReceivedAt = 0;
let lastMediaPollAt = 0;
let mediaPollInFlight = false;
let selectedPlayer: Player | undefined;
const playbackClock = new PlaybackClock();
let watcherGeneration = 0;
const fallbackAlbumImageCache = new Map<string, string | undefined>();
const fallbackAlbumImageRequests = new Map<string, Promise<string | undefined>>();
let fetchController: AbortController | undefined;
let lyrics: LyricLine[] = [];
let lastTrackKey = "";
let loadingTrackKey = "";
let loadingStartedAt = 0;
let lastStatusText = "";
let lastRemoteStatusText: string | undefined;
let pendingRemoteStatusText = "";
let remoteStatusInFlight = false;
let remoteStatusTimer: ReturnType<typeof setTimeout> | undefined;
let nextRemoteStatusAt = 0;
let lastRpcKey = "";
let lastRpcStartedAt = 0;
let lastPlaybackPlaying: boolean | undefined;
// When the custom status Discord holds for us expires on its own (safety net, see refreshStatusExpiry).
let statusExpiresAt = 0;

// Last non-empty text we put into the custom status: only that may be cleared on our own, never a status the user set.
let lastSentStatusText = "";
let ownerId = "";
let previousStatus: any;
const recentLines = new Set<string>();
function rememberLine(line: string) {
    if (!line) return;
    recentLines.delete(line);
    recentLines.add(line);
    if (recentLines.size > 128) recentLines.delete(recentLines.values().next().value!);
}
let suspended = false;
let snapshotReady = false;
let recovery: Promise<void> | undefined;
function backupKey() { return "DiscordLyrics:original:"+ownerId; }
async function recover() {
    const id=UserStore.getCurrentUser()?.id;
    if(!id || !getStatusSetting("customStatus"))return;
    if(ownerId===id && snapshotReady)return;
    ownerId=id;
    recentLines.clear();
    suspended=false;
    pendingRemoteStatusText=lastStatusText="";
    const saved=await db.get<any>(backupKey()).catch(()=>undefined);
    if(ownerId!==id)return;
    const actual=getCurrentCustomStatusText();
    if(saved && (actual===saved.sent || (actual && actual===saved.prior))) {
        rememberLine(saved.prior);
        rememberLine(saved.sent);
        previousStatus=saved.original;
        lastSentStatusText=actual;
        lastRemoteStatusText=actual;
    } else {
        previousStatus=undefined;
        lastSentStatusText="";
        lastRemoteStatusText="";
    }
    snapshotReady=true;
}
let lastIdleStatusCheckAt = 0;
// Is our Rich Presence card currently dispatched? Tracked separately from lastRpcKey, which gets reset to force redraws.
let rpcShown = false;
// Pause start, for clearing everything after pauseClearMinutes.
let pausedSince = 0;

const STATUS_SOCKET_ID = "SpotifyLyricsStatus";
const RPC_SOCKET_ID = "SpotifyLyricsStatusRpc";
// Each remote status change is a request to Discord; lines that change faster than this are coalesced.
const MIN_REMOTE_STATUS_INTERVAL_MS = 1000;
const MEDIA_POLL_INTERVAL_MS = 400;
const MEDIA_STATE_FRESH_MS = 5000;
// Custom status lives on Discord's servers: if Discord quits, crashes or the PC sleeps, the clear request never goes
// out. So the status always carries an expiry ~15 min ahead, pushed forward while we're running.
const STATUS_EXPIRY_MS = 15 * 60 * 1000;
const STATUS_EXPIRY_REFRESH_MS = 10 * 60 * 1000;
const IDLE_STATUS_CHECK_MS = 30000;
const CACHE_LIMIT = 200;
const LYRICS_CACHE_LIMIT = 50;
const albumAssetCache = new Map<string, Promise<string | undefined>>();
const albumAssetResolved = new Map<string, string | undefined>();
const lyricsCache = new Map<string, LoadedLyrics>();
const statusSettingCache = new Map<string, ReturnType<typeof findStatusSetting>>();
const pluginAuthor = { name: "mally", id: 0n };

function setBounded<K, V>(map: Map<K, V>, key: K, value: V, limit = CACHE_LIMIT) {
    map.delete(key);
    map.set(key, value);
    while (map.size > limit) map.delete(map.keys().next().value as K);
}

function updatePluginAuthor() {
    try {
        pluginAuthor.id = BigInt(UserStore.getCurrentUser()?.id ?? "0");
    } catch {
        pluginAuthor.id = 0n;
    }
}

function debugLog(message: string) {
    if (!settings.store.debugLogging) return;
    const promise = Native?.logDebug?.(message) as Promise<void> | undefined;
    void promise?.catch(() => void 0);
}

function logStatusUserSettings() {
    if (!settings.store.debugLogging) return;
    try {
        const statusSettings = Object.values(UserSettings ?? {})
            .filter(setting => setting?.userSettingsAPIGroup === "status")
            .map(setting => {
                let value: unknown;
                try {
                    value = setting.getSetting();
                } catch (error) {
                    value = stringifyError(error);
                }

                return {
                    name: setting.userSettingsAPIName,
                    value
                };
            });

        debugLog(`status user settings ${JSON.stringify(statusSettings)}`);
    } catch (error) {
        debugLog(`status user settings failed ${stringifyError(error)}`);
    }
}

function findStatusSetting(name: string) {
    return Object.values(UserSettings ?? {})
        .find(setting => setting?.userSettingsAPIGroup === "status" && setting.userSettingsAPIName === name);
}

// Called several times per tick; the lookup scans every user setting, so remember the result.
function getStatusSetting(name: string) {
    let setting = statusSettingCache.get(name);
    if (!setting) {
        setting = findStatusSetting(name);
        if (setting) statusSettingCache.set(name, setting);
    }
    return setting;
}

function resetPluginDefaults() {
    Object.entries(DEFAULT_SETTINGS).forEach(([key, value]) => {
        (settings.store as Record<string, unknown>)[key] = value;
    });

    if (interval) restartTimer();
    showToast({ text: settings.store.language==="ru"?"Настройки сброшены":"DiscordLyrics settings reset", variant: "success" });
}

const configDefaults = { ...DEFAULT_SETTINGS, rpcAppId: "", lyricsProxy: "" };
const settings = definePluginSettings({
    ...Object.fromEntries(Object.entries(configDefaults).map(([k,v])=>[k,{type:OptionType.CUSTOM,default:v}])) as Record<keyof typeof configDefaults, { type: OptionType.CUSTOM; default: any; }>,
    controls: { type:OptionType.COMPONENT, component:()=>React.createElement(Panel,{api:panelApi()}) },
    activitySharingNotice: { type:OptionType.COMPONENT, component:ActivitySharingNotice }
});

let randomFont: FontStyleId = "normal";
let lastCard: any;
let cachedArt = "", artUrl = "";
let lyricSource = "";
const customKey = (t: NormalizedTrack) => "DiscordLyrics:lrc:"+trackKey(t);
function font(): FontStyleId { return settings.store.randomStyle ? randomFont : settings.store.fontStyle; }

function reloadText() {
    fetchController?.abort();
    lastTrackKey = loadingTrackKey = "";
    lastPagePlan = undefined;
    if (interval) tick();
}
function panelApi() {
    const cfg=settings.store;
    return {
        version: RELEASE_VERSION, cfg,
        fonts: FONT_OPTIONS.map(o=>[o.value,o.label+" · "+applyFontStyle("Ёжик",o.value)]),
        view:()=>({
            track:getCurrentTrack(), source:lyricSource, helper:mediaState.helper, status:suspended ? getCurrentCustomStatusText() : lastStatusText, card:rpcShown,
            art:cachedArt || artUrl, title:lastCard?.details, subtitle:lastCard?.state,
            buttons:lastCard?.buttons, urls:lastCard?.metadata?.button_urls
        }),
        set(k:keyof typeof configDefaults,v:any) {
            cfg[k]=v;
            if(k==="updateIntervalMs" && interval)restartTimer();
            if(["usePlainLyricsFallback","ovh","lyricsProxy","player"].includes(k))reloadText();
            lastPagePlan=undefined;
            lastRpcKey="";
        },
        async clear(){ await clearDisk(); lyricsCache.clear(); fallbackAlbumImageCache.clear(); cachedArt=""; },
        reset(){ resetPluginDefaults(); reloadText(); },
        save(){
            const {lyricsProxy,...defaults}=configDefaults;
            const data=Object.fromEntries(Object.keys(defaults).map(k=>[k,cfg[k as keyof typeof defaults]]));
            saveFile(new File([JSON.stringify({version:1,settings:data},null,2)],"DiscordLyrics.json",{type:"application/json"}));
        },
        async removeLocal(track:NormalizedTrack){
            if(!track)return;
            await db.del(customKey(track)); reloadText();
        },
        async load(text:string,lrc:boolean,track?:NormalizedTrack){
            if(lrc){
                if(!track || !parseLrc(text).length)throw Error("LRC");
                await db.set(customKey(track),text);
            } else {
                const {lyricsProxy,...defaults}=configDefaults;
                Object.assign(cfg,checkedSettings(JSON.parse(text),defaults,FONT_OPTIONS.map(o=>o.value)));
                if(interval)restartTimer();
            }
            lastRpcKey="";reloadText();
        }
    };
}

function cleanText(value: unknown) {
    return String(value ?? "").replace(/\s+/g, " ").trim();
}

function getLyricsProxy() {
    return cleanText(settings.store.lyricsProxy);
}

// Discord → Settings → Activity Privacy → "Share your activity". When it's off, every Rich Presence card is visible
// only to yourself (CustomRPC warns about the same thing).
function isActivitySharingOn() {
    try {
        return getStatusSetting("showCurrentGame")?.getSetting() !== false;
    } catch {
        return true;
    }
}

function ActivitySharingNotice() {
    const setting = getStatusSetting("showCurrentGame");
    const enabled = setting?.useSetting() !== false;
    if (!setting || enabled || !settings.store.enableRpc) return null;

    return React.createElement("div", {
        style: {
            display: "grid",
            gap: "8px",
            padding: "12px",
            borderRadius: "8px",
            border: "1px solid var(--status-danger)",
            color: "var(--text-normal)"
        }
    },
        React.createElement("div", null, settings.store.language==="ru"?"Видимость активности отключена. Карточку видишь только ты.":"Activity sharing is disabled. Only you can see your activity."),
        React.createElement(Button, { onClick: () => void setting.updateSetting(true) }, settings.store.language==="ru"?"Показывать активность":"Enable Activity Sharing")
    );
}

let warnedActivitySharingOff = false;

function cleanDescription(value: unknown) {
    return cleanText(String(value ?? "")
        .replace(/<br\s*\/?>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, "\"")
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">"));
}

function getStoredNumber(key: keyof typeof DEFAULT_SETTINGS, fallback: number) {
    const value = Number((settings.store as Record<string, unknown>)[key] ?? fallback);
    return Number.isFinite(value) ? value : fallback;
}

function truncateStatus(value: string, fitBubble = true) {
    const statusLimit = Math.max(1, getStoredNumber("maxStatusLength", DEFAULT_SETTINGS.maxStatusLength));
    const maxLength = fitBubble ? Math.min(getStatusBubbleLimit(), statusLimit) : statusLimit;
    const text = cleanText(value);
    return shortenToWords(text, maxLength, Math.min(128, statusLimit));
}

function getStatusBubbleLimit() {
    switch (font()) {
        case "wide":
        case "fullwidth":
            return 24;
        case "script":
        case "scriptBold":
        case "fraktur":
        case "frakturBold":
        case "doubleStruck":
        case "serifBoldItalic":
        case "sansBoldItalic":
            return 34;
        case "mono":
        case "bold":
        case "boldItalic":
        case "sansBold":
        case "serifBold":
            return 38;
        case "uppercase":
            return 42;
        case "smallCaps":
        case "italic":
        case "sans":
        case "sansItalic":
        case "serifItalic":
        case "title":
        case "lowercase":
        case "normal":
        default:
            return 46;
    }
}

// fitBubble=false keeps up to Discord's 128-char limit instead of the ~46 chars the profile bubble fits;
// used for lines too fast to page through, where cutting them would lose the end of the line.
function formatStatus(value: string, styled = true, fitBubble = true) {
    return truncateStatus(styled ? applyFontStyle(cleanText(value), font()) : value, fitBubble);
}

function getTickMs() {
    return Math.max(150, getStoredNumber("updateIntervalMs", DEFAULT_SETTINGS.updateIntervalMs));
}

function restartTimer() {
    if (interval) clearInterval(interval);
    interval = setInterval(tick, getTickMs());
}

// Animated breaks respect the normal status update interval.
function getWaitingStatus() {
    return settings.store.animateBreaks ? ["♫","♪","♬"][Math.floor(Date.now()/1600)%3] : "...";
}

function getCurrentCustomStatusText() {
    try {
        const value = getStatusSetting("customStatus")?.getSetting() as { text?: unknown; } | undefined;
        return cleanText(value?.text);
    } catch {
        return "";
    }
}

function forceRemoteStatus(status: string, reason: string) {
    if (!status) return;

    debugLog(`custom status force "${status}" ${reason}`);
    lastRemoteStatusText = undefined;
    setRemoteStatus(status, true);
}

let lastStatusResyncCheckAt = 0;
let repairedEcho = false;

function ensureRemoteStatusMatches(status: string, remainingMs: number) {
    if (!status) {
        if(lastSentStatusText && !remoteStatusInFlight) setRemoteStatus("");
        ensureRemoteStatusCleared();
        return;
    }
    if (remoteStatusInFlight || remoteStatusTimer || status !== lastRemoteStatusText) return;
    if (!roomForRepair(remainingMs, nextRemoteStatusAt - Date.now(), MIN_REMOTE_STATUS_INTERVAL_MS)) return;
    if (statusExpiresAt - Date.now() < STATUS_EXPIRY_REFRESH_MS) {
        forceRemoteStatus(status, "expiry");
        return;
    }
    if (shouldRepairEcho(status, lastSentStatusText, getStatusSetting("customStatus")?.getSetting(),
        recentLines, pendingRemoteStatusText !== status, repairedEcho)) {
        repairedEcho = true;
        lastStatusResyncCheckAt = Date.now();
        forceRemoteStatus(status, "stale-echo");
        return;
    }
    // Slow fallback for missing state; never loop on delayed echoes.
    if (Date.now() - lastStatusResyncCheckAt < 30000) return;
    lastStatusResyncCheckAt = Date.now();

    const currentStatus = getCurrentCustomStatusText();
    if (currentStatus !== status) {
        forceRemoteStatus(status, `actual="${currentStatus}"`);
        return;
    }
}

// Nothing is playing but Discord still shows a line we set (the clear request failed, or was never sent because
// Discord was closed mid-song): clear it again. A status the user typed themselves is never touched.
function ensureRemoteStatusCleared() {
    if (!lastSentStatusText || remoteStatusInFlight) return;
    if (Date.now() - lastIdleStatusCheckAt < IDLE_STATUS_CHECK_MS) return;
    lastIdleStatusCheckAt = Date.now();

    const actual = getCurrentCustomStatusText();
    if (!actual) {
        // Keep ownership until the queued restore has finished.
        return;
    }
    if (actual !== lastSentStatusText) return;
    debugLog(`custom status still shows "${lastSentStatusText}" while idle; clearing again`);
    lastRemoteStatusText = undefined;
    setRemoteStatus("", true);
}

// Everything goes through the custom status setting (at most 1 request/s). The original also mirrored every
// status into a local CUSTOM_STATUS activity; Discord sends each local activity change to its gateway as a
// presence update, which flooded the presence rate limit and delayed the Rich Presence card. The setting alone
// already updates your own UI instantly.
function setProfileStatus(text: string, remainingMs = Infinity) {
    // Callers pass text already sized by formatStatus(); only enforce Discord's hard limit here.
    const status = truncateStatus(text, false);

    if (status === lastStatusText) {
        ensureRemoteStatusMatches(status, remainingMs);
        return;
    }
    repairedEcho = false;
    lastStatusText = status;
    debugLog(`status "${status}"`);

    if (status && getCurrentCustomStatusText() !== status && lastRemoteStatusText === status) {
        forceRemoteStatus(status, "cache-mismatch");
    } else {
        setRemoteStatus(status, true);
    }
}

function setRemoteStatus(status: string, _urgent = false) {
    pendingRemoteStatusText = status;
    scheduleRemoteStatusFlush();
}

// Sends immediately when allowed, otherwise once when the rate limit window ends, with whatever
// status is pending at that moment. (The original reset the limit on "urgent" updates, so fast
// lyric changes bypassed it on every other line.)
function scheduleRemoteStatusFlush() {
    if (remoteStatusInFlight || remoteStatusTimer) return;

    const delay = Math.max(0, nextRemoteStatusAt - Date.now());
    if (delay === 0) {
        void flushRemoteStatus();
        return;
    }

    remoteStatusTimer = setTimeout(() => {
        // Timers can wake late in a background Discord window. Recompute the line
        // while the timer still owns the queue so tick cannot start a second write.
        try {
            if (interval) tick();
        } finally {
            void flushRemoteStatus();
        }
    }, delay);
}

async function flushRemoteStatus() {
    if (remoteStatusInFlight) return;
    if (remoteStatusTimer) {
        clearTimeout(remoteStatusTimer);
        remoteStatusTimer = undefined;
    }

    const status = pendingRemoteStatusText;
    if (!snapshotReady || ownerId!==UserStore.getCurrentUser()?.id) return;
    if (status === lastRemoteStatusText) return;

    remoteStatusInFlight = true;
    debugLog(`custom status update start "${status}"`);
    try {
        const customStatus = getStatusSetting("customStatus");
        if (!customStatus) throw new Error("status.customStatus setting was not found");

        const current=customStatus.getSetting();
        const expires = status ? Date.now() + STATUS_EXPIRY_MS : 0;
        const prior=lastSentStatusText;
        if(!status) {
            const restore=statusToRestore(previousStatus, current, prior, Date.now(), recentLines);
            if(restore.write) await customStatus.updateSetting(settings.store.restoreStatus && restore.value ? statusType().create(restore.value) : undefined);
            lastSentStatusText="";
            previousStatus=undefined;
            suspended=false;
            recentLines.clear();
            await db.del(backupKey()).catch(()=>{});
        } else {
            const manual = !!prior && !statusToRestore(previousStatus, current, prior, Date.now(), recentLines).write;
            if (manual !== suspended) debugLog(`custom status manual override=${manual}`);
            suspended = manual;
            if(suspended) { lastRemoteStatusText=status; statusExpiresAt=Date.now()+STATUS_EXPIRY_MS;return; }
            if(!prior)previousStatus=current ? JSON.parse(JSON.stringify(current)) : undefined;
            if(settings.store.restoreStatus) await db.set(backupKey(),{original:previousStatus,sent:status,prior}).catch(()=>{});
            if(pendingRemoteStatusText!==status || ownerId!==UserStore.getCurrentUser()?.id)return;
            await customStatus.updateSetting(makeCustomStatus(status,expires));
        }
        statusExpiresAt = expires;
        debugLog(`status readback matches=${getCurrentCustomStatusText() === cleanText(status)}`);

        if (status) {
            rememberLine(status);
            lastSentStatusText = status;
        }
        lastRemoteStatusText = status;
        nextRemoteStatusAt = Date.now() + MIN_REMOTE_STATUS_INTERVAL_MS;
        debugLog(`custom status update ok "${status}"`);
    } catch (error) {
        nextRemoteStatusAt = Date.now() + getRetryAfterMs(error);
        debugLog(`custom status update failed "${status}" ${error instanceof Error ? error.stack : stringifyError(error)}`);
        console.warn("[SpotifyLyricsStatus] Discord rejected custom status update", error);
    } finally {
        remoteStatusInFlight = false;
        if (pendingRemoteStatusText !== lastRemoteStatusText && (interval || lastSentStatusText)) scheduleRemoteStatusFlush();
    }
}

// Use Discord's own message defaults, including the 64-bit emoji and expiry fields.
// The separate statusExpiresAtMs field belongs to online/DND, not the custom text.
function statusType() {
    const fieldType = (parent: any, name: string) => {
        const field = parent.fields.find((f: any) => f.localName === name);
        const getter = Object.values(field ?? {}).find(v => typeof v === "function") as (() => any) | undefined;
        if (!getter) throw new Error(`Missing Discord field: ${name}`);
        return getter();
    };
    const root = UserSettingsActionCreators.PreloadedUserSettingsActionCreators.ProtoClass;
    const type = fieldType(fieldType(root, "status"), "customStatus");
    return type;
}
function makeCustomStatus(text:string,expires:number) {
    const result = statusType().create();
    result.text = text;
    result.expiresAtMs = String(expires);
    if ("createdAtMs" in result) result.createdAtMs = String(Date.now());
    return result;
}

function stringifyError(error: unknown) {
    if (error instanceof Error) return `${error.name}: ${error.message}`;

    const maybeError = error as { message?: unknown; status?: unknown; text?: unknown; body?: unknown; };
    if (maybeError?.message || maybeError?.status || maybeError?.text) {
        return `${String(maybeError.message ?? error)} status=${String(maybeError.status ?? "")} text=${String(maybeError.text ?? "")}`;
    }

    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
}

function getRetryAfterMs(error: unknown) {
    const maybeError = error as { retryAfter?: unknown; body?: { retry_after?: unknown; }; };
    const retryAfterSeconds = Number(maybeError.retryAfter ?? maybeError.body?.retry_after);
    return Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
        ? Math.ceil(retryAfterSeconds * 1000)
        : MIN_REMOTE_STATUS_INTERVAL_MS;
}

function clearRpc() {
    lastRpcKey = "";
    lastRpcStartedAt = 0;
    // Keyed on whether a card is actually up, not on lastRpcKey: that key is also reset just to force a redraw
    // (cover loaded, app ID changed), and the original then skipped the clear and left a stale card behind.
    if (!rpcShown) return;
    rpcShown = false;
    FluxDispatcher.dispatch({
        type: "LOCAL_ACTIVITY_UPDATE",
        activity: null,
        socketId: RPC_SOCKET_ID,
    });
}

// Discord drops Rich Presence activities that don't belong to a real application: the original plugin sent
// application_id "0" (and Spotify-only "spotify:" image keys), so the card never reached anyone, you included.
// Every Vencord plugin whose activity is visible (CustomRPC, MusicRichPresence) uses a real application ID.
const BUILTIN_RPC_APP_ID = "1553649077546258474";

function getRpcAppId() {
    const custom = cleanText(settings.store.rpcAppId);
    if (/^\d{16,21}$/.test(custom)) return custom;
    return /^\d{16,21}$/.test(BUILTIN_RPC_APP_ID) ? BUILTIN_RPC_APP_ID : "";
}

// Album art as an external asset of our application (mp:external/...), like MusicRichPresence does.
function getAlbumAsset(track: NormalizedTrack, appId: string) {
    if (!settings.store.rpcShowAlbumArt || !track.albumImage) return undefined;

    const cacheKey = `${appId}|${track.albumImage}`;
    if (albumAssetResolved.has(cacheKey)) return albumAssetResolved.get(cacheKey);

    if (!albumAssetCache.has(cacheKey)) {
        setBounded(albumAssetCache, cacheKey, ApplicationAssetUtils.fetchAssetIds(appId, [track.albumImage])
            .then(ids => {
                const asset = ids[0];
                if (!asset) throw new Error("Missing album asset");
                setBounded(albumAssetResolved, cacheKey, asset);
                debugLog(`album art resolved "${track.albumImage}" -> "${asset ?? ""}"`);
                const current = getCurrentTrack();
                if (current && trackKey(current) === trackKey(track)) tick();
                return asset;
            })
            .catch(error => {
                console.warn("[SpotifyLyricsStatus] Could not fetch album art", error);
                setTimeout(() => albumAssetCache.delete(cacheKey), 30000);
                return undefined;
            }));
    }

    return undefined;
}

let warnedMissingAppId = false;

let metadataKey = "";
let linked: ReturnType<typeof matchControls>;

function updateRpc(track: NormalizedTrack, paused = false) {
    if (!settings.store.enableRpc || (paused && !settings.store.rpcShowWhenPaused)) {
        clearRpc();
        return;
    }

    const appId = getRpcAppId();
    if (!appId) {
        if (!warnedMissingAppId) {
            warnedMissingAppId = true;
            debugLog("rich presence skipped: no Discord application ID (rpcAppId)");
        }
        clearRpc();
        return;
    }

    if (!isActivitySharingOn() && !warnedActivitySharingOff) {
        warnedActivitySharingOff = true;
        showToast({ text: settings.store.language==="ru"?"DiscordLyrics: карточку видишь только ты. Включи отображение активности.":"DiscordLyrics: Activity Sharing is off, only you can see the Rich Presence card", variant: "critical" });
        debugLog("activity sharing (status.showCurrentGame) is off: rich presence is local-only");
    }

    const keyForTrack = trackKey(track);
    const match = matchControls(track, SpotifyStore.track);
    if (keyForTrack !== metadataKey) {
        metadataKey = keyForTrack;
        linked = undefined;
    }
    if (match) linked = { id: match.id || linked?.id, image: match.image || linked?.image };
    const links = rpcButtons(track, linked?.id, settings.store.rpcListenButton, settings.store.rpcShowPluginButton, settings.store);
    const albumImage = settings.store.rpcShowAlbumArt
        ? linked?.image || track.albumImage || requestFallbackAlbumImage(track) || ""
        : "";
    if (artUrl !== albumImage) {
        artUrl = albumImage;
        cachedArt = "";
        if (albumImage && settings.store.diskCache) void cacheArt(albumImage, fallbackAlbumImageKey(track));
    }
    const rpcTrack = { ...track, albumImage };
    const largeImage = getAlbumAsset(rpcTrack, appId);
    const duration = rpcTrack.durationMs;
    const progress = Math.max(0, duration ? Math.min(track.progressMs, duration) : track.progressMs);
    const now = Date.now();
    const startedAt = paused || !duration ? 0 : now - progress;
    const key = `${appId}|${trackKey(rpcTrack)}|${paused}|${largeImage ?? ""}|${duration}|${settings.store.rpcName}|${JSON.stringify(links)}`;
    const timingDrift = startedAt && lastRpcStartedAt ? Math.abs(startedAt - lastRpcStartedAt) : 0;
    if (key === lastRpcKey && (!startedAt || timingDrift < 1000)) return;
    lastRpcKey = key;
    lastRpcStartedAt = startedAt;
    debugLog(`card controlsImage=${Boolean(linked?.image)} directLink=${Boolean(linked?.id)} buttons=${links.buttons?.length ?? 0}`);

    const rpcName = settings.store.rpcName === "Spotify Lyrics"
        ? DEFAULT_SETTINGS.rpcName
        : settings.store.rpcName || DEFAULT_SETTINGS.rpcName;
    const activity: Activity = {
        application_id: appId,
        name: rpcName,
        ...links,
        details: paused ? `${settings.store.pausedPrefix}${rpcTrack.title}` : rpcTrack.title,
        state: getTrackSubtitle(rpcTrack),
        type: ActivityType.LISTENING,
        timestamps: paused || !duration ? undefined : {
            start: startedAt,
            end: startedAt + duration
        },
        assets: largeImage ? {
            large_image: largeImage,
            large_text: rpcTrack.album || rpcTrack.title,
        } : undefined,
        status_display_type: ActivityStatusDisplayType.NAME,
        flags: ActivityFlags.INSTANCE
    };

    FluxDispatcher.dispatch({
        type: "LOCAL_ACTIVITY_UPDATE",
        activity,
        socketId: RPC_SOCKET_ID,
    });
    lastCard = activity;
    rpcShown = true;
    debugLog(`rpc update ${paused ? "paused" : "playing"} "${track.title}" progress=${Math.round(progress)}ms duration=${duration}ms start=${startedAt || ""} image=${largeImage ?? ""}`);
}

function getTrackSubtitle(track: NormalizedTrack) {
    if (track.album && track.artist) return `${track.artist} - ${track.album}`;
    return track.artist || track.album || spotifyContentLabel(track);
}

function fallbackAlbumImageKey(track: NormalizedTrack) {
    return `v2|${track.title.toLowerCase()}|${track.artist.toLowerCase()}|${track.album.toLowerCase()}`;
}

async function cacheArt(url:string,key:string) {
    await saveCache("cover:"+key,url);
    const cached=await readCache<string>("image:"+url);
    if(cached){ if(artUrl===url)cachedArt=cached; return; }
    try {
        if (!Native?.coverBytes) return;
        const bytes=await Native.coverBytes(url,getLyricsProxy());
        if(bytes){ if(artUrl===url)cachedArt=bytes; await saveCache("image:"+url,bytes); }
    } catch { /* Remote image remains available. */ }
}

async function lookupFallbackAlbumImage(track: NormalizedTrack) {
    const key = fallbackAlbumImageKey(track);
    if (!key.replace(/\|/g, "")) return undefined;
    if (fallbackAlbumImageCache.has(key)) return fallbackAlbumImageCache.get(key);
    if (fallbackAlbumImageRequests.has(key)) return fallbackAlbumImageRequests.get(key);

    const request = (async () => {
        try {
            if (settings.store.diskCache) {
                const hit = await readCache<string>("cover:"+key);
                if (hit) { setBounded(fallbackAlbumImageCache,key,hit);return hit; }
            }
            const searchAlbumImage = Native?.searchAlbumImage as ((title: string, artist: string, album: string, proxy: string) => Promise<string>) | undefined;
            const url = searchAlbumImage ? cleanText(await searchAlbumImage(track.title, track.artist, track.album, getLyricsProxy())) : undefined;
            setBounded(fallbackAlbumImageCache, key, url);
            return url;
        } catch (error) {
            debugLog(`fallback album art failed ${stringifyError(error)}`);
            setBounded(fallbackAlbumImageCache, key, undefined);
            return undefined;
        } finally {
            fallbackAlbumImageRequests.delete(key);
        }
    })();

    fallbackAlbumImageRequests.set(key, request);
    return request;
}

function requestFallbackAlbumImage(track: NormalizedTrack) {
    const key = fallbackAlbumImageKey(track);
    if (fallbackAlbumImageCache.has(key)) return fallbackAlbumImageCache.get(key);
    if (!fallbackAlbumImageRequests.has(key)) {
        void lookupFallbackAlbumImage(track).then(url => {
            const current = getCurrentTrack();
            if (url && current && trackKey(current) === trackKey(track)) tick();
        });
    }
    return undefined;
}

async function pollMedia() {
    const now = Date.now();
    if (IS_WEB) {
        mediaState = { ready: true, connectFallback: true };
        mediaReceivedAt = now;
        return;
    }
    if (mediaPollInFlight || now - lastMediaPollAt < MEDIA_POLL_INTERVAL_MS || !Native?.getMediaState) return;
    const generation = watcherGeneration;
    mediaPollInFlight = true;
    lastMediaPollAt = now;
    try {
        const state = await Native.getMediaState() as MediaState;
        if (generation !== watcherGeneration || !state.ready) return;
        mediaState = state;
        mediaReceivedAt = Date.now() - Math.max(0, Number(state.ageMs) || 0);
    } catch (error) {
        debugLog(`Media check failed ${stringifyError(error)}`);
    } finally {
        if (generation === watcherGeneration) mediaPollInFlight = false;
    }
}

function getCurrentTrack(): NormalizedTrack | undefined {
    let age = Date.now() - mediaReceivedAt;
    if (age >= MEDIA_STATE_FRESH_MS) return;
    const choice = IS_WEB ? "auto" : settings.store.player;
    const mode = choice === "Rustify" || choice === "Spotify" ? choice : "auto";
    const sessions = mediaState.sessions ?? [];
    let media = selectSession(sessions, mode, selectedPlayer);
    // Connect does not reliably identify the local app. Never override a local
    // session or an explicitly pinned Rustify player with remote playback.
    const windowsConnect = mediaState.spotifyRunning && !sessions.some(s => s.player === "Spotify" || s.status === "Playing");
    if (mode !== "Rustify" && (windowsConnect || (mediaState.connectFallback && !sessions.length))) {
        const t = SpotifyStore.track;
        const remote = fromConnect(t, SpotifyStore.isPlaying, SpotifyStore.position);
        if (remote && (!media || !matchControls(media, t)) && (remote.status === "Playing" || mediaState.connectFallback)) {
            media = remote;
            age = 0;
        }
    }
    if (!media) return;
    const track = {
        id: "", title: cleanText(media.title), artist: cleanText(media.artist), album: cleanText(media.album),
        albumImage: "", contentType: "track", description: "", durationMs: Number(media.durationMs) || 0,
        progressMs: position(media, media.sampledAtMs ? Date.now() - media.sampledAtMs : age), isPlaying: media.status === "Playing"
    };
    if (media.player === "Spotify" && !track.durationMs && matchControls(track, SpotifyStore.track)) {
        track.durationMs = SpotifyStore.track?.duration ?? 0;
        if (SpotifyStore.isPlaying === track.isPlaying)
            track.progressMs = Math.max(0, SpotifyStore.position);
    }
    track.progressMs = playbackClock.read(media.player + "|" + trackKey(track), track.progressMs, track.isPlaying);
    if (selectedPlayer !== media.player) {
        selectedPlayer = media.player;
        pausedSince = 0;
        metadataKey = "";
        lastRpcKey = "";
        debugLog(`Selected player: ${selectedPlayer}`);
    }
    return track;
}

function trackKey(track: NormalizedTrack) {
    return [
        track.contentType,
        track.id,
        track.title.toLowerCase(),
        track.artist.toLowerCase(),
        Math.round(track.durationMs / 1000)
    ].join("|");
}

function supportsSyncedLyrics(track: NormalizedTrack) {
    return !track.contentType || track.contentType === "track" || track.contentType === "song";
}

// The same tick sets the new track's status (lyric, "..." or loading text); sending "" first would just be an
// extra request and a flash of an empty status.
function clearProfileStatusForTrackChange() {
    lastStatusText = "";
}

function prepareTrack(track: NormalizedTrack) {
    const key = trackKey(track);
    if (key === lastTrackKey) return false;

    debugLog(`track change "${track.title}"`);
    const choices=FONT_OPTIONS.filter(o=>o.value!==randomFont);
    randomFont = choices[Math.floor(Math.random()*choices.length)].value;
    lastTrackKey = key;
    applyLoadedLyrics({ lines: [] });
    clearProfileStatusForTrackChange();

    if (supportsSyncedLyrics(track)) {
        loadingStartedAt = Date.now();
        loadingTrackKey = key;
        void loadLyrics(track);
    } else {
        loadingTrackKey = "";
    }

    return true;
}

function spotifyContentLabel(track: NormalizedTrack) {
    switch (track.contentType) {
        case "episode": return "Podcast";
        case "show": return "Podcast";
        case "audiobook": return "Audiobook";
        case "chapter": return "Audiobook";
        default: return "Spotify";
    }
}

function nonSongStatus(track: NormalizedTrack) {
    if (track.description) {
        const chunks = splitLyricChunks(track.description);
        const chunkMs = Math.max(3500, Math.min(8000, Math.floor((track.durationMs || chunks.length * 5000) / chunks.length)));
        const index = Math.min(chunks.length - 1, Math.floor(track.progressMs / chunkMs));
        return formatStatus(chunks[index]);
    }

    const label = spotifyContentLabel(track);
    return track.artist ? `${label} - ${track.title}` : `${label} - ${track.title}`;
}

// A timed blank line in LRC marks where the previous line ends (that's how LRC encodes instrumental breaks), so it
// becomes that line's endTimeMs instead of being dropped.
const parseSyncedLyrics = parseLrc;

function parsePlainLyrics(raw: string, durationMs: number): LyricLine[] {
    const lines = raw.split(/\r?\n/).map(cleanText).filter(Boolean);
    if (!lines.length) return [];

    const usableDuration = Math.max(30000, durationMs || lines.length * 3500);
    const introMs = Math.min(16000, Math.max(8000, Math.round(usableDuration * 0.05)));
    const stepMs = Math.max(1800, Math.round((usableDuration - introMs) / lines.length));

    return lines.map((text, index) => ({
        timeMs: introMs + index * stepMs,
        text
    }));
}

async function nativeFetchJson<T>(url: string): Promise<{ status: number; data: T | null; }> {
    if (Native?.fetchJson) return await Native.fetchJson(url, getLyricsProxy()) as { status: number; data: T | null; };

    const response = await fetch(url, {
        signal: fetchController?.signal,
        headers: { Accept: "application/json" }
    });

    return {
        status: response.status,
        data: response.status === 404 ? null : await response.json()
    };
}

async function fetchLyrics(url: string): Promise<LrcLibResult | null> {
    const response = await nativeFetchJson<LrcLibResult>(url);
    if (response.status === 404) return null;
    if (response.status < 200 || response.status >= 300) throw new Error(`LRCLIB returned ${response.status}`);
    return response.data;
}

async function searchLyrics(track: NormalizedTrack): Promise<LrcLibResult | null> {
    const queries = [
        `${track.title} ${track.artist}`,
        `${stripFeatureText(track.title)} ${firstArtist(track.artist)}`,
        `${stripFeatureText(track.title)} ${track.artist}`
    ];

    for (const query of queries) {
        const params = new URLSearchParams({ q: query });
        const response = await nativeFetchJson<LrcLibResult[]>(`https://lrclib.net/api/search?${params}`);
        if (response.status < 200 || response.status >= 300 || !Array.isArray(response.data)) continue;

        const best = response.data
            .filter(result => result.syncedLyrics || result.synced_lyrics || (settings.store.usePlainLyricsFallback && result.plainLyrics))
            .map(result => ({ result, score: scoreLyricsResult(result, track) }))
            .sort((a, b) => b.score - a.score)[0];

        // Needs a title match plus artist/duration evidence, so another song by the same artist isn't picked.
        if (best && best.score >= 8) return best.result;
    }

    return null;
}

async function fetchLrclibLyrics(track: NormalizedTrack): Promise<LoadedLyrics> {
    const params = new URLSearchParams({
        track_name: track.title,
        artist_name: track.artist
    });

    if (track.album) params.set("album_name", track.album);
    if (track.durationMs) params.set("duration", String(Math.round(track.durationMs / 1000)));

    const exact = await fetchLyrics(`https://lrclib.net/api/get?${params}`).catch(()=>null);
    const exactSynced = parseSyncedLyrics(exact?.syncedLyrics ?? exact?.synced_lyrics ?? "");
    if (exactSynced.length && matchesDuration(track.durationMs, exact?.duration)) return { lines: exactSynced };

    const found = await searchLyrics(track).catch(()=>null) ?? (matchesDuration(track.durationMs, exact?.duration) ? exact : null);
    const synced = parseSyncedLyrics(found?.syncedLyrics ?? found?.synced_lyrics ?? "");
    if (synced.length || !settings.store.usePlainLyricsFallback) return { lines: synced };

    return { lines: parsePlainLyrics(found?.plainLyrics ?? "", track.durationMs) };
}

function lyricsCacheKey(track: NormalizedTrack) {
    // Source-independent (Discord vs Windows data differ in id/duration) and aware of the settings that change the result.
    return `v2|${track.title.toLowerCase()}|${track.artist.toLowerCase()}|${track.album.toLowerCase()}|${settings.store.usePlainLyricsFallback ? "plain" : "synced"}`;
}

function applyLoadedLyrics(loaded: LoadedLyrics) {
    lastPagePlan = undefined;
    lyrics = loaded.lines;
    if(!lyrics.length)lyricSource="";
}

async function loadLyrics(track: NormalizedTrack) {
    fetchController?.abort();
    fetchController = new AbortController();

    const key = trackKey(track);
    const controller=fetchController;
    const cacheKey = lyricsCacheKey(track)+":"+Math.round(track.durationMs/1000)+":"+settings.store.ovh;
    try {
        const custom=await db.get<string>(customKey(track)).catch(()=>undefined);
        let loaded: LoadedLyrics | undefined = custom ? {lines:parseLrc(custom)} : lyricsCache.get(cacheKey);
        let source=custom?"LRC":"Cache";
        if (!loaded && settings.store.diskCache) loaded=await readCache<LoadedLyrics>("lyrics:"+cacheKey);
        if (!loaded) {
            source="LRCLIB";
            loaded=await fetchLrclibLyrics(track).catch(()=>({lines:[]}));
            if (!loaded.lines.length && settings.store.usePlainLyricsFallback && settings.store.ovh && Native?.plainLyrics) {
                source="lyrics.ovh";
                const result=await Native.plainLyrics(firstArtist(track.artist),track.title,getLyricsProxy());
                if (result) loaded={lines:parsePlainLyrics(result,track.durationMs)};
            }
            if (loaded.lines.length) {
                setBounded(lyricsCache,cacheKey,loaded,LYRICS_CACHE_LIMIT);
                if(settings.store.diskCache)void saveCache("lyrics:"+cacheKey,loaded);
            }
        }
        if(controller.signal.aborted)return;
        lyricSource=loaded.lines.length?source:"";
        if (loadingTrackKey !== key || key !== lastTrackKey) return;

        applyLoadedLyrics(loaded);
        loadingTrackKey = "";
        tick();
    } catch (error) {
        if (controller.signal.aborted || (error as Error).name === "AbortError") return;
        console.warn("[SpotifyLyricsStatus] Could not load lyrics", error);
        if (loadingTrackKey === key && key === lastTrackKey) {
            applyLoadedLyrics({ lines: [] });
            loadingTrackKey = "";
            tick();
        }
    }
}

function scoreLyricsResult(result: LrcLibResult, track: NormalizedTrack) {
    if (!matchesDuration(track.durationMs, result.duration)) return 0;
    let score = 0;
    const resultTitle = cleanComparable(result.trackName);
    const resultArtist = cleanComparable(result.artistName);
    const resultAlbum = cleanComparable(result.albumName);
    const title = cleanComparable(track.title);
    // firstArtist must run before cleanComparable, which strips the "," and "&" it splits on.
    const artist = cleanComparable(firstArtist(track.artist));
    const album = cleanComparable(track.album);

    if (title && resultTitle === title) score += 8;
    else if (title && resultTitle && (resultTitle.includes(title) || title.includes(resultTitle))) score += 4;
    else return 0;

    if (artist && resultArtist && !resultArtist.includes(artist)) return 0;
    if (artist && resultArtist.includes(artist)) score += 4;
    if (album && resultAlbum === album) score += 2;

    if (track.durationMs && result.duration) {
        const diff = Math.abs(result.duration - Math.round(track.durationMs / 1000));
        if (diff <= 2) score += 4;
        else if (diff <= 8) score += 2;
    }

    return score;
}

function stripFeatureText(value: string) {
    // "with" only inside brackets, so titles like "Song - With You" keep their words.
    return value
        .replace(/\s*[([]\s*(feat\.?|ft\.?|with)\s+[^)\]]*[)\]]/ig, "")
        .replace(/\s*-\s*(feat\.?|ft\.?)\s.*$/i, "")
        .replace(/\s*\([^)]*(remaster|sped up|slowed|nightcore|version)[^)]*\)/ig, "")
        .replace(/\s*-\s*[^-]*(remaster|sped up|slowed|nightcore)[^-]*$/i, "")
        .trim();
}

function firstArtist(value: string) {
    return cleanText(value).split(/,|&| x | feat\.?| ft\.?/i)[0]?.trim() ?? "";
}

function cleanComparable(value: unknown) {
    return stripFeatureText(cleanText(value))
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, "")
        .replace(/\s+/g, " ")
        .trim();
}

function getLyricChunkLimit() {
    switch (font()) {
        case "wide":
            return 13;
        case "fullwidth":
            return 20;
        default:
            return getStatusBubbleLimit();
    }
}

// Each page stays at least this long, so it survives the 1 s remote status rate limit and can be read.
const MIN_PAGE_MS = 1200;
const DISCORD_STATUS_MAX_LENGTH = 128;

// The same line is split several times per tick (4 ticks/s); cache the last result.
let lastChunkSplit: { text: string; maxLength: number; maxPages: number; chunks: string[]; } | undefined;

// Splits a line into pages of roughly equal length ("40 + 7 chars" becomes "24 + 23"), so the tail isn't a
// lone word. With maxPages, pages may grow past the bubble limit (up to 128) to fit in fewer pages.
function splitLyricChunks(text: string, maxPages = Infinity) {
    const maxLength = Math.max(8, getLyricChunkLimit());
    if (lastChunkSplit?.text === text && lastChunkSplit.maxLength === maxLength && lastChunkSplit.maxPages === maxPages) {
        return lastChunkSplit.chunks;
    }

    let chunks = computeLyricChunks(text, maxLength);
    if (chunks.length > 1) {
        const pages = Math.max(1, Math.min(chunks.length, maxPages));
        const widest = pages < chunks.length ? DISCORD_STATUS_MAX_LENGTH : maxLength;
        const totalLength = [...cleanText(text)].length;
        for (let width = Math.ceil(totalLength / pages); width <= widest; width++) {
            const candidate = computeLyricChunks(text, width);
            if (candidate.length <= pages) {
                chunks = candidate;
                break;
            }
        }
    }

    lastChunkSplit = { text, maxLength, maxPages, chunks };
    return chunks;
}

function computeLyricChunks(text: string, maxLength: number) {
    const words = cleanText(text).split(" ").filter(Boolean);
    const chunks: string[] = [];
    let current = "";

    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if ([...candidate].length <= maxLength) {
            current = candidate;
            continue;
        }

        if (current) chunks.push(current);

        if ([...word].length <= maxLength) {
            current = word;
            continue;
        }

        const letters = [...word];
        for (let index = 0; index < letters.length; index += maxLength) {
            chunks.push(letters.slice(index, index + maxLength).join(""));
        }
        current = "";
    }

    if (current) chunks.push(current);
    return chunks.length ? chunks : [cleanText(text)];
}

function estimatedPageCount(text: string) {
    return Math.max(1, Math.ceil([...cleanText(text)].length / Math.max(8, getLyricChunkLimit())));
}

// Same rule as Spicy Lyrics' "•••" (lyrics.ts getLyricsBetweenShow): only a gap of at least 3 s between a line's end
// and the next line's start is an instrumental break. Shorter pauses keep the line up until the next one starts.
const INTERLUDE_MIN_MS = 3000;

function getLyricOffsetMs() {
    return getStoredNumber("lyricOffsetMs", DEFAULT_SETTINGS.lyricOffsetMs);
}

// Song time at which "..." replaces this line, or undefined when it simply stays until the next line. Needs the
// line's end time (Spicy gives it; LRC marks it with a blank timed line); without one there's no break to show.
function interludeStartMs(line: LyricLine, next: LyricLine | undefined) {
    if (!settings.store.showWaitingDots || !next || line.endTimeMs === undefined) return undefined;
    return next.timeMs - line.endTimeMs >= INTERLUDE_MIN_MS ? line.endTimeMs : undefined;
}

// How long the line is actually on screen (in progress time): until "..." or the next line.
function lineDisplayMs(line: ActiveLyricLine) {
    if (line.visibleUntilMs === undefined) return Math.max(3000, estimatedPageCount(line.text) * 2200);
    return Math.max(1, line.visibleUntilMs - line.timeMs);
}

interface PagePlan {
    chunks: string[];
    // When each page appears, relative to the line start (in progress time, which includes lyricOffsetMs).
    starts: number[];
    fitsBubble: boolean;
}

// lyricAt() hands out a fresh object every tick, so cache by content rather than identity.
let lastPagePlan: { key: string; plan: PagePlan; } | undefined;

function lyricPageForStatus(line: ActiveLyricLine, progressMs: number) {
    const { chunks, starts, fitsBubble } = planPages(line);

    // progressMs already includes lyricOffsetMs, and so does the moment the line appeared, so time on screen is
    // simply progress - line start. (The original also subtracted the offset here, which cut the last 650 ms of
    // every line's page schedule; together with weight-based timing that pushed the last page into that cut.)
    const elapsedMs = Math.max(0, progressMs - line.timeMs);
    let index = 0;
    for (let page = 1; page < chunks.length; page++) {
        if (elapsedMs >= starts[page]) index = page;
    }
    return formatStatus(chunks[index], true, fitsBubble);
}

function planPages(line: ActiveLyricLine): PagePlan {
    const displayMs = Math.max(0, Math.min(120000,lineDisplayMs(line)));
    const limit = Math.max(8, getLyricChunkLimit());
    const offsetMs = Math.max(0, getStoredNumber("lyricOffsetMs", DEFAULT_SETTINGS.lyricOffsetMs));
    const key = `${line.timeMs}|${line.nextTimeMs}|${displayMs}|${limit}|${offsetMs}|${line.text}`;
    if (lastPagePlan?.key === key) return lastPagePlan.plan;

    // Most pages that fit the time; with word sync, fewer (wider) pages when waiting for words to finish would
    // leave a page on screen for less than MIN_PAGE_MS. One page always works.
    let plan: PagePlan | undefined;
    for (let pages = Math.max(1, Math.floor(displayMs / MIN_PAGE_MS)); pages >= 1 && !plan; pages--) {
        const chunks = splitLyricChunks(line.text, pages);
        const starts = pageStartTimes(line, chunks, displayMs, offsetMs);
        if (starts) plan = { chunks, starts, fitsBubble: chunks.every(chunk => [...chunk].length <= limit) };
    }
    plan ??= { chunks: [line.text], starts: [0], fitsBubble: [...line.text].length <= limit };

    lastPagePlan = { key, plan };
    return plan;
}

// Page start times relative to the line start, or null if this split doesn't work.
// With word-level sync a page appears when its first word is sung, but never before the last word of the previous
// page has finished (in real song time, i.e. without the lyricOffsetMs head start), and every page has to stay up
// at least MIN_PAGE_MS. Without word sync, pages share the time equally.
function pageStartTimes(line: ActiveLyricLine, chunks: string[], displayMs: number, offsetMs: number): number[] | null {
    const count = chunks.length;
    const wordsPerChunk = chunks.map(chunk => chunk.split(" ").length);
    const starts = [0];
    const words = line.wordTimesMs;
    const wordSynced = Boolean(words) && wordsPerChunk.reduce((sum, n) => sum + n, 0) === words!.length;

    if (!wordSynced) {
        for (let page = 1; page < count; page++) {
            const earliest = starts[page - 1] + MIN_PAGE_MS;
            const latest = displayMs - (count - page) * MIN_PAGE_MS;
            starts.push(Math.min(Math.max(page * displayMs / count, earliest), latest));
        }
        return starts;
    }

    const ends = line.wordEndTimesMs;
    let firstWord = 0;
    for (let page = 1; page < count; page++) {
        firstWord += wordsPerChunk[page - 1];
        const firstWordSung = words![firstWord] - line.timeMs;
        const previousWordDone = (ends?.[firstWord - 1] ?? words![firstWord]) - line.timeMs + offsetMs;
        starts.push(Math.max(firstWordSung, previousWordDone));
    }

    for (let page = 0; page < count; page++) {
        if ((starts[page + 1] ?? displayMs) - starts[page] < MIN_PAGE_MS) return null;
    }
    return starts;
}

type LyricMoment = { kind: "line"; line: ActiveLyricLine; } | { kind: "interlude"; until: number; };

function activeLine(index: number): LyricMoment {
    const line = lyrics[index];
    const next = lyrics[index + 1];
    const breakStart = interludeStartMs(line, next);
    return {
        kind: "line",
        line: {
            ...line,
            nextTimeMs: next?.timeMs,
            visibleUntilMs: breakStart !== undefined ? breakStart + getLyricOffsetMs() : next?.timeMs
        }
    };
}

// What the status shows at this moment: a line, an instrumental break ("..."), or undefined when there are no lyrics.
function lyricAt(progressMs: number): LyricMoment | undefined {
    if (!lyrics.length) return undefined;

    // Do not display the first line before its timestamp, even for short intros.
    if (progressMs < lyrics[0].timeMs) {
        return { kind: "interlude", until: lyrics[0].timeMs };
    }

    let low = 0;
    let high = lyrics.length - 1;
    let current = -1;

    while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        if (lyrics[mid].timeMs <= progressMs) {
            current = mid;
            low = mid + 1;
        } else {
            high = mid - 1;
        }
    }

    if (current < 0) return activeLine(0);

    // The break starts once the line has really ended (song time, i.e. without the offset head start).
    const breakStart = interludeStartMs(lyrics[current], lyrics[current + 1]);
    if (breakStart !== undefined && progressMs - getLyricOffsetMs() >= breakStart) return { kind: "interlude", until: lyrics[current + 1].timeMs };

    return activeLine(current);
}

let boundaryTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleBoundary(remainingMs: number) {
    // Wake at the timestamp when it falls between two ordinary polling ticks.
    if (remainingMs > 0 && remainingMs < getTickMs())
        boundaryTimer = setTimeout(tick, Math.max(20, Math.ceil(remainingMs) + 1));
    return remainingMs;
}

function tick() {
    clearTimeout(boundaryTimer);
    if(!interval)return;
    void pollMedia();
    if(!snapshotReady || ownerId!==UserStore.getCurrentUser()?.id) {
        snapshotReady=false;
        recovery ??= recover().catch(e=>debugLog(String(e))).finally(()=>{recovery=undefined;});
        return;
    }
    if(!mediaReceivedAt && Date.now()-startedAtMs<5000)return;


    const track = getCurrentTrack();

    if (!track) {
        lastPlaybackPlaying = undefined;
        pausedSince = 0;
        if (selectedPlayer) {
            selectedPlayer = undefined;
            playbackClock.reset();
            lastTrackKey = "";
            loadingTrackKey = "";
            applyLoadedLyrics({ lines: [] });
        }
        setProfileStatus("");
        clearRpc();
        return;
    }

    if (!track.isPlaying) {
        lastPlaybackPlaying = false;
        pausedSince ||= Date.now();

        // Paused long enough: treat it as "nothing playing" (Discord can remember a paused track for hours).
        const pauseLimitMs = Math.max(0, getStoredNumber("pauseClearMinutes", DEFAULT_SETTINGS.pauseClearMinutes)) * 60000;
        if (Date.now() - pausedSince >= pauseLimitMs) {
            setProfileStatus("");
            clearRpc();
            return;
        }

        const pausedText = `${settings.store.pausedPrefix}${track.title}`;
        setProfileStatus(formatStatus(pausedText, false));
        updateRpc(track, true);
        return;
    }

    lastPlaybackPlaying = true;
    pausedSince = 0;

    const key = trackKey(track);
    if (key !== lastTrackKey) prepareTrack(track);

    updateRpc(track);

    if (!supportsSyncedLyrics(track)) {
        setProfileStatus(formatStatus(nonSongStatus(track)));
        return;
    }

    const lyricTime = track.progressMs + getLyricOffsetMs();
    const moment = lyricAt(lyricTime);
    if (moment?.kind === "line") {
        const line=moment.line;
        const words=settings.store.revealWords && line.wordTimesMs ? revealed(line.text,line.wordTimesMs,lyricTime) : undefined;
        const body=words===undefined ? lyricPageForStatus(line,lyricTime) : formatStatus(words,true,false);
        const nextPart = words === undefined
            ? planPages(line).starts.find(start => line.timeMs + start > lyricTime)
            : line.wordTimesMs?.find(time => time > lyricTime);
        const partEnd = nextPart == null ? Infinity : nextPart + (words === undefined ? line.timeMs : 0);
        const remaining = Math.min(line.visibleUntilMs ?? Infinity, partEnd) - lyricTime;
        setProfileStatus(body ? formatLine(settings.store.template,settings.store.emoji,body,track.title,track.artist) : "",
            scheduleBoundary(remaining));

        return;
    }
    if (moment?.kind === "interlude") {
        setProfileStatus(settings.store.showWaitingDots ? getWaitingStatus() : "", scheduleBoundary(moment.until - lyricTime));
        return;
    }

    // No lyrics (yet): say so instead of "..." (the original showed "..." for the whole song).
    // A fast cache hit must not spend the first write slot on a loading indicator.
    if (lastTrackKey === loadingTrackKey && Date.now() - loadingStartedAt < 350) {
        pendingRemoteStatusText = lastRemoteStatusText ?? lastSentStatusText;
        return;
    }
    setProfileStatus(formatStatus(lastTrackKey === loadingTrackKey ? settings.store.loadingText : settings.store.noLyricsText, false));
}

// Plugin stopped or Discord closing. The original reset lastStatusText first, so setProfileStatus("") returned
// early and the local status activity was never cleared. On a real quit the request may not make it out in time;
// the status expiry (refreshStatusExpiry) then clears it on Discord's side within ~15 min.
function clearStatusForShutdown() {
    clearTimeout(boundaryTimer);
    setProfileStatus("");
    pendingRemoteStatusText = "";
    nextRemoteStatusAt = 0;
    if (remoteStatusTimer) {
        clearTimeout(remoteStatusTimer);
        remoteStatusTimer = undefined;
    }
    void flushRemoteStatus();
    clearRpc();
}

function beginPlayback() {
    window.addEventListener("beforeunload", clearStatusForShutdown);
    window.addEventListener("pagehide", clearStatusForShutdown);
    restartTimer();
    logStatusUserSettings();
    // Clear legacy local cards only. Recovery checks ownership before touching the status.
    rpcShown = true;
    clearRpc();
    FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", activity: null, socketId: STATUS_SOCKET_ID });
    startedAtMs=Date.now();
    snapshotReady=false;
    tick();
    showToast({ text: settings.store.language==="ru"?"DiscordLyrics запущен":"DiscordLyrics started", variant: "success" });
}

updatePluginAuthor();

export default definePlugin({
    name: "DiscordLyrics",
    description: "Sets your profile status to synced Rustify or Spotify lyrics and shows a Spotify song RPC.",
    authors: [pluginAuthor],
    tags: ["Media"],
    dependencies: ["UserSettingsAPI", "SpotifyControls"],
    settings,

    start() {
        updatePluginAuthor();
        if (IS_WEB && navigator.locks) {
            const controller = webAbort = new AbortController();
            void navigator.locks.request("DiscordLyrics:writer", { signal: controller.signal }, async () => {
                if (controller.signal.aborted) return;
                const closed = new Promise<void>(resolve => { releaseTab = resolve; });
                beginPlayback();
                await closed;
            }).catch(error => {
                if (!controller.signal.aborted) console.warn("[DiscordLyrics] Tab lock failed", error);
            });
        } else beginPlayback();
    },

    stop() {
        webAbort?.abort();
        webAbort = undefined;
        releaseTab?.();
        releaseTab = undefined;
        if (!interval) return;
        clearTimeout(boundaryTimer);
        if (interval) clearInterval(interval);
        if (remoteStatusTimer) clearTimeout(remoteStatusTimer);
        interval = undefined;
        remoteStatusTimer = undefined;
        window.removeEventListener("beforeunload", clearStatusForShutdown);
        window.removeEventListener("pagehide", clearStatusForShutdown);
        fetchController?.abort();
        fetchController = undefined;
        void (Native?.stopMediaWatcher?.() as Promise<void> | undefined)?.catch(() => void 0);
        metadataKey = "";
        linked = undefined;
        statusSettingCache.clear();
        pausedSince = 0;
        watcherGeneration++;
        selectedPlayer = undefined;
        playbackClock.reset();
        mediaState = {};
        mediaReceivedAt = lastMediaPollAt = 0;
        mediaPollInFlight = false;
        applyLoadedLyrics({ lines: [] });
        lastTrackKey = "";
        loadingTrackKey = "";
        lastPlaybackPlaying = undefined;
        clearStatusForShutdown();
    }
});
