#!/usr/bin/env node
/** Adds each mountain's ski runs to mountains/trails/<id>.json for the 3D view, from OpenStreetMap.
 *  Runs with the live refresh, two mountains at a time, and only for files with no runs or older than 30 days.
 *  OpenStreetMap's servers are shared and free, so it asks gently and gives up quietly. */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { UA } from "./lib.mjs";
import { simplify } from "./sources/outages.mjs";

const at = (p) => new URL(`../${p}`, import.meta.url);
const json = async (p) => JSON.parse(await readFile(at(p), "utf8"));
const LEVEL = { novice: "n", easy: "e", intermediate: "i", advanced: "d", expert: "x", freeride: "x", extreme: "x" };
const KIND = { chair_lift: "chair", gondola: "gondola", cable_car: "gondola", mixed_lift: "chair", magic_carpet: "carpet", rope_tow: "tow", platter: "tow", "t-bar": "tow", "j-bar": "tow", drag_lift: "tow" };

/** Standard encoded polyline, five decimals. */
export function encode(points) {
  let a = 0, b = 0, out = "";
  const put = (v) => { let n = v < 0 ? ~(v << 1) : v << 1; while (n >= 32) { out += String.fromCharCode((32 | (n & 31)) + 63); n >>= 5; } out += String.fromCharCode(n + 63); };
  for (const [lat, lon] of points) { const y = Math.round(lat * 1e5), x = Math.round(lon * 1e5); put(y - a); put(x - b); a = y; b = x; }
  return out;
}
export function parse(elements) {
  const line = (e) => (e.geometry || []).map((p) => [p.lat, p.lon]), r5 = (p) => p.map((n) => +n.toFixed(5));
  const lifts = elements.filter((e) => KIND[e.tags?.aerialway] && e.geometry?.length > 1).map((e) => ({ name: e.tags.name || null, type: KIND[e.tags.aerialway], from: r5(line(e)[0]), to: r5(line(e).at(-1)) }));
  const runs = elements.filter((e) => e.tags?.["piste:type"] === "downhill" && e.tags.area !== "yes" && e.geometry?.length > 1)
    .map((e) => [LEVEL[e.tags["piste:difficulty"]] || "u", encode(simplify(line(e), 0.00012) || [line(e)[0], line(e)[Math.floor(e.geometry.length / 2)], line(e).at(-1)])]);
  return { lifts, runs };
}
export function query(m) {
  const where = `(around:${m.trailRadius || 4800},${m.center.join(",")})`;
  return `[out:json][timeout:40];(way["piste:type"="downhill"]${where};way["aerialway"]${where};);out geom tags;`;
}
async function ask(q) {
  for (const host of ["https://overpass-api.de", "https://overpass.private.coffee"]) {
    try {
      const r = await fetch(`${host}/api/interpreter`, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q), signal: AbortSignal.timeout(50000) });
      if (r.ok) return (await r.json()).elements;
      console.log(`${host}: HTTP ${r.status}`);
    } catch (e) { console.log(`${host}: ${e.message}`); }
  }
  return null;
}
async function main() {
  const { order } = await json("mountains/index.json"), old = Date.now() - 30 * 864e5; let left = 2;
  for (const id of order) {
    if (!left) break;
    const file = `mountains/trails/${id}.json`, had = await json(file).catch(() => null);
    if (had?.runs && Date.parse(had.checked) > old) continue;
    left--;
    const found = await ask(query(await json(`mountains/${id}.json`)));
    if (!found) break; // busy: try again on the next refresh
    const t = parse(found);
    if (had?.lifts?.length && t.lifts.length < had.lifts.length * 0.6) { console.log(`${id}: kept the saved lifts, the new list looks short`); t.lifts = had.lifts; }
    const rows = (a) => `[\n${a.map((x) => JSON.stringify(x)).join(",\n")}\n]`;
    await writeFile(at(file), `{"checked":"${new Date().toISOString().slice(0, 10)}","lifts":${rows(t.lifts)},"runs":${rows(t.runs)}}\n`);
    console.log(`${id}: ${t.lifts.length} lifts, ${t.runs.length} runs`);
    await new Promise((r) => setTimeout(r, 5000));
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
