#!/usr/bin/env node
/**
 * Fetches live WSDOT Snoqualmie Pass conditions, I-90 travel times,
 * WSDOT highway alerts/closures, Puget Sound Energy (PSE) power outages,
 * Summit at Snoqualmie live lift/snow report, NWAC Snoqualmie Pass avalanche
 * danger, and current Summit webcam YouTube thumbnail IDs into data/live.json.
 *
 * Designed to run on GitHub Actions every 15 minutes (and locally before deploy).
 * Zero external dependencies — uses built-in Node 20+ fetch().
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const OUT_FILE = resolve(ROOT, "data/live.json");
const SUMMIT_CAMS_FILE = resolve(ROOT, "summit-cameras.json");

const UA = "snoqualmie-trip-cameras/1.0 (+https://github.com/unaventure/snoqualmie-trip-cameras)";

// Bounding box covering Puget Sound -> I-90 -> Snoqualmie Pass -> Cle Elum / Ellensburg
const CORRIDOR_BBOX = { minLon: -123.0, minLat: 46.8, maxLon: -120.2, maxLat: 48.3 };

async function fetchJson(url, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function stripHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyAlert(attrs) {
  const cat = (attrs.EventCategoryDescription || "").toLowerCase();
  const type = (attrs.EventCategoryTypeDescription || "").toLowerCase();
  const msg = stripHtml(attrs.HeadlineMessage || "").toLowerCase();
  const closed = Number(attrs.RoadClosedFlag) === 1;

  const isPolice =
    /\bwsp\b|washington state patrol|state patrol|police|law enforcement|sheriff|trooper|emergency activity/.test(
      `${cat} ${type} ${msg}`
    );
  const isCrash =
    /collision|crash|accident|spinout|spin-out|jackknifed|rollover|multi-vehicle/.test(
      `${cat} ${type} ${msg}`
    );
  const isClosure =
    closed ||
    /\bclosed\b|closure|blocked|blocking all lanes|impassable/.test(`${cat} ${type} ${msg}`);
  const isRestriction =
    /traction|chain|restriction|advisory|oversize|snow|ice|weather|pass/.test(
      `${cat} ${type} ${msg}`
    );

  let kind = "incident";
  if (isCrash) kind = "crash";
  else if (isClosure) kind = "closure";
  else if (isPolice) kind = "police";
  else if (isRestriction) kind = "restriction";
  else if (/construction|maintenance|road work|rest area/.test(`${cat} ${type}`)) kind = "construction";

  return { kind, isCrash, isClosure, isPolice, isRestriction };
}

function extractGeometryPoint(geom) {
  if (!geom) return null;
  if (typeof geom.x === "number" && typeof geom.y === "number") {
    return { lon: geom.x, lat: geom.y };
  }
  if (Array.isArray(geom.paths) && geom.paths.length && geom.paths[0].length) {
    const path = geom.paths[0];
    const mid = path[Math.floor(path.length / 2)];
    if (Array.isArray(mid) && mid.length >= 2) {
      return { lon: mid[0], lat: mid[1] };
    }
  }
  return null;
}

async function fetchPassDetails() {
  const data = await fetchJson(
    "https://wsdot.com/travel/real-time/service/api/MountainPass/Details/11"
  );
  const mp = data.mountainPass || {};
  const cond = data.condition || {};
  return {
    name: mp.mountainPassName || "Snoqualmie Pass I-90",
    elevationFt: mp.elevation ?? 3022,
    temperatureF: cond.temperature ?? null,
    weather: cond.weather || null,
    roadCondition: cond.roadCondition || null,
    travelAdvisoryActive: Boolean(cond.travelAdvisoryFlag),
    restrictionEastbound: cond.restrictionOne?.publicPage || null,
    restrictionWestbound: cond.restrictionTwo?.publicPage || null,
    updatedAt: cond.displayDate || null,
  };
}

async function fetchTravelTimes() {
  const all = await fetchJson(
    "https://wsdot.com/travel/real-time/service/api/GetTravelTimeInfo"
  );
  // Eastbound toward the pass + westbound return + North Bend <-> Ellensburg corridor.
  const targetIds = new Set([114, 115, 5, 8, 73, 74, 93, 96, 83, 84]);
  return all
    .filter(
      (r) =>
        targetIds.has(r.travelTimeID) ||
        /north bend.*ellensburg|ellensburg.*north bend/i.test(r.route || "")
    )
    .map((r) => ({
      id: r.travelTimeID,
      route: r.route,
      distanceMiles: r.distance,
      averageMin: r.averageTime,
      currentMin: r.currentTime,
      status: r.laneStatus,
      updatedAt: r.timeUpdated,
    }));
}

async function fetchRoadAlerts() {
  const env = `${CORRIDOR_BBOX.minLon},${CORRIDOR_BBOX.minLat},${CORRIDOR_BBOX.maxLon},${CORRIDOR_BBOX.maxLat}`;
  const layers = [0, 1, 2];
  const results = await Promise.all(
    layers.map(async (layer) => {
      const params = new URLSearchParams({
        where: "1=1",
        geometry: env,
        geometryType: "esriGeometryEnvelope",
        inSR: "4326",
        spatialRel: "esriSpatialRelIntersects",
        outFields:
          "OBJECTID,Road,RoadDirection,EventCategoryDescription,EventCategoryTypeDescription,EventPriorityID,HeadlineMessage,LastModifiedDate,RoadClosedFlag",
        outSR: "4326",
        f: "json",
      });
      const url = `https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoRoadAlerts/FeatureServer/${layer}/query?${params}`;
      const json = await fetchJson(url, 20000);
      return (json.features || []).map((f) => ({ layer, feature: f }));
    })
  );

  const dedup = new Map();
  for (const group of results) {
    for (const { layer, feature } of group) {
      const a = feature.attributes || {};
      const pt = extractGeometryPoint(feature.geometry);
      if (!pt) continue;
      const headline = stripHtml(a.HeadlineMessage || "");
      if (!headline) continue;
      const key = `${a.Road || ""}|${a.RoadDirection || ""}|${headline.slice(0, 80)}`;
      if (dedup.has(key)) continue;

      const cls = classifyAlert(a);
      dedup.set(key, {
        id: `${layer}-${a.OBJECTID}`,
        road: a.Road || "",
        direction: a.RoadDirection || "",
        category: a.EventCategoryDescription || a.EventCategoryTypeDescription || "Alert",
        categoryType: a.EventCategoryTypeDescription || "",
        priority: a.EventPriorityID ?? 3,
        roadClosed: Number(a.RoadClosedFlag) === 1 || layer === 2,
        ...cls,
        headline,
        updatedAt: a.LastModifiedDate ? new Date(a.LastModifiedDate).toISOString() : null,
        lat: Number(pt.lat.toFixed(5)),
        lon: Number(pt.lon.toFixed(5)),
      });
    }
  }
  return Array.from(dedup.values());
}

async function fetchPseOutages() {
  const data = await fetchJson(
    "https://www.pse.com/api/sitecore/OutageMap/AnonymoussMapListView",
    25000
  );
  const summary = data.UnplannedOutageSummary || {};
  const items = [];
  for (const entry of data.PseMap || []) {
    const dp = entry.DataProvider || {};
    const poi = dp.PointOfInterest || {};
    const lat = parseFloat(poi.Latitude);
    const lon = parseFloat(poi.Longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (
      lat < CORRIDOR_BBOX.minLat ||
      lat > CORRIDOR_BBOX.maxLat ||
      lon < CORRIDOR_BBOX.minLon ||
      lon > CORRIDOR_BBOX.maxLon
    ) {
      continue;
    }
    const attrMap = {};
    for (const a of dp.Attributes || []) {
      attrMap[a.RefName || a.Name] = a.Value;
    }
    const customersRaw = attrMap["Customers impacted"] || "0";
    const customers = parseInt(String(customersRaw).replace(/[^0-9]/g, ""), 10) || 0;
    items.push({
      id: poi.Id || attrMap.OutageEventId || "",
      area: poi.Title || "PSE Outage",
      lat: Number(lat.toFixed(5)),
      lon: Number(lon.toFixed(5)),
      customers,
      status: attrMap.Status || "",
      cause: attrMap.Cause || "",
      estRestoration: attrMap["Est. Restoration time"] || "",
      startTime: attrMap.StartDate || "",
      planned: Boolean(poi.PlannedOutage),
    });
  }
  return {
    totalOutages: summary.OutageCount ?? items.length,
    totalCustomersAffected: summary.CustomerAfftectedCount ?? 0,
    lastUpdatedText: summary.LastUpdatedDatetime || null,
    corridorCount: items.length,
    outages: items,
  };
}

async function fetchSummitReport() {
  const data = await fetchJson(
    "https://www.summitatsnoqualmie.com/api/reportpal?resortName=ss&useStaging=false&useReportPal=true",
    20000
  );
  const rw = data.currentConditions?.resortwide || {};
  const ops = data.operations || {};

  const areaKeyMap = {
    "Summit Central": "central",
    "Summit West": "west",
    Alpental: "alpental",
    "Summit East": "east",
  };

  const areas = [];
  for (const a of data.facilities?.areas?.area || []) {
    const rawLifts = a.lifts?.lift || [];
    if (!rawLifts.length) continue;
    const lifts = rawLifts.map((l) => ({
      name: l.name || "Lift",
      status: l.status || "Closed",
      type: l.type || "",
      openTime: l.openTime || null,
      closeTime: l.closeTime || null,
      comment: l.comment ? stripHtml(l.comment) : null,
    }));
    const liftsOpen = lifts.filter((l) => /^open$/i.test(l.status)).length;
    const liftsHold = lifts.filter((l) => /hold|delay/i.test(l.status)).length;
    areas.push({
      id: areaKeyMap[a.name] || a.name.toLowerCase().replace(/\s+/g, "-"),
      name: a.name,
      liftsOpen,
      liftsHold,
      liftsTotal: lifts.length,
      lifts,
    });
  }

  const snowLocations = (data.currentConditions?.resortLocations?.location || []).map((loc) => ({
    name: loc.name,
    primarySurface: loc.primarySurface || null,
    snow12hIn: loc.snow12Hours?.inches ?? null,
    snow24hIn: loc.snow24Hours?.inches ?? null,
    snow48hIn: loc.snow48Hours?.inches ?? null,
    baseIn: loc.base?.inches ?? null,
    seasonIn: loc.snowSeasonTotal?.inches ?? null,
  }));

  const commentHtml = data.comments?.comment?.[0]?.text || "";
  const commentParagraphs = String(commentHtml)
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, "\n\n")
    .replace(/<\s*li[^>]*>/gi, "\n• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&rsquo;|&#8217;/gi, "’")
    .replace(/&lsquo;|&#8216;/gi, "‘")
    .replace(/&ldquo;|&#8220;/gi, "“")
    .replace(/&rdquo;|&#8221;/gi, "”")
    .replace(/&ndash;|&#8211;/gi, "–")
    .replace(/&mdash;|&#8212;/gi, "—")
    .split(/\n\s*\n|\n/)
    .map((p) => p.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
  const commentText = commentParagraphs.join("\n\n");

  return {
    updatedAt: data.liftsUpdated || data.updated || null,
    resortStatus: ops.resortStatus || null,
    liftsOpen: rw.numLiftsOpen ?? 0,
    liftsOnHold: rw.numLiftsOnHold ?? 0,
    liftsTotal: rw.numLiftsTotal ?? 0,
    trailsOpen: rw.numTrailsOpen ?? 0,
    trailsTotal: rw.numTrailsTotal ?? 0,
    trailsGroomed: rw.numTrailsGroomed ?? 0,
    dailyNote: commentText,
    dailyNoteParagraphs: commentParagraphs,
    snowLocations,
    areas,
  };
}

async function fetchNwacForecast() {
  const data = await fetchJson(
    "https://api.avalanche.org/v2/public/products/map-layer/NWAC",
    15000
  );
  const feat = (data.features || []).find((f) =>
    /snoqualmie/i.test(f.properties?.name || "")
  );
  if (!feat) throw new Error("Snoqualmie Pass zone not found in NWAC feed");
  const p = feat.properties || {};
  return {
    zone: p.name || "Snoqualmie Pass",
    danger: p.danger || null,
    dangerLevel: p.danger_level ?? null,
    color: p.color || "#94a3b8",
    travelAdvice: p.travel_advice || null,
    offSeason: Boolean(p.off_season),
    link: p.link || "https://nwac.us/forecasts/avalanche/snoqualmie-pass",
    startDate: p.start_date || null,
    endDate: p.end_date || null,
  };
}

async function fetchWsdotCameraInventory() {
  // All statewide WSDOT cameras (~1,700), stored compactly so the browser can
  // match cameras from same-origin data/live.json with no CORS or Shields issues.
  // NOTE: this layer only has OBJECTID, CameraTitle, ImageURL, CompassDirection;
  // requesting non-existent fields (e.g. CameraID) makes ArcGIS return an error.
  const params = new URLSearchParams({
    where: '1=1',
    outFields: 'OBJECTID,CameraTitle,ImageURL,CompassDirection',
    outSR: '4326',
    f: 'json',
  });
  const data = await fetchJson(
    'https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoCamerasWeather/FeatureServer/0/query?' +
      params,
    25000
  );
  if (data.error) throw new Error('ArcGIS error: ' + (data.error.message || data.error.code));
  const cams = [];
  const seen = new Set();
  for (const f of data.features || []) {
    const a = f.attributes || {};
    const lon = f.geometry?.x;
    const lat = f.geometry?.y;
    if (!a.ImageURL || seen.has(a.ImageURL)) continue;
    if (typeof lon !== 'number' || typeof lat !== 'number') continue;
    seen.add(a.ImageURL);
    cams.push({
      i: a.OBJECTID,
      t: a.CameraTitle || 'WSDOT Camera',
      u: a.ImageURL,
      lat: Number(lat.toFixed(5)),
      lon: Number(lon.toFixed(5)),
      d: a.CompassDirection || '',
    });
  }
  if (!cams.length) throw new Error('WSDOT camera inventory returned 0 cameras');
  return cams;
}

async function resolveSummitYoutubeIds() {
  const raw = await readFile(SUMMIT_CAMS_FILE, "utf8");
  const cfg = JSON.parse(raw);
  const ids = {};
  await Promise.all(
    (cfg.cameras || []).map(async (cam) => {
      ids[cam.id] = cam.youtube_id;
      if (!cam.camstreamer_embed) return;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(cam.camstreamer_embed, {
          method: "HEAD",
          redirect: "follow",
          headers: { "User-Agent": UA },
          signal: controller.signal,
        });
        clearTimeout(timer);
        const m = res.url.match(/\/embed\/([A-Za-z0-9_-]{11})/);
        if (m) ids[cam.id] = m[1];
      } catch {
        // Keep fallback youtube_id from summit-cameras.json
      }
    })
  );
  return ids;
}

async function main() {
  const sources = {};
  const wrap = async (name, fn) => {
    try {
      const val = await fn();
      sources[name] = { ok: true };
      return val;
    } catch (err) {
      sources[name] = { ok: false, error: err?.message || String(err) };
      console.error(`[${name}] failed:`, err?.message || err);
      return null;
    }
  };

  const [pass, travelTimes, roadAlerts, pseOutages, summitReport, nwac, summitYoutubeIds, cameras] =
    await Promise.all([
      wrap("wsdotPass", fetchPassDetails),
      wrap("wsdotTravelTimes", fetchTravelTimes),
      wrap("wsdotRoadAlerts", fetchRoadAlerts),
      wrap("pseOutages", fetchPseOutages),
      wrap("summitLifts", fetchSummitReport),
      wrap("nwac", fetchNwacForecast),
      wrap("summitWebcams", resolveSummitYoutubeIds),
      wrap("wsdotCameras", fetchWsdotCameraInventory),
    ]);

  let cameraList = cameras;
  if (!cameraList) {
    try {
      const prev = JSON.parse(await readFile(OUT_FILE, "utf8"));
      if (Array.isArray(prev.cameras) && prev.cameras.length) {
        cameraList = prev.cameras;
        sources.wsdotCameras.keptPrevious = true;
      }
    } catch {}
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    sources,
    pass,
    travelTimes: travelTimes || [],
    roadAlerts: roadAlerts || [],
    pseOutages,
    summitReport,
    nwac,
    summitYoutubeIds: summitYoutubeIds || {},
    cameras: cameraList || [],
  };

  await mkdir(dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify(payload) + "\n", "utf8");

  console.log(
    `Wrote ${OUT_FILE}: pass=${Boolean(pass)}, travelTimes=${payload.travelTimes.length}, roadAlerts=${payload.roadAlerts.length}, pseCorridorOutages=${pseOutages?.corridorCount ?? 0}, summitLifts=${summitReport ? `${summitReport.liftsOpen}/${summitReport.liftsTotal}` : "null"}, nwac=${nwac?.danger ?? "null"}, cameras=${payload.cameras.length}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
