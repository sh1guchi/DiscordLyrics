import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMac, parseMpris, fromConnect, mprisFormat } from "../vencord-userplugin/spotifyLyricsStatus/platforms.ts";
import { selectSession, position } from "../vencord-userplugin/spotifyLyricsStatus/players.ts";

test("Linux MPRIS converts microseconds, ignores other players and preserves UTF-8", () => {
    const row=(id,status)=>[id,status,"12345000","180000000","Тест","А, Б",""].join("\x1f");
    const list=parseMpris([row("spotify","Paused"),row("rustify","Playing"),row("vlc","Playing"),"junk"].join("\n"));
    assert.equal(mprisFormat.split("\x1f").length,7);
    assert.equal(list.length,2);
    const active=selectSession(list,"auto");
    assert.equal(active.player,"Rustify");
    assert.equal(active.durationMs,180000);
    assert.equal(active.title,"Тест");
    assert.equal(position(active,500),12845);
    assert.equal(position(selectSession(list,"Spotify"),500),12345);
});
test("macOS Now Playing uses the current time and accepts only known players", () => {
    const sample={title:"Test",artist:"Artist",duration:172.5,elapsedTime:1,elapsedTimeNow:3.25,playing:true};
    const parse=bundleIdentifier=>parseMac(JSON.stringify({...sample,bundleIdentifier}));
    assert.equal(parse("com.rustify.Rustify")[0].positionMs,3250);
    assert.equal(parse("com.spotify.client")[0].durationMs,172500);
    assert.equal(parse("org.mozilla.firefox").length,0);
    assert.deepEqual(parseMac("null"),[]);
    assert.deepEqual(parseMac(""),[]);
    const [paused]=parseMac(JSON.stringify({...sample,parentApplicationBundleIdentifier:"com.spotify.client",playing:false}));
    assert.equal(position(paused,5000),3250);
});
test("web Connect playback respects pause, missing metadata and track end", () => {
    const t={name:"Test",artists:[{name:"A"},{name:"B"}],duration:45000};
    const s=fromConnect(t,false,555);
    assert.equal(s.artist,"A, B");
    assert.equal(position(s,250),555);
    assert.equal(fromConnect(t,true,45000),undefined);
    assert.equal(fromConnect(null,true,0),undefined);
    assert.equal(fromConnect(t,true,NaN),undefined);
    assert.equal(selectSession([s],"Rustify"),undefined);
});
