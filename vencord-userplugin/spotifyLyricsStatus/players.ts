// SPDX-License-Identifier: GPL-3.0-or-later
export type Player = "Rustify" | "Spotify";
export type Mode = Player | "auto";

export interface Session {
    player: Player;
    current: boolean;
    audible?: boolean;
    title: string;
    artist: string;
    album: string;
    status: string;
    positionMs: number;
    sampledAtMs?: number;
    durationMs: number;
}

export function selectSession(sessions: Session[], mode: Mode, previous?: Player) {
    let best: Session | undefined;
    let score = -1;
    for (const session of sessions) {
        if (mode !== "auto" && mode !== session.player) continue;
        if (!session.title?.trim() || !["Playing", "Paused"].includes(session.status)) continue;
        // A paused or unrelated foreground player must never hide playing music.
        const rank = (session.status === "Playing" ? 16 : 0)
            + (session.audible ? 8 : 0)
            + (session.current ? 4 : 0)
            + (session.player === previous ? 2 : 0)
            + (session.player === "Rustify" ? 1 : 0);
        if (rank > score) {
            best = session;
            score = rank;
        }
    }
    return best;
}

export function position(session: Session, age: number, offset = 0) {
    const ms = session.positionMs + (session.status === "Playing" ? Math.max(0, age) : 0) + offset;
    return Math.max(0, session.durationMs > 0 ? Math.min(ms, session.durationMs) : ms);
}

// Ignore tiny backward corrections at line boundaries. A real seek, restart or
// pause takes effect immediately, without accumulating a permanent offset.
export class PlaybackClock {
    private key = "";
    private last = 0;
    reset() { this.key = ""; this.last = 0; }
    read(key: string, ms: number, playing: boolean) {
        if (playing && this.key === key && ms < this.last && this.last - ms < 500)
            return this.last;
        this.key = playing ? key : "";
        return this.last = ms;
    }
}
