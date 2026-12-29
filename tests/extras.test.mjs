import { test } from "node:test";
import assert from "node:assert/strict";
import { checkedSettings, extras, formatLine, parseLrc, revealed, shouldRepairEcho, roomForRepair, matchesDuration, statusToRestore } from "../vencord-userplugin/spotifyLyricsStatus/extras.ts";
import { rpcButtons } from "../vencord-userplugin/spotifyLyricsStatus/presence.ts";

test("enhanced LRC reveals only sung words and preserves blank markers",()=>{
    const [a,b]=parseLrc("[00:01.20]<00:01.20>Раз <00:02.30>два\n[00:03.10]\n[00:07]Три");
    assert.equal(a.text,"Раз два");
    assert.equal(a.endTimeMs,3100);
    assert.equal(revealed(a.text,a.wordTimesMs,1199),"");
    assert.equal(revealed(a.text,a.wordTimesMs,1200),"Раз");
    assert.equal(revealed(a.text,a.wordTimesMs,2300),"Раз два");
    assert.equal(revealed(b.text,b.wordTimesMs,7000),"Три");
    assert.deepEqual(parseLrc("[00:05][00:01]X").map(x=>x.timeMs),[1000,5000]);
});
test("status restoration protects user edits, emoji and expiration",()=>{
    const old={text:"Test",emojiId:"12345",emojiName:"blue",expiresAtMs:"5000"};
    assert.deepEqual(statusToRestore(old,{text:"A"},"A",1),{write:true,value:old});
    assert.equal(statusToRestore(old,{text:"A"},"A",5001).value,undefined);
    assert.equal(statusToRestore(old,{text:"New"},"A",1).write,false);
    assert.equal(statusToRestore(old,{text:"A",emojiName:"⭐"},"A",1).write,false);
    assert.equal(statusToRestore(old,old,"",1).write,false);
});
test("settings whitelist, defaults and link validation",()=>{
    assert.deepEqual(checkedSettings({version:1,settings:{language:"en",enabled:false,other:1}},extras,[]),{language:"en"});
    for(const settings of [{listenUrl:"javascript:alert(1)"},{projectUrl:"https://u:p@site.com"},{language:"xx"},{diskCache:"false"}])
        assert.throws(()=>checkedSettings({version:1,settings},extras,[]));
    assert.equal(formatLine("{title} · {lyrics} · {artist}","🎧","{artist}","T","A"),"🎧 T · {artist} · A");
    const result=rpcButtons({title:"a",artist:"b"},undefined,true,true,{listenLabel:"Play",listenUrl:"https://example.com/song",projectLabel:"Docs",projectUrl:"file:///abc"});
    assert.deepEqual(result.buttons,["Play","Docs"]);
    assert.deepEqual(result.metadata.button_urls,["https://example.com/song","https://github.com/sh1guchi/DiscordLyrics"]);
});
test("delayed Discord echoes and empty store do not pause lyric updates", () => {
    const recent = new Set(["first", "second", "third"]);
    const check = current => statusToRestore(undefined, current, "third", 500, recent).write;
    assert.equal(check({ text: "first", emojiId: "0" }), true);
    assert.equal(check(undefined), true);
    assert.equal(check({ text: "personal" }), false);
    assert.equal(check({ emojiName: "⭐" }), false);
});

test("repair a stale echo once without overwriting pending or manual changes", () => {
    const recent = new Set(["A","B"]);
    const fix = (value, pending=false, repaired=false) => shouldRepairEcho("B","B",value,recent,pending,repaired);
    assert.ok(fix({text:"A"}));
    assert.ok(!fix({text:"A"},true));
    assert.ok(!fix({text:"A"},false,true));
    for (const value of [{text:"B"}, {text:"C"}, {text:"A", emojiName:"star"}, undefined])
        assert.ok(!fix(value));
});
test("reject timing for a longer edit of the same track", () => {
    assert.ok(matchesDuration(150345,151));
    assert.ok(!matchesDuration(150345,162));
});

test("a delayed Discord echo cannot take the next line's write slot", () => {
    assert.equal(roomForRepair(997,752,1000),false);
    assert.equal(roomForRepair(950,0,1000),false);
    assert.equal(roomForRepair(2100,750,1000),true);
});
