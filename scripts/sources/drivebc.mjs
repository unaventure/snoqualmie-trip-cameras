// British Columbia roads: public DriveBC data, no key. Used for mountains whose file has a "roads" block.
import { fetchJson } from "../lib.mjs";
const EVENTS = "https://api.open511.gov.bc.ca/events?format=json&status=ACTIVE&limit=500&bbox=";
const SITE = "https://www.drivebc.ca";

export const events = async (bbox) => {
  const j = await fetchJson(EVENTS + bbox.join(","), 25000);
  if (!Array.isArray(j.events)) throw new Error("DriveBC sent no event list");
  return j.events;
};
const text = (e) => String(e.description || "").replace(/\s*(Last|Next) update:.*$/i, "").replace(/\s+/g, " ").trim();
const closed = (e) => (e.roads || []).some((r) => r.state === "CLOSED");

/** Same shape as a WSDOT pass report. DriveBC posts nothing on a clear day, so an empty list is a real answer. */
export function roadReport(all, cfg, now = new Date()) {
  const on = all.filter((e) => (e.roads || []).some((r) => r.name === cfg.road));
  const say = on.map((e) => (closed(e) ? `Road closed. ${text(e)}` : text(e))).filter(Boolean);
  const winter = now.getUTCMonth() >= 9 || now.getUTCMonth() <= 3; // October to April
  const surface = on.find((e) => e.headline === "ROAD_CONDITION");
  return {
    name: cfg.name, elevationFt: null, temperatureF: null, weather: null, roadCondition: surface ? text(surface).split(/ between /i)[0] : null, advisory: on.length > 0,
    one: { dir: "Both directions", text: [...(say.length ? say : ["No winter road conditions posted"]), winter && cfg.winterRule].filter(Boolean).map((s) => s.replace(/\.$/, "")).join(". ") + "." }, two: null,
    updatedAt: on.map((e) => e.updated).filter(Boolean).sort().at(-1) || null, snowfall: [],
  };
}
export function alerts(all) {
  return all.map((e) => {
    const g = e.geography || {}, c = g.type === "Point" ? g.coordinates : g.coordinates?.[Math.floor(g.coordinates.length / 2)];
    const at = Array.isArray(c?.[0]) ? c[0] : c, t = text(e), low = t.toLowerCase();
    if (typeof at?.[0] !== "number" || !t) return null;
    const isClosure = closed(e), isCrash = e.headline === "INCIDENT" && /collision|crash|accident|vehicle incident/.test(low), isPolice = /police|rcmp/.test(low), isRestriction = /ROAD_CONDITION|WEATHER/.test(e.headline);
    return {
      id: `bc-${e.id.split("/").pop()}`, road: e.roads?.[0]?.name || "B.C. road", direction: "", category: e.headline.replace(/_/g, " ").toLowerCase().replace(/^\w/, (x) => x.toUpperCase()),
      roadClosed: isClosure, kind: isCrash ? "crash" : isClosure ? "closure" : isPolice ? "police" : isRestriction ? "restriction" : e.headline === "CONSTRUCTION" ? "construction" : "incident",
      isCrash, isClosure, isPolice, isRestriction, headline: t, updatedAt: e.updated || null, lat: +at[1].toFixed(5), lon: +at[0].toFixed(5),
    };
  }).filter(Boolean);
}
export async function cameras([w, s, e, n]) {
  const all = await fetchJson(`${SITE}/api/webcams/`, 25000), list = Array.isArray(all) ? all : all.results || [];
  const out = list.filter((c) => c.is_on !== false && c.should_appear !== false && c.location?.coordinates).map((c) => {
    const [lon, lat] = c.location.coordinates;
    return { t: String(c.caption || c.name || "DriveBC camera").split(/\.(\s|$)/)[0].slice(0, 90), u: `${SITE}/images/${c.id}.jpg`, lat: +lat.toFixed(5), lon: +lon.toFixed(5), d: c.orientation || "", s: "DriveBC" };
  }).filter((c) => c.lon >= w && c.lon <= e && c.lat >= s && c.lat <= n);
  if (!out.length) throw new Error("DriveBC returned no cameras");
  return out;
}
