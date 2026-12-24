// Live power outages from every utility near the mountains. Each one publishes its own shape; all come back as:
//   { utility, area, lat, lon, customers, since, eta, cause, poly? }     (poly: [[lat, lon], ...])
// Adding a utility: write one function here and list it in READERS, with its name and link in mountains/index.json.
import { fetchJson } from "../lib.mjs";
import { pacific, pacificToDate, stamp, polyline } from "../../logic.js";
export { polyline };

const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "12/24 08:27 AM", "Dec 24, 07:08 AM" or "02:07 PM on 12/24", all Pacific and all without a year. */
export function when(text, now = new Date()) {
  const t = String(text || ""), time = /(\d{1,2}):(\d{2})\s*([AP])M/i.exec(t), num = /\b(\d{1,2})\/(\d{1,2})\b/.exec(t), word = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})\b/i.exec(t);
  if (!time || !(num || word)) return null;
  const m = num ? +num[1] : MON.indexOf(word[1].toLowerCase()) + 1, d = num ? +num[2] : +word[2], hh = (+time[1] % 12) + (/p/i.test(time[3]) ? 12 : 0);
  const at = (y) => pacificToDate(y, m, d, hh, +time[2]), y = pacific(now).y, date = at(y);
  return (date - now > 36 * 3600e3 ? at(y - 1) : date).toISOString(); // an outage can't have started days from now
}
const iso = (v) => { const d = new Date(v); return v && !Number.isNaN(+d) ? d.toISOString() : null; };
const pos = (lat, lon) => ({ lat: +(+lat).toFixed(5), lon: +(+lon).toFixed(5) });
const good = (o) => Number.isFinite(o.lat) && Number.isFinite(o.lon);
const mercator = (x, y) => pos((Math.atan(Math.sinh(y / 6378137)) * 180) / Math.PI, ((x / 6378137) * 180) / Math.PI);

/** Keeps an area's shape without its thousands of points. */
export function simplify(ring, tol = 0.0003) {
  if (!ring || ring.length < 4) return null;
  const cut = (p) => {
    if (p.length < 3) return p;
    const [a, z] = [p[0], p.at(-1)], dx = z[0] - a[0], dy = z[1] - a[1], len = Math.hypot(dx, dy);
    let far = 0, k = 0;
    for (let i = 1; i < p.length - 1; i++) { const d = len < 1e-9 ? Math.hypot(p[i][0] - a[0], p[i][1] - a[1]) : Math.abs(dy * (p[i][0] - a[0]) - dx * (p[i][1] - a[1])) / len; if (d > far) { far = d; k = i; } }
    return far > tol ? [...cut(p.slice(0, k + 1)).slice(0, -1), ...cut(p.slice(k))] : [a, z];
  };
  const out = cut(ring).map(([a, b]) => [+(+a).toFixed(5), +(+b).toFixed(5)]);
  return out.length >= 4 ? out : null;
}

export function pse(data, now) {
  return (data.PseMap || []).map(({ DataProvider: d = {}, Polygon }) => {
    const p = d.PointOfInterest || {}, a = Object.fromEntries((d.Attributes || []).map((x) => [x.RefName || x.Name, x.Value]));
    return { utility: "pse", area: p.Title || "PSE area", ...pos(p.Latitude, p.Longitude), customers: parseInt(String(a["Customers impacted"] || "0").replace(/\D/g, ""), 10) || 0, since: when(a.StartDate, now), eta: a["Est. Restoration time"] || "", cause: a.Cause || "", ring: (Polygon || []).map((q) => [+q.Latitude, +q.Longitude]) };
  });
}
export function chelan(points, areas, now) {
  const shape = Object.fromEntries((areas?.features || []).map((f) => [f.attributes.OutageID, (f.geometry?.rings?.[0] || []).map(([x, y]) => [y, x])]));
  return (points.features || []).map(({ attributes: a, geometry: g }) => ({ utility: "chelan", area: a.CommunityName || "Chelan County", ...pos(g?.y, g?.x), customers: a.AffectedCustomers || 0, since: when(a.StartTimeFormatted, now), eta: /pending|assess/i.test(a.EndTimeFormatted || "") ? "" : a.EndTimeFormatted || "", cause: a.Cause || "", ring: shape[a.OutageID] }));
}
/** Lewis County and Okanogan use the same co-op map: positions are metres from the corner of the map. */
export function coop(id, name, config, summary, bounds) {
  const [x0, y0] = config.mapSettings.boundaryExtent, shape = Object.fromEntries((bounds?.outageBoundaries || []).map((b) => [b.outageId, b.outageGeometry.map(([x, y]) => { const p = mercator(x + x0, y + y0); return [p.lat, p.lon]; })]));
  return (summary.outages || []).filter((o) => o.nbrOut > 0).map((o) => ({ utility: id, area: name, ...mercator(o.x + x0, o.y + y0), customers: o.nbrOut, since: iso(o.timeOff), eta: "", cause: /none selected/i.test(o.cause || "") ? "" : (o.cause || "").trim(), ring: shape[o.id] }));
}
export function pacificPower(data, now) {
  return (data.outages || []).map((o) => ({ utility: "pacific", area: `ZIP ${o.zip}`, ...pos(o.latitude, o.longitude), customers: o.custOut || 0, since: when(o.reported, now), eta: /assess/i.test(o.etr || "") ? "" : o.etr || "", cause: o.cause || "" }));
}
export function bcHydro(list) {
  return (list || []).map((o) => ({ utility: "bchydro", area: o.municipality || "B.C.", ...pos(o.latitude, o.longitude), customers: o.numCustomersOut || 0, since: iso(o.dateOff), eta: o.showEtr && o.crewEtr ? stamp(o.crewEtr) : "", cause: o.cause || "", ring: Array.isArray(o.polygon) ? o.polygon.reduce((r, v, i, a) => (i % 2 ? r : [...r, [a[i + 1], v]]), []) : null }));
}
export const avista = (tile) => (tile?.file_data || []).filter((f) => !f.desc?.cluster && f.geom?.p?.[0]).map(({ desc: d, geom: g }) => {
  const [lat, lon] = polyline(g.p[0])[0];
  return { utility: "avista", area: "Avista area", ...pos(lat, lon), customers: d.cust_a?.val || 0, since: iso(d.start_time), eta: d.etr ? stamp(d.etr) : "", cause: d.cause?.["EN-US"] || "", ring: g.a?.[0] ? polyline(g.a[0]) : null, id: `${lat},${lon}` };
});
async function runAvista() {
  const base = "https://kubra.io/", view = "stormcenter/api/v1/stormcenters/b9478e86-d9d9-45b2-9579-b2639f77f3fe/views/00763684-dd19-4651-b33f-51aa17a491a6/currentState?preview=false";
  const path = (await fetchJson(base + view)).data?.cluster_interval_generation_data; // changes with every update
  if (!path) throw new Error("The outage map gave no data address");
  const get = async (key) => {
    const r = await fetch(`${base}${path.replace("{qkh}", key.slice(-3).split("").reverse().join(""))}/public/cluster-1/${key}.json`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 404 || r.status === 403) return null; // an empty square has no file
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const found = new Map(); let asked = 0, queue = ["021230", "021231", "021212", "021213", "021232", "021233", "021302", "021320"]; // eastern Washington and north Idaho
  while (queue.length && asked < 120) {
    const now = queue.splice(0, 8); asked += now.length;
    (await Promise.all(now.map(async (k) => [k, await get(k)]))).forEach(([k, t]) => {
      avista(t).forEach((o) => found.set(o.id, o));
      if (k.length < 13 && t?.file_data?.some((f) => f.desc?.cluster)) queue.push(...["0", "1", "2", "3"].map((d) => k + d)); // zoom in where outages are grouped
    });
  }
  return [...found.values()].map(({ id, ...o }) => o);
}
async function runCoop(id, slug, name) {
  const at = `https://outagemap-data.cloud.coop/${slug}/Hosted_Outage_Map/`;
  const [c, s, b] = await Promise.all([fetchJson(`${at}config.json`), fetchJson(`${at}summary.json`), fetchJson(`${at}outage.bounds.json`).catch(() => null)]);
  return coop(id, name, c, s, b);
}
const CHELAN = "https://services1.arcgis.com/3ymEnGydxeYILJzI/arcgis/rest/services/Outages_view/FeatureServer/";
const layer = async (n) => { const j = await fetchJson(`${CHELAN}${n}/query?where=1%3D1&outFields=*&outSR=4326&f=json`); if (j.error) throw new Error("ArcGIS: " + j.error.message); return j; };
/** Keys match "utilities" in mountains/index.json, which holds their names and links. */
export const READERS = {
  pse: async () => pse(await fetchJson("https://www.pse.com/api/sitecore/OutageMap/AnonymoussMapListView", 25000)),
  chelan: async () => { const [p, a] = await Promise.all([layer(0), layer(1).catch(() => null)]); return chelan(p, a); },
  lewis: () => runCoop("lewis", "lcpud", "Lewis County"),
  okanogan: () => runCoop("okanogan", "okanoganpud", "Okanogan County"),
  pacific: async () => pacificPower(await fetchJson("https://www.pacificpower.net/etc/pcorp/datafiles/outagemap/mapWA.json")),
  avista: runAvista,
  bchydro: async () => bcHydro(await fetchJson("https://www.bchydro.com/power-outages/app/outages-map-data.json")),
};
/** Area shapes are kept only close to a ski area; everywhere else the point is enough. */
export function trim(outages, mountains) {
  const close = (o) => mountains.some((m) => Math.hypot((o.lat - m.center[0]) * 69, (o.lon - m.center[1]) * 47) < 14);
  return outages.filter(good).map(({ ring, ...o }) => { const poly = close(o) ? simplify(ring) : null; return poly ? { ...o, poly } : o; });
}
