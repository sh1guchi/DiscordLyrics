// SPDX-License-Identifier: GPL-3.0-or-later
// Run after "pnpm buildWeb --standalone --disable-updater" in the Vencord checkout.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const [checkout, output] = process.argv.slice(2);
if (!checkout || !output) throw Error("Usage: node package-web.mjs <Vencord> <output>");
const root = resolve(checkout);
const { unzipSync, zipSync } = createRequire(join(root, "package.json"))("fflate");
const dist = name => readFileSync(join(root, "dist", name));
const read = file => readFileSync(fileURLToPath(new URL(file, import.meta.url)));
const version = read("installer/Cargo.toml").toString().match(/^version = "([\d.]+)"/m)[1];
const icon = read("installer/DiscordLyrics.ico");
const images = Array.from({length:icon.readUInt16LE(4)}, (_,i)=>6+i*16);
const entry = images.find(n=>icon[n]===128);
if (!entry) throw Error("128 px icon missing");
const offset = icon.readUInt32LE(entry+12);
const png = icon.subarray(offset,offset+icon.readUInt32LE(entry+8));
const url = "https://github.com/sh1guchi/DiscordLyrics";
const title = "DiscordLyrics for Vencord";
const author = "sh1guchi, mally, Vendicated and Vencord contributors";
const description = "Custom Vencord build with synced lyrics in your Discord status.";
mkdirSync(output,{recursive:true});
for (const [platform, zip] of [["Chromium","extension-chrome.zip"],["Firefox","extension-firefox.zip"]]) {
    const files = unzipSync(dist(zip));
    if (!Buffer.from(files["dist/Vencord.js"]).includes("DiscordLyrics:writer")) throw Error("DiscordLyrics missing");
    const manifest = JSON.parse(Buffer.from(files["manifest.json"]).toString());
    Object.assign(manifest, { name:title, description, author, homepage_url:url, version });
    if (platform === "Firefox") manifest.browser_specific_settings.gecko.id = "discordlyrics@sh1guchi.github.io";
    files["manifest.json"] = Buffer.from(JSON.stringify(manifest,null,2));
    files["icon.png"] = png;
    files["LICENSE"] = readFileSync(join(root,"LICENSE"));
    writeFileSync(join(output,"DiscordLyrics-"+platform+".zip"),zipSync(files));
}
let script = dist("Vencord.user.js").toString();
if (!script.includes("DiscordLyrics:writer")) throw Error("DiscordLyrics missing");
for (const [key,value] of Object.entries({name:title,description,author,version,namespace:url,supportURL:url+"/issues",icon:"data:image/png;base64,"+png.toString("base64")})) {
    script = script.replace(new RegExp("^// @"+key+" +.*$","m"),"// @"+key+" "+value);
}
script = script.replace("// ==/UserScript==","// @connect lrclib.net\n// ==/UserScript==");
writeFileSync(join(output,"DiscordLyrics.user.js"),script);
