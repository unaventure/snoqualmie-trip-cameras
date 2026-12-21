"use strict";

// Destinations at The Summit at Snoqualmie (lon, lat)
const DESTINATIONS = {
  central: { name: "Summit Central", lon: -121.4138, lat: 47.4204 },
  west: { name: "Summit West", lon: -121.4275, lat: 47.4245 },
  alpental: { name: "Alpental", lon: -121.4235, lat: 47.4435 },
  east: { name: "Summit East / Hyak", lon: -121.3925, lat: 47.3935 },
};

// Public WSDOT ArcGIS FeatureServers (no API key needed)
const WSDOT_CAMERAS_URL =
  "https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/" +
  "TravelInfoCamerasWeather/FeatureServer/0/query";
const WSDOT_ALERTS_BASE =
  "https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/" +
  "TravelInfoRoadAlerts/FeatureServer";

// NOAA NWS Summit Snoqualmie endpoints
const NWS_FORECAST_URL = "https://api.weather.gov/gridpoints/PDT/63,197/forecast";
const NWS_ALERTS_URL = "https://api.weather.gov/alerts/active?point=47.4204,-121.4138";

// Matching tolerances
const CAMERA_RADIUS_TIGHT_MI = 0.35;
const CAMERA_RADIUS_FALLBACKS_MI = [0.75, 1.5];
const ALERT_RADIUS_MI = 1.0;
const POWER_RADIUS_MI = 2.5;

// DOM elements
const form = document.getElementById("trip-form");
const addressInput = document.getElementById("address");
const destinationSelect = document.getElementById("destination");
const goButton = document.getElementById("go");
const refreshButton = document.getElementById("refresh");
const statusEl = document.getElementById("status");

const passUpdatedEl = document.getElementById("pass-updated");
const passBodyEl = document.getElementById("pass-body");
const weatherUpdatedEl = document.getElementById("weather-updated");
const weatherBodyEl = document.getElementById("weather-body");

const tripChecksEl = document.getElementById("trip-checks");
const mapPanelEl = document.getElementById("map-panel");
const mapHeadingEl = document.getElementById("map-heading");
const toggleCamsEl = document.getElementById("toggle-cams");
const toggleAlertsEl = document.getElementById("toggle-alerts");
const togglePowerEl = document.getElementById("toggle-power");

const alertsSectionEl = document.getElementById("alerts-section");
const alertsHeadingEl = document.getElementById("alerts-heading");
const alertsHintEl = document.getElementById("alerts-hint");
const alertsListEl = document.getElementById("alerts-list");

const routeSectionEl = document.getElementById("route-section");
const routeHeadingEl = document.getElementById("route-heading");
const routeHintEl = document.getElementById("route-hint");
const routeCamsEl = document.getElementById("route-cams");
const summitCamsEl = document.getElementById("summit-cams");

// App state
let liveData = null;
let summitConfig = null;
let currentRouteCameras = [];
let map = null;
let routeLayer = null;
let camLayer = null;
let alertLayer = null;
let powerLayer = null;
const camMarkerByIndex = new Map();
const alertMarkerById = new Map();

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", Boolean(isError));
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripHtml(str) {
  return String(str ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function formatPacificTime(isoOrDate) {
  if (!isoOrDate) return "";
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  try {
    return d.toLocaleString("en-US", {
      timeZone: "America/Los_Angeles",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });
  } catch {
    return d.toLocaleString();
  }
}

function milesBetween(aLon, aLat, bLon, bLat) {
  const R = 3958.8;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function buildCumulativeMiles(route) {
  const cumulative = [0];
  for (let i = 1; i < route.length; i++) {
    cumulative.push(
      cumulative[i - 1] +
        milesBetween(route[i - 1][0], route[i - 1][1], route[i][0], route[i][1])
    );
  }
  return cumulative;
}

function distanceToRoute(lon, lat, route, cumulative) {
  const latRad = (lat * Math.PI) / 180;
  const xScale = 69.17 * Math.cos(latRad);
  const yScale = 69.0;
  const px = lon * xScale;
  const py = lat * yScale;
  let best = { distance: Infinity, along: 0 };
  for (let i = 0; i < route.length - 1; i++) {
    const ax = route[i][0] * xScale;
    const ay = route[i][1] * yScale;
    const bx = route[i + 1][0] * xScale;
    const by = route[i + 1][1] * yScale;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const distance = Math.hypot(px - cx, py - cy);
    if (distance < best.distance) {
      best = {
        distance,
        along: cumulative[i] + t * (cumulative[i + 1] - cumulative[i]),
      };
    }
  }
  return best;
}

function routeBoundingBox(route, padDeg = 0.06) {
  let minLon = Infinity,
    maxLon = -Infinity,
    minLat = Infinity,
    maxLat = -Infinity;
  for (const [lon, lat] of route) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return {
    minLon: minLon - padDeg,
    minLat: minLat - padDeg,
    maxLon: maxLon + padDeg,
    maxLat: maxLat + padDeg,
  };
}

// ---------- Pass Conditions & Live JSON ----------

async function loadLiveData() {
  try {
    const res = await fetch("data/live.json?_=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    liveData = await res.json();
    renderPassPanel(liveData);
  } catch (err) {
    passUpdatedEl.textContent = "Unavailable";
    passBodyEl.innerHTML =
      '<p class="alert-meta">Could not load cached WSDOT pass snapshot. Check the <a href="https://wsdot.com/travel/real-time/mountainpasses/snoqualmie" target="_blank" rel="noopener">official WSDOT Snoqualmie Pass page</a>.</p>';
  }
}

function renderPassPanel(data) {
  const pass = data?.pass;
  if (!pass) {
    passUpdatedEl.textContent = "No data";
    passBodyEl.innerHTML =
      '<p class="alert-meta">Pass report unavailable. <a href="https://wsdot.com/travel/real-time/mountainpasses/snoqualmie" target="_blank" rel="noopener">Open WSDOT Pass Report</a>.</p>';
    return;
  }

  passUpdatedEl.textContent = pass.updatedAt
    ? "Updated " + formatPacificTime(pass.updatedAt)
    : data.generatedAt
    ? "Snapshot " + formatPacificTime(data.generatedAt)
    : "";

  const eb = pass.restrictionEastbound || "No restrictions reported";
  const wb = pass.restrictionWestbound || "No restrictions reported";
  const hasRestriction =
    pass.travelAdvisoryActive ||
    /chain|traction|closed|prohibit|tires/i.test(eb + " " + wb);

  const sameBoth = eb.trim().toLowerCase() === wb.trim().toLowerCase();
  const restrictionHtml = sameBoth
    ? `<div class="restriction-box ${hasRestriction ? "" : "clear"}"><strong>Eastbound &amp; Westbound:</strong> ${escapeHtml(eb)}</div>`
    : `<div class="restriction-box ${hasRestriction ? "" : "clear"}"><strong>Eastbound:</strong> ${escapeHtml(eb)}<br><strong>Westbound:</strong> ${escapeHtml(wb)}</div>`;

  const nbEll = (data.travelTimes || []).filter((t) =>
    /north bend.*ellensburg|ellensburg.*north bend/i.test(t.route || "")
  );
  const ttHtml = nbEll.length
    ? `<div class="travel-times">${nbEll
        .map((t) => {
          const diff = (t.currentMin ?? 0) - (t.averageMin ?? 0);
          const cls = diff >= 10 ? "tt-delay" : "tt-normal";
          const note = diff >= 5 ? ` (+${diff} min)` : " (normal)";
          return `<span class="tt-chip">${escapeHtml(t.route)}: <span class="${cls}">${t.currentMin} min</span> vs ${t.averageMin} avg${note}</span>`;
        })
        .join("")}</div>`
    : "";

  passBodyEl.innerHTML = `
    <div class="pass-headline">
      <span class="pass-temp">${pass.temperatureF != null ? escapeHtml(pass.temperatureF) + "°F" : "—"}</span>
      <span class="pass-cond">${escapeHtml(pass.weather || "")}${pass.roadCondition ? " · " + escapeHtml(pass.roadCondition) : ""}</span>
    </div>
    ${restrictionHtml}
    ${ttHtml}
  `;
}

// ---------- NOAA Summit Weather & Active NWS Alerts ----------

async function loadNoaaWeather() {
  try {
    const [fcRes, alRes] = await Promise.all([
      fetch(NWS_FORECAST_URL, { headers: { Accept: "application/geo+json" } }),
      fetch(NWS_ALERTS_URL, { headers: { Accept: "application/geo+json" } }),
    ]);
    if (!fcRes.ok) throw new Error("Forecast HTTP " + fcRes.status);
    const fc = await fcRes.json();
    const al = alRes.ok ? await alRes.json() : { features: [] };

    const periods = (fc.properties?.periods || []).slice(0, 3);
    const updated = fc.properties?.updateTime || fc.properties?.generatedAt;
    weatherUpdatedEl.textContent = updated ? "NWS " + formatPacificTime(updated) : "NOAA NWS";

    const alertsHtml = (al.features || [])
      .slice(0, 2)
      .map((f) => {
        const p = f.properties || {};
        return `<div class="nws-alert-banner"><strong>${escapeHtml(p.event || "Weather Alert")}:</strong> ${escapeHtml(p.headline || p.description?.slice(0, 140) || "")}</div>`;
      })
      .join("");

    const periodsHtml = periods
      .map(
        (p) => `
      <div class="weather-period">
        <div class="wp-name">${escapeHtml(p.name)}</div>
        <div class="wp-temp">${escapeHtml(p.temperature)}°${escapeHtml(p.temperatureUnit || "F")} · ${escapeHtml(p.windSpeed || "")}</div>
        <div class="wp-short">${escapeHtml(p.shortForecast || "")}</div>
      </div>`
      )
      .join("");

    weatherBodyEl.innerHTML = alertsHtml + `<div class="weather-periods">${periodsHtml}</div>`;
  } catch {
    weatherUpdatedEl.textContent = "Unavailable";
    weatherBodyEl.innerHTML =
      '<p class="alert-meta">NOAA forecast temporarily unavailable. <a href="https://forecast.weather.gov/MapClick.php?lat=47.4204&lon=-121.4138" target="_blank" rel="noopener">Open NWS Snoqualmie Forecast</a>.</p>';
  }
}

// ---------- Summit Webcams (single source of truth: summit-cameras.json) ----------

async function loadSummitCameras() {
  try {
    const res = await fetch("summit-cameras.json");
    if (!res.ok) throw new Error("HTTP " + res.status);
    summitConfig = await res.json();
    renderSummitCameras();
  } catch {
    summitCamsEl.innerHTML =
      '<p class="alert-meta">Could not load Summit webcam list. Visit <a href="https://www.summitatsnoqualmie.com/webcams" target="_blank" rel="noopener">summitatsnoqualmie.com/webcams</a>.</p>';
  }
}

function renderSummitCameras() {
  if (!summitConfig?.cameras) return;
  summitCamsEl.innerHTML = "";
  const liveIds = liveData?.summitYoutubeIds || {};

  for (const cam of summitConfig.cameras) {
    const ytId = liveIds[cam.id] || cam.youtube_id;
    const embedUrl =
      cam.camstreamer_embed
        ? cam.camstreamer_embed + "?autoplay=1&mute=1&playsinline=1"
        : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?autoplay=1&mute=1&playsinline=1`;

    const card = document.createElement("section");
    card.className = "cam";
    card.innerHTML = `
      <div class="cam-head">
        <h3>${escapeHtml(cam.name)}</h3>
        <span class="cam-mile">${escapeHtml(cam.availability || "live")}</span>
      </div>
      <div class="frame">
        <img src="https://i.ytimg.com/vi/${encodeURIComponent(ytId)}/hqdefault.jpg" alt="${escapeHtml(cam.name)}" loading="lazy">
        <button type="button" class="play-btn" aria-label="Load live stream for ${escapeHtml(cam.name)}">▶ Load live stream</button>
      </div>
      <div class="cam-foot">
        <span>Summit at Snoqualmie</span>
        <a href="https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}" target="_blank" rel="noopener">Open on YouTube ↗</a>
      </div>
    `;

    const playBtn = card.querySelector("button.play-btn");
    const frame = card.querySelector(".frame");
    playBtn.addEventListener("click", () => {
      const iframe = document.createElement("iframe");
      iframe.src = embedUrl;
      iframe.title = cam.name;
      iframe.allow = "autoplay; fullscreen; picture-in-picture";
      iframe.allowFullscreen = true;
      frame.innerHTML = "";
      frame.appendChild(iframe);
    });
    summitCamsEl.appendChild(card);
  }
}

// ---------- Geocoding, Routing, Cameras & Alerts ----------

async function geocode(address) {
  const url =
    "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=" +
    encodeURIComponent(address);
  const res = await fetch(url);
  if (!res.ok) throw new Error("Address lookup failed (" + res.status + ")");
  const results = await res.json();
  if (!results.length) {
    throw new Error("Couldn’t find that address. Try adding city, WA, and ZIP.");
  }
  return {
    lon: parseFloat(results[0].lon),
    lat: parseFloat(results[0].lat),
    label: results[0].display_name,
  };
}

async function getRoute(start, dest) {
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${start.lon},${start.lat};${dest.lon},${dest.lat}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Routing failed (" + res.status + ")");
  const data = await res.json();
  if (!data.routes?.length) throw new Error("No driving route found.");
  const r = data.routes[0];
  return {
    coordinates: r.geometry.coordinates,
    miles: r.distance / 1609.344,
    minutes: Math.round(r.duration / 60),
  };
}

async function fetchWsdotCameras(route, cumulative) {
  const box = routeBoundingBox(route, 0.04);
  const params = new URLSearchParams({
    where: "1=1",
    geometry: `${box.minLon},${box.minLat},${box.maxLon},${box.maxLat}`,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "CameraTitle,ImageURL,CameraID,Latitude,Longitude",
    outSR: "4326",
    f: "json",
  });
  const res = await fetch(WSDOT_CAMERAS_URL + "?" + params);
  if (!res.ok) throw new Error("WSDOT camera query failed (" + res.status + ")");
  const data = await res.json();

  const all = [];
  const seen = new Set();
  for (const f of data.features || []) {
    const a = f.attributes || {};
    const url = a.ImageURL;
    if (!url || seen.has(url)) continue;
    const lon = f.geometry?.x ?? a.Longitude;
    const lat = f.geometry?.y ?? a.Latitude;
    if (typeof lon !== "number" || typeof lat !== "number") continue;
    seen.add(url);
    const hit = distanceToRoute(lon, lat, route, cumulative);
    all.push({
      id: a.CameraID || url,
      title: a.CameraTitle || "WSDOT Camera",
      url,
      lon,
      lat,
      distance: hit.distance,
      along: hit.along,
    });
  }

  // Tight 0.35 mi match first, widen only if fewer than 3 cameras found
  let usedRadius = CAMERA_RADIUS_TIGHT_MI;
  let matched = all.filter((c) => c.distance <= usedRadius);
  if (matched.length < 3) {
    for (const r of CAMERA_RADIUS_FALLBACKS_MI) {
      usedRadius = r;
      matched = all.filter((c) => c.distance <= r);
      if (matched.length >= 3) break;
    }
  }
  matched.sort((a, b) => a.along - b.along);
  return { cameras: matched, usedRadius };
}

function classifyLiveAlert(a) {
  const cat = (a.EventCategoryDescription || "").toLowerCase();
  const type = (a.EventCategoryTypeDescription || "").toLowerCase();
  const msg = stripHtml(a.HeadlineMessage || "").toLowerCase();
  const closed = Number(a.RoadClosedFlag) === 1;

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
  else if (/construction|maintenance|road work|rest area/.test(`${cat} ${type}`)) {
    kind = "construction";
  }

  return { kind, isCrash, isClosure, isPolice, isRestriction };
}

async function fetchRouteRoadAlerts(route, cumulative) {
  // Prefer live browser ArcGIS query so alerts are real-time for any WA route;
  // fall back to data/live.json roadAlerts if ArcGIS is unreachable.
  let rawAlerts = null;
  try {
    const box = routeBoundingBox(route, 0.05);
    const env = `${box.minLon},${box.minLat},${box.maxLon},${box.maxLat}`;
    const layers = [0, 1, 2];
    const groups = await Promise.all(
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
        const res = await fetch(`${WSDOT_ALERTS_BASE}/${layer}/query?${params}`);
        if (!res.ok) throw new Error("ArcGIS " + res.status);
        const json = await res.json();
        return (json.features || []).map((f) => ({ layer, f }));
      })
    );
    const dedup = new Map();
    for (const g of groups) {
      for (const { layer, f } of g) {
        const a = f.attributes || {};
        let lon, lat;
        if (typeof f.geometry?.x === "number" && typeof f.geometry?.y === "number") {
          lon = f.geometry.x;
          lat = f.geometry.y;
        } else if (f.geometry?.paths?.[0]?.length) {
          const p = f.geometry.paths[0];
          const mid = p[Math.floor(p.length / 2)];
          lon = mid[0];
          lat = mid[1];
        } else {
          continue;
        }
        const headline = stripHtml(a.HeadlineMessage || "");
        if (!headline) continue;
        const key = `${a.Road || ""}|${a.RoadDirection || ""}|${headline.slice(0, 80)}`;
        if (dedup.has(key)) continue;
        const cls = classifyLiveAlert(a);
        dedup.set(key, {
          id: `${layer}-${a.OBJECTID}`,
          road: a.Road || "",
          direction: a.RoadDirection || "",
          category: a.EventCategoryDescription || a.EventCategoryTypeDescription || "Alert",
          roadClosed: Number(a.RoadClosedFlag) === 1 || layer === 2,
          ...cls,
          headline,
          updatedAt: a.LastModifiedDate ? new Date(a.LastModifiedDate).toISOString() : null,
          lat,
          lon,
        });
      }
    }
    rawAlerts = Array.from(dedup.values());
  } catch {
    rawAlerts = liveData?.roadAlerts || [];
  }

  const matched = [];
  for (const al of rawAlerts) {
    const hit = distanceToRoute(al.lon, al.lat, route, cumulative);
    if (hit.distance <= ALERT_RADIUS_MI) {
      matched.push({ ...al, distance: hit.distance, along: hit.along });
    }
  }
  matched.sort((a, b) => a.along - b.along);
  return matched;
}

function filterRoutePowerOutages(route, cumulative) {
  const outages = liveData?.pseOutages?.outages || [];
  const matched = [];
  for (const o of outages) {
    const hit = distanceToRoute(o.lon, o.lat, route, cumulative);
    if (hit.distance <= POWER_RADIUS_MI) {
      matched.push({ ...o, distance: hit.distance, along: hit.along });
    }
  }
  matched.sort((a, b) => b.customers - a.customers || a.along - b.along);
  return matched;
}

// ---------- Interactive Leaflet Map ----------

function ensureMap() {
  mapPanelEl.hidden = false;
  if (!map) {
    map = L.map("trip-map", { scrollWheelZoom: false });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 18,
    }).addTo(map);
    routeLayer = L.layerGroup().addTo(map);
    camLayer = L.layerGroup().addTo(map);
    alertLayer = L.layerGroup().addTo(map);
    powerLayer = L.layerGroup().addTo(map);

    toggleCamsEl.addEventListener("change", () => {
      if (toggleCamsEl.checked) camLayer.addTo(map);
      else map.removeLayer(camLayer);
    });
    toggleAlertsEl.addEventListener("change", () => {
      if (toggleAlertsEl.checked) alertLayer.addTo(map);
      else map.removeLayer(alertLayer);
    });
    togglePowerEl.addEventListener("change", () => {
      if (togglePowerEl.checked) powerLayer.addTo(map);
      else map.removeLayer(powerLayer);
    });
  }
  setTimeout(() => map.invalidateSize(), 50);
}

function renderMap(start, dest, routeCoords, cameras, alerts, powerOutages, stamp) {
  ensureMap();
  routeLayer.clearLayers();
  camLayer.clearLayers();
  alertLayer.clearLayers();
  powerLayer.clearLayers();
  camMarkerByIndex.clear();
  alertMarkerById.clear();

  const latLngs = routeCoords.map(([lon, lat]) => [lat, lon]);
  L.polyline(latLngs, { color: "#0ea5e9", weight: 7, opacity: 0.35 }).addTo(routeLayer);
  const mainLine = L.polyline(latLngs, { color: "#58b4ff", weight: 3.5, opacity: 0.95 }).addTo(routeLayer);

  // Start & Destination markers
  L.circleMarker([start.lat, start.lon], {
    radius: 7,
    color: "#ffffff",
    weight: 2,
    fillColor: "#22c55e",
    fillOpacity: 1,
  })
    .bindPopup(`<strong>Start</strong><br>${escapeHtml(start.label)}`)
    .addTo(routeLayer);

  L.circleMarker([dest.lat, dest.lon], {
    radius: 8,
    color: "#ffffff",
    weight: 2,
    fillColor: "#ef4444",
    fillOpacity: 1,
  })
    .bindPopup(`<strong>Destination: ${escapeHtml(dest.name)}</strong>`)
    .addTo(routeLayer);

  // Numbered Camera pins
  cameras.forEach((cam, idx) => {
    const num = idx + 1;
    const icon = L.divIcon({
      className: "",
      html: `<div class="cam-pin" style="width:26px;height:26px">${num}</div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });
    const imgSrc = cam.url + (cam.url.includes("?") ? "&" : "?") + "_ts=" + stamp;
    const popupHtml = `
      <div class="popup-cam">
        <strong>#${num} · ${escapeHtml(cam.title)}</strong>
        <div class="alert-meta">Mile ${cam.along.toFixed(1)} along your drive</div>
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(cam.title)}">
        <button type="button" class="popup-btn" data-jump-cam="${idx}">Jump to camera card ↓</button>
      </div>
    `;
    const marker = L.marker([cam.lat, cam.lon], { icon }).bindPopup(popupHtml, { maxWidth: 250 });
    marker.on("popupopen", (e) => {
      const btn = e.popup.getElement()?.querySelector("[data-jump-cam]");
      if (btn) {
        btn.addEventListener("click", () => focusCameraCard(idx));
      }
    });
    marker.addTo(camLayer);
    camMarkerByIndex.set(idx, marker);
  });

  // Road Alert pins
  alerts.forEach((al) => {
    const glyph =
      al.kind === "crash"
        ? "!"
        : al.kind === "closure"
        ? "✕"
        : al.kind === "police"
        ? "P"
        : "⚠";
    const icon = L.divIcon({
      className: "",
      html: `<div class="alert-pin ${escapeHtml(al.kind)}" style="width:26px;height:26px">${glyph}</div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });
    const popupHtml = `
      <div>
        <strong>${escapeHtml(al.road ? al.road + " · " : "")}${escapeHtml(al.category)}</strong>
        <div class="alert-meta">Mile ${al.along.toFixed(1)} · ${escapeHtml(al.direction || "")}</div>
        <p style="margin:.35rem 0 0;font-size:.82rem">${escapeHtml(al.headline)}</p>
      </div>
    `;
    const marker = L.marker([al.lat, al.lon], { icon }).bindPopup(popupHtml, { maxWidth: 280 });
    marker.addTo(alertLayer);
    alertMarkerById.set(al.id, marker);
  });

  // PSE Power Outage pins (cap map pins to top 80 largest along route so map stays smooth)
  powerOutages.slice(0, 80).forEach((o) => {
    const icon = L.divIcon({
      className: "",
      html: `<div class="power-pin" style="width:22px;height:22px">⚡</div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
    const popupHtml = `
      <div>
        <strong>PSE Outage · ${escapeHtml(o.area)}</strong>
        <div class="alert-meta">${o.customers.toLocaleString()} customers impacted · ${o.distance.toFixed(1)} mi off route</div>
        <div class="alert-meta">Status: ${escapeHtml(o.status || "Reported")}${o.estRestoration ? " · Est. fix: " + escapeHtml(o.estRestoration) : ""}</div>
      </div>
    `;
    L.marker([o.lat, o.lon], { icon }).bindPopup(popupHtml, { maxWidth: 260 }).addTo(powerLayer);
  });

  map.fitBounds(mainLine.getBounds(), { padding: [30, 30] });
}

function focusCameraOnMap(idx) {
  const marker = camMarkerByIndex.get(idx);
  if (!marker || !map) return;
  if (!toggleCamsEl.checked) {
    toggleCamsEl.checked = true;
    camLayer.addTo(map);
  }
  mapPanelEl.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => {
    map.setView(marker.getLatLng(), Math.max(map.getZoom(), 12), { animate: true });
    marker.openPopup();
  }, 250);
}

function focusAlertOnMap(id) {
  const marker = alertMarkerById.get(id);
  if (!marker || !map) return;
  if (!toggleAlertsEl.checked) {
    toggleAlertsEl.checked = true;
    alertLayer.addTo(map);
  }
  mapPanelEl.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => {
    map.setView(marker.getLatLng(), Math.max(map.getZoom(), 12), { animate: true });
    marker.openPopup();
  }, 250);
}

function focusCameraCard(idx) {
  const card = document.getElementById("cam-card-" + idx);
  if (!card) return;
  document.querySelectorAll("section.cam.highlight").forEach((el) => el.classList.remove("highlight"));
  card.classList.add("highlight");
  card.scrollIntoView({ behavior: "smooth", block: "center" });
}

// ---------- Render Trip Checks, Alerts & Route Cameras ----------

function renderTripChecks(alerts, powerOutages) {
  const crashes = alerts.filter((a) => a.isCrash);
  const closures = alerts.filter((a) => a.isClosure || a.roadClosed);
  const police = alerts.filter((a) => a.isPolice);
  const totalOutageCustomers = powerOutages.reduce((s, o) => s + (o.customers || 0), 0);
  const pseOk = liveData?.sources?.pseOutages?.ok !== false && Boolean(liveData?.pseOutages);

  tripChecksEl.hidden = false;
  tripChecksEl.innerHTML = `
    <div class="check-card ${crashes.length ? "has-danger" : ""}">
      <span class="check-label">Crashes on Route</span>
      <span class="check-value">${crashes.length ? crashes.length + " active" : "None reported"}</span>
      <span class="check-sub">Live WSDOT collision feed (within ${ALERT_RADIUS_MI} mi)</span>
    </div>
    <div class="check-card ${closures.length ? "has-danger" : alerts.length ? "has-warn" : ""}">
      <span class="check-label">Closures &amp; Restrictions</span>
      <span class="check-value">${closures.length ? closures.length + " closure(s)" : alerts.length ? alerts.length + " alert(s)" : "Clear"}</span>
      <span class="check-sub">Plus Snoqualmie Pass traction rules above</span>
    </div>
    <div class="check-card ${police.length ? "has-police" : ""}">
      <span class="check-label">WSP / Highway Police</span>
      <span class="check-value">${police.length ? police.length + " WSP alert(s)" : "No WSP closures"}</span>
      <span class="check-sub">Official WSDOT/WSP feed · <a href="https://www.waze.com/live-map/directions?to=ll.47.4204%2C-121.4138" target="_blank" rel="noopener">Waze for speed traps ↗</a></span>
    </div>
    <div class="check-card ${powerOutages.length ? "has-power" : ""}">
      <span class="check-label">PSE Power Outages</span>
      <span class="check-value">${
        !pseOk
          ? "Check PSE map"
          : powerOutages.length
          ? `${powerOutages.length} near route`
          : "None near route"
      }</span>
      <span class="check-sub">${
        pseOk && powerOutages.length
          ? `${totalOutageCustomers.toLocaleString()} customers within ${POWER_RADIUS_MI} mi · `
          : pseOk
          ? "Within " + POWER_RADIUS_MI + " mi of route · "
          : ""
      }<a href="https://www.pse.com/outage/outage-map" target="_blank" rel="noopener">PSE Outage Map ↗</a></span>
    </div>
  `;
}

function renderAlertsList(alerts, powerOutages) {
  if (!alerts.length && !powerOutages.length) {
    alertsSectionEl.hidden = true;
    return;
  }
  alertsSectionEl.hidden = false;
  alertsHeadingEl.textContent = `Live Alerts Along Your Trip (${alerts.length} road${powerOutages.length ? " · " + powerOutages.length + " PSE power" : ""})`;
  alertsHintEl.textContent = `Road alerts within ${ALERT_RADIUS_MI} mi · PSE outages within ${POWER_RADIUS_MI} mi`;
  alertsListEl.innerHTML = "";

  for (const al of alerts) {
    const card = document.createElement("div");
    card.className = "alert-card " + al.kind;
    const label = al.isCrash
      ? "Crash"
      : al.isClosure || al.roadClosed
      ? "Closure"
      : al.isPolice
      ? "WSP / Police"
      : al.isRestriction
      ? "Restriction"
      : al.category || "Alert";
    card.innerHTML = `
      <div class="alert-card-head">
        <span class="badge ${escapeHtml(al.kind)}">${escapeHtml(label)}</span>
        <span class="alert-meta">${escapeHtml(al.road || "")} · Mile ${al.along.toFixed(1)}</span>
      </div>
      <p class="alert-msg">${escapeHtml(al.headline)}</p>
      <button type="button" class="mini-btn" data-alert-id="${escapeHtml(al.id)}">Show on map</button>
    `;
    card.querySelector("[data-alert-id]").addEventListener("click", () => focusAlertOnMap(al.id));
    alertsListEl.appendChild(card);
  }

  // Summarize top affected PSE outage areas along route (up to 4 cards so huge storms stay readable)
  if (powerOutages.length) {
    const byArea = new Map();
    for (const o of powerOutages) {
      const k = o.area || "PSE Area";
      const cur = byArea.get(k) || { area: k, count: 0, customers: 0, nearestMile: o.along };
      cur.count += 1;
      cur.customers += o.customers || 0;
      if (o.along < cur.nearestMile) cur.nearestMile = o.along;
      byArea.set(k, cur);
    }
    const topAreas = Array.from(byArea.values())
      .sort((a, b) => b.customers - a.customers)
      .slice(0, 4);

    for (const grp of topAreas) {
      const card = document.createElement("div");
      card.className = "alert-card power";
      card.innerHTML = `
        <div class="alert-card-head">
          <span class="badge power">⚡ PSE Power Outage</span>
          <span class="alert-meta">Near Mile ${grp.nearestMile.toFixed(1)}</span>
        </div>
        <p class="alert-msg"><strong>${escapeHtml(grp.area)}:</strong> ${grp.count} active outage${grp.count === 1 ? "" : "s"} affecting ~${grp.customers.toLocaleString()} customers near your route. Watch for dark traffic signals.</p>
        <a class="mini-btn" href="https://www.pse.com/outage/outage-map" target="_blank" rel="noopener">Open PSE Outage Map ↗</a>
      `;
      alertsListEl.appendChild(card);
    }
  }
}

function renderRouteCameras(cameras, usedRadius, stamp) {
  currentRouteCameras = cameras;
  routeSectionEl.hidden = false;
  routeHeadingEl.textContent = `Cameras On Your Drive (${cameras.length})`;
  routeHintEl.textContent = `Matched within ${usedRadius} mi of route · sorted in driving order · refreshed ${formatPacificTime(stamp)}`;
  routeCamsEl.innerHTML = "";

  if (!cameras.length) {
    routeCamsEl.innerHTML =
      '<p class="alert-meta">No WSDOT traffic cameras found along this route.</p>';
    return;
  }

  cameras.forEach((cam, idx) => {
    const num = idx + 1;
    const imgSrc = cam.url + (cam.url.includes("?") ? "&" : "?") + "_ts=" + stamp;
    const card = document.createElement("section");
    card.className = "cam";
    card.id = "cam-card-" + idx;
    card.innerHTML = `
      <div class="cam-head">
        <h3><span class="cam-num">${num}</span> ${escapeHtml(cam.title)}</h3>
        <div class="cam-actions">
          <span class="cam-mile">mi ${cam.along.toFixed(1)}</span>
          <button type="button" class="mini-btn" data-map-idx="${idx}">Map</button>
        </div>
      </div>
      <div class="frame">
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(cam.title)}" loading="lazy">
      </div>
    `;
    card.querySelector("[data-map-idx]").addEventListener("click", () => focusCameraOnMap(idx));
    routeCamsEl.appendChild(card);
  });
}

function refreshCameraImages() {
  if (!currentRouteCameras.length) return;
  const stamp = Date.now();
  routeCamsEl.querySelectorAll("section.cam img").forEach((img, idx) => {
    const cam = currentRouteCameras[idx];
    if (cam) {
      img.src = cam.url + (cam.url.includes("?") ? "&" : "?") + "_ts=" + stamp;
    }
  });
  routeHintEl.textContent = routeHintEl.textContent.replace(
    /refreshed .+$/,
    "refreshed " + formatPacificTime(stamp)
  );
  setStatus("Camera images refreshed at " + formatPacificTime(stamp) + ".");
}

// ---------- Main Trip Runner ----------

async function runTrip(address, destKey) {
  const dest = DESTINATIONS[destKey] || DESTINATIONS.central;
  goButton.disabled = true;
  refreshButton.hidden = true;
  setStatus("Looking up starting address…");

  try {
    const start = await geocode(address);
    setStatus(`Building driving route to ${dest.name}…`);
    const route = await getRoute(start, dest);
    const cumulative = buildCumulativeMiles(route.coordinates);

    setStatus("Loading WSDOT cameras, road alerts, and power outages along your route…");
    const [camResult, alerts] = await Promise.all([
      fetchWsdotCameras(route.coordinates, cumulative),
      fetchRouteRoadAlerts(route.coordinates, cumulative),
    ]);
    const powerOutages = filterRoutePowerOutages(route.coordinates, cumulative);
    const stamp = Date.now();

    mapHeadingEl.textContent = `Trip to ${dest.name} · ${route.miles.toFixed(1)} mi (~${route.minutes} min free-flow)`;
    renderTripChecks(alerts, powerOutages);
    renderMap(start, dest, route.coordinates, camResult.cameras, alerts, powerOutages, stamp);
    renderAlertsList(alerts, powerOutages);
    renderRouteCameras(camResult.cameras, camResult.usedRadius, stamp);

    refreshButton.hidden = false;
    setStatus(
      `Found ${camResult.cameras.length} WSDOT cameras, ${alerts.length} road alert${alerts.length === 1 ? "" : "s"}, and ${powerOutages.length} nearby PSE outage${powerOutages.length === 1 ? "" : "s"} on your ${route.miles.toFixed(1)}-mile drive to ${dest.name}.`
    );
  } catch (err) {
    setStatus(err.message || "Something went wrong. Please try again.", true);
  } finally {
    goButton.disabled = false;
  }
}

// ---------- Event Listeners & Init ----------

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const address = addressInput.value.trim();
  const destKey = destinationSelect.value;
  if (!address) return;
  try {
    localStorage.setItem("stc_address", address);
    localStorage.setItem("stc_destination", destKey);
  } catch {}
  runTrip(address, destKey);
});

refreshButton.addEventListener("click", refreshCameraImages);

(async function init() {
  try {
    const savedAddr = localStorage.getItem("stc_address");
    const savedDest = localStorage.getItem("stc_destination");
    if (savedAddr) addressInput.value = savedAddr;
    if (savedDest && DESTINATIONS[savedDest]) destinationSelect.value = savedDest;
  } catch {}

  await Promise.all([loadLiveData(), loadNoaaWeather()]);
  await loadSummitCameras();
})();
