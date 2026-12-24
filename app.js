import * as L10 from "./logic.js";
const { stamp, clock, duration } = L10;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ext = (url, text, cls = "") => `<a ${cls && `class="${cls}"`} href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const ICON = {
  chain: '<path d="M9 15 15 9M10.500 6.500l1.500-1.500a4.200 4.200 0 0 1 6 6l-1.500 1.500M13.500 17.500 12 19a4.200 4.200 0 0 1-6-6l1.500-1.500"/>',
  car: '<path d="M4 16v-3.500L6 7h12l2 5.500V16zM4 12.500h16M6.500 16v2M17.500 16v2"/>',
  lift: '<path d="M3 6 21 3M12 4.500V10M7 10h10v3H7zM7 13v5h10"/>',
  snow: '<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500"/>',
  temp: '<path d="M10 13.500V5a2 2 0 0 1 4 0v8.500a4 4 0 1 1-4 0z"/>',
  avy: '<path d="M3 19 10 6l4 7 2-3 5 9zM12 10v3.500M12 16v.1"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>', ski: '<path d="M4 20 18 4M8 21 21 7M9 12l3 3"/>',
  fuel: '<path d="M5 20V5h8v15M4 20h10M5 10h8M13 9l4 2v6a1.500 1.500 0 0 0 3 0V9l-3-3"/>', cup: '<path d="M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h2a2 2 0 0 1 0 5h-2M9 3v3M12.500 3v3"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const SHIELD = {
  interstate: '<path d="M4 4q8 3 16-1 8 4 16 1 4 24-16 34Q0 28 4 4z" fill="#1d4f9c" stroke="#fff" stroke-width="2"/><path d="M4.500 5q8 2.500 15.500-1 7.500 3.500 15.500 1l.4 7H4.100z" fill="#c0262d"/>',
  us: '<path d="M3 3h34v34H3z" fill="#10151c"/><path d="M8 7q6 2 12-1 6 3 12 1 4 6 1 12-1 11-13 16Q8 30 7 19 4 13 8 7z" fill="#fff"/>',
  bc: '<path d="M4 6h32v14q0 13-16 17Q4 33 4 20z" fill="#0b4a8f" stroke="#fff" stroke-width="2"/>',
  state: '<rect x="1.500" y="5" width="37" height="30" rx="14" fill="#fff" stroke="#10151c" stroke-width="1.500"/>',
};
const shield = (r) => `<span class="shield ${r.type}${r.type === "us" && String(r.num).length > 2 ? " three" : ""}" role="img" aria-label="${esc(r.label)}"><svg viewBox="0 0 40 40" preserveAspectRatio="none" aria-hidden="true">${SHIELD[r.type]}</svg><b aria-hidden="true">${esc(r.num)}</b></span>`;

// ---------- State ----------
let site, mountains = {}, order = [], m = null, live = null, cameras = null;
let best = null, area = null, home = false, trip = null, planTomorrow = false, runId = 0, nwsId = 0;
const D = () => live?.mountains?.[m.id] || {};
const WHO = () => m.roads?.name || "WSDOT", BOTH = () => (m.roads ? `WSDOT and ${m.roads.name}` : "WSDOT");
const passUrl = () => m.roads?.url || (m.pass ? `https://wsdot.com/travel/real-time/mountainpasses/${m.pass.slug}` : "https://wsdot.com/travel/real-time/map");
const getJson = async (url, opt) => { const r = await fetch(url, opt); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };

// ---------- Hero ----------
function ridge(points, lift, scale) {
  const w = 1000 / (points.length - 1);
  return `M0 220 ${points.map((p, i) => `L${(i * w).toFixed(1)} ${(220 - lift - p * scale).toFixed(1)}`).join(" ")} L1000 220Z`;
}
function drawRidges() {
  const r = m.ridge, back = [...r.slice(7), ...r.slice(0, 7)].reverse(), front = [...r.slice(12), ...r.slice(0, 12)];
  const svg = $("ridges");
  if (!svg.children.length) svg.innerHTML = "<path/><path/><path/>";
  [[back, 62, 1.25, "#1e3d5c"], [r, 34, 1.15, `color-mix(in srgb, ${m.accent} 24%, #17304a)`], [front, -4, 0.75, "#0b121c"]].forEach(([p, l, s, f], i) => {
    const path = svg.children[i];
    path.setAttribute("d", ridge(p, l, s)); path.style.d = `path("${ridge(p, l, s)}")`; path.style.fill = f;
  });
}
const flakes = { raf: 0, list: [] };
function snowfall() {
  cancelAnimationFrame(flakes.raf);
  const c = $("snowfall"), g = c.getContext("2d");
  c.width = c.clientWidth; c.height = c.clientHeight;
  if (calm.matches || !/snow/i.test(D().pass?.weather || "")) return;
  const heavy = /heav/i.test(D().pass.weather) ? 2 : 1;
  flakes.list = Array.from({ length: Math.min(150, Math.round(c.width / 13)) * heavy }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, r: 0.7 + Math.random() * 1.9, s: 14 + Math.random() * 26, w: Math.random() * 6.3 }));
  let last = performance.now();
  const step = (t) => {
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (scrollY < c.height && !document.hidden) {
      g.clearRect(0, 0, c.width, c.height); g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath();
      for (const f of flakes.list) {
        f.y += f.s * f.r * 0.6 * dt; f.x += Math.sin(t / 1400 + f.w) * 9 * dt;
        if (f.y > c.height) { f.y = -4; f.x = Math.random() * c.width; }
        g.moveTo(f.x, f.y); g.arc(f.x, f.y, f.r, 0, 6.3);
      }
      g.fill();
    }
    flakes.raf = requestAnimationFrame(step);
  };
  flakes.raf = requestAnimationFrame(step);
}
/** One mountain's card. With b, a place in the ranking, it says how it did. */
function mtnCard(id, b, i) {
  const x = mountains[id], d = live?.mountains?.[id], v = live ? L10.verdict(x, live) : { cls: "stale", word: "Loading" };
  const snow = L10.newSnow(d?.report), lifts = L10.liftState(d?.report), dark = d?.power?.state === "out" && !x.power.own;
  const road = d?.pass ? (L10.worstRestriction(d.pass).level ? L10.worstRestriction(d.pass).short : "No restriction posted") : x.pass ? "Road report missing" : "No WSDOT road report";
  return `<a class="peak${b?.out ? " far" : ""}" style="--c:${x.accent}" href="?m=${id}" data-m="${id}" ${id === m.id ? 'aria-current="page"' : ""}>
      <span class="peak-name">${shield(x.road)}${esc(x.name)}</span>
      <span class="peak-snow">${snow == null ? "–" : +snow.toFixed(1) + '"'}<small>${live && snow == null ? "see resort" : "new in 24h"}</small></span>
      <span class="call ${v.cls}">${esc(v.word)}</span>
      <span class="peak-info">${b ? `<b>${b.out ? esc(b.out) : `#${i + 1}, ${duration(b.min)}${b.ferry ? " with the ferry" : ""}`}</b>` : ""}<span>${live ? `${esc(road)}<br>${esc(lifts.text)}${dark ? `<br><em>${icon("bolt")}Power out at the lifts</em>` : ""}` : "&nbsp;<br>&nbsp;"}</span></span></a>`;
}
const myTop = () => L10.topFour(JSON.parse(store.get("mtc_top") || "null"), site.top, order);
function renderBoard() {
  const top = myTop(), rest = order.filter((id) => !top.includes(id)), here = rest.includes(m.id);
  $("board").innerHTML = top.map((id) => mtnCard(id)).join("");
  $("more-board").innerHTML = rest.map((id) => mtnCard(id)).join("");
  const snow = (id) => L10.newSnow(live?.mountains?.[id]?.report) ?? -1, deep = [...rest].sort((a, b) => snow(b) - snow(a))[0], most = snow(deep) > Math.max(...top.map(snow));
  $("more-count").textContent = `${rest.length} more mountains`;
  $("more-hint").textContent = here ? `Showing ${m.name}` : most ? `Most new snow: ${mountains[deep].name}, ${+snow(deep).toFixed(1)}"` : "";
  const opts = (ids) => ids.map((id) => `<option value="${id}">${esc(mountains[id].name)}</option>`).join("");
  $("mtn-switch").innerHTML = `<optgroup label="My top 4">${opts(top)}</optgroup><optgroup label="More mountains">${opts(rest)}</optgroup>`; $("mtn-switch").value = m.id;
}
function openTop() {
  const draw = () => {
    const top = myTop();
    $("top-spots").innerHTML = top.map((id, i) => `<label class="field"><span>Spot ${i + 1}</span><select data-spot="${i}">${order.map((o) => `<option value="${o}" ${o === id ? "selected" : ""}>${esc(mountains[o].name)}</option>`).join("")}</select></label>`).join("");
    $("top-reset").hidden = top.join() === site.top.join();
  };
  $("top-spots").onchange = (e) => { const i = +e.target.dataset.spot; store.set("mtc_top", JSON.stringify(L10.setSpot(myTop(), i, e.target.value))); draw(); renderBoard(); $("top-spots").querySelector(`[data-spot="${i}"]`).focus(); };
  $("top-reset").onclick = () => { store.set("mtc_top", "null"); draw(); renderBoard(); $("top-close").focus(); };
  draw(); $("top-box").showModal();
}

// ---------- Mountain panels ----------
function renderHead() {
  document.documentElement.style.setProperty("--accent", m.accent);
  document.title = `${m.name} · Mountain Trip Cameras`;
  $("shield").innerHTML = shield(m.road);
  $("mtn-name").textContent = m.resort;
  $("mtn-sub").textContent = `Up ${m.road.label}${L10.clockDiffers(m.clock) ? `. ${m.clock.note}` : ""}`;
  $("mtn-switch").value = m.id;
  $("quick").innerHTML = `<button type="button" class="small" id="alert-open">${icon("bell")}Get phone alerts</button>` + [[passUrl(), `${WHO()} report`], [m.links.report, "Resort report"], [m.links.parking, "Parking"], [m.links.webcams, "Webcams"], [`https://www.waze.com/live-map/directions?to=ll.${m.center[0]}%2C${m.center[1]}`, "Waze"]].filter(([u]) => u).map(([u, t]) => ext(u, t)).join("");
}
const utility = (id) => site.utilities[id] || {};
/** What the local utility says about the lifts. It never guesses why lifts are closed. */
function powerNote() {
  const p = D().power, u = utility(m.power.utility), map = u.url ? ext(u.url, `${u.short} outage map`) : "";
  if (m.power.own) return `<p class="meta power-ok">${icon("bolt")}${esc(m.power.own)}</p>`;
  if (!p) return "";
  if (p.state === "unknown") return `<p class="meta power-ok">${icon("bolt")}${esc(u.short)}’s outage feed didn’t load, so the power status is unknown. ${map}</p>`;
  const o = p.outages[0];
  if (p.state === "none") return `<p class="meta power-ok">${icon("bolt")}No outage within 5 miles of the lifts in ${esc(u.short)}’s feed.</p>`;
  const who = utility(o.utility), people = `${p.customers.toLocaleString()} customer${p.customers === 1 ? "" : "s"}`;
  if (p.state === "near") return `<p class="meta power-ok">${icon("bolt")}No outage at the lifts. The nearest is ${o.miles} miles away (${o.customers.toLocaleString()} customer${o.customers === 1 ? "" : "s"}, ${esc(who.short)}).</p>`;
  const n = L10.liftState(D().report).kind, eta = o.eta ? ` ${esc(who.short)}’s repair estimate is ${esc(o.eta)}.` : ` ${esc(who.short)} hasn’t given a repair time.`;
  return `<div class="power-out">${icon("bolt")}<div><strong>Power is out at the lifts</strong><p>${people} without power${o.since ? ` since ${esc(L10.sinceText(o.since))}` : ""}. Cause: ${esc((o.cause || "not given").toLowerCase())}.${eta}</p><p class="meta">${n === "open" ? "Some lifts are running anyway." : n === "none" ? "No lifts are running. We can’t confirm the outage is why." : ""} ${ext(who.url, `${who.short} outage map`)}</p></div></div>`;
}
const stat = (value, label, cls = "") => (value == null ? "" : `<div class="stat ${cls}"><b>${value}</b><span>${label}</span></div>`);

function renderReport() {
  const r = D().report, n = D().nwac, el = $("mtn-body");
  $("mtn-updated").textContent = r?.updatedText || (r?.updatedAt ? `${r.credit ? "Lifts checked" : "Updated"} ${stamp(r.updatedAt)}` : r ? "" : "Unavailable");
  const avy = n?.danger && n.level > 0 ? `<div class="stat"><b class="avy"><i style="background:${esc(n.color)}"></i>${esc(n.danger[0].toUpperCase() + n.danger.slice(1))} <small>${n.level}/5</small></b><span>Avalanche danger, ${esc(n.zone)}</span></div>` : "";
  if (!r) { el.innerHTML = `<div class="stats">${avy}</div>${powerNote()}<p class="callout">The resort’s report didn’t load in the last update. ${ext(m.links.report, "Open the resort report")}</p>`; return; }
  const snow = L10.newSnow(r), base = L10.baseDepth(r), st = L10.liftState(r);
  const old = st.kind === "old";
  const season = (r.snow || []).map((s) => parseFloat(s.season)).filter(Number.isFinite);
  const stats = [
    stat(snow == null ? null : `${+snow.toFixed(1)}"`, `new in 24 hours${r.metric?.h24 != null ? ` (${r.metric.h24} cm)` : ""}`, "hero"),
    stat(base && (base.min === base.max ? `${base.max}"` : `${base.min}–${base.max}"`), `base depth${r.metric?.base != null ? ` (${r.metric.base} cm)` : ""}`),
    stat(r.liftsTotal && !old ? `${r.liftsOpen}<small>/${r.liftsTotal}</small>` : r.liftsOpen && !old ? r.liftsOpen : null, (r.mode === "plan" ? "lifts planned today" : "lifts open") + (r.liftsOnHold ? `, ${r.liftsOnHold} on hold` : "")),
    stat(r.trailsOpen == null ? null : r.trailsTotal ? `${r.trailsOpen}<small>/${r.trailsTotal}</small>` : r.trailsOpen, "trails open"),
    r.posted && !old ? stat(esc(r.posted.status), r.posted.hours ? `today, ${esc(r.posted.hours)}` : "today") : "",
    stat(season.length ? `${Math.max(...season)}"` : null, "this season"),
    avy,
  ].join("");
  const areas = r.areas || [], sel = areas.find((a) => a.id === area) || areas[0];
  const tabs = areas.length > 1 ? `<div class="tabs" role="group" aria-label="Lift area">${areas.map((a) => `<button type="button" class="small" data-area="${esc(a.id)}" aria-pressed="${a === sel}">${esc(a.name)} ${a.liftsOpen}/${a.liftsTotal}</button>`).join("")}</div>` : sel ? '<div class="tabs"></div>' : "";
  const lifts = sel ? `<ul class="lifts">${sel.lifts.map((l) => {
    const c = /^(open|scheduled)$/i.test(l.status) ? "open" : /hold|delay/i.test(l.status) ? "hold" : "closed";
    return `<li><span><span class="dot ${c}"></span>${esc(l.name)}</span><span class="st">${esc(l.status)}${l.hours && c !== "closed" ? `<br>${esc(l.hours)}` : ""}</span></li>`;
  }).join("")}</ul>` : "";
  const note = r.note || [];
  let cut = 0, chars = 0;
  while (cut < note.length && chars < 140) chars += note[cut++].length; // skip past date-only lines
  el.innerHTML = `<div class="stats">${stats}</div>${powerNote()}
    ${r.alert ? `<p class="callout warn">${esc(r.alert)}</p>` : ""}
    ${old ? `<p class="callout warn">This report is from ${esc(r.planDate || r.asOf)}. Today’s isn’t posted yet, so check with the resort.</p>` : ""}
    ${r.conditions ? `<p class="note"><strong>Conditions:</strong> ${esc(r.conditions)}</p>` : ""}
    ${note.length ? `<div class="note">${note.slice(0, cut).map((p) => `<p>${esc(p)}</p>`).join("")}${note.length > cut ? `<div id="more" hidden>${note.slice(cut).map((p) => `<p>${esc(p)}</p>`).join("")}</div><button type="button" class="link" id="more-btn" aria-expanded="false">Read the full report</button>` : ""}</div>` : ""}
    ${tabs}${lifts}
    ${m.reportNote ? `<p class="meta" style="margin-top:.9rem">${esc(m.reportNote)} ${ext(m.links.report, "Open it")}</p>` : ""}${r.credit ? `<p class="meta" style="margin-top:.4rem">${ext(r.credit.url, r.credit.text)}</p>` : ""}`;
  $("more-btn")?.addEventListener("click", (e) => { const open = $("more").hidden; $("more").hidden = !open; e.target.textContent = open ? "Show less" : "Read the full report"; e.target.setAttribute("aria-expanded", open); });
  el.querySelectorAll("[data-area]").forEach((b) => b.addEventListener("click", () => { area = b.dataset.area; renderReport(); el.querySelector(`[data-area="${area}"]`)?.focus(); }));
}
function renderVerdict() {
  const v = L10.verdict(m, live);
  $("verdict").className = `verdict ${v.cls}`;
  $("verdict-word").textContent = v.word;
  $("verdict-line").textContent = v.line;
  $("verdict-reasons").innerHTML = v.reasons.map((r) => `<li class="s${r.sev}">${icon(r.icon)}${esc(r.text)}</li>`).join("");
  $("verdict-meta").innerHTML = `${live?.generatedAt ? `Checked ${stamp(live.generatedAt)}. ` : ""}Unofficial: ${ext(passUrl(), `see the ${WHO()} report`)} before you drive.`;
}
function renderPass() {
  const p = D().pass;
  $("pass-h").textContent = m.pass?.name || `${m.road.label} road report`;
  if (!m.pass) { $("pass-updated").textContent = ""; $("pass-body").innerHTML = `<p>WSDOT doesn’t publish a pass report for this road. Enter your address to see alerts and cameras on your route, and carry chains. ${ext(passUrl(), "WSDOT travel map")}</p>`; return; }
  $("pass-updated").textContent = p?.updatedAt ? `${WHO()} ${stamp(p.updatedAt)}` : p ? "" : "Unavailable";
  if (!p) { $("pass-body").innerHTML = `<p>The pass report didn’t load in the last update. ${ext(passUrl(), `Open it at ${WHO()}`)}</p>`; return; }
  const sides = [p.one, p.two].filter((s) => s?.text), same = sides.length === 2 && sides[0].text === sides[1].text;
  const rule = (label, text) => `<div class="rule s${L10.restriction(text).sev}"><strong>${esc(label)}</strong>${esc(text)}</div>`;
  const rules = !sides.length ? "<p>No restriction posted.</p>" : same ? rule("Both directions", sides[0].text) : sides.map((s) => rule(s.dir || "Travel", s.text)).join("");
  const tt = m.corridor ? (live.travelTimes || []).filter((t) => [m.corridor.upId, m.corridor.downId].includes(t.id)) : [];
  const next = (p.snowfall || []).filter((f) => new Date(f.end) > Date.now()), sum = next.reduce((a, f) => a + f.inches, 0), peak = Math.max(1, ...next.map((f) => f.inches));
  $("pass-body").innerHTML = `<div class="road-top">${p.temperatureF != null ? `<b>${p.temperatureF}°F</b>` : ""}<span>${[p.weather, p.roadCondition].filter(Boolean).map(esc).join("<br>")}</span></div>${rules}
    ${tt.length ? `<ul class="chips">${tt.map((t) => { const d = (t.currentMin ?? 0) - (t.averageMin ?? 0); return `<li><span>${esc(t.route)}</span><span class="${d >= 10 ? "bad" : "good"}">${t.currentMin} min${d >= 5 ? ` (+${d})` : ""}</span></li>`; }).join("")}</ul>` : ""}
    ${next.length && sum >= 0.5 ? `<div style="margin-top:.9rem"><span class="meta">Snow forecast at the pass through ${esc(stamp(next.at(-1).end))}: about ${Math.round(sum)}"</span><div class="bars" role="img" aria-label="Forecast snowfall by six-hour period: ${next.map((f) => f.inches + " in").join(", ")}">${next.map((f) => `<i style="height:${Math.round((f.inches / peak) * 100)}%" title="${esc(stamp(f.start))}: ${f.inches} in"></i>`).join("")}</div></div>` : ""}`;
}
async function renderWeather() {
  const id = ++nwsId, [lat, lon] = m.center, page = `https://forecast.weather.gov/MapClick.php?lat=${lat}&lon=${lon}`;
  $("wx-body").innerHTML = '<div class="skel"></div>'; $("wx-updated").textContent = "Loading…";
  $("wx-h").textContent = m.wx ? "Mountain forecast" : "NOAA mountain forecast";
  if (m.wx) return renderWeatherAbroad(id, lat, lon);
  try {
    const opt = { headers: { Accept: "application/geo+json" } };
    const [fc, al] = await Promise.all([getJson(`https://api.weather.gov/gridpoints/${m.nws.grid}/forecast`, opt), getJson(`https://api.weather.gov/alerts/active?point=${lat},${lon}`, opt).catch(() => null)]);
    if (id !== nwsId) return;
    const p = fc.properties, ft = Math.round((p.elevation?.value * 3.28084) / 100) * 100;
    $("wx-updated").textContent = `${ft ? `Near ${ft.toLocaleString()} ft, ` : ""}${stamp(p.updateTime || p.generatedAt)}`;
    $("wx-body").innerHTML = (al?.features || []).slice(0, 2).map(({ properties: a }) => `<p class="nws"><strong>${esc(a.event)}.</strong> ${esc(a.headline || "")}</p>`).join("") +
      `<div class="wx">${p.periods.slice(0, 3).map((x) => `<div><span class="n">${esc(x.name)}</span><b>${x.temperature}°${esc(x.temperatureUnit)}</b><span>${esc(x.shortForecast)}</span><span>Wind ${esc(x.windSpeed)}</span></div>`).join("")}</div>${al ? "" : '<p class="meta" style="margin-top:.7rem">Weather alerts didn’t load.</p>'}`;
  } catch {
    if (id !== nwsId) return;
    $("wx-updated").textContent = "Unavailable";
    $("wx-body").innerHTML = `<p>The NOAA forecast didn’t load. ${ext(page, "Open it at weather.gov")}</p>`;
  }
}
const WMO = [[0, "Clear"], [1, "Mostly clear"], [2, "Partly cloudy"], [3, "Cloudy"], [45, "Fog"], [51, "Drizzle"], [56, "Freezing drizzle"], [61, "Rain"], [66, "Freezing rain"], [71, "Light snow"], [73, "Snow"], [75, "Heavy snow"], [77, "Snow grains"], [80, "Rain showers"], [85, "Snow showers"], [86, "Heavy snow showers"], [95, "Thunderstorms"]];
/** Outside the U.S., NOAA has no forecast: Open-Meteo gives the numbers and Environment Canada the warnings. */
async function renderWeatherAbroad(id, lat, lon) {
  try {
    const q = `latitude=${lat}&longitude=${lon}&elevation=${m.wx.elevationM}&daily=weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,wind_speed_10m_max&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=America%2FLos_Angeles&forecast_days=3`;
    const [fc, al] = await Promise.all([getJson(`https://api.open-meteo.com/v1/forecast?${q}`), getJson(`https://api.weather.gc.ca/collections/weather-alerts/items?f=json&bbox=${lon - 0.01},${lat - 0.01},${lon + 0.01},${lat + 0.01}`).catch(() => null)]);
    if (id !== nwsId) return;
    const d = fc.daily, sky = (c) => WMO.filter(([k]) => k <= c).at(-1)?.[1] || "", seen = new Set();
    const now = (al?.features || []).map((f) => f.properties).filter((a) => (!a.expiration_datetime || new Date(a.expiration_datetime) > Date.now()) && !/ended|cancel/i.test(a.status_en || "") && !seen.has(a.alert_name_en) && seen.add(a.alert_name_en));
    $("wx-updated").textContent = `Near ${(Math.round((m.wx.elevationM * 3.28084) / 100) * 100).toLocaleString()} ft`;
    $("wx-body").innerHTML = now.slice(0, 2).map((a) => `<p class="nws"><strong>${esc(a.alert_name_en.replace(/^\w/, (x) => x.toUpperCase()))}</strong> from Environment Canada</p>`).join("") +
      `<div class="wx">${d.time.map((t, i) => `<div><span class="n">${i ? new Date(`${t}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }) : "Today"}</span><b>${Math.round(d.temperature_2m_max[i])}°F</b><span>${esc(sky(d.weather_code[i]))}, low ${Math.round(d.temperature_2m_min[i])}°</span><span>${d.snowfall_sum[i] >= 0.5 ? `About ${Math.round(d.snowfall_sum[i])}" of snow` : "Little or no snow"}</span><span>Wind to ${Math.round(d.wind_speed_10m_max[i])} mph</span></div>`).join("")}</div><p class="meta" style="margin-top:.7rem">${ext("https://open-meteo.com/", "Open-Meteo")} forecast.${al ? "" : " Weather alerts didn’t load."}</p>`;
  } catch {
    if (id !== nwsId) return;
    $("wx-updated").textContent = "Unavailable";
    $("wx-body").innerHTML = `<p>The forecast didn’t load. ${ext(m.wx.url, "Open Environment Canada")}</p>`;
  }
}
function camCard({ head, frame, foot = "", id = "" }) { return `<article class="cam" ${id && `id="${id}"`}><div class="cam-head">${head}</div><div class="frame">${frame}</div>${foot && `<div class="cam-foot">${foot}</div>`}</article>`; }
const offline = "this.replaceWith(Object.assign(document.createElement('div'),{className:'off',textContent:'Camera image unavailable'}))";
function renderResortCams() {
  const w = m.webcams, el = $("resort-cams"), ids = D().youtubeIds || {};
  $("cams-hint").textContent = w.cams.some((c) => c.embed || c.kind === "youtube") ? "Tap a camera to load its live stream" : w.cams.length ? "Latest stills. Tap one for the resort’s own camera page" : "";
  if (!w.cams.length) { el.innerHTML = `<p class="empty">${esc(w.none)}</p>`; return; }
  const ghost = `<svg class="ridge" viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden="true"><path fill="${m.accent}" d="${ridge(m.ridge, 10, 1.7)}"/></svg>`;
  el.innerHTML = w.cams.map((c, i) => {
    const yt = c.kind === "youtube" && (ids[c.id] || c.youtube_id);
    const still = yt ? `https://i.ytimg.com/vi/${encodeURIComponent(yt)}/hqdefault.jpg` : c.snapshot;
    const page = yt ? `https://www.youtube.com/watch?v=${encodeURIComponent(yt)}` : c.link || m.links.webcams;
    const go = c.kind === "link" ? `<a class="btn play" href="${esc(c.link)}" target="_blank" rel="noopener">${esc(c.action || "Open the resort’s camera page")}</a>` : `<button type="button" class="play" data-cam="${i}">Load live stream</button>`;
    return camCard({ head: `<h4>${esc(c.name)}</h4><span class="meta">${esc(c.tag)}</span>`, frame: `${ghost}${still ? `<img src="${esc(still)}" alt="" loading="lazy" onerror="this.remove()">` : ""}${go}`, foot: `<span>${esc(w.credit)}</span>${ext(page, yt ? "Open on YouTube" : "Open on resort site")}` });
  }).join("");
  el.querySelectorAll("[data-cam]").forEach((b) => b.addEventListener("click", () => {
    const c = w.cams[b.dataset.cam], yt = ids[c.id] || c.youtube_id, f = document.createElement("iframe");
    f.src = c.embed ? c.embed + (c.kind === "youtube" ? "?autoplay=1&mute=1&playsinline=1" : "") : `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&mute=1&playsinline=1`;
    f.title = c.name; f.allow = "autoplay; fullscreen; picture-in-picture"; f.allowFullscreen = true;
    b.closest(".frame").replaceChildren(f);
  }));
}
function renderEssentials() {
  const card = (t, body, foot) => `<div class="card"><h4>${esc(t)}</h4>${body.map((b) => `<p>${esc(b)}</p>`).join("")}${foot}</div>`;
  $("chain-summary").innerHTML = `${esc(m.chains.summary)}${m.chains.map ? ` ${ext(m.chains.map, m.chains.mapName || "WSDOT chain-up map")}` : ""}`;
  document.querySelector(".essentials table").hidden = Boolean(m.roads);
  $("chain-zones").innerHTML = m.chains.zones.map((z) => card(z.name, [z.note], `<button type="button" class="small" data-pin="chain:${z.id}">Show on map</button>`)).join("");
  $("rent-sum").textContent = `Ski and board rentals, ${m.rentals.span}`;
  $("rentals").innerHTML = m.rentals.shops.map((s) => card(s.name, [s.address, s.note], `<div class="actions">${ext(s.url, "Shop website", "btn small")}<button type="button" class="small" data-pin="rental:${s.id}">Show on map</button></div>`)).join("");
  const n = D().nwac;
  $("info-cards").innerHTML = card(m.parking.title, m.parking.body, ext(m.links.parking, m.parking.link)) +
    (!m.nwac ? card("Avalanche danger", ["The Northwest Avalanche Center doesn’t forecast this area. Stay inside the ski area boundary unless you have local information."], "") : card(`Avalanche danger, ${m.nwac.zone}`, [n?.danger && n.level > 0 ? `${n.danger[0].toUpperCase() + n.danger.slice(1)} (${n.level} of 5). ${n.advice || ""}` : "No rating loaded. Check the forecast before leaving the ski area boundary."], ext(m.nwac.url || `https://nwac.us/forecasts/avalanche/${m.nwac.slug}`, m.nwac.link || "NWAC forecast"))) +
    m.extras.map((x) => card(x.title, [x.body], ext(x.url, x.link))).join("");
}

// ---------- Map ----------
let map, base, layers = {}, mode = "mountain";
const pins = new Map(), poiKey = {};
const TOGGLES = [["cams", "Cameras", 1], ["alerts", "Alerts", 1], ["power", "Outages", 1], ["chain", "Chain-up", 1], ["rental", "Rentals", 0], ["fuel", "Gas and EV", 0], ["coffee", "Coffee", 0]];
const pin = (cls, html, size = 26) => L.divIcon({ className: "", html: `<div class="pin ${cls}">${html}</div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
function initMap() {
  map = L.map("map", { scrollWheelZoom: false }).setView(m.center, m.zoom);
  const osm = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  base = {
    route: [L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: osm, maxZoom: 18 })],
    mountain: [L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", { attribution: `${osm}, SRTM | &copy; <a href="https://opentopomap.org">OpenTopoMap</a>`, maxZoom: 17 }), L.tileLayer("https://tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png", { attribution: '&copy; <a href="https://www.opensnowmap.org">OpenSnowMap</a>', maxZoom: 18 })],
  };
  layers.route = L.layerGroup().addTo(map);
  $("toggles").innerHTML = TOGGLES.map(([k, t, on]) => `<label><input type="checkbox" data-layer="${k}" ${on ? "checked" : ""}>${t}</label>`).join("");
  for (const [k, , on] of TOGGLES) { layers[k] = L.layerGroup(); if (on) layers[k].addTo(map); }
  $("toggles").addEventListener("change", (e) => { const k = e.target.dataset.layer; if (e.target.checked) { layers[k].addTo(map); if (k === "fuel" || k === "coffee") loadPoi(k); } else map.removeLayer(layers[k]); });
  $("mode-route").addEventListener("click", () => setMode("route"));
  $("mode-mountain").addEventListener("click", () => setMode("mountain"));
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-pin]"); if (b) showPin(b.dataset.pin); });
}
/** With no trip planned, the map shows the outage at the lifts. */
function mapPower() {
  if (trip) return;
  layers.power.clearLayers();
  for (const o of D().power?.outages || []) {
    const html = `<strong>Power outage, ${esc(o.area)}</strong><p>${o.customers.toLocaleString()} customer${o.customers === 1 ? "" : "s"}${o.since ? `, since ${esc(L10.sinceText(o.since))}` : ""}</p>${ext(utility(o.utility).url, `${utility(o.utility).short} outage map`)}`;
    if (o.poly) L.polygon(o.poly, { color: "#facc15", weight: 2, fillOpacity: 0.14 }).bindPopup(html).addTo(layers.power);
    L.marker([o.lat, o.lon], { icon: pin("power", icon("bolt"), 24), title: "Power outage" }).bindPopup(html, { maxWidth: 270 }).addTo(layers.power);
  }
}
function setMode(next, move = true) {
  mode = next;
  for (const k of ["route", "mountain"]) { base[k].forEach((l) => (k === next ? l.addTo(map) : map.removeLayer(l))); $(`mode-${k}`).setAttribute("aria-pressed", k === next); }
  base[next].forEach((l) => l.bringToFront());
  if (!move) return;
  if (next === "mountain") map.setView(m.center, m.zoom);
  else if (trip) map.fitBounds(trip.bounds, { padding: [30, 30] });
  else map.setView(m.center, 10);
}
function showPin(key) {
  const p = pins.get(key), layer = key.split(":")[0];
  if (!p) return;
  const box = document.querySelector(`[data-layer="${layer}"]`);
  if (box && !box.checked) { box.checked = true; layers[layer].addTo(map); }
  setMode("route", false);
  $("map-panel").scrollIntoView({ block: "center" });
  map.setView(p.getLatLng(), 12); p.openPopup();
}
function mark(layer, id, x, ic, html) { const p = L.marker([x.lat, x.lon], { icon: ic, title: x.name || x.t || "" }).bindPopup(html, { maxWidth: 270 }).addTo(layers[layer]); pins.set(`${layer}:${id}`, p); return p; }
function mapMountain() {
  Object.values(layers).forEach((l) => l.clearLayers()); pins.clear(); delete poiKey.fuel; delete poiKey.coffee;
  document.querySelectorAll('[data-layer="fuel"],[data-layer="coffee"]').forEach((b) => { b.checked = false; map.removeLayer(layers[b.dataset.layer]); });
  $("poi-status").textContent = "";
  m.chains.zones.forEach((z) => mark("chain", z.id, z, pin("chain", icon("chain")), `<strong>${esc(z.name)}</strong><p>${esc(z.note)}</p>`));
  m.rentals.shops.forEach((s) => mark("rental", s.id, s, pin("rental", icon("ski")), `<strong>${esc(s.name)}</strong><p>${esc(s.address)}</p>${ext(s.url, "Shop website")}`));
  $("jumps").innerHTML = m.jumps.map((j, i) => `<button type="button" class="small" data-jump="${i}">${esc(j.name)}</button>`).join("") + (m.links.maps ? ext(m.links.maps, "Official trail map", "btn small") : "");
  $("jumps").querySelectorAll("[data-jump]").forEach((b) => b.addEventListener("click", () => { const j = m.jumps[b.dataset.jump], d = j.dest ? m.destinations.find((x) => x.id === j.dest) : j; setMode("mountain", false); map.setView([d.lat, d.lon], d.zoom || 15); }));
  setMode("mountain");
}
async function loadPoi(kind) {
  const line = trip?.route, id = m.id;
  const b = line ? L10.bbox(line, 0.02) : { s: m.center[0] - 0.35, n: m.center[0] + 0.35, w: m.center[1] - 0.6, e: m.center[1] + 0.3 };
  const box = [b.s, b.w, b.n, b.e].map((n) => n.toFixed(4)).join(","), key = id + box, say = (t) => { $("poi-status").textContent = t; };
  if (poiKey[kind] === key) return;
  say(kind === "fuel" ? "Finding gas and EV stops…" : "Finding coffee and bakeries…");
  const q = (kind === "fuel" ? ['"amenity"="fuel"', '"amenity"="charging_station"'] : ['"amenity"="cafe"', '"shop"="coffee"', '"shop"="bakery"']).map((t) => `node[${t}](${box});`).join("");
  for (const host of ["https://overpass-api.de", "https://overpass.private.coffee"]) {
    try {
      const j = await getJson(`${host}/api/interpreter`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(`[out:json][timeout:15];(${q});out body 1500;`), signal: AbortSignal.timeout(18000) });
      if (m.id !== id) return;
      const near = j.elements.filter((x) => x.lat && (!line || L10.nearRoute(x.lon, x.lat, line, trip.cum).distance <= 1));
      layers[kind].clearLayers();
      near.slice(0, 250).forEach((x, i) => { const ev = x.tags?.amenity === "charging_station", name = x.tags?.name || x.tags?.brand || x.tags?.operator || (ev ? "EV charger" : kind === "fuel" ? "Gas station" : "Coffee"); mark(kind, i, { ...x, name }, pin(kind, icon(kind === "coffee" ? "cup" : ev ? "bolt" : "fuel"), 24), `<strong>${esc(name)}</strong><p>${ev ? "EV charging" : kind === "fuel" ? "Gas" : "Coffee or bakery"}${x.tags?.opening_hours ? `<br>${esc(x.tags.opening_hours)}` : ""}</p>`); });
      poiKey[kind] = key;
      return say(`${Math.min(250, near.length)} ${kind === "fuel" ? "gas and EV stops" : "coffee stops"} ${line ? "within a mile of your route" : "in this area"}.`);
    } catch { /* try the next server */ }
  }
  if (m.id === id) say(`The map service is busy, so try again in a minute.${kind === "fuel" && m.gasNote ? ` Last services: ${m.gasNote}.` : ""}`);
}

// ---------- Trip ----------
const say = (t, bad = false) => { $("status").textContent = t; $("status").classList.toggle("error", bad); };
async function geocode(q) {
  const ask = (c) => getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=${c}&q=${encodeURIComponent(q)}`).catch(() => { throw new Error("The address lookup didn’t answer. Try again in a minute."); });
  const order = /\b(b\.?c\.?|british columbia|alberta|canada|[a-z]\d[a-z] ?\d[a-z]\d)\b/i.test(q) ? ["ca", "us"] : ["us", "ca"];
  for (const country of order) { const r = await ask(country); if (r.length) return { lat: +r[0].lat, lon: +r[0].lon, name: r[0].display_name, country }; }
  throw new Error("Couldn’t find that address. Add the city, state or province, and ZIP or postal code.");
}
async function drive(a, b, via = [], steps = false) {
  const j = await getJson(`https://router.project-osrm.org/route/v1/driving/${[a, ...via, b].map((p) => `${p.lon},${p.lat}`).join(";")}?overview=full&geometries=geojson${steps ? "&steps=true" : ""}`).catch(() => { throw new Error("The route planner didn’t answer. Try again in a minute."); });
  if (!j.routes?.length) throw new Error("No driving route found from there.");
  const boats = steps ? j.routes[0].legs.flatMap((l) => l.steps).filter((s) => s.mode === "ferry") : [];
  return { line: j.routes[0].geometry.coordinates, min: j.routes[0].duration / 60, miles: j.routes[0].distance / 1609.344, boats };
}
/** Steers around passes that are shut for the season, which the route planner may still use. */
async function openRoads(a, b, steps) {
  const shut = (site.closures || []).filter((c) => live?.closures?.[c.id] ?? L10.closedSeason()), hits = (r) => shut.filter((c) => L10.nearRoute(c.lon, c.lat, r.line, L10.cumulative(r.line)).distance <= 1);
  const first = await drive(a, b, [], steps), bad = hits(first);
  if (!bad.length) return first;
  const names = [...new Set(bad.map((c) => c.name))], list = names.join(" and "), are = names.length > 1 ? "are" : "is";
  const tries = await Promise.all(bad[0].detours.map((v) => drive(a, b, home ? [...v].reverse() : v, steps).catch(() => null)));
  const best = tries.filter((r) => r && !hits(r).length).sort((x, y) => x.min - y.min)[0];
  return best ? { ...best, detour: `${list} ${are} closed for the season, so this route goes around.` } : { ...first, detour: `Warning: this route uses ${list}, which ${are} closed for the season. Plan another way.` };
}
/** Trips to an island: drive to the terminal, sail, drive the rest. Compares the crossings listed for that mountain. */
async function plan(a, b) {
  const direct = await openRoads(a, b, Boolean(m.ferry));
  if (!m.ferry || !direct.boats.length) return direct;
  const own = { name: direct.boats.length > 1 ? `${direct.boats.length} ferries` : "one ferry", minutes: direct.boats.reduce((s, x) => s + x.duration / 60, 0) };
  const options = [{ ...direct, ferry: own, cost: direct.min + 60 * (direct.boats.length - 1) }];
  await Promise.all(m.ferry.crossings.map(async (c) => {
    const [near, far] = home ? [c.island, c.mainland] : [c.mainland, c.island];
    const legs = await Promise.all([openRoads(a, near, true), drive(far, b)]).catch(() => null);
    if (!legs || legs[0].boats.length) return; // needs another ferry just to reach the terminal
    options.push({ line: [...legs[0].line, ...legs[1].line], min: legs[0].min + legs[1].min + c.minutes, cost: legs[0].min + legs[1].min + c.minutes, miles: legs[0].miles + legs[1].miles, detour: legs[0].detour, ferry: { name: c.name, minutes: c.minutes, lat: (near.lat + far.lat) / 2, lon: (near.lon + far.lon) / 2 } });
  }));
  const best = options.sort((x, y) => x.cost - y.cost)[0];
  return { ...best, ferry: { ...best.ferry, checkIn: m.ferry.checkIn, wait: m.ferry.wait } };
}
const estimateTrip = () => L10.estimate({ m, live, routeMin: trip.min, route: trip.route, cum: trip.cum, alerts: trip.alerts, home: trip.home, ferry: trip.ferry, border: trip.border, detour: trip.detour });
async function runTrip() {
  const id = ++runId, mtn = m, goingHome = home, address = $("address").value.trim(), dest = m.destinations.find((d) => d.id === $("destination").value) || m.destinations[0];
  if (!address) return;
  stopRide(); $("go").disabled = true; say("Finding your address and route…");
  try {
    const me = await geocode(address), from = goingHome ? dest : me, to = goingHome ? { ...me, name: "home" } : dest;
    const r = await plan(from, to);
    cameras ??= await getJson("data/cameras.json").catch(() => null);
    if (id !== runId || mtn !== m) return;
    const cum = L10.cumulative(r.line), total = cum.at(-1);
    const { items: cams, radius } = L10.alongRoute(cameras || [], r.line, cum, [0.35, 0.75, 1.5], 3);
    const alerts = L10.alongRoute(live?.roadAlerts || [], r.line, cum, [1]).items;
    const out = L10.alongRoute(live?.outages || [], r.line, cum, [2.5]).items.sort((a, b) => b.customers - a.customers);
    trip = { route: r.line, cum, total, min: r.min, miles: r.miles, from, to, dest, home: goingHome, ferry: r.ferry, detour: r.detour, border: me.country !== (m.country || "us"), cams, radius, alerts, out, stamp: Date.now(), bounds: L.latLngBounds(r.line.map(([x, y]) => [y, x])) };
    trip.est = estimateTrip();
    renderTrip();
    say(`${cams.length} ${m.roads ? "road" : "WSDOT"} cameras, ${alerts.length} road alert${alerts.length === 1 ? "" : "s"} and ${out.length} power outage${out.length === 1 ? "" : "s"} on your ${r.miles.toFixed(0)}-mile drive ${goingHome ? "home" : `to ${dest.name}`}.${cameras ? "" : " The camera list didn’t load, so try again in a minute."}`);
  } catch (e) {
    if (id === runId) say(e.message || "Something went wrong. Try again.", true);
  } finally { if (id === runId) $("go").disabled = false; }
}
function clearTrip() { runId++; stopRide(); trip = null;  $("go").disabled = false; say(""); for (const k of ["eta", "checks", "alerts", "route"]) $(k).hidden = true; $("map-h").textContent = `${m.name} map`; renderLeave(); }
const imgUrl = (c) => `${c.u}${c.u.includes("?") ? "&" : "?"}t=${trip.stamp}`;
const mi = (n) => `<span class="mile">Mile<br>${Math.round(n)}</span>`;

function renderTrip() {
  const t = trip, e = t.est;
  $("eta").hidden = false;
  $("eta-miles").textContent = `${t.miles.toFixed(0)} miles`;
  $("eta-time").textContent = e.range ? `${duration(e.lo)} to ${duration(e.hi)}` : `About ${duration(e.lo)}`;
  const now = Date.now(), at = (x) => clock(new Date(now + x * 60000));
  $("eta-arrive").textContent = e.range ? `Leave now and arrive between ${at(e.lo)} and ${at(e.hi)}.` : `Leave now and arrive about ${at(e.lo)}.`;
  $("eta-notes").innerHTML = [e.basis.join(". ") + ".", ...e.notes].map((n) => `<li>${esc(n)}</li>`).join("");
  $("eta-maps").href = `https://www.google.com/maps/dir/?api=1&origin=${t.from.lat},${t.from.lon}&destination=${t.to.lat},${t.to.lon}&travelmode=driving`;
  renderLeave();

  const n = (f) => t.alerts.filter(f).length, crash = n((a) => a.isCrash), closed = n((a) => a.isClosure || a.roadClosed), police = n((a) => a.isPolice), cust = t.out.reduce((s, o) => s + o.customers, 0);
  const known = live?.roadAlerts != null && (!m.roads || live.abroadOk !== false), pse = live?.outages != null, card = (cls, big, small) => `<div class="check ${cls}"><b>${big}</b><span>${small}</span></div>`;
  $("checks").hidden = false;
  $("checks").innerHTML =
    card(crash ? "bad" : "", !known ? "Unknown" : crash ? `${crash} crash${crash === 1 ? "" : "es"}` : "No crashes", known ? `reported by ${BOTH()} within a mile of your route` : `${BOTH()} alerts didn’t all load`) +
    card(closed ? "bad" : t.alerts.length ? "warn" : "", !known ? "Unknown" : closed ? `${closed} closure${closed === 1 ? "" : "s"}` : `${t.alerts.length} other alert${t.alerts.length === 1 ? "" : "s"}`, "road work, restrictions and closures") +
    card(police ? "warn" : "", !known ? "Unknown" : police ? `${police} police alert${police === 1 ? "" : "s"}` : "No police activity", `police incidents ${BOTH()} posted`) +
    card(t.out.length ? "warn" : "", !pse ? "Unknown" : t.out.length ? `${t.out.length} power outage${t.out.length === 1 ? "" : "s"}` : "No outages listed", `${pse && t.out.length ? `${cust.toLocaleString()} customers within 2.5 miles. ` : ""}${[...new Set([...t.out.map((o) => o.utility), m.power.utility, ...(m.power.also || []), ...(m.roads ? [] : ["pse"])])].slice(0, 3).map((u) => ext(utility(u).url, `${utility(u).short} map`)).join(" · ")}`);

  $("map-h").textContent = t.home ? `Drive home from ${t.dest.name}` : `Drive to ${t.dest.name}`;
  for (const k of ["route", "cams", "alerts", "power"]) layers[k].clearLayers();
  const ll = t.route.map(([x, y]) => [y, x]);
  L.polyline(ll, { color: "#08111b", weight: 9, opacity: 0.55 }).addTo(layers.route);
  L.polyline(ll, { color: m.accent, weight: 5 }).addTo(layers.route);
  for (const [p, c] of [[t.from, "#22c55e"], [t.to, "#ef4444"]]) L.circleMarker([p.lat, p.lon], { radius: 8, color: "#fff", weight: 2, fillColor: c, fillOpacity: 1 }).bindPopup(esc(p.name)).addTo(layers.route);
  t.cams.forEach((c, i) => mark("cams", i, c, t.cams.length > 45 ? pin("mini", "", 13) : pin("", i + 1), `<strong>${esc(c.t)}</strong><p>Mile ${c.along.toFixed(0)} of your drive</p><img src="${esc(imgUrl(c))}" alt="">`));
  t.alerts.forEach((a, i) => mark("alerts", i, a, pin(pinCls(a), "!"), `<strong>${esc(a.road)} ${esc(kindName(a))}</strong><p>${esc(a.headline)}</p>`));
  t.out.slice(0, 80).forEach((o, i) => mark("power", i, o, pin("power", icon("bolt"), 24), `<strong>Power outage, ${esc(o.area)}</strong><p>${o.customers.toLocaleString()} customers${o.eta ? `<br>Estimated fix: ${esc(o.eta)}` : ""}</p>`));
  setMode("route");

  const areas = new Map();
  for (const o of t.out) { const g = areas.get(o.area) || { area: o.area, n: 0, c: 0, along: o.along }; g.n++; g.c += o.customers; g.along = Math.min(g.along, o.along); areas.set(o.area, g); }
  $("alerts").hidden = !t.alerts.length && !t.out.length;
  $("alerts-hint").textContent = `Road alerts within 1 mile, outages within 2.5 miles, from ${stamp(live?.generatedAt)}`;
  $("alerts-list").innerHTML = t.alerts.map((a, i) => `<div class="alert ${a.kind}"><div class="alert-top"><b>${esc(kindName(a))}</b><span class="meta">${esc(a.road)}, mile ${a.along.toFixed(0)}</span></div><p>${esc(a.headline)}</p><button type="button" class="small" data-pin="alerts:${i}">Show on map</button></div>`).join("") +
    [...areas.values()].sort((a, b) => b.c - a.c).slice(0, 4).map((g) => `<div class="alert power"><div class="alert-top"><b>Power outage</b><span class="meta">near mile ${g.along.toFixed(0)}</span></div><p>${esc(g.area)}: ${g.n} outage${g.n === 1 ? "" : "s"}, about ${g.c.toLocaleString()} customers. Watch for dark traffic signals.</p></div>`).join("");
  renderCams();
}
const kindName = (a) => (a.isCrash ? "Crash" : a.isClosure || a.roadClosed ? "Closure" : a.isPolice ? "Police activity" : a.isRestriction ? "Restriction" : a.kind === "construction" ? "Road work" : a.category || "Alert");
const pinCls = (a) => (a.isCrash ? "crash" : a.isClosure || a.roadClosed ? "closure" : a.isPolice ? "police" : "warn");

function renderCams() {
  const t = trip;
  $("route").hidden = false;
  $("route-h").textContent = `${t.cams.length} camera${t.cams.length === 1 ? "" : "s"} on your drive`;
  $("ride").hidden = !t.cams.length;
  const FIRST = 9, cut = t.showAll || t.cams.length <= FIRST + 3 ? t.cams.length : FIRST;
  $("route-cams").innerHTML = t.cams.length ? t.cams.slice(0, cut).map((c, i) => camCard({ id: `cam-${i}`, head: `${mi(c.along)}<h4>${esc(c.t)}</h4><button type="button" class="small" data-pin="cams:${i}">Map</button>`, frame: `<img src="${esc(imgUrl(c))}" alt="${esc(c.t)}" loading="lazy" onerror="${offline}">` })).join("") + (cut < t.cams.length ? `<button type="button" class="more" id="all-cams">Show all ${t.cams.length} cameras</button>` : "") : '<p class="empty">No road cameras on this route.</p>';
  $("all-cams")?.addEventListener("click", () => { t.showAll = true; const i = ride.i; renderCams(); showRide(i); $(`cam-${FIRST}`)?.querySelector("button")?.focus({ preventScroll: true }); });
  if (!t.cams.length) return;
  const pct = (x) => `${((x / t.total) * 100).toFixed(2)}%`, gap = L10.cameraGap(t.cams, t.total), sea = t.ferry?.lat ? L10.nearRoute(t.ferry.lon, t.ferry.lat, t.route, t.cum).along : -1;
  $("ribbon").classList.toggle("dense", t.cams.length > 32);
  $("ribbon").innerHTML = (gap ? `<div class="none" style="left:${pct(gap.from)};width:${pct(gap.miles)}"></div>` : "") +
    t.cams.map((c, i) => `<button type="button" style="left:${pct(c.along)}" data-ride="${i}" aria-label="Camera ${i + 1}: ${esc(c.t)}"></button>`).join("") +
    t.alerts.filter((a) => a.isCrash || a.isClosure || a.roadClosed).slice(0, 12).map((a) => `<div class="mark" style="left:${pct(a.along)}" title="${esc(a.headline)}"><div class="pin ${pinCls(a)}">!</div></div>`).join("") +
    `<span class="end">${t.home ? esc(m.name) : "Home"}</span><span class="end r">${t.home ? "Home" : esc(m.name)}, ${t.total.toFixed(0)} mi</span>`;
  $("gap").textContent = gap ? `No road cameras for ${gap.last ? "the last" : "a stretch of"} ${Math.round(gap.miles)} miles${gap.last ? "" : `, from mile ${Math.round(gap.from)}`}${t.ferry && sea >= gap.from && sea <= gap.to ? ", which includes the ferry crossing" : ""}.${gap.last && !t.home ? " Use the road report and forecast above for that part." : ""}` : "";
  ride.i = 0; showRide(0);
}
const ride = { i: 0, timer: 0 };
function showRide(i) {
  if (!trip?.cams.length) return;
  ride.i = (i + trip.cams.length) % trip.cams.length;
  const c = trip.cams[ride.i], img = $("ride-img");
  img.src = imgUrl(c); img.alt = c.t;
  $("ride-mile").innerHTML = `Mile<br>${Math.round(c.along)}`; $("ride-title").textContent = c.t;
  $("ride-count").textContent = `${ride.i + 1} of ${trip.cams.length}`;
  document.querySelectorAll("[data-ride]").forEach((b, k) => (k === ride.i ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
  const n = trip.cams[ride.i + 1]; if (n) new Image().src = imgUrl(n);
}
function stopRide() { clearInterval(ride.timer); ride.timer = 0; $("ride-play").textContent = "Ride along"; }
function playRide() {
  if (ride.timer) return stopRide();
  if (ride.i === trip.cams.length - 1) showRide(0);
  $("ride-play").textContent = "Pause";
  ride.timer = setInterval(() => { if (ride.i >= trip.cams.length - 1) stopRide(); else showRide(ride.i + 1); }, 1600);
}

function renderLeave() {
  const box = $("leave-controls"), acts = $("leave-actions"), word = $("leave-word"), line = $("leave-line");
  acts.replaceChildren(); box.hidden = home;
  const act = (t, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = "small"; b.textContent = t; b.onclick = () => { fn(); renderLeave(); }; acts.append(b); };
  if (home) {
    word.textContent = trip?.home ? `Home about ${clock(new Date(Date.now() + trip.est.hi * 60000))}` : "Drive home";
    line.textContent = trip?.home ? `Leaving ${trip.dest.name} now, at the cautious end of the estimate.` : "Enter your home address to see the cameras, alerts and time for the trip back.";
    return;
  }
  if (!trip) { word.textContent = "Leave by —"; line.textContent = "Enter your address and this works back from when you want to arrive."; return; }
  const buffer = +$("buffer").value, arrive = $("arrive").value || "09:00", r = L10.leaveBy({ arrive, hi: trip.est.hi, buffer, tomorrow: planTomorrow }), sug = L10.suggestArrive();
  const plus = buffer ? ` plus ${buffer} minutes to park and gear up` : "";
  if (r.state === "passed") {
    word.textContent = `${clock(r.arrive)} has passed`; line.textContent = "Pick a later time today or plan for tomorrow.";
    if (!sug.tomorrow) act(`Use ${clock(L10.pacificToDate(2026, 1, 1, +sug.value.slice(0, 2), 0))} today`, () => { $("arrive").value = sug.value; });
    act("Plan for tomorrow", () => { planTomorrow = true; });
  } else if (r.state === "late") {
    word.textContent = "Leave now"; line.textContent = `You’d need to be on the road already to arrive by ${clock(r.arrive)}. Leaving now gets you there about ${clock(r.eta)}, allowing ${duration(trip.est.hi)}${plus}.`;
  } else {
    word.textContent = `Leave by ${clock(r.leave)}${r.day === "tomorrow" ? " tomorrow" : ""}`; line.textContent = `That gets you to ${trip.dest.name} by ${clock(r.arrive)}, allowing ${duration(trip.est.hi)}${plus}. Check again before you go.`;
    if (r.day === "tomorrow") act("Back to today", () => { planTomorrow = false; $("arrive").value = L10.suggestArrive().value; });
  }
}
function setDirection(h) {
  home = h; $("dir-up").setAttribute("aria-pressed", !h); $("dir-home").setAttribute("aria-pressed", h);
  $("address-label").textContent = h ? "Home address" : "Starting address"; $("dest-label").textContent = h ? "Leaving from" : "Going to"; $("go").textContent = h ? "Show my drive home" : "Show my trip";
  renderLeave(); if (trip) runTrip();
}

// ---------- Best mountain for me ----------
const say2 = (t, bad = false) => { $("best-status").textContent = t; $("best-status").classList.toggle("error", bad); };
/** One table of drive times between home, every mountain, the closed passes and the ways around them. */
async function driveTimes(me) {
  const shut = (site.closures || []).filter((c) => live?.closures?.[c.id] ?? L10.closedSeason()), stops = [me, ...order.map((id) => mountains[id].destinations.find((d) => d.id === mountains[id].defaultDest) || mountains[id].destinations[0]), ...shut], seen = new Map();
  const row = (p) => { const k = `${p.lat},${p.lon}`; if (!seen.has(k)) { seen.set(k, stops.length); stops.push(p); } return seen.get(k); };
  const ways = shut.flatMap((c) => c.detours.map((v) => v.map(row)));
  const j = await getJson(`https://router.project-osrm.org/table/v1/driving/${stops.map((p) => `${(+p.lon).toFixed(5)},${(+p.lat).toFixed(5)}`).join(";")}?annotations=duration`).catch(() => { throw new Error("The drive-time service didn’t answer. Try again in a minute."); });
  if (!j.durations) throw new Error("No driving route found from there.");
  const t = j.durations.map((r) => r.map((s) => (s == null ? null : s / 60))), closed = shut.map((_, i) => 1 + order.length + i);
  return Object.fromEntries(order.map((id, i) => {
    const x = mountains[id], d = L10.openDrive(t, 0, 1 + i, closed, ways); if (!d) return [id, null];
    const up = live?.travelTimes?.find((q) => q.id === x.corridor?.upId), delay = Math.max(0, (up?.currentMin ?? 0) - (up?.averageMin ?? 0));
    return [id, { ...d, min: d.min + delay + (x.ferry?.checkIn || 0), ferry: Boolean(x.ferry) }];
  }));
}
function rerank() {
  if (!best) return;
  best.rows = L10.rank({ mountains: order.map((id) => mountains[id]), live, minutes: best.minutes, style: $("best-style").value, maxMin: +$("best-max").value, awd: $("best-awd").checked });
  const top = best.rows[0], x = mountains[top.id], late = L10.pacific().min >= 16 * 60, el = $("best-pick"), second = best.rows[1];
  el.hidden = false; $("best-clear").hidden = false;
  if (top.out) { el.innerHTML = `<p><strong>Nothing fits right now.</strong> The closest is ${esc(x.resort)}: ${esc(top.out)}. Try a longer drive.</p>`; return renderRanks(); }
  el.style.setProperty("--c", x.accent);
  el.innerHTML = `<div><p class="big">${esc(x.resort)}</p><p>${duration(top.min)}${top.ferry ? " with the ferry check-in" : ""}, ${esc(top.why.join(", "))}.${top.detour ? " The route goes around a pass that’s closed for winter." : ""}</p><p class="meta">${second && !second.out ? `Next best: ${esc(mountains[second.id].resort)}, ${duration(second.min)}. ` : ""}${late ? "Lifts are done for today, so take this as a guide for tomorrow. " : ""}Times are for normal roads, so allow extra in snow.</p></div>${top.id === m.id ? "" : `<button type="button" class="primary" data-pick="${top.id}">Show ${esc(x.name)}</button>`}`;
  renderRanks();
}
function renderRanks() {
  const cards = best.rows.map((b, i) => mtnCard(b.id, b, i)), was = $("best-list").querySelector("details")?.open;
  $("best-list").innerHTML = `<div class="board many four">${cards.slice(0, 4).join("")}</div><details class="more"${was ? " open" : ""}><summary><span>The other ${cards.length - 4}</span></summary><div class="board many">${cards.slice(4).join("")}</div></details>`;
}
async function runBest(quiet) {
  const q = $("best-from").value.trim(); if (!q) return;
  $("best-go").disabled = true; if (!quiet) say2("Working out your drive to all 13…".replace("13", order.length));
  try {
    const saved = JSON.parse(store.get("mtc_geo") || "null"), me = saved?.q === q ? saved.me : await geocode(q);
    store.set("mtc_geo", JSON.stringify({ q, me })); store.set("stc_address", q); store.set("mtc_best", "1");
    if (!$("address").value) $("address").value = q;
    best = { minutes: await driveTimes(me), rows: [] }; rerank(); say2("");
  } catch (e) { say2(quiet ? "" : e.message || "Something went wrong. Try again.", true); } finally { $("best-go").disabled = false; }
}

// ---------- Live 3D mountain ----------
const peak = { it: null, trails: {}, off: false, job: 0 };
const noPeak = () => { peak.off = true; $("hero").classList.remove("has-peak"); $("peak-bar").hidden = true; $("peak-tags").replaceChildren(); };
/** The saved lifts and runs. Until the monthly job has added the runs, the visitor's browser asks OpenStreetMap once. */
async function trailsFor(id) {
  if (peak.trails[id]) return peak.trails[id];
  const t = await getJson(`mountains/trails/${id}.json`);
  if (!t.runs) {
    const kept = JSON.parse(store.get(`mtc_runs_${id}`) || "null");
    t.runs = kept || []; if (!kept) moreRuns(id, t);
  }
  return (peak.trails[id] = t);
}
async function moreRuns(id, t) {
  const x = mountains[id], S = { novice: "n", easy: "e", intermediate: "i", advanced: "d", expert: "x", freeride: "x", extreme: "x" };
  try {
    const j = await getJson("https://overpass-api.de/api/interpreter", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(`[out:json][timeout:25];way["piste:type"="downhill"](around:${x.trailRadius || 4800},${x.center.join(",")});out geom tags;`), signal: AbortSignal.timeout(28000) });
    t.runs = j.elements.filter((e) => e.tags.area !== "yes" && e.geometry).map((e) => [S[e.tags["piste:difficulty"]] || "u", e.geometry.filter((_, i, a) => i % 2 === 0 || i === a.length - 1).map((p) => [+p.lat.toFixed(5), +p.lon.toFixed(5)])]);
    store.set(`mtc_runs_${id}`, JSON.stringify(t.runs)); if (m.id === id) renderPeak();
  } catch { /* the mountain still shows its lifts */ }
}
async function renderPeak() {
  if (peak.off || !live) return;
  const id = m.id, job = ++peak.job, x = m;
  try {
    const small = innerWidth < 760;
    const [mod, t] = await Promise.all([import("./peak3d.js"), trailsFor(id)]); if (job !== peak.job) return;
    if (!t.lifts.length) { $("hero").classList.remove("has-peak"); $("peak-bar").hidden = true; return; } // a new mountain gets its lifts from the refresh job
    peak.it ??= mod.createPeak($("peak"), $("peak-tags"), { calm: calm.matches, small });
    const r = D().report, list = (r?.areas || []).flatMap((a) => a.lifts), st = L10.liftState(r), idle = !list.length || st.kind === "after" || st.kind === "old", hit = L10.matchLifts(t.lifts, list), p = D().power;
    const state = (s) => (/^(open|scheduled)$/i.test(s) ? "open" : /hold|delay/i.test(s) ? "hold" : "closed");
    const lifts = t.lifts.map((l, i) => ({ ...l, label: hit[i]?.name, state: hit[i] && !idle ? state(hit[i].status) : "idle" }));
    const dark = p?.state === "out" && !x.power.own ? p.outages.map((o) => ({ ...o, label: `Power out${o.since ? ` since ${L10.sinceText(o.since)}` : ""}` })) : [];
    $("hero").classList.add("peak-wait");
    const ok = await peak.it.show({ id, lifts, runs: t.runs, power: dark, places: x.destinations.length > 1 ? x.destinations.map((d) => ({ name: d.name.replace(/ (base area|Resort)$/i, ""), lat: d.lat, lon: d.lon })) : [] });
    if (!ok || job !== peak.job) return;
    $("hero").classList.remove("peak-wait"); $("hero").classList.add("has-peak"); $("peak-bar").hidden = false;
    const n = (k) => lifts.filter((l) => l.state === k).length, seen = n("open") + n("hold") + n("closed");
    $("peak-bar").querySelector('[data-peak="power"]').hidden = !dark.length;
    $("peak-note").innerHTML = seen ? [["open", "running"], ["hold", "on hold"], ["closed", "closed"]].filter(([k]) => n(k)).map(([k, w]) => `<span class="key ${k}">${n(k)} ${r.mode === "plan" && k === "open" ? "planned today" : w}</span>`).join("") + `${list.length > seen ? `<span>${list.length - seen} not on the map</span>` : ""}<span class="turn">Drag to turn</span>` : `<span class="key idle">${st.kind === "after" ? "Lifts not running at this hour" : `${esc(x.short[0].toUpperCase() + x.short.slice(1))} doesn’t post each lift’s status`}</span><span class="turn">Drag to turn</span>`;
    $("peak").setAttribute("aria-label", `3D map of ${x.resort}. ${seen ? `On the map: ${n("open")} lifts running, ${n("hold")} on hold, ${n("closed")} closed.` : ""} ${dark.length ? "The outage area is shaded." : ""} Use the arrow keys to turn it.`);
  } catch (e) { console.warn("3D view:", e.message); if (job === peak.job) { if (peak.it) { $("hero").classList.remove("has-peak", "peak-wait"); $("peak-bar").hidden = true; $("peak-tags").replaceChildren(); } else noPeak(); } }
}

// ---------- Phone alerts ----------
function openAlerts() {
  const a = site.alerts, topic = `${a.prefix}-${m.id}`, host = a.server.replace(/^https?:\/\//, "");
  $("alert-h").textContent = `Phone alerts for ${m.resort}`; $("alert-what").textContent = `Get a message when something changes at ${m.short}. Repeat this for any other mountain you follow.`;
  $("alert-topic").textContent = topic; $("alert-app").href = `ntfy://${host}/${topic}?display=${encodeURIComponent(m.resort)}`; $("alert-app").hidden = !/android/i.test(navigator.userAgent); $("alert-web").href = `${a.server}/${topic}`; $("alert-copy").textContent = "Copy";
  $("alert-box").showModal();
}

// ---------- Choose a mountain ----------
function renderLive() { renderBoard(); if (best) rerank(); mapPower(); renderPeak(); renderReport(); renderVerdict(); renderPass(); renderResortCams(); renderEssentials(); snowfall(); }
function choose(id, push = true) {
  const had = Boolean(trip);
  m = mountains[id]; area = null; planTomorrow = false;
  if (push) history.pushState({ m: id }, "", `?m=${id}`);
  store.set("mtc_mountain", id);
  $("destination").innerHTML = m.destinations.map((d) => `<option value="${d.id}" ${d.id === (store.get(`mtc_dest_${id}`) || m.defaultDest) ? "selected" : ""}>${esc(d.name)}</option>`).join("");
  area = $("destination").value;
  renderHead(); drawRidges(); $("hero").classList.remove("has-peak"); $("peak-tags").replaceChildren(); clearTrip(); mapMountain(); renderWeather(); if (live) { renderLive(); mapPower(); } else renderBoard();
  if (had) runTrip(); // keep the same address when comparing mountains
}
async function loadLive() {
  try { live = await getJson(`data/live.json?t=${Date.now()}`, { cache: "no-store" }); renderLive(); if (trip) { trip.est = estimateTrip(); renderLeave(); } } catch { if (!live) { live = { mountains: {} }; renderLive(); } }
}

async function init() {
  site = await getJson("mountains/index.json"); order = site.order;
  await Promise.all(order.map(async (id) => { mountains[id] = await getJson(`mountains/${id}.json`); }));
  $("repo").href = site.site.repo;
  $("address").value = store.get("stc_address") || ""; $("buffer").value = store.get("stc_buffer_min") || "20"; $("arrive").value = L10.suggestArrive().value;
  const asked = new URLSearchParams(location.search).get("m"), saved = store.get("mtc_mountain");
  $("best-style").innerHTML = Object.entries(L10.STYLES).map(([k, s]) => `<option value="${k}">${esc(s.name)}</option>`).join("");
  $("best-from").value = $("address").value; $("best-awd").checked = store.get("mtc_best_awd") === "1";
  for (const k of ["style", "max"]) { const v = store.get(`mtc_best_${k}`); if (v && [...$(`best-${k}`).options].some((o) => o.value === v)) $(`best-${k}`).value = v; }
  m = mountains[site.default]; initMap();
  choose(mountains[asked] ? asked : mountains[saved] ? saved : site.default, false);
  $("mtn-switch").addEventListener("change", (e) => choose(e.target.value));
  $("best-form").addEventListener("submit", (e) => { e.preventDefault(); runBest(); });
  for (const k of ["style", "max", "awd"]) $(`best-${k}`).addEventListener("change", (e) => { store.set(`mtc_best_${k}`, k === "awd" ? (e.target.checked ? "1" : "") : e.target.value); rerank(); });
  $("best-clear").addEventListener("click", () => { best = null; store.set("mtc_best", ""); $("best-pick").hidden = $("best-clear").hidden = true; $("best-list").replaceChildren(); });
  $("best-pick").addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) { choose(b.dataset.pick); scrollTo({ top: 0 }); } });
  $("peak-bar").addEventListener("click", (e) => { const b = e.target.closest("[data-peak]"); if (!b) return; const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", on); peak.it?.layer(b.dataset.peak, on); });
  $("quick").addEventListener("click", (e) => { if (e.target.closest("#alert-open")) openAlerts(); });
  $("alert-close").addEventListener("click", () => $("alert-box").close());
  $("alert-copy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("alert-topic").textContent); $("alert-copy").textContent = "Copied"; } catch { getSelection().selectAllChildren($("alert-topic")); } });
  $("top-open").addEventListener("click", openTop); $("top-close").addEventListener("click", () => $("top-box").close());
  document.querySelector("main").addEventListener("click", (e) => { const a = e.target.closest("[data-m]"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); if (a.dataset.m !== m.id) choose(a.dataset.m); $("more").open = false; scrollTo({ top: 0 }); $("mtn-name").focus({ preventScroll: true }); });
  addEventListener("popstate", () => { const id = new URLSearchParams(location.search).get("m"); choose(mountains[id] ? id : site.default, false); });
  $("trip-form").addEventListener("submit", (e) => { e.preventDefault(); store.set("stc_address", $("address").value.trim()); store.set(`mtc_dest_${m.id}`, $("destination").value); runTrip(); });
  $("destination").addEventListener("change", (e) => { area = e.target.value; if (live) renderReport(); });
  $("dir-up").addEventListener("click", () => home && setDirection(false)); $("dir-home").addEventListener("click", () => !home && setDirection(true));
  $("arrive").addEventListener("change", () => { planTomorrow = false; renderLeave(); }); $("buffer").addEventListener("change", () => { store.set("stc_buffer_min", $("buffer").value); renderLeave(); });
  $("refresh").addEventListener("click", () => { trip.stamp = Date.now(); const i = ride.i; renderCams(); showRide(i); });
  $("ride-play").addEventListener("click", playRide); $("ride-prev").addEventListener("click", () => { stopRide(); showRide(ride.i - 1); }); $("ride-next").addEventListener("click", () => { stopRide(); showRide(ride.i + 1); });
  $("ribbon").addEventListener("click", (e) => { const b = e.target.closest("[data-ride]"); if (b) { stopRide(); showRide(+b.dataset.ride); } });
  let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(snowfall, 200); });
  await loadLive();
  if (store.get("mtc_best") === "1" && store.get("mtc_geo")) runBest(true);
  setInterval(loadLive, 5 * 60000);
}
init().catch((e) => { console.error(e); $("mtn-name").textContent = "The page couldn’t load"; $("mtn-sub").innerHTML = `Refresh to try again, or use the ${ext("https://wsdot.com/travel/real-time/mountainpasses", "WSDOT pass reports")}.`; });
