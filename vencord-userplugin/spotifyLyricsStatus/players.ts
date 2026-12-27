// SPDX-License-Identifier: GPL-3.0-or-later
export type Player = "Rustify" | "Spotify";
export type Mode = Player | "auto";

export interface Session {
    player: Player;
    current: boolean;
    title: string;
    artist: string;
    album: string;
    status: string;
    positionMs: number;
    durationMs: number;
}

export function selectSession(sessions: Session[], mode: Mode, previous?: Player) {
    let best: Session | undefined;
    let score = -1;
    for (const session of sessions) {
        if (mode !== "auto" && mode !== session.player) continue;
        if (!session.title?.trim() || !["Playing", "Paused"].includes(session.status)) continue;
        // A paused or unrelated foreground player must never hide playing music.
        const rank = (session.status === "Playing" ? 8 : 0)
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

export function position(session: Session, age: number, offset: number) {
    const ms = session.positionMs + (session.status === "Playing" ? Math.max(0, age) : 0) + offset;
    return Math.max(0, session.durationMs > 0 ? Math.min(ms, session.durationMs) : ms);
}
