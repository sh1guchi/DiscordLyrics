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
