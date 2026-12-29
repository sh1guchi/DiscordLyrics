// SPDX-License-Identifier: GPL-3.0-or-later
export const extras = {
    language: "ru", restoreStatus: true, diskCache: true, ovh: true,
    animateBreaks: false, emoji: "", template: "{lyrics}", randomStyle: false,
    revealWords: true, listenLabel: "Listen on Spotify", listenUrl: "",
    projectLabel: "Using DiscordLyrics", projectUrl: ""
};

export function safeUrl(s: string) {
    if (!s) return true;
    try {
        const u = new URL(s);
        return u.protocol === "https:" && !u.username && !u.password && u.href.length <= 512;
    } catch { return false; }
}

export function formatLine(pattern: string, emoji: string, lyrics: string, title: string, artist: string) {
    const values: Record<string, string> = { lyrics, title, artist };
    return [emoji.trim(), (pattern.trim() || "{lyrics}").replace(/\{(lyrics|title|artist)\}/g, (_, key) => values[key])].filter(Boolean).join(" ");
}

export function parseLrc(raw: string) {
    const entries: { timeMs: number; text: string; wordTimesMs?: number[]; endTimeMs?: number; }[] = [];
    const ms = (m: string,s: string) => Number(m)*60000 + Math.round(Number(s)*1000);
    for (const row of raw.split(/\r?\n/)) {
        const stamps = row.trim().match(/^(?:\[\d{1,3}:\d\d(?:\.\d{1,3})?\]\s*)+/)?.[0];
        if (!stamps) continue;
        const body = row.trim().slice(stamps.length).trim();
        const words: string[] = [], times: number[] = [];
        let end: number | undefined;
        for (const match of body.matchAll(/<(\d{1,3}):(\d\d(?:\.\d{1,3})?)>([^<]*)/g)) {
            const time = ms(match[1], match[2]);
            const part = match[3].trim();
            if (!part) { end = time; continue; }
            for (const word of part.split(/\s+/)) { words.push(word); times.push(time); }
        }
        const text = body.replace(/<\d{1,3}:\d\d(?:\.\d{1,3})?>/g,"").replace(/\s+/g," ").trim();
        const timed = times.length && times.every((t,i) => !i || t >= times[i-1]) && words.join(" ") === text;
        let origin: number | undefined;
        for (const stamp of stamps.matchAll(/\[(\d+):(\d\d(?:\.\d+)?)\]/g)) {
            const timeMs = ms(stamp[1],stamp[2]);
            origin ??= timeMs;
            const delta = timeMs - origin;
            entries.push({timeMs, text, wordTimesMs: timed ? times.map(t => t + delta) : undefined,
                endTimeMs: end != null && end > origin ? end + delta : undefined});
        }
    }
    entries.sort((a,b) => a.timeMs-b.timeMs);
    entries.forEach((e,i) => { if (entries[i+1]?.text === "") e.endTimeMs ??= entries[i+1].timeMs; });
    return entries.filter(e => e.text);
}

export function revealed(text: string, times: number[] | undefined, now: number) {
    if (!times?.length) return text;
    const i = times.findIndex(t => t > now);
    return i < 0 ? text : text.split(" ").slice(0,i).join(" ");
}

export function statusToRestore(original: any, current: any, sent: string, now: number, recent?: ReadonlySet<string>) {
    // Discord may echo an older update or briefly clear the local store during a sync.
    const text = current?.text ?? "";
    if (!sent || current?.emojiName || Number(current?.emojiId)) return { write: false };
    if (text !== sent && !(recent && (!text || recent.has(text)))) return { write: false };
    const expiry = Number(original?.expiresAtMs);
    return { write: true, value: expiry > 0 && expiry <= now ? undefined : original };
}

export function checkedSettings(data: any, defaults: Record<string, any>, styles: string[]) {
    if (data?.version !== 1 || !data.settings || typeof data.settings !== "object") throw Error("JSON");
    const result: Record<string, any> = {};
    for (const [k,v] of Object.entries(data.settings)) {
        if (!Object.hasOwn(defaults,k)) continue;
        if (typeof v !== typeof defaults[k] || (typeof v === "string" && v.length > 512)) throw Error(k);
        if ((k === "listenUrl" || k === "projectUrl") && !safeUrl(String(v))) throw Error(k);
        if (k === "fontStyle" && !styles.includes(String(v))) throw Error(k);
        if (k === "language" && !["ru","en"].includes(String(v))) throw Error(k);
        if (k === "player" && !["auto","Spotify","Rustify"].includes(String(v))) throw Error(k);
        if (k === "rpcAppId" && v && !/^\d{16,21}$/.test(String(v))) throw Error(k);
        if (typeof v === "number" && (!Number.isInteger(v) || Math.abs(v)>60000 || (k!=="lyricOffsetMs" && v<0) || (k==="maxStatusLength" && (v<1 || v>128)))) throw Error(k);
        result[k]=v;
    }
    if (!Object.keys(result).length) throw Error("Empty");
    return result;
}

// Only repair a known stale echo. New lines, manual edits and pending writes take precedence.
export function shouldRepairEcho(desired: string, sent: string, current: any, recent: ReadonlySet<string>,
    pending: boolean, repaired: boolean) {
    return !!desired && desired === sent && !pending && !repaired && current?.text !== desired
        && !!current?.text && recent.has(current.text) && !current.emojiName && !Number(current.emojiId);
}

export function matchesDuration(durationMs: number, seconds?: number) {
    return !durationMs || !seconds || Math.abs(durationMs - seconds * 1000) <= 3000;
}

// A repair consumes a normal write slot. Leave that slot for the next lyric when close.
export function roomForRepair(remainingMs: number, waitMs: number, intervalMs: number) {
    return remainingMs > Math.max(0, waitMs) + intervalMs + 50;
}
