"use strict";

// Destinations at The Summit at Snoqualmie (lon, lat)
const DESTINATIONS = {
  central: { name: "Summit Central", lon: -121.4138, lat: 47.4204, zoom: 15 },
  west: { name: "Summit West", lon: -121.4275, lat: 47.4245, zoom: 15 },
  alpental: { name: "Alpental", lon: -121.4235, lat: 47.4435, zoom: 15 },
  east: { name: "Summit East / Hyak", lon: -121.3925, lat: 47.3935, zoom: 15 },
  silverfir: { name: "Silver Fir", lon: -121.4048, lat: 47.4126, zoom: 15 },
};

// Verified WSDOT I-90 Chain-Up Zones around Snoqualmie Pass
const CHAIN_UP_ZONES = [
  {
    id: "eb34",
    name: "I-90 EB Chain-Up (MP 34 · Edgewick)",
    lat: 47.4795,
    lon: -121.7418,
    note: "Eastbound chain-up area east of North Bend when snow reaches lower elevations.",
  },
  {
    id: "eb47",
    name: "I-90 EB Chain-Up (MP 47 · Denny Creek)",
    lat: 47.4067,
    lon: -121.4848,
    note: "Primary eastbound chain-up area ~5 miles west of Snoqualmie Summit.",
  },
  {
    id: "wb56",
    name: "I-90 WB Chain-Up (MP 56 · Gold Creek / Hyak)",
    lat: 47.3869,
    lon: -121.3679,
    note: "Primary westbound chain-up area ~4 miles east of Snoqualmie Summit.",
  },
];

// Verified Ski & Snowboard Rental Shops along Bellevue -> Issaquah -> North Bend -> Summit
const RENTAL_SHOPS = [
  {
    id: "sturtevants-bellevue",
    name: "Sturtevant’s (Christy Sports) — Bellevue",
    address: "13131 NE 20th St, Bellevue, WA 98005",
    lat: 47.62765,
    lon: -122.16489,
    note: "Full ski & snowboard rentals, boot fitting, and tuning near I-405 / SR 520.",
    url: "https://www.christysports.com/store-locations/sturtevants.html",
  },
  {
    id: "rei-issaquah",
    name: "REI Issaquah — Ski & Board Shop",
    address: "735 NW Gilman Blvd, Issaquah, WA 98027",
    lat: 47.5415,
    lon: -122.04812,
    note: "Right off I-90 Exit 15 in Issaquah. Ski/board rentals, snowshoes, and tune shop.",
    url: "https://www.rei.com/stores/issaquah/ski-snowboard-shop",
  },
  {
    id: "pro-ski-north-bend",
    name: "Pro Ski & Mountain Service — North Bend",
    address: "112 W 2nd St, North Bend, WA 98045",
    lat: 47.49597,
    lon: -121.78534,
    note: "Last local ski & backcountry gear/demo shop in North Bend right off I-90 Exit 31.",
    url: "https://www.facebook.com/proskiservice",
  },
  {
    id: "summit-rentals",
    name: "The Summit at Snoqualmie — Base Rentals",
    address: "1001 WA-906, Snoqualmie Pass, WA 98068",
    lat: 47.4204,
    lon: -121.4138,
    note: "On-mountain ski & snowboard rental shops at Summit West, Summit Central, Silver Fir & Alpental. Reserve online ahead of weekends.",
    url: "https://www.summitatsnoqualmie.com/rentals/ski-snowboard-rentals",
  },
];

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
const dirUpBtn = document.getElementById("dir-up");
const dirHomeBtn = document.getElementById("dir-home");
const refreshButton = document.getElementById("refresh");
const statusEl = document.getElementById("status");

const verdictEl = document.getElementById("verdict");
const verdictWordEl = document.getElementById("verdict-word");
const verdictLineEl = document.getElementById("verdict-line");
const verdictReasonsEl = document.getElementById("verdict-reasons");
const verdictMetaEl = document.getElementById("verdict-meta");

const leavebyWordEl = document.getElementById("leaveby-word");
const leavebyLineEl = document.getElementById("leaveby-line");
const leavebyMetaEl = document.getElementById("leaveby-meta");
const leavebyArriveEl = document.getElementById("leaveby-arrive");
const leavebyBufferEl = document.getElementById("leaveby-buffer");

const passUpdatedEl = document.getElementById("pass-updated");
const passBodyEl = document.getElementById("pass-body");
const weatherUpdatedEl = document.getElementById("weather-updated");
const weatherBodyEl = document.getElementById("weather-body");
const mtnUpdatedEl = document.getElementById("mtn-updated");
const mtnBodyEl = document.getElementById("mtn-body");
const nwacCardBodyEl = document.getElementById("nwac-card-body");

const tripChecksEl = document.getElementById("trip-checks");
const tripEtaEl = document.getElementById("trip-eta");
const mapPanelEl = document.getElementById("map-panel");
const mapHeadingEl = document.getElementById("map-heading");
const modeRouteBtn = document.getElementById("mode-route");
const modeMountainBtn = document.getElementById("mode-mountain");
const mtnJumpsEl = document.getElementById("mtn-jumps");
const toggleCamsEl = document.getElementById("toggle-cams");
const toggleAlertsEl = document.getElementById("toggle-alerts");
const togglePowerEl = document.getElementById("toggle-power");
const toggleChainsEl = document.getElementById("toggle-chains");
const toggleRentalsEl = document.getElementById("toggle-rentals");
const toggleFuelEl = document.getElementById("toggle-fuel");
const toggleCoffeeEl = document.getElementById("toggle-coffee");
const poiStatusEl = document.getElementById("poi-status");

const alertsSectionEl = document.getElementById("alerts-section");
const alertsHeadingEl = document.getElementById("alerts-heading");
const alertsHintEl = document.getElementById("alerts-hint");
const alertsListEl = document.getElementById("alerts-list");

const routeSectionEl = document.getElementById("route-section");
const routeHeadingEl = document.getElementById("route-heading");
const routeHintEl = document.getElementById("route-hint");
const routeCamsEl = document.getElementById("route-cams");
const summitCamsEl = document.getElementById("summit-cams");
const rentalsListEl = document.getElementById("rentals-list");

// App state
let liveData = null;
let lastTripEstimate = null; // { destName, loMin, hiMin, normalMin } from renderTripEstimate
let tripDirection = "up"; // "up" = home -> Summit, "home" = Summit -> home (return trip)
let summitConfig = null;
let selectedLiftArea = "central";
let currentRoute = null; // { start, dest, coordinates, cumulative, bounds }
let currentRouteCameras = [];
let map = null;
let osmBaseLayer = null;
let topoBaseLayer = null;
let pisteOverlayLayer = null;
let routeLayer = null;
let camLayer = null;
let alertLayer = null;
let powerLayer = null;
let chainLayer = null;
let rentalLayer = null;
let fuelLayer = null;
let coffeeLayer = null;
let mapMode = "mountain";
let fuelLoadedForBbox = null;
let coffeeLoadedForBbox = null;

const camMarkerByIndex = new Map();
const alertMarkerById = new Map();
const chainMarkerById = new Map();
const rentalMarkerById = new Map();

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

function routeBoundingBox(route, padDeg = 0.05) {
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

// ---------- Pass Conditions, Lifts & NWAC from data/live.json ----------

async function loadLiveData() {
  try {
    const res = await fetch("data/live.json?_=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    liveData = await res.json();
    renderVerdict(liveData);
    renderPassPanel(liveData);
    renderMountainPanel(liveData);
    renderNwacCard(liveData);
  } catch {
    verdictEl.className = "verdict caution";
    verdictWordEl.textContent = "CHECK FIRST";
    verdictLineEl.textContent = "Live conditions could not be loaded. Check the official WSDOT pass report before driving.";
    verdictReasonsEl.innerHTML = "";
    verdictMetaEl.textContent = "";
    passUpdatedEl.textContent = "Unavailable";
    passBodyEl.innerHTML =
      '<p class="alert-meta">Could not load cached WSDOT pass snapshot. Check the <a href="https://wsdot.com/travel/real-time/mountainpasses/snoqualmie" target="_blank" rel="noopener">official WSDOT Snoqualmie Pass page</a>.</p>';
    mtnUpdatedEl.textContent = "Unavailable";
    mtnBodyEl.innerHTML =
      '<p class="alert-meta">Live lift status unavailable. <a href="https://www.summitatsnoqualmie.com/mountain-report" target="_blank" rel="noopener">Open Summit Mountain Report ↗</a></p>';
  }
}

// ---------- Go / Caution / No-Go verdict ----------
// One plain-English call from the same live data shown in the panels below:
// WSDOT restrictions, North Bend <-> Ellensburg delay vs. average, lifts
// spinning, fresh snow, and NWAC danger. Worst signal wins.
function dataAgeMinutes(data) {
  const t = Date.parse(data?.generatedAt || '');
  return Number.isFinite(t) ? (Date.now() - t) / 60000 : null;
}

function renderVerdict(data) {
  const pass = data?.pass;
  const sr = data?.summitReport || {};
  const nwac = data?.nwac || {};
  const ageMin = dataAgeMinutes(data);
  const STALE_MIN = 90;

  const snapshotText = data?.generatedAt ? 'Snapshot ' + formatPacificTime(data.generatedAt) : 'Snapshot time unknown';
  const wsdotText = pass?.updatedAt ? ' · WSDOT report ' + formatPacificTime(pass.updatedAt) : '';

  if (!pass || (!pass.restrictionEastbound && !pass.restrictionWestbound && pass.temperatureF == null)) {
    verdictEl.className = 'verdict stale';
    verdictWordEl.textContent = 'CHECK FIRST';
    verdictLineEl.textContent = 'WSDOT pass conditions are missing from the latest update. Check the official WSDOT pass report before driving.';
    verdictReasonsEl.innerHTML = '';
    verdictMetaEl.textContent = snapshotText + ' · unofficial';
    return;
  }

  const eb = pass.restrictionEastbound || '';
  const wb = pass.restrictionWestbound || '';
  const restrictions = (eb + ' ' + wb).toLowerCase();

  const nbEll = (data?.travelTimes || []).filter((t) =>
    /north bend.*ellensburg|ellensburg.*north bend/i.test(t.route || '')
  );
  const delayOf = (id) => {
    const t = (data?.travelTimes || []).find((x) => x.id === id);
    return t && t.currentMin != null && t.averageMin != null ? Math.max(0, t.currentMin - t.averageMin) : null;
  };
  const ebDelay = delayOf(114);
  const wbDelay = delayOf(115);
  const maxDelay = nbEll.length
    ? Math.max(...nbEll.map((t) => (t.currentMin ?? 0) - (t.averageMin ?? 0)))
    : null;
  const delayLabel = ebDelay != null && wbDelay != null
    ? 'I-90 pass delay: eastbound +' + ebDelay + ' min, westbound +' + wbDelay + ' min over normal'
    : 'I-90 pass corridor +' + maxDelay + ' min over normal' + (ebDelay != null ? ' (eastbound)' : wbDelay != null ? ' (westbound)' : '');
  const normalLabel = ebDelay != null && wbDelay != null
    ? 'I-90 pass corridor at normal speed both directions'
    : 'I-90 pass corridor at normal speed';
  const snow24 = Math.max(0, ...(sr.snowLocations || []).map((l) => parseFloat(l.snow24hIn) || 0));

  // Severity: 0 = go, 1 = caution, 2 = no-go. Worst signal wins.
  let severity = 0;
  const reasons = [];

  if (/\bclosed\b|no travel|do not travel/.test(restrictions)) {
    severity = 2;
    reasons.push('⛔ Pass closed / no travel advised');
  } else if (/chains required on all|chains required.*all vehicles/.test(restrictions)) {
    severity = Math.max(severity, 1);
    reasons.push('⛓️ Chains required on ALL vehicles');
  } else if (/chains required/.test(restrictions)) {
    severity = Math.max(severity, 1);
    reasons.push('⛓️ Chains required (AWD exempt, must carry)');
  } else if (/traction tires required/.test(restrictions)) {
    severity = Math.max(severity, 1);
    reasons.push('🛞 Traction tires required');
  } else if (/traction tires advised/.test(restrictions)) {
    reasons.push('🛞 Traction tires advised');
  } else if (eb || wb) {
    reasons.push('✅ No traction restrictions reported');
  }

  if (maxDelay != null) {
    if (maxDelay >= 45) {
      severity = 2;
      reasons.push('🐌 ' + delayLabel);
    } else if (maxDelay >= 15) {
      severity = Math.max(severity, 1);
      reasons.push('🐌 ' + delayLabel);
    } else if (maxDelay >= 5) {
      reasons.push('🚗 ' + delayLabel);
    } else {
      reasons.push('🚗 ' + normalLabel);
    }
  } else {
    reasons.push('❔ WSDOT pass travel times unavailable');
  }

  if (sr.liftsTotal) {
    if (!sr.liftsOpen) {
      severity = Math.max(severity, 1);
      reasons.push('🚡 No lifts open right now');
    } else {
      reasons.push('🚡 ' + sr.liftsOpen + '/' + sr.liftsTotal + ' lifts open');
    }
  }
  if (snow24 > 0) reasons.push('❄️ ' + snow24 + '" fresh in 24h');
  if (pass.temperatureF != null) reasons.push('🌡️ ' + pass.temperatureF + '°F at the pass');
  if (nwac.dangerLevel >= 4) {
    severity = Math.max(severity, 1);
    reasons.push('⚠️ NWAC ' + String(nwac.danger).toUpperCase() + ' (' + nwac.dangerLevel + '/5), backcountry');
  } else if (nwac.dangerLevel === 3) {
    reasons.push('⚠️ NWAC Considerable (3/5), backcountry');
  }

  const verdicts = [
    { cls: 'go', word: 'GO', line: 'Roads look good for the drive, and lifts are running. Check the details below before you leave.' },
    { cls: 'caution', word: 'CAUTION', line: "Worth the trip if you're prepared. Check the reasons and details below before you leave." },
    { cls: 'nogo', word: 'NO-GO', line: 'Conditions say stay home or wait it out. Check the official WSDOT report before driving.' },
  ];

  if (ageMin == null || ageMin > STALE_MIN) {
    const v = verdicts[severity];
    verdictEl.className = 'verdict stale';
    verdictWordEl.textContent = 'CHECK FIRST';
    verdictLineEl.textContent =
      'The saved conditions are ' + (ageMin == null ? 'missing a timestamp' : 'about ' + formatDuration(ageMin) + ' old') +
      ' and may be out of date. Last computed call: ' + v.word + '. Check the official WSDOT report before driving.';
  } else {
    const v = verdicts[severity];
    verdictEl.className = 'verdict ' + v.cls;
    verdictWordEl.textContent = v.word;
    verdictLineEl.textContent = v.line;
  }
  verdictReasonsEl.innerHTML = reasons
    .map((r) => '<span class="verdict-reason">' + escapeHtml(r) + '</span>')
    .join('');
  verdictMetaEl.textContent =
    'Based on WSDOT restrictions and I-90 travel times, Summit lift status, and NWAC · ' +
    snapshotText + wsdotText + ' · unofficial, always verify the official report.';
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

function renderDailyNote(sr) {
  let paras = Array.isArray(sr.dailyNoteParagraphs) && sr.dailyNoteParagraphs.length
    ? sr.dailyNoteParagraphs
    : String(sr.dailyNote || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (!paras.length) return '';
  // Show the first paragraph(s) up to ~280 chars; the rest expands with a toggle.
  let shown = 0;
  let chars = 0;
  while (shown < paras.length && (shown === 0 || chars < 120 || chars + paras[shown].length <= 520)) {
    chars += paras[shown].length;
    shown++;
  }
  const first = paras.slice(0, shown).map((p) => '<p>' + escapeHtml(p) + '</p>').join('');
  const rest = paras.slice(shown);
  if (!rest.length) return '<div class="mtn-note">' + first + '</div>';
  return (
    '<div class="mtn-note">' +
    first +
    '<div class="note-more">' + rest.map((p) => '<p>' + escapeHtml(p) + '</p>').join('') + '</div>' +
    '<button type="button" class="note-toggle" aria-expanded="false">Read full report ▾</button>' +
    '</div>'
  );
}

function renderMountainPanel(data) {
  const sr = data?.summitReport;
  const nwac = data?.nwac;
  if (!sr) {
    mtnUpdatedEl.textContent = "Check official report";
    mtnBodyEl.innerHTML =
      '<p class="alert-meta">Live lift status feed could not be fetched automatically. <a href="https://www.summitatsnoqualmie.com/mountain-report" target="_blank" rel="noopener">Check Summit at Snoqualmie Lift Status ↗</a></p>';
    return;
  }

  mtnUpdatedEl.textContent = sr.updatedAt ? "Updated " + formatPacificTime(sr.updatedAt) : "";

  const liftsCls = sr.liftsOpen > 0 ? "open" : "closed";
  const snowLoc = sr.snowLocations?.find((l) => /central|west|alpental/i.test(l.name)) || sr.snowLocations?.[0];
  const snow24 = snowLoc?.snow24hIn != null ? `❄️ ${snowLoc.snow24hIn}&quot; / 24h (${snowLoc.name})` : "";
  const baseDepth = snowLoc?.baseIn != null ? `Base: ${snowLoc.baseIn}&quot;` : "";

  const nwacPill = nwac && nwac.danger
    ? `<a class="stat-pill" style="border-color:${escapeHtml(nwac.color)};color:#fff" href="${escapeHtml(nwac.link)}" target="_blank" rel="noopener">⚠️ NWAC Avy: ${escapeHtml(nwac.danger.toUpperCase())} (${nwac.dangerLevel}/5) ↗</a>`
    : `<a class="stat-pill" href="https://nwac.us/forecasts/avalanche/snoqualmie-pass" target="_blank" rel="noopener">⚠️ NWAC Avalanche Forecast ↗</a>`;

  // Order areas with user's selected destination first
  const destKey = destinationSelect.value || "central";
  const areas = [...(sr.areas || [])];
  areas.sort((a, b) => (a.id === destKey ? -1 : b.id === destKey ? 1 : 0));
  if (!areas.some((a) => a.id === selectedLiftArea) && areas.length) {
    selectedLiftArea = areas[0].id;
  }

  const activeArea = areas.find((a) => a.id === selectedLiftArea) || areas[0];
  const tabsHtml = areas
    .map(
      (a) =>
        `<button type="button" class="tab-btn ${a.id === activeArea?.id ? "active" : ""}" data-lift-area="${escapeHtml(a.id)}">${escapeHtml(a.name)} (${a.liftsOpen}/${a.liftsTotal})</button>`
    )
    .join("");

  const liftsHtml = (activeArea?.lifts || [])
    .map((l) => {
      const st = (l.status || "Closed").toLowerCase();
      const dotCls = st === "open" ? "open" : /hold|delay|sched/i.test(st) ? "hold" : "closed";
      const hrs = l.openTime && l.closeTime ? ` · ${l.openTime}–${l.closeTime}` : "";
      return `
        <div class="lift-item">
          <span><span class="lift-dot ${dotCls}"></span>${escapeHtml(l.name)}</span>
          <span class="lift-status-txt">${escapeHtml(l.status)}${escapeHtml(hrs)}</span>
        </div>`;
    })
    .join("");

  mtnBodyEl.innerHTML = `
    <div class="mtn-stats-row">
      <span class="stat-pill ${liftsCls}">🚡 Lifts Open: ${sr.liftsOpen} / ${sr.liftsTotal}${sr.liftsOnHold ? " (" + sr.liftsOnHold + " on hold)" : ""}</span>
      <span class="stat-pill">🎿 Trails Open: ${sr.trailsOpen} / ${sr.trailsTotal}</span>
      ${snow24 ? `<span class="stat-pill">${snow24}</span>` : ""}
      ${baseDepth ? `<span class="stat-pill">${baseDepth}</span>` : ""}
      ${nwacPill}
    </div>
    ${renderDailyNote(sr)}
    <div class="area-tabs">${tabsHtml}</div>
    <div class="lifts-grid">${liftsHtml}</div>
    <div class="mtn-links">
      <a href="https://www.summitatsnoqualmie.com/mountain-report" target="_blank" rel="noopener">Full Summit Snow &amp; Lift Report ↗</a>
      <a href="https://www.summitatsnoqualmie.com/parking-guide" target="_blank" rel="noopener">Parking Rules &amp; Permits ↗</a>
      <a href="https://www.summitatsnoqualmie.com/trail-maps" target="_blank" rel="noopener">Official Trail Maps ↗</a>
    </div>
  `;

  const noteToggle = mtnBodyEl.querySelector('.note-toggle');
  if (noteToggle) {
    noteToggle.addEventListener('click', () => {
      const note = noteToggle.closest('.mtn-note');
      const expanded = note.classList.toggle('expanded');
      noteToggle.setAttribute('aria-expanded', String(expanded));
      noteToggle.textContent = expanded ? 'Show less ▴' : 'Read full report ▾';
    });
  }
  mtnBodyEl.querySelectorAll("[data-lift-area]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedLiftArea = btn.getAttribute("data-lift-area");
      renderMountainPanel(liveData);
    });
  });
}

function renderNwacCard(data) {
  const nwac = data?.nwac;
  if (!nwac || !nwac.danger) {
    nwacCardBodyEl.textContent = "Check the Northwest Avalanche Center (NWAC) Snoqualmie Pass forecast before heading into Alpental backcountry or sidecountry.";
    return;
  }
  nwacCardBodyEl.innerHTML = `Current danger: <strong style="color:${escapeHtml(nwac.color)}">${escapeHtml(nwac.danger.toUpperCase())} (${nwac.dangerLevel}/5)</strong>. ${escapeHtml(nwac.travelAdvice || "")}`;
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
    const embedUrl = cam.camstreamer_embed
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

// ---------- Curated Ski Rentals Section ----------

function renderRentalsSection() {
  rentalsListEl.innerHTML = RENTAL_SHOPS.map(
    (s) => `
    <div class="ess-card">
      <h4>${escapeHtml(s.name)}</h4>
      <p>${escapeHtml(s.address)}</p>
      <p>${escapeHtml(s.note)}</p>
      <div style="display:flex;gap:.45rem;flex-wrap:wrap;margin-top:.4rem">
        <a class="mini-btn" href="${escapeHtml(s.url)}" target="_blank" rel="noopener">Shop &amp; Rentals ↗</a>
        <button type="button" class="mini-btn" data-zoom-rental="${escapeHtml(s.id)}">Show on map</button>
      </div>
    </div>`
  ).join("");

  rentalsListEl.querySelectorAll("[data-zoom-rental]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-zoom-rental");
      if (!toggleRentalsEl.checked) {
        toggleRentalsEl.checked = true;
        rentalLayer.addTo(map);
      }
      const m = rentalMarkerById.get(id);
      if (m && map) {
        mapPanelEl.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => {
          map.setView(m.getLatLng(), 13, { animate: true });
          m.openPopup();
        }, 250);
      }
    });
  });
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

// Camera inventory kept from the last good same-origin load, so a refresh that
// briefly fails never drops cameras.
let cachedCameraInventory = null;

async function loadCameraInventoryFromLiveJson() {
  if (Array.isArray(liveData?.cameras) && liveData.cameras.length) {
    cachedCameraInventory = liveData.cameras;
    return cachedCameraInventory;
  }
  try {
    const res = await fetch('data/live.json?_=' + Date.now(), { cache: 'no-store' });
    if (res.ok) {
      const j = await res.json();
      if (liveData && !liveData.cameras) liveData.cameras = j.cameras;
      if (Array.isArray(j.cameras) && j.cameras.length) {
        cachedCameraInventory = j.cameras;
        return cachedCameraInventory;
      }
    }
  } catch {}
  return cachedCameraInventory;
}

async function loadCameraInventoryFromArcGis(route) {
  // Fallback only. The layer's fields are OBJECTID, CameraTitle, ImageURL,
  // CompassDirection; asking for other fields makes ArcGIS return an error body.
  const box = routeBoundingBox(route, 0.04);
  const params = new URLSearchParams({
    where: '1=1',
    geometry: box.minLon + ',' + box.minLat + ',' + box.maxLon + ',' + box.maxLat,
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'OBJECTID,CameraTitle,ImageURL,CompassDirection',
    outSR: '4326',
    f: 'json',
  });
  const res = await fetch(WSDOT_CAMERAS_URL + '?' + params);
  if (!res.ok) throw new Error('WSDOT camera query failed (' + res.status + ')');
  const data = await res.json();
  if (data.error) throw new Error('WSDOT camera query error: ' + (data.error.message || data.error.code));
  return (data.features || []).map((f) => ({
    i: f.attributes?.OBJECTID,
    t: f.attributes?.CameraTitle,
    u: f.attributes?.ImageURL,
    lat: f.geometry?.y,
    lon: f.geometry?.x,
    d: f.attributes?.CompassDirection,
  }));
}

async function fetchWsdotCameras(route, cumulative) {
  // Prefer the same-origin inventory in data/live.json (refreshed every 15 min):
  // instant, and immune to CORS failures or Brave Shields blocking data.wsdot.wa.gov.
  let inventory = await loadCameraInventoryFromLiveJson();
  let source = 'live.json';
  if (!inventory || !inventory.length) {
    inventory = await loadCameraInventoryFromArcGis(route);
    source = 'WSDOT ArcGIS';
  }

  const all = [];
  const seen = new Set();
  for (const c of inventory || []) {
    const url = c.u;
    if (!url || seen.has(url)) continue;
    const lat = Number(c.lat);
    const lon = Number(c.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    seen.add(url);
    const hit = distanceToRoute(lon, lat, route, cumulative);
    if (hit.distance > CAMERA_RADIUS_FALLBACKS_MI[CAMERA_RADIUS_FALLBACKS_MI.length - 1]) continue;
    all.push({
      id: c.i ?? url,
      title: c.t || 'WSDOT Camera',
      url,
      lon,
      lat,
      distance: hit.distance,
      along: hit.along,
    });
  }

  // Tight 0.35 mi match first; widen only if fewer than 3 cameras match.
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
  return { cameras: matched, usedRadius, source };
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

// ---------- On-Demand OSM Overpass Layers (Gas & EV / Coffee & Breakfast) ----------

async function queryOverpass(query) {
  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
  ];
  for (const ep of endpoints) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(ep, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(query),
        signal: controller.signal,
      });
      clearTimeout(t);
      if (!res.ok) continue;
      const json = await res.json();
      if (json && Array.isArray(json.elements)) return json.elements;
    } catch {
      // try next mirror
    }
  }
  throw new Error("Overpass busy");
}

function getPoiBbox() {
  if (currentRoute) {
    const b = routeBoundingBox(currentRoute.coordinates, 0.03);
    return {
      s: b.minLat.toFixed(4),
      w: b.minLon.toFixed(4),
      n: b.maxLat.toFixed(4),
      e: b.maxLon.toFixed(4),
    };
  }
  // Default I-90 Issaquah -> Snoqualmie -> North Bend corridor before the pass
  return { s: "47.46", w: "-122.08", n: "47.56", e: "-121.74" };
}

async function loadFuelAndEvLayer() {
  const b = getPoiBbox();
  const key = `${b.s},${b.w},${b.n},${b.e}`;
  if (fuelLoadedForBbox === key) return;
  poiStatusEl.textContent = "Loading Gas & EV stops…";
  try {
    const q = `[out:json][timeout:10];(node["amenity"="fuel"](${b.s},${b.w},${b.n},${b.e});node["amenity"="charging_station"](${b.s},${b.w},${b.n},${b.e}););out body 120;`;
    const els = await queryOverpass(q);
    fuelLayer.clearLayers();
    let count = 0;
    for (const el of els) {
      if (typeof el.lat !== "number" || typeof el.lon !== "number") continue;
      if (currentRoute) {
        const hit = distanceToRoute(el.lon, el.lat, currentRoute.coordinates, currentRoute.cumulative);
        if (hit.distance > 1.2) continue;
      }
      const isEv = el.tags?.amenity === "charging_station";
      const name = el.tags?.name || el.tags?.brand || el.tags?.operator || (isEv ? "EV Charger" : "Gas Station");
      const icon = L.divIcon({
        className: "",
        html: `<div class="poi-pin fuel" style="width:22px;height:22px">${isEv ? "🔌" : "⛽"}</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const sub = [el.tags?.brand, el.tags?.operator, el.tags?.["socket:tesla_supercharger"] ? "Tesla Supercharger" : ""]
        .filter(Boolean)
        .join(" · ");
      L.marker([el.lat, el.lon], { icon })
        .bindPopup(`<strong>${escapeHtml(name)}</strong><div class="alert-meta">${isEv ? "EV Charging" : "Gas Station"}${sub ? " · " + escapeHtml(sub) : ""}</div>`)
        .addTo(fuelLayer);
      count++;
    }
    fuelLoadedForBbox = key;
    poiStatusEl.textContent = `Loaded ${count} Gas & EV stops (OSM)`;
  } catch {
    poiStatusEl.textContent = "OSM Overpass busy — retry in a moment (last major gas/EV: Issaquah Exit 15 & North Bend Exit 31/32)";
  }
}

async function loadCoffeeAndFoodLayer() {
  const b = getPoiBbox();
  const key = `${b.s},${b.w},${b.n},${b.e}`;
  if (coffeeLoadedForBbox === key) return;
  poiStatusEl.textContent = "Loading Coffee & Breakfast stops…";
  try {
    const q = `[out:json][timeout:10];(node["amenity"="cafe"](${b.s},${b.w},${b.n},${b.e});node["shop"="coffee"](${b.s},${b.w},${b.n},${b.e});node["shop"="bakery"](${b.s},${b.w},${b.n},${b.e}););out body 120;`;
    const els = await queryOverpass(q);
    coffeeLayer.clearLayers();
    let count = 0;
    for (const el of els) {
      if (typeof el.lat !== "number" || typeof el.lon !== "number") continue;
      if (currentRoute) {
        const hit = distanceToRoute(el.lon, el.lat, currentRoute.coordinates, currentRoute.cumulative);
        if (hit.distance > 1.2) continue;
      }
      const name = el.tags?.name || "Coffee / Bakery";
      const icon = L.divIcon({
        className: "",
        html: `<div class="poi-pin coffee" style="width:22px;height:22px">☕</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const hours = el.tags?.opening_hours ? `<div class="alert-meta">Hours: ${escapeHtml(el.tags.opening_hours)}</div>` : "";
      L.marker([el.lat, el.lon], { icon })
        .bindPopup(`<strong>${escapeHtml(name)}</strong><div class="alert-meta">${escapeHtml(el.tags?.cuisine || el.tags?.amenity || el.tags?.shop || "Coffee / Food")}</div>${hours}`)
        .addTo(coffeeLayer);
      count++;
    }
    coffeeLoadedForBbox = key;
    poiStatusEl.textContent = `Loaded ${count} Coffee & Bakery stops (OSM)`;
  } catch {
    poiStatusEl.textContent = "OSM Overpass busy — retry in a moment";
  }
}

// ---------- Interactive Leaflet Map (Trip Route + Snoqualmie Mountain Trail Map) ----------

function initMap() {
  map = L.map("trip-map", { scrollWheelZoom: false }).setView([47.4204, -121.4138], 13);

  osmBaseLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 18,
  });

  topoBaseLayer = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
    attribution:
      'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>, SRTM | Style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a>',
    maxZoom: 17,
  });

  pisteOverlayLayer = L.tileLayer("https://tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png", {
    attribution: 'Ski pistes &amp; lifts: &copy; <a href="https://www.opensnowmap.org">OpenSnowMap</a>',
    maxZoom: 18,
    opacity: 0.92,
  });

  routeLayer = L.layerGroup().addTo(map);
  camLayer = L.layerGroup().addTo(map);
  alertLayer = L.layerGroup().addTo(map);
  powerLayer = L.layerGroup().addTo(map);
  chainLayer = L.layerGroup().addTo(map);
  rentalLayer = L.layerGroup();
  fuelLayer = L.layerGroup();
  coffeeLayer = L.layerGroup();

  // Populate Chain-Up Zones
  for (const z of CHAIN_UP_ZONES) {
    const icon = L.divIcon({
      className: "",
      html: `<div class="poi-pin chain" style="width:24px;height:24px">⛓</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });
    const m = L.marker([z.lat, z.lon], { icon })
      .bindPopup(`<strong>${escapeHtml(z.name)}</strong><div class="alert-meta">${escapeHtml(z.note)}</div>`)
      .addTo(chainLayer);
    chainMarkerById.set(z.id, m);
  }

  // Populate Verified Ski Rental Shops
  for (const s of RENTAL_SHOPS) {
    const icon = L.divIcon({
      className: "",
      html: `<div class="poi-pin rental" style="width:24px;height:24px">🎿</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });
    const m = L.marker([s.lat, s.lon], { icon })
      .bindPopup(
        `<strong>${escapeHtml(s.name)}</strong><div class="alert-meta">${escapeHtml(s.address)}</div><p style="margin:.3rem 0;font-size:.8rem">${escapeHtml(s.note)}</p><a href="${escapeHtml(s.url)}" target="_blank" rel="noopener">Open shop website ↗</a>`
      )
      .addTo(rentalLayer);
    rentalMarkerById.set(s.id, m);
  }

  // Default to Mountain Trail Map view until user runs a trip
  setMapMode("mountain");

  modeRouteBtn.addEventListener("click", () => setMapMode("route"));
  modeMountainBtn.addEventListener("click", () => setMapMode("mountain"));

  mtnJumpsEl.querySelectorAll("[data-mtn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-mtn");
      setMapMode("mountain");
      if (target === "all") {
        map.setView([47.4204, -121.4138], 13, { animate: true });
      } else if (DESTINATIONS[target]) {
        const d = DESTINATIONS[target];
        map.setView([d.lat, d.lon], d.zoom || 15, { animate: true });
      }
    });
  });

  document.querySelectorAll("[data-zoom-chain]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-zoom-chain");
      if (!toggleChainsEl.checked) {
        toggleChainsEl.checked = true;
        chainLayer.addTo(map);
      }
      const m = chainMarkerById.get(id);
      if (m) {
        mapPanelEl.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => {
          map.setView(m.getLatLng(), 13, { animate: true });
          m.openPopup();
        }, 250);
      }
    });
  });

  toggleCamsEl.addEventListener("change", () => (toggleCamsEl.checked ? camLayer.addTo(map) : map.removeLayer(camLayer)));
  toggleAlertsEl.addEventListener("change", () => (toggleAlertsEl.checked ? alertLayer.addTo(map) : map.removeLayer(alertLayer)));
  togglePowerEl.addEventListener("change", () => (togglePowerEl.checked ? powerLayer.addTo(map) : map.removeLayer(powerLayer)));
  toggleChainsEl.addEventListener("change", () => (toggleChainsEl.checked ? chainLayer.addTo(map) : map.removeLayer(chainLayer)));
  toggleRentalsEl.addEventListener("change", () => (toggleRentalsEl.checked ? rentalLayer.addTo(map) : map.removeLayer(rentalLayer)));
  toggleFuelEl.addEventListener("change", async () => {
    if (toggleFuelEl.checked) {
      fuelLayer.addTo(map);
      await loadFuelAndEvLayer();
    } else {
      map.removeLayer(fuelLayer);
    }
  });
  toggleCoffeeEl.addEventListener("change", async () => {
    if (toggleCoffeeEl.checked) {
      coffeeLayer.addTo(map);
      await loadCoffeeAndFoodLayer();
    } else {
      map.removeLayer(coffeeLayer);
    }
  });
}

function setMapMode(mode) {
  mapMode = mode;
  modeRouteBtn.classList.toggle("active", mode === "route");
  modeMountainBtn.classList.toggle("active", mode === "mountain");

  if (mode === "mountain") {
    if (map.hasLayer(osmBaseLayer)) map.removeLayer(osmBaseLayer);
    if (!map.hasLayer(topoBaseLayer)) topoBaseLayer.addTo(map);
    if (!map.hasLayer(pisteOverlayLayer)) pisteOverlayLayer.addTo(map);
    const destKey = destinationSelect.value || "central";
    const d = DESTINATIONS[destKey] || DESTINATIONS.central;
    map.setView([d.lat, d.lon], 14, { animate: true });
  } else {
    if (map.hasLayer(topoBaseLayer)) map.removeLayer(topoBaseLayer);
    if (map.hasLayer(pisteOverlayLayer)) map.removeLayer(pisteOverlayLayer);
    if (!map.hasLayer(osmBaseLayer)) osmBaseLayer.addTo(map);
    if (currentRoute?.bounds) {
      map.fitBounds(currentRoute.bounds, { padding: [30, 30] });
    } else {
      map.setView([47.48, -121.8], 10);
    }
  }
}

function renderTripOnMap(start, dest, routeCoords, cameras, alerts, powerOutages, stamp) {
  routeLayer.clearLayers();
  camLayer.clearLayers();
  alertLayer.clearLayers();
  powerLayer.clearLayers();
  camMarkerByIndex.clear();
  alertMarkerById.clear();

  const latLngs = routeCoords.map(([lon, lat]) => [lat, lon]);
  L.polyline(latLngs, { color: "#0ea5e9", weight: 7, opacity: 0.35 }).addTo(routeLayer);
  const mainLine = L.polyline(latLngs, { color: "#58b4ff", weight: 3.5, opacity: 0.95 }).addTo(routeLayer);
  currentRoute.bounds = mainLine.getBounds();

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
      if (btn) btn.addEventListener("click", () => focusCameraCard(idx));
    });
    marker.addTo(camLayer);
    camMarkerByIndex.set(idx, marker);
  });

  alerts.forEach((al) => {
    const glyph = al.kind === "crash" ? "!" : al.kind === "closure" ? "✕" : al.kind === "police" ? "P" : "⚠";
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

  // Switch to Trip Route view automatically when a route is plotted
  setMapMode("route");
}

function focusCameraOnMap(idx) {
  const marker = camMarkerByIndex.get(idx);
  if (!marker || !map) return;
  if (mapMode !== "route") setMapMode("route");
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
  if (mapMode !== "route") setMapMode("route");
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

function formatDuration(min) {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return m + ' min';
  return h + ' hr' + (r ? ' ' + r + ' min' : '');
}

function formatClockPacific(date) {
  try {
    return date.toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
  } catch {
    return date.toLocaleTimeString();
  }
}

function roundTo5(min) {
  return Math.round(min / 5) * 5;
}

// Point on the route closest to a reference coordinate, with miles along route.
function nearestAlong(lon, lat, route, cumulative) {
  return distanceToRoute(lon, lat, route, cumulative);
}

// ---------- Leave-by planner ----------
// Works backwards: arrival target - cautious-end drive estimate - buffer.
// Re-runs when the trip estimate updates or the user changes the controls.
function pacificNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const p = {};
  for (const x of parts) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute };
}

function pacificWallToDate(y, m, d, hh, mm) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(guess));
  const q = {};
  for (const x of parts) q[x.type] = x.value;
  const asUtc = Date.UTC(+q.year, +q.month - 1, +q.day, +q.hour, +q.minute);
  return new Date(guess - (asUtc - guess));
}

function renderLeaveBy() {
  const box = document.getElementById('leaveby');
  const titleEl = box.querySelector('.leaveby-title');
  const controls = box.querySelector('.leaveby-controls');
  const arriveVal = leavebyArriveEl.value || '09:00';
  const bufferMin = parseInt(leavebyBufferEl.value, 10) || 0;
  try {
    localStorage.setItem('stc_buffer_min', String(bufferMin));
  } catch {}

  if (tripDirection === 'home') {
    box.classList.add('home-mode');
    setLeaveByActions([]);
    titleEl.textContent = 'Drive home';
    controls.hidden = true;
    if (lastTripEstimate && lastTripEstimate.direction === 'home') {
      const e = lastTripEstimate;
      const eta = new Date(Date.now() + e.hiMin * 60000);
      leavebyWordEl.textContent = 'Heading home';
      leavebyLineEl.textContent = 'Leaving now from ' + e.fromName + ", you'd get home about " + formatClockPacific(eta) + ' PT at the cautious end.';
      leavebyMetaEl.textContent = 'The arrive-by planner is for the drive up. Switch to “Drive up to the Summit” to use it.';
    } else {
      leavebyWordEl.textContent = 'Drive home';
      leavebyLineEl.textContent = 'Enter your home address above and tap “Show my drive home” to see cameras, alerts, and drive time for the trip back.';
      leavebyMetaEl.textContent = 'The arrive-by planner is for the drive up.';
    }
    return;
  }

  box.classList.remove('home-mode');
  titleEl.textContent = 'Leave-by planner · drive up to the Summit';
  controls.hidden = false;

  if (!lastTripEstimate || lastTripEstimate.direction === 'home') {
    leavebyWordEl.textContent = 'Leave by —';
    leavebyLineEl.textContent = 'Enter your starting address above and tap “Show my trip”. We’ll work backwards from your arrival time.';
    leavebyMetaEl.textContent = 'Uses your route’s estimated drive time including the live WSDOT pass delay, at the cautious end of the range. All times Pacific.';
    return;
  }

  const bufferTxt = bufferMin ? ', plus ' + bufferMin + ' min to park and gear up' : '';
  const [hh, mm] = arriveVal.split(':').map(Number);
  const nowMs = Date.now();
  const p = pacificNow();
  const arriveToday = pacificWallToDate(p.y, p.m, p.d, hh, mm);
  const next = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
  const arriveTomorrow = pacificWallToDate(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), hh, mm);
  const driveMin = lastTripEstimate.hiMin;
  const destName = lastTripEstimate.destName;
  const arriveClock = formatClockPacific(arriveToday);
  const basisMeta =
    'Based on your route to ' + destName + ': normal ' + formatDuration(lastTripEstimate.normalMin) +
    ', estimated ' + formatDuration(lastTripEstimate.loMin) + '–' + formatDuration(lastTripEstimate.hiMin) +
    ' with current conditions. All times Pacific. Re-check before you leave, because pass delays change fast.';
  const sug = suggestedArriveBy();
  setLeaveByActions([]);

  // The chosen arrive-by already passed today: don't silently plan tomorrow.
  if (arriveToday.getTime() <= nowMs && !leavebyPlanTomorrow) {
    leavebyWordEl.textContent = arriveClock + ' PT has already passed today';
    leavebyLineEl.textContent =
      'Pick a later arrive-by time, or plan for ' + arriveClock + ' PT tomorrow.' +
      (sug.tomorrow ? '' : ' Suggested for today: ' + formatClockPacific(pacificWallToDate(p.y, p.m, p.d, +sug.value.slice(0, 2), +sug.value.slice(3))) + ' PT.');
    const acts = [];
    if (!sug.tomorrow) acts.push({ label: 'Use ' + formatClock12(sug.value) + ' today', run: () => { leavebyArriveEl.value = sug.value; leavebyPlanTomorrow = false; renderLeaveBy(); } });
    acts.push({ label: 'Plan for ' + formatClock12(arriveVal) + ' tomorrow', run: () => { leavebyPlanTomorrow = true; renderLeaveBy(); } });
    setLeaveByActions(acts);
    leavebyMetaEl.textContent = basisMeta;
    return;
  }

  const tomorrow = arriveToday.getTime() <= nowMs && leavebyPlanTomorrow;
  const arrive = tomorrow ? arriveTomorrow : arriveToday;
  const dayLabel = tomorrow ? 'tomorrow' : 'today';
  const leave = new Date(arrive.getTime() - (driveMin + bufferMin) * 60000);

  if (leave.getTime() <= nowMs) {
    const eta = new Date(nowMs + (driveMin + bufferMin) * 60000);
    leavebyWordEl.textContent = 'Leave-by time has passed';
    leavebyLineEl.textContent =
      'To be at ' + destName + ' by ' + arriveClock + ' PT ' + dayLabel + ", you'd already need to be on the road. " +
      "Leaving now, you'd get there about " + formatClockPacific(eta) + ' PT (drive ~' + formatDuration(driveMin) +
      (bufferMin ? ' + ' + bufferMin + ' min buffer' : '') + ').';
  } else {
    leavebyWordEl.textContent = 'Leave by ' + formatClockPacific(leave) + ' PT';
    leavebyLineEl.textContent =
      'to be at ' + destName + ' by ' + arriveClock + ' PT ' + dayLabel + '. Drive ~' + formatDuration(driveMin) +
      ' at the cautious end of the estimate' + bufferTxt + '.';
  }
  if (tomorrow) {
    setLeaveByActions([{ label: 'Back to today', run: () => { leavebyPlanTomorrow = false; leavebyArriveEl.value = suggestedArriveBy().value; renderLeaveBy(); } }]);
  }
  leavebyMetaEl.textContent = basisMeta;
}

// Default arrive-by: 9:00 AM before 9 AM Pacific; otherwise the next round hour plus a 1-hour cushion,
// as long as that is still ahead today. Late at night, suggest 9:00 AM and let the user confirm tomorrow.
let leavebyPlanTomorrow = false;
function suggestedArriveBy() {
  const p = pacificNow();
  const nowMin = p.hh * 60 + p.mm;
  if (nowMin < 9 * 60) return { value: '09:00', tomorrow: false };
  const target = (Math.floor(nowMin / 60) + 2) * 60;
  if (target >= 23 * 60) return { value: '09:00', tomorrow: true };
  return { value: String(Math.floor(target / 60)).padStart(2, '0') + ':' + String(target % 60).padStart(2, '0'), tomorrow: false };
}
function formatClock12(v) {
  const [h, m] = v.split(':').map(Number);
  return ((h + 11) % 12 + 1) + ':' + String(m).padStart(2, '0') + ' ' + (h >= 12 ? 'PM' : 'AM');
}
function setLeaveByActions(actions) {
  const el = document.getElementById('leaveby-actions');
  if (!el) return;
  el.innerHTML = '';
  for (const a of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'leaveby-action';
    b.textContent = a.label;
    b.addEventListener('click', a.run);
    el.appendChild(b);
  }
  el.hidden = actions.length === 0 || tripDirection === 'home';
}

function renderTripEstimate(start, dest, route, cumulative, alerts) {
  const normalMin = route.minutes;
  const totalMi = cumulative[cumulative.length - 1];
  const basis = [];
  const notes = [];
  let lowAdd = 0;
  let highAdd = 0;

  // Where does this route join and leave the WSDOT North Bend <-> Ellensburg corridor (I-90 ~MP 34 to ~MP 52 summit)?
  const nb = nearestAlong(-121.7514, 47.4732, route.coordinates, cumulative); // I-90 Exit 34, North Bend
  const summit = nearestAlong(-121.4207, 47.4243, route.coordinates, cumulative); // I-90 at Snoqualmie Summit MP 52
  const eastside = nearestAlong(-122.0326, 47.5301, route.coordinates, cumulative); // I-90 at Front St, Issaquah
  const onCorridor = nb.distance <= 1.0 && summit.distance <= 1.5;
  const eastbound = onCorridor && nb.along < summit.along;

  const tt = liveData?.travelTimes || [];
  const corridor = tt.find((t) => (eastbound ? t.id === 114 : t.id === 115));
  const pass = liveData?.pass;
  const restrictionText = eastbound ? pass?.restrictionEastbound : pass?.restrictionWestbound;
  const chainsRequired = /chains required/i.test(restrictionText || '');

  if (onCorridor && corridor && corridor.currentMin != null && corridor.averageMin != null) {
    const delay = Math.max(0, corridor.currentMin - corridor.averageMin);
    if (delay >= 5) {
      // Fraction of the measured corridor that lies between where the route joins it and the summit.
      // Eastbound corridor: Exit 34 (MP ~34) to Ellensburg (MP ~109). Trip covers roughly MP 34 -> MP 52.
      const corridorMi = corridor.distanceMiles || 75;
      const tripCorridorMi = eastbound ? Math.max(0, summit.along - nb.along) : Math.max(0, nb.along - summit.along);
      const share = Math.min(1, tripCorridorMi / corridorMi);
      lowAdd = delay * share;
      // When chains are required, most slowdowns and chain-up stops happen on the climb to the summit,
      // so the upper estimate allows up to the full measured corridor delay.
      highAdd = chainsRequired ? delay : Math.min(delay, delay * Math.max(share * 2, 0.5));
      basis.push(
        formatDuration(normalMin) + ' normal + WSDOT I-90 pass delay (+' + delay + ' min ' + corridor.route.replace(/ \(EB\)/, ' eastbound').replace(/ \(WB\)/, ' westbound') + ', ' + corridor.currentMin + ' vs ' + corridor.averageMin + ' min avg)'
      );
      notes.push(
        'Your drive covers about ' + tripCorridorMi.toFixed(0) + ' of the ' + corridorMi.toFixed(0) + '-mile measured corridor ' + (tripDirection === 'home' ? 'down from the summit' : 'up to the summit') +
          (chainsRequired ? '; with chains required, the upper estimate allows for the full measured delay because slowdowns and chain-up stops cluster on the climb.' : '.')
      );
    } else {
      basis.push(formatDuration(normalMin) + ' normal · WSDOT shows no significant delay on ' + corridor.route.replace(/ \(EB\)/, ' eastbound').replace(/ \(WB\)/, ' westbound') + ' (' + corridor.currentMin + ' vs ' + corridor.averageMin + ' min avg)');
    }
  } else {
    basis.push(formatDuration(normalMin) + ' normal driving time from the route planner');
    if (!onCorridor) notes.push('This route does not cross the WSDOT North Bend–Snoqualmie Summit corridor, so no pass delay was applied.');
    else notes.push('WSDOT pass travel times are unavailable right now, so this is the normal drive time only.');
  }

  // Eastside I-90 approach delays (only if the route actually uses I-90 near Issaquah).
  if (eastside.distance <= 0.6) {
    const approach = tt
      .filter((t) => [5, 74].includes(t.id))
      .map((t) => Math.max(0, (t.currentMin ?? 0) - (t.averageMin ?? 0)));
    const appDelay = approach.length ? Math.max(...approach) : 0;
    if (appDelay >= 5) {
      lowAdd += appDelay;
      highAdd += appDelay;
      basis.push('+ ' + appDelay + ' min Eastside I-90 delay near Issaquah');
    }
  }

  // Incidents on the route add uncertainty.
  const incidents = (alerts || []).filter((x) => x.isCrash || x.isClosure || x.roadClosed).length;
  if (incidents) {
    highAdd += 10 * incidents;
    notes.push(incidents + ' crash/closure alert' + (incidents === 1 ? '' : 's') + ' on your route: added up to ' + 10 * incidents + ' min to the upper estimate.');
  }
  if (chainsRequired) notes.push('Chains required (' + (eastbound ? 'eastbound' : 'westbound') + '): allow extra time to chain up and drive slower.');

  const hasRange = highAdd >= 3;
  let timeText;
  let arriveText;
  let loMin;
  let hiMin;
  const now = Date.now();
  if (!hasRange) {
    loMin = hiMin = Math.round(normalMin + lowAdd);
    timeText = '~' + formatDuration(normalMin + lowAdd) + ' (normal conditions)';
    arriveText = 'Est. arrival ~' + formatClockPacific(new Date(now + (normalMin + lowAdd) * 60000)) + ' if you leave now';
  } else {
    let lo = roundTo5(normalMin + lowAdd);
    let hi = roundTo5(normalMin + Math.max(highAdd, lowAdd));
    if (hi <= lo) hi = lo + 5;
    loMin = lo;
    hiMin = hi;
    timeText = '~' + formatDuration(lo) + ' – ' + formatDuration(hi);
    arriveText =
      'Est. arrival ~' + formatClockPacific(new Date(now + lo * 60000)) + ' – ' + formatClockPacific(new Date(now + hi * 60000)) + ' if you leave now';
  }

  const gmaps =
    'https://www.google.com/maps/dir/?api=1&origin=' + start.lat.toFixed(6) + ',' + start.lon.toFixed(6) +
    '&destination=' + dest.lat + ',' + dest.lon + '&travelmode=driving';

  tripEtaEl.hidden = false;
  tripEtaEl.innerHTML =
    '<div class="panel-head"><h2 class="panel-title">Estimated Trip Time · ' + escapeHtml(dest.name) + '</h2>' +
    '<span class="panel-meta">' + route.miles.toFixed(1) + ' mi · normal ' + formatDuration(normalMin) + '</span></div>' +
    '<div class="eta-main"><span class="eta-time">' + escapeHtml(timeText) + '</span><span class="eta-arrive">' + escapeHtml(arriveText) + '</span></div>' +
    '<p class="eta-basis">' + escapeHtml(basis.join(' ')) + '</p>' +
    (notes.length ? '<p class="eta-note">' + escapeHtml(notes.join(' ')) + '</p>' : '') +
    '<div class="eta-actions"><a class="eta-btn" href="' + escapeHtml(gmaps) + '" target="_blank" rel="noopener">Live turn-by-turn ETA in Google Maps ↗</a>' +
    '<span class="eta-note">Estimate only, not live traffic on every road. Check WSDOT before leaving.</span></div>';

  lastTripEstimate = { destName: dest.name, fromName: start.name || 'the Summit', loMin, hiMin, normalMin, direction: tripDirection };
  renderLeaveBy();
}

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
    routeCamsEl.innerHTML = '<p class="alert-meta">No WSDOT traffic cameras found along this route.</p>';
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
    if (cam) img.src = cam.url + (cam.url.includes("?") ? "&" : "?") + "_ts=" + stamp;
  });
  routeHintEl.textContent = routeHintEl.textContent.replace(/refreshed .+$/, "refreshed " + formatPacificTime(stamp));
  setStatus("Camera images refreshed at " + formatPacificTime(stamp) + ".");
}

// ---------- Main Trip Runner ----------

async function runTrip(address, destKey, direction = tripDirection) {
  const summit = DESTINATIONS[destKey] || DESTINATIONS.central;
  const goingHome = direction === "home";
  selectedLiftArea = destKey;
  if (liveData) renderMountainPanel(liveData);

  goButton.disabled = true;
  refreshButton.hidden = true;
  setStatus(goingHome ? "Looking up your home address…" : "Looking up starting address…");

  try {
    const home = await geocode(address);
    // Return trip flips the route: Summit -> home, so cameras, alerts, and
    // the estimate (westbound corridor + restrictions) come out in homeward order.
    const start = goingHome ? { ...summit, label: summit.name } : home;
    const dest = goingHome
      ? { name: "Home", lat: home.lat, lon: home.lon }
      : summit;
    setStatus(
      goingHome
        ? `Building driving route home from ${summit.name}…`
        : `Building driving route to ${dest.name}…`
    );
    const route = await getRoute(start, dest);
    const cumulative = buildCumulativeMiles(route.coordinates);
    currentRoute = { start, dest, coordinates: route.coordinates, cumulative, bounds: null };
    fuelLoadedForBbox = null;
    coffeeLoadedForBbox = null;

    setStatus("Loading WSDOT cameras, road alerts, and power outages along your route…");
    const [camResult, alerts] = await Promise.all([
      fetchWsdotCameras(route.coordinates, cumulative).catch((err) => ({
        cameras: [],
        usedRadius: CAMERA_RADIUS_TIGHT_MI,
        error: err?.message || String(err),
      })),
      fetchRouteRoadAlerts(route.coordinates, cumulative),
    ]);
    const powerOutages = filterRoutePowerOutages(route.coordinates, cumulative);
    const stamp = Date.now();

    mapHeadingEl.textContent = goingHome
      ? `Drive home from ${summit.name} · ${route.miles.toFixed(1)} mi (~${route.minutes} min free-flow)`
      : `Trip to ${dest.name} · ${route.miles.toFixed(1)} mi (~${route.minutes} min free-flow)`;
    renderTripChecks(alerts, powerOutages);
    renderTripEstimate(start, dest, { ...route, coordinates: route.coordinates }, cumulative, alerts);
    renderTripOnMap(start, dest, route.coordinates, camResult.cameras, alerts, powerOutages, stamp);
    renderAlertsList(alerts, powerOutages);
    renderRouteCameras(camResult.cameras, camResult.usedRadius, stamp);

    if (toggleFuelEl.checked) loadFuelAndEvLayer();
    if (toggleCoffeeEl.checked) loadCoffeeAndFoodLayer();

    refreshButton.hidden = false;
    if (camResult.error) {
      routeSectionEl.hidden = false;
      routeCamsEl.innerHTML =
        '<p class="alert-meta">Couldn’t load the WSDOT camera list right now. Try again in a minute.</p>';
    }
    setStatus(
      (camResult.error ? "Camera list unavailable right now. " : "") +
      `Found ${camResult.cameras.length} WSDOT cameras, ${alerts.length} road alert${alerts.length === 1 ? "" : "s"}, and ${powerOutages.length} nearby PSE outage${powerOutages.length === 1 ? "" : "s"} on your ${route.miles.toFixed(1)}-mile drive ${goingHome ? "home from " + summit.name : "to " + dest.name}.`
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

destinationSelect.addEventListener("change", () => {
  selectedLiftArea = destinationSelect.value;
  const note = document.getElementById("direction-note");
  if (note) {
    const summitName = (DESTINATIONS[destinationSelect.value] || DESTINATIONS.central).name;
    note.textContent = tripDirection === "home"
      ? "Drive home: from " + summitName + " back to your home address. Cameras and alerts are listed in the order you'll pass them on the way down."
      : "Drive up: from your starting address to " + summitName + ".";
  }
  if (liveData) renderMountainPanel(liveData);
});

refreshButton.addEventListener("click", refreshCameraImages);

function setDirection(direction) {
  tripDirection = direction;
  const goingHome = direction === "home";
  dirUpBtn.classList.toggle("active", !goingHome);
  dirHomeBtn.classList.toggle("active", goingHome);
  dirUpBtn.setAttribute("aria-pressed", String(!goingHome));
  dirHomeBtn.setAttribute("aria-pressed", String(goingHome));
  addressInput.placeholder = goingHome
    ? "Home address, e.g. Maple Valley, WA 98042"
    : "Starting address, e.g. Maple Valley, WA 98042";
  goButton.textContent = goingHome ? "Show my drive home" : "Show my trip";
  const note = document.getElementById("direction-note");
  if (note) {
    const summitName = (DESTINATIONS[destinationSelect.value] || DESTINATIONS.central).name;
    note.textContent = goingHome
      ? "Drive home: from " + summitName + " back to your home address. Cameras and alerts are listed in the order you'll pass them on the way down."
      : "Drive up: from your starting address to " + summitName + ".";
  }
  destinationSelect.setAttribute("aria-label", goingHome ? "Summit base area you're leaving from" : "Destination");
  renderLeaveBy();
  // Flip an already-shown trip in place.
  const address = addressInput.value.trim();
  if (address && lastTripEstimate) runTrip(address, destinationSelect.value, direction);
}
dirUpBtn.addEventListener("click", () => setDirection("up"));
dirHomeBtn.addEventListener("click", () => setDirection("home"));

leavebyArriveEl.addEventListener("change", () => { leavebyPlanTomorrow = false; renderLeaveBy(); });
leavebyBufferEl.addEventListener("change", renderLeaveBy);

(async function init() {
  try {
    const savedAddr = localStorage.getItem("stc_address");
    const savedDest = localStorage.getItem("stc_destination");
    if (savedAddr) addressInput.value = savedAddr;
    if (savedDest && DESTINATIONS[savedDest]) {
      destinationSelect.value = savedDest;
      selectedLiftArea = savedDest;
    }
    try { localStorage.removeItem("stc_arrive_by"); } catch {}
    leavebyArriveEl.value = suggestedArriveBy().value;
    const savedBuffer = localStorage.getItem("stc_buffer_min");
    if (savedBuffer != null) leavebyBufferEl.value = savedBuffer;
  } catch {}
  renderLeaveBy();

  initMap();
  renderRentalsSection();
  await Promise.all([loadLiveData(), loadNoaaWeather()]);
  await loadSummitCameras();
})();
