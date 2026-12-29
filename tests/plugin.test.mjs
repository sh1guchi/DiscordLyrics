import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFontStyle, shortenToWords } from "../vencord-userplugin/spotifyLyricsStatus/fonts.ts";
import { matchControls, rpcButtons } from "../vencord-userplugin/spotifyLyricsStatus/presence.ts";

import { PlaybackClock, position, selectSession } from "../vencord-userplugin/spotifyLyricsStatus/players.ts";

const song = {title: "Ёлки / Lights", artist: "Группа, Guest", durationMs: 155000};
const id = "0123456789ABCDEFGHIJKL";
const image = "https://i.scdn.co/image/test";
const track = {name: song.title, artists: [{name:"Группа"}], album: {image:{url:image}}, duration:155010, id};
test("Controls supplies cover and link only for the current song", () => {
    assert.deepEqual(matchControls(song,track),{image,id});
    for (const change of [{name:"Other"}, {artists:[{name:"Груп"}]}, {duration:100000}])
        assert.equal(matchControls(song,{...track,...change}),undefined);
    assert.equal(matchControls(song,null),undefined);
});
test("Buttons keep their URLs, order and individual switches", () => {
    const b = rpcButtons(song,id,true,true);
    assert.deepEqual(b.buttons,["Listen on Spotify","Using DiscordLyrics"]);
    assert.deepEqual(b.metadata.button_urls,["https://open.spotify.com/track/"+id,"https://github.com/sh1guchi/DiscordLyrics"]);
    assert.deepEqual(rpcButtons(song,id,false,false),{});
    assert.equal(rpcButtons(song,id,false,true).buttons.length,1);
    assert.equal(decodeURIComponent(rpcButtons(song,null,true,false).metadata.button_urls[0]),"https://open.spotify.com/search/"+song.title+" "+song.artist);
});
test("Russian styles and mixed lines", () => {
    for (const style of "mono fullwidth bold italic boldItalic sans sansItalic sansBold sansBoldItalic serifBold serifItalic serifBoldItalic script scriptBold fraktur frakturBold doubleStruck smallCaps".split(" ")) {
        const result = applyFontStyle("Ёжик",style);
        assert.notEqual(result,"Ёжик",style);
        assert.match(result,/Ё/);
    }
    assert.equal(applyFontStyle("ёлки и Love", "title"),"Ёлки И Love");
    assert.equal(applyFontStyle("Ёж Love","bold"),"Ё̲ж̲ 𝐋𝐨𝐯𝐞");
    assert.equal(applyFontStyle("я👩‍💻","wide"),"я 👩‍💻");
});
test("Length cap never splits a decorated letter", () => {
    const s = shortenToWords(applyFontStyle("ё".repeat(160),"bold"),128,128);
    assert.ok(s.length <= 128);
    assert.match(s,/^(ё̲)+\.\.\.$/u);
});

const rustify = {player:"Rustify", title:"A", status:"Playing", current:false, positionMs:3000, durationMs:9000};
const spotify = {...rustify, player:"Spotify", title:"B", current:true};

test("Auto selects the playing session, then the active Windows session", () => {
    assert.equal(selectSession([rustify, spotify],"auto","Rustify"),spotify);
    assert.equal(selectSession([{...spotify,status:"Paused"},rustify],"auto"),rustify);
    assert.equal(selectSession([{...rustify,status:"Paused"},spotify],"auto"),spotify);
    assert.equal(selectSession([{...spotify,current:false},rustify],"auto","Spotify").player,"Spotify");
    assert.equal(selectSession([{...spotify,current:false},rustify],"auto"),rustify);
});
test("A pinned player never borrows the other session", () => {
    const paused = {...rustify,status:"Paused"};
    assert.equal(selectSession([paused,spotify],"Rustify"),paused);
    assert.equal(selectSession([rustify,spotify],"Spotify"),spotify);
    assert.equal(selectSession([rustify],"Spotify"),undefined);
    assert.equal(selectSession([spotify],"Rustify"),undefined);
    assert.equal(selectSession([{...spotify,status:"Stopped"}],"auto"),undefined);
    assert.equal(selectSession([],"auto"),undefined);
});
test("Position follows pause, seek and the track bounds", () => {
    assert.equal(position(spotify,500,650),4150);
    assert.equal(position({...spotify,status:"Paused"},500,650),3650);
    assert.equal(position({...rustify,positionMs:200},100,-650),0);
    assert.equal(position(rustify,7000,0),9000);
});

test("Spotify Connect can report a position ahead of the actual audio", () => {
    const local = {...rustify, audible:true, durationMs:141426, positionMs:20377};
    const remote = {...spotify, title:local.title, durationMs:141426, positionMs:21683};
    const both = [remote, local];
    assert.equal(position(selectSession(both,"auto","Spotify"),100),20477);
    assert.equal(selectSession(both,"Spotify"),remote);
    assert.equal(selectSession([{...remote,audible:true,current:false},{...local,audible:false,current:true}],"auto").player,"Spotify");
    assert.equal(selectSession([remote,{...local,status:"Paused"}],"auto"),remote);
});

test("jitter cannot rewind a line, but seeks, pauses, repeats and source changes work", () => {
    const clock = new PlaybackClock();
    const read = (ms, playing=true, id="a") => clock.read(id,ms,playing);
    assert.deepEqual([10010, 9970, 10020, 8000, 0].map(x => read(x)), [10010,10010,10020,8000,0]);
    assert.equal(read(1300),1300);
    assert.equal(read(1100,false),1100);
    assert.equal(read(1050),1050);
    assert.equal(read(990,true,"b"),990);
    clock.reset();
    assert.equal(read(900,true,"b"),900);
});
