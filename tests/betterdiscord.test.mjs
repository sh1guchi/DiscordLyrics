import { test } from "node:test";
import assert from "node:assert/strict";
import Plugin from "../SpotifyLyricsStatus.plugin.js";

function fixture() {
    globalThis.BdApi = { Data: { load: () => ({}) } };
    const plugin = new Plugin();
    delete globalThis.BdApi;
    return plugin;
}
test("BetterDiscord never clears an idle or manually replaced status", async () => {
    const plugin = fixture();
    const writes = [];
    plugin.HTTP = { patch: async req => writes.push(req.body) };
    plugin.getCurrentCustomStatusText = () => "manual";
    await plugin.setCustomStatus("", true);
    assert.equal(writes.length,0);
    await plugin.setCustomStatus("line",true);
    assert.ok(Date.parse(writes[0].custom_status.expires_at) > Date.now());
    await plugin.setCustomStatus("",true);
    assert.equal(writes.length,1);
    plugin.getCurrentCustomStatusText = () => "line";
    await plugin.setCustomStatus("",true);
    assert.equal(writes[1].custom_status,null);
});
test("BetterDiscord takes local playback ahead of remote Spotify on Windows", {skip: process.platform !== "win32"}, () => {
    const plugin = fixture();
    const local = {title:"Local",isPlaying:true};
    plugin.getWindowsTrack = () => local;
    plugin.trackFromSpotifyState = () => ({title:"Remote",isPlaying:true});
    assert.equal(plugin.getCurrentTrack(),local);
    plugin.settings.windowsMediaFallback = false;
    assert.equal(plugin.getCurrentTrack().title,"Remote");
});

test("BetterDiscord 1.14 resolves modules without the removed byProps API", () => {
    const plugin = fixture();
    const http = {patch() {}, get() {}, post() {}};
    const flux = {subscribe() {}, unsubscribe() {}, dispatch() {}};
    const byKeys = (...keys) => m => keys.every(k => k in m);
    const getModule = filter => [http, flux].find(filter);
    for (const api of [
        {getByKeys: (...keys) => getModule(byKeys(...keys))},
        {Filters: {byKeys}},
        {Filters: {byProps: byKeys}},
        {}
    ]) {
        globalThis.BdApi = {Webpack: {getModule, getStore: () => ({}), ...api}};
        try {
            plugin.findModules();
            assert.equal(plugin.HTTP, http);
            assert.equal(plugin.FluxDispatcher, flux);
        } finally { delete globalThis.BdApi; }
    }
});

test("BetterDiscord uses its native network API and rejects mismatched song versions", async () => {
    const plugin = fixture();
    const song = {title:"Test", artist:"Singer", album:"Demo", durationMs:90000};
    const base = {trackName:song.title, artistName:song.artist, duration:90};
    const wrong = {...base, duration:105, syncedLyrics:"[00:00.00]Wrong"};
    const other = {...base, artistName:"Another artist", syncedLyrics:"[00:00.00]Other"};
    const right = {...base, syncedLyrics:"[00:00.00]First\n[00:02.30]Second"};
    const controller = new AbortController();
    globalThis.BdApi = {Net:{async fetch(url, options) {
        assert.equal(options.signal,controller.signal);
        return Response.json(url.includes("/get?") ? wrong : [wrong,other,right]);
    }}};
    try {
        plugin.lyrics = await plugin.fetchLyrics(song,controller.signal);
        assert.equal(plugin.getCurrentLyric(2299),"First");
        assert.equal(plugin.getCurrentLyric(2300),"Second");
    } finally { delete globalThis.BdApi; }
});
