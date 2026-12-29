// SPDX-License-Identifier: GPL-3.0-or-later
import type { Player, Session } from "./players";

// The adapter contract contains only playback data, never Discord objects.
export const mprisFormat = ["playerName", "status", "position", "mpris:length", "xesam:title", "xesam:artist", "xesam:album"]
    .map(field => "{{" + field + "}}").join("\x1f");

function session(player: Player, status: string, title: string, artist: string, album: string, positionMs: number, durationMs: number): Session | undefined {
    if (!title.trim() || !["Playing", "Paused"].includes(status) || !Number.isFinite(positionMs) || positionMs < 0) return;
    return {
        player, current: false, status, title: title.trim(), artist: artist.trim(), album: album.trim(),
        positionMs: Math.round(positionMs), durationMs: Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : 0
    };
}

export function parseMpris(output: string): Session[] {
    const sessions: Session[] = [];
    for (const row of output.split(/\r?\n/)) {
        const parts = row.split("\x1f");
        if (parts.length !== 7) continue;
        const [name, status, position, duration, title, artist, album] = parts;
        const id = name.toLowerCase().split(".")[0];
        if (!position.trim() || (id !== "rustify" && id !== "spotify")) continue;
        const s = session(id === "rustify" ? "Rustify" : "Spotify", status, title, artist, album,
            Number(position) / 1000, Number(duration) / 1000);
        if (s) sessions.push(s);
    }
    return sessions;
}

export function parseMac(output: string): Session[] {
    let v;
    try { v = JSON.parse(output); } catch { return []; }
    if (!v || typeof v.title !== "string") return [];
    const ids = [v.parentApplicationBundleIdentifier, v.bundleIdentifier].map(s => String(s).toLowerCase());
    const player = ids.some(s => /(^|\.)rustify$/.test(s)) ? "Rustify" : ids.includes("com.spotify.client") ? "Spotify" : undefined;
    const pos = v.elapsedTimeNow ?? v.elapsedTime;
    if (!player || typeof pos !== "number") return [];
    const s = session(player, (v.playing ?? v.playbackRate > 0) ? "Playing" : "Paused",
        v.title, String(v.artist ?? ""), String(v.album ?? ""), pos * 1000, Number(v.duration) * 1000);
    return s ? [{ ...s, current: true }] : [];
}

export interface ConnectTrack {
    name: string;
    artists: { name: string; }[];
    album?: { name: string; };
    duration: number;
}

export function fromConnect(t: ConnectTrack | null, playing: boolean, ms: number) {
    if (!t?.name || !Array.isArray(t.artists) || !(t.duration > 0) || ms >= t.duration) return;
    return session("Spotify", playing ? "Playing" : "Paused", t.name, t.artists.map(a => a.name).join(", "),
        t.album?.name ?? "", ms, t.duration);
}
