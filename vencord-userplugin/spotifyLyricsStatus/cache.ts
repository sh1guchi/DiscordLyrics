// SPDX-License-Identifier: GPL-3.0-or-later
import * as db from "@api/DataStore";

const store = db.createStore("discordlyrics-cache-v2", "records");
const ttl = 30 * 86400000;
interface Item { at: number; value: any; }
export async function readCache<T>(key: string): Promise<T | undefined> {
    try {
        const row = await db.get<Item>(key,store);
        if (row && Date.now()-row.at < ttl) return row.value;
    } catch { /* Private mode or storage disabled */ }
}

export async function saveCache(key: string, value: any) {
    try {
        await db.set(key,{ at:Date.now(), value },store);
        const keys = await db.keys<string>(store);
        if (keys.length > 200) {
            const rows = await db.entries<string,Item>(store);
            const oldest = rows.sort((a,b) => a[1].at-b[1].at).slice(0,rows.length-180);
            await db.delMany(oldest.map(([k])=>k),store);
        }
    } catch { /* Keep the in-memory cache available */ }
}
export function clearDisk() { return db.clear(store); }
