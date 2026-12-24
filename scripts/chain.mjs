#!/usr/bin/env node
/** Decides whether a run should do anything. GitHub's own timer often skips, so each refresh also starts the next one.
 *  node scripts/chain.mjs fresh   prints "yes" when the saved data is under 8 minutes old, so extra runs stop early
 *  node scripts/chain.mjs waited  prints "yes" when the 15-minute wait really happened (see README) */
import { readFile } from "node:fs/promises";
export const age = (live, now = Date.now()) => (now - Date.parse(live?.generatedAt)) / 60000; // NaN when missing
export const fresh = (a) => a >= 0 && a < 8;
export const waited = (a) => !(a >= 0 && a < 10);
if (process.argv[2]) {
  const live = await readFile(new URL("../data/live.json", import.meta.url), "utf8").then(JSON.parse).catch(() => null), a = age(live);
  console.log((process.argv[2] === "fresh" ? fresh(a) : waited(a)) ? "yes" : "no");
}
