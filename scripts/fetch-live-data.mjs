#!/usr/bin/env node
/**
 * Refreshes data/live.json (and data/cameras.json when the inventory changes).
 * Mountains come from mountains/*.json; nothing here names one.
 * No dependencies. Node 20+. Each source fails on its own without hiding the rest.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchJson, fetchText, stripHtml, UA } from "./lib.mjs";
import * as drivebc from "./sources/drivebc.mjs";
import * as avcan from "./sources/avcan.mjs";
import { READERS, trim } from "./sources/outages.mjs";
import { powerAt } from "../logic.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => resolve(ROOT, ...p);
const readJson = async (p, fallback = null) => { try { return JSON.parse(await readFile(p, "utf8")); } catch { return fallback; } };

const ARC = "https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/";
const BBOX = { w: -123.3, s: 45.5, e: -116.9, n: 49.05 }; // Washington

export function classify(a) {
  const cat = `${a.EventCategoryDescription || ""} ${a.EventCategoryTypeDescription || ""}`.toLowerCase();
  const text = `${cat} ${stripHtml(a.HeadlineMessage).toLowerCase()}`;
  const isPolice = /\bwsp\b|state patrol|police|law enforcement|sheriff|trooper|emergency activity/.test(text);
  const isCrash = /collision|crash|accident|spin-?out|jackknifed|rollover|multi-vehicle/.test(text);
  const isClosure = Number(a.RoadClosedFlag) === 1 || /\bclosed\b|closure|blocked|blocking all lanes|impassable/.test(text);
  const isRestriction = /traction|chain|restriction|advisory|oversize|\bsnow|\bice\b|\bicy\b|weather/.test(text);
  const kind = isCrash ? "crash" : isClosure ? "closure" : isPolice ? "police" : isRestriction ? "restriction"
    : /construction|maintenance|road work|rest area/.test(cat) ? "construction" : "incident";
  return { kind, isCrash, isClosure, isPolice, isRestriction };
}

async function passReport(id) {
  const { mountainPass: mp = {}, condition: c = {}, weatherForecastSnowFalls: falls } =
    await fetchJson(`https://wsdot.com/travel/real-time/service/api/MountainPass/Details/${id}`);
  if (!mp?.mountainPassName) throw new Error("Pass not found");
  const side = (r) => (r ? { dir: r.travelDirectionName || null, text: (r.publicPage || "").trim() || null } : null);
  return {
    name: mp.mountainPassName.replace(/\s+/g, " ").trim(),
    elevationFt: mp.elevation ?? null,
    temperatureF: c?.temperature ?? null,
    weather: c?.weather?.trim().replace(/\.$/, "") || null,
    roadCondition: c?.roadCondition?.trim() || null,
    advisory: Boolean(c?.travelAdvisoryFlag),
    one: side(c?.restrictionOne), two: side(c?.restrictionTwo),
    updatedAt: c?.displayDate || null,
    snowfall: (falls || []).slice(0, 12).map((f) => ({ start: f.startTime, end: f.endTime, inches: Math.round((f.snowFallInMilliMeters / 25.4) * 10) / 10 })),
  };
}

/** Passes that shut for winter. Route planners don't always know, so the page steers around them. */
async function seasonalClosures(list) {
  const all = await Promise.all((list || []).map(async (c) => {
    const p = await passReport(c.pass);
    return [c.id, /closed for the (season|winter)|closed for winter/i.test([p.roadCondition, p.one?.text, p.two?.text].join(" "))];
  }));
  return Object.fromEntries(all);
}

async function travelTimes(ids) {
  if (!ids.length) return [];
  const all = await fetchJson("https://wsdot.com/travel/real-time/service/api/GetTravelTimeInfo");
  return all.filter((r) => ids.includes(r.travelTimeID)).map((r) => ({
    id: r.travelTimeID, route: r.route, miles: r.distance, averageMin: r.averageTime, currentMin: r.currentTime, updatedAt: r.timeUpdated,
  }));
}

async function roadAlerts() {
  const seen = new Map();
  await Promise.all([0, 1, 2].map(async (layer) => {
    const q = new URLSearchParams({
      where: "1=1", geometry: [BBOX.w, BBOX.s, BBOX.e, BBOX.n].join(","), geometryType: "esriGeometryEnvelope", inSR: "4326",
      spatialRel: "esriSpatialRelIntersects", outSR: "4326", f: "json",
      outFields: "OBJECTID,Road,RoadDirection,EventCategoryDescription,EventCategoryTypeDescription,EventPriorityID,HeadlineMessage,LastModifiedDate,RoadClosedFlag",
    });
    const json = await fetchJson(`${ARC}TravelInfoRoadAlerts/FeatureServer/${layer}/query?${q}`);
    if (json.error) throw new Error("ArcGIS: " + json.error.message);
    for (const f of json.features || []) {
      const a = f.attributes || {}, path = f.geometry?.paths?.[0];
      const pt = typeof f.geometry?.x === "number" ? [f.geometry.x, f.geometry.y] : path?.[Math.floor(path.length / 2)];
      const headline = stripHtml(a.HeadlineMessage);
      if (!pt || !headline) continue;
      const key = `${a.Road}|${a.RoadDirection}|${headline.slice(0, 80)}`;
      if (seen.has(key)) continue;
      seen.set(key, {
        id: `${layer}-${a.OBJECTID}`, road: a.Road || "", direction: a.RoadDirection || "",
        category: a.EventCategoryDescription || a.EventCategoryTypeDescription || "Alert",
        roadClosed: Number(a.RoadClosedFlag) === 1 || layer === 2, ...classify(a), headline,
        updatedAt: a.LastModifiedDate ? new Date(a.LastModifiedDate).toISOString() : null,
        lat: +pt[1].toFixed(5), lon: +pt[0].toFixed(5),
      });
    }
  }));
  return [...seen.values()];
}

async function avalanche() {
  const data = await fetchJson("https://api.avalanche.org/v2/public/products/map-layer/NWAC");
  return Object.fromEntries((data.features || []).map(({ properties: p }) => [p.name, {
    zone: p.name, danger: p.danger || null, level: p.danger_level ?? null, color: p.color || "#94a3b8",
    advice: p.travel_advice || null, link: p.link || null, endDate: p.end_date || null,
  }]));
}

async function cameraInventory() {
  const q = new URLSearchParams({ where: "1=1", outFields: "OBJECTID,CameraTitle,ImageURL,CompassDirection", outSR: "4326", f: "json" });
  const data = await fetchJson(`${ARC}TravelInfoCamerasWeather/FeatureServer/0/query?${q}`, 25000);
  if (data.error) throw new Error("ArcGIS: " + data.error.message);
  const seen = new Set(), cams = [];
  for (const { attributes: a = {}, geometry: g } of data.features || []) {
    if (!a.ImageURL || seen.has(a.ImageURL) || typeof g?.x !== "number") continue;
    seen.add(a.ImageURL);
    cams.push({ t: a.CameraTitle || "WSDOT camera", u: a.ImageURL, lat: +g.y.toFixed(5), lon: +g.x.toFixed(5), d: a.CompassDirection || "" });
  }
  if (cams.length < 100) throw new Error(`Only ${cams.length} cameras returned`);
  return cams.sort((a, b) => a.u.localeCompare(b.u));
}

/** Live stream ids change. When the resort page shows the same number of streams, take its current ids in order. */
export function idsFromPage(html, cams) {
  const found = [...new Set([...html.replace(/\\\//g, "/").matchAll(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=)|youtu\.be\/)([\w-]{11})/g)].map((m) => m[1]))];
  return found.length === cams.length ? Object.fromEntries(cams.map((c, i) => [c.id, found[i]])) : {};
}
async function youtubeIds({ cams, youtubePage }) {
  const ids = {};
  if (youtubePage) {
    const yt = cams.filter((c) => c.kind === "youtube");
    for (const c of yt) ids[c.id] = c.youtube_id;
    return Object.assign(ids, await fetchText(youtubePage).then((h) => idsFromPage(h, yt)).catch(() => ({})));
  }
  await Promise.all(cams.filter((c) => c.kind === "youtube").map(async (c) => {
    ids[c.id] = c.youtube_id;
    if (!c.embed) return;
    try {
      const res = await fetch(c.embed, { method: "HEAD", redirect: "follow", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
      ids[c.id] = /\/embed\/([\w-]{11})/.exec(res.url)?.[1] || c.youtube_id;
    } catch { /* keep the saved id */ }
  }));
  return ids;
}

export async function main() {
  const index = await readJson(at("mountains/index.json"));
  const mountains = await Promise.all(index.order.map((id) => readJson(at(`mountains/${id}.json`))));
  const prev = (await readJson(at("data/live.json"))) || {};
  const sources = {};
  const now = new Date().toISOString();
  // On failure keep the last good value, marked with the time it was good.
  const wrap = async (name, fn, old) => {
    // One more try after a pause: pages sometimes answer half-built. A site that says no (4xx) is left alone.
    const twice = () => fn().catch(async (e) => { if (/HTTP 4\d\d/.test(e?.message || "")) throw e; await new Promise((r) => setTimeout(r, 4000)); return fn(); });
    try {
      const v = await twice();
      sources[name] = { ok: true, at: now };
      return v;
    } catch (e) {
      const was = prev.sources?.[name]?.at || null;
      sources[name] = { ok: false, error: e?.message || String(e), at: was };
      console.error(`[${name}] ${sources[name].error}`);
      return was && Date.now() - Date.parse(was) < (name.startsWith("power.") ? 1 : 3) * 3600e3 ? old ?? null : null;
    }
  };
  // Areas outside Washington bring their own road source. One request covers them all.
  const abroad = mountains.filter((m) => m.roads?.provider === "drivebc"), box = abroad.length && abroad.map((m) => m.roads.bbox).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  const bc = box ? drivebc.events(box) : null;
  bc?.catch(() => {}); // reported below, by each part that needs it
  const ttIds = mountains.flatMap((m) => (m.corridor ? [m.corridor.upId, m.corridor.downId, ...(m.corridor.approach?.ids || [])] : []));

  const [tt, alerts, power, avy, cams, closures, bcAlerts, bcCams, ...per] = await Promise.all([
    wrap("travelTimes", () => travelTimes(ttIds), prev.travelTimes),
    wrap("roadAlerts", roadAlerts, prev.roadAlerts?.filter((a) => !a.id.startsWith("bc-"))),
    Promise.all(Object.entries(READERS).map(([id, read]) => wrap(`power.${id}`, async () => trim(await read(), mountains), prev.outages?.filter((o) => o.utility === id)))),
    wrap("nwac", avalanche, prev._avy),
    wrap("cameras", cameraInventory),
    wrap("closures", () => seasonalClosures(index.closures), prev.closures),
    bc ? wrap("drivebc", async () => drivebc.alerts(await bc), prev.roadAlerts?.filter((a) => a.id.startsWith("bc-"))) : null,
    box ? wrap("drivebcCameras", () => drivebc.cameras(box)) : null,
    ...mountains.map(async (m) => {
      const old = prev.mountains?.[m.id] || {};
      const adapter = await import(`./adapters/${m.report.adapter}.mjs`);
      const [pass, report, yt, avyHere] = await Promise.all([
        m.pass ? wrap(`${m.id}.pass`, m.pass.provider === "drivebc" ? async () => drivebc.roadReport(await bc, m.pass) : () => passReport(m.pass.id), old.pass) : null,
        wrap(`${m.id}.report`, () => adapter.run(m.report), old.report),
        youtubeIds(m.webcams),
        m.nwac?.provider === "avcan" ? wrap(`${m.id}.avalanche`, () => avcan.run(m.nwac), old.nwac) : null,
      ]);
      return { pass, report, youtubeIds: yt, ...(m.nwac?.provider && { nwac: avyHere }) };
    }),
  ]);

  // Which utilities answered matters as much as what they said: silence is not "no outages".
  const powered = Object.fromEntries(Object.keys(READERS).map((id, i) => [id, power[i] != null])), outages = power.some(Boolean) ? power.flatMap((x) => x || []) : null;
  const near = await Promise.all(mountains.map(async (m) => {
    const lifts = (await readJson(at(`mountains/trails/${m.id}.json`)))?.lifts || [];
    return powerAt([...m.destinations.map((d) => [d.lat, d.lon]), ...lifts.flatMap((l) => [l.from, l.to])], outages, powered[m.power.utility]);
  }));
  const live = { generatedAt: now, sources, utilities: Object.fromEntries(Object.entries(index.utilities || {}).map(([k, u]) => [k, { short: u.short }])), travelTimes: tt || [], roadAlerts: alerts && [...alerts.filter((a) => !a.id.startsWith("bc-")), ...(bcAlerts || [])], abroadOk: !bc || Boolean(bcAlerts), closures: closures || {}, powered, outages, mountains: {} };
  mountains.forEach((m, i) => {
    live.mountains[m.id] = { ...per[i], power: near[i], nwac: !m.nwac ? null : m.nwac.provider ? per[i].nwac : avy?.[m.nwac.zone] || (avy ? null : prev.mountains?.[m.id]?.nwac) || null };
  });
  await mkdir(at("data"), { recursive: true });
  await writeFile(at("data/live.json"), JSON.stringify(live));
  if (cams || bcCams) {
    const cur = await readFile(at("data/cameras.json"), "utf8").catch(() => ""), had = cur ? JSON.parse(cur) : [];
    const next = JSON.stringify([...(cams || had.filter((c) => !c.s)), ...(bcCams || had.filter((c) => c.s))]);
    if (cur !== next) await writeFile(at("data/cameras.json"), next);
  }
  const bad = Object.entries(sources).filter(([, s]) => !s.ok).map(([k]) => k);
  console.log(`live.json: ${mountains.length} mountains, ${Object.keys(sources).length - bad.length}/${Object.keys(sources).length} sources ok${bad.length ? "; failed: " + bad.join(", ") : ""}`);
  if (Object.keys(sources).length === bad.length) process.exitCode = 1;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
