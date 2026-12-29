const repository = "https://github.com/sh1guchi/DiscordLyrics";

interface Song {
    title: string;
    artist: string;
    durationMs: number;
}

interface ControlsTrack {
    id?: string;
    name: string;
    artists?: { name: string; }[];
    duration?: number;
    album?: { image?: { url?: string; }; };
}

function normalized(s: string) {
    return s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") || s.trim();
}

// Only enrich the selected session. Never borrow another player's clock or playback state.
export function matchControls(song: Song, controls?: ControlsTrack | null) {
    if (!controls?.name || normalized(controls.name) !== normalized(song.title)) return;
    if (controls.duration && song.durationMs && Math.abs(song.durationMs - controls.duration) > 4000) return;
    const artist = normalized(controls.artists?.[0]?.name || "");
    const credits = song.artist.split(/,|;| & | feat\.? /i);
    if (!artist || (normalized(song.artist) !== artist && normalized(credits[0]) !== artist)) return;
    const url = controls.album?.image?.url;
    return {
        id: /^[a-zA-Z0-9]{22}$/.test(controls.id ?? "") ? controls.id : undefined,
        image: url?.startsWith("https://") ? url : undefined
    };
}

export function rpcButtons(song: Song, id: string | undefined, listen: boolean, credit: boolean, options: { listenLabel?:string; listenUrl?:string; projectLabel?:string; projectUrl?:string; } = {}) {
    function link(value:string|undefined, fallback:string) {
        try {
            const url=new URL(value || "");
            if(url.protocol==="https:" && !url.username && !url.password && url.href.length<=512)return url.href;
        } catch { /* Use default */ }
        return fallback;
    }
    const buttons: string[] = [];
    const urls: string[] = [];
    if (listen) {
        const prefix = "https://open.spotify.com/search/";
        let query = "";
        for (const char of `${song.title} ${song.artist}`.trim()) {
            const encoded = encodeURIComponent(char);
            if (prefix.length + query.length + encoded.length > 512) break;
            query += encoded;
        }
        buttons.push(Array.from(options.listenLabel?.trim() || "Listen on Spotify").slice(0,32).join(""));
        urls.push(link(options.listenUrl,id ? `https://open.spotify.com/track/${id}` : prefix + query));
    }
    if (credit) {
        buttons.push(Array.from(options.projectLabel?.trim() || "Using DiscordLyrics").slice(0,32).join(""));
        urls.push(link(options.projectUrl,repository));
    }
    return buttons.length ? { buttons, metadata: { button_urls: urls } } : {};
}
