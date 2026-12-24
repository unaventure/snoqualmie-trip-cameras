// Pure decision logic: no DOM, no network. Tested in test/logic.test.mjs.

export const PT = "America/Los_Angeles";
const parts = (date, opts) => Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: PT, hourCycle: "h23", ...opts }).formatToParts(date).map((x) => [x.type, x.value]));

export function pacific(date = new Date()) {
  const p = parts(date, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute, min: +p.hour * 60 + +p.minute };
}
export function pacificToDate(y, m, d, hh, mm) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const q = pacific(new Date(guess));
  return new Date(guess - (Date.UTC(q.y, q.m - 1, q.d, q.hh, q.mm) - guess));
}
/** True while an area with its own clock (say, no winter time) differs from Washington. */
export const clockDiffers = (c, now = new Date()) => { if (!c) return false; const p = pacific(now); return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm) - now) / 3600000) !== c.utcOffset; };
export const clock = (d) => d.toLocaleTimeString("en-US", { timeZone: PT, hour: "numeric", minute: "2-digit" });
export function stamp(v) {
  const d = new Date(v);
  if (!v || Number.isNaN(+d)) return v ? String(v) : "";
  return d.toLocaleString("en-US", { timeZone: PT, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
export function duration(min) {
  const m = Math.max(0, Math.round(min)), h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} hr${r ? ` ${r} min` : ""}` : `${m} min`;
}

// ---------- Geometry ----------
/** Reads a standard encoded polyline: ski runs, and the outage shapes Avista posts. */
export function polyline(s) {
  const out = []; let i = 0, lat = 0, lon = 0;
  const next = () => { let r = 0, shift = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << shift; shift += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { lat += next(); lon += next(); out.push([lat / 1e5, lon / 1e5]); }
  return out;
}

export function miles(aLon, aLat, bLon, bLat) {
  const t = Math.PI / 180;
  const s = Math.sin(((bLat - aLat) * t) / 2) ** 2 + Math.cos(aLat * t) * Math.cos(bLat * t) * Math.sin(((bLon - aLon) * t) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(s));
}
export function cumulative(route) {
  const c = [0];
  for (let i = 1; i < route.length; i++) c.push(c[i - 1] + miles(...route[i - 1], ...route[i]));
  return c;
}
export function nearRoute(lon, lat, route, cum) {
  const xs = 69.17 * Math.cos((lat * Math.PI) / 180), ys = 69, px = lon * xs, py = lat * ys;
  let best = { distance: Infinity, along: 0 };
  for (let i = 0; i < route.length - 1; i++) {
    const ax = route[i][0] * xs, ay = route[i][1] * ys, dx = route[i + 1][0] * xs - ax, dy = route[i + 1][1] * ys - ay;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
    const distance = Math.hypot(px - ax - t * dx, py - ay - t * dy);
    if (distance < best.distance) best = { distance, along: cum[i] + t * (cum[i + 1] - cum[i]) };
  }
  return best;
}
export function bbox(route, pad = 0.05) {
  const lon = route.map((p) => p[0]), lat = route.map((p) => p[1]);
  return { w: Math.min(...lon) - pad, s: Math.min(...lat) - pad, e: Math.max(...lon) + pad, n: Math.max(...lat) + pad };
}
/** Keep items near the route, in driving order. Widens the net only when too few match. */
export function alongRoute(items, route, cum, radii, enough = 0) {
  const hits = items.map((x) => ({ ...x, ...nearRoute(x.lon, x.lat, route, cum) }));
  let radius = radii[0], out = [];
  for (radius of radii) {
    out = hits.filter((h) => h.distance <= radius);
    if (out.length >= enough) break;
  }
  return { items: out.sort((a, b) => a.along - b.along), radius };
}
/** Longest stretch with no camera, if it is long enough to matter. */
export function cameraGap(cams, total, min = 12) {
  const at = [0, ...cams.map((c) => c.along), total];
  let gap = null;
  for (let i = 1; i < at.length; i++) {
    const len = at[i] - at[i - 1];
    if (len >= min && (!gap || len > gap.miles)) gap = { from: at[i - 1], to: at[i], miles: len, last: i === at.length - 1 };
  }
  return gap;
}

// ---------- Road restrictions ----------
export function restriction(text) {
  const all = String(text || "").toLowerCase();
  // WSDOT often adds "Chains required on Vehicles over 10,000 gross vehicle weight". That's trucks, not your car.
  const t = all.replace(/chains? (are )?required (on|for) (all )?vehicles over [\d,]+[^.;]*/g, "").replace(/chain-?up (is |now )?(required|in effect) for commercial vehicles( only)?/g, ""), heavy = t !== all;
  if (!all) return { level: null, short: "No report", sev: 0 };
  if (/\bclosed\b|no travel|do not travel|travel (is )?not (advised|recommended)/.test(t)) return { level: "closed", short: "Closed", sev: 2 };
  if (/chain-?up (is |now )?(required|in effect)|without chains is prohibited/.test(t)) return { level: "chains-all", short: "Chains on ALL vehicles", sev: 1 };
  if (/chains? (are )?required/.test(t)) {
    return /except|exempt/.test(t)
      ? { level: "chains", short: "Chains, AWD exempt", sev: 1 }
      : { level: "chains-all", short: "Chains on ALL vehicles", sev: 1 };
  }
  if (/traction tires? (are )?required/.test(t)) return { level: "traction", short: "Traction tires required", sev: 1 };
  if (/winter tires? (are )?required/.test(t)) return { level: "traction", short: "Winter tires required", sev: 1 };
  if (/traction tires? (are )?advised/.test(t)) return { level: "advised", short: "Traction tires advised", sev: 0 };
  if (heavy) return { level: "heavy", short: "Chains over 10,000 lbs only", sev: 0 };
  return { level: "none", short: "No restrictions", sev: 0 };
}
const RANK = ["none", "heavy", "advised", "traction", "chains", "chains-all", "closed"];
export function worstRestriction(pass) {
  const r = [pass?.one, pass?.two].filter((x) => x?.text).map((x) => restriction(x.text));
  return r.sort((a, b) => RANK.indexOf(b.level) - RANK.indexOf(a.level))[0] || restriction("");
}

/** Used only when the closure check is missing: these passes are normally shut from mid-November into May. */
export const closedSeason = (now = new Date()) => { const { m, d } = pacific(now); return m === 12 || m <= 4 || (m === 11 && d >= 15) || (m === 5 && d <= 15); };

// ---------- Power ----------
const inside = (lat, lon, ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > lon !== d > lon && lat < ((c - a) * (lon - b)) / (d - b) + a) hit = !hit; } return hit; };
/** Outages at or near the lifts. points: base areas and lift ends as [lat, lon]. "unknown" when the local utility didn't answer. */
export function powerAt(points, outages, answered = true) {
  const near = (outages || []).map((o) => {
    const covers = Boolean(o.poly) && points.some(([la, lo]) => inside(la, lo, o.poly));
    return { ...o, miles: covers ? 0 : +Math.min(...points.map(([la, lo]) => miles(lo, la, o.lon, o.lat))).toFixed(1) };
  }).filter((o) => o.miles <= 5);
  const at = near.filter((o) => o.miles <= 0.4).sort((a, b) => b.customers - a.customers), by = near.filter((o) => o.miles > 0.4).sort((a, b) => a.miles - b.miles);
  const state = at.length ? "out" : !answered ? "unknown" : by.length ? "near" : "none", list = at.length ? at : by;
  return { state, customers: list.reduce((n, o) => n + o.customers, 0), outages: list.slice(0, 3) };
}
/** One line about the power at the lifts. It never says an outage closed them: the utility and the resort don't tell us that. */
export function powerLine(p, utilities = {}) {
  const o = p?.outages?.[0], who = utilities[o?.utility]?.short || "the utility";
  if (!o) return null;
  const n = `${p.customers.toLocaleString("en-US")} customer${p.customers === 1 ? "" : "s"}`, since = o.since ? `, since ${sinceText(o.since)}` : "";
  return p.state === "out" ? `Power out at the lifts: ${n}${since} (${who})` : `Power out ${o.miles} miles away: ${n}${since} (${who})`;
}
export function sinceText(v, now = new Date()) { const a = pacific(new Date(v)), b = pacific(now); return a.d === b.d && a.m === b.m ? clock(new Date(v)) : stamp(v); }

// ---------- Matching map lifts to the resort's list ----------
const NUM = { "7th": "seventh", st: "saint" }, NOISE = /^(express|exp|quad|chair|chairlift|lift|high|speed|pack|double|carpet|conveyor|magic|rope|tow|handle|the|hs)$/;
const words = (n) => { const w = String(n || "").toLowerCase().replace(/\(.*?\)|\b(6|six)[ -]?pack\b/g, " ").replace(/['’.]/g, "").split(/[^a-z0-9]+/).filter(Boolean).map((x) => NUM[x] || x); const k = w.filter((x) => !NOISE.test(x)); return k.length > 1 && /^\d$/.test(k.at(-1)) && /#/.test(n) ? k.slice(0, -1) : k; };
const close1 = (a, b) => { if (a === b) return true; if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(i + (a.length >= b.length)) === b.slice(i + (b.length >= a.length)); };
/** Returns the live status for each map lift, or null where the resort doesn't list it. */
export function matchLifts(mapLifts, listed) {
  const left = listed.map((l) => ({ ...l, w: words(l.name) })), out = mapLifts.map(() => null);
  const W = mapLifts.map((l) => words(l.name));
  const pass = (same) => W.forEach((w, i) => { if (out[i] || !w.length) return; const hit = left.filter((l) => !l.used && l.w.length && same(w, l.w)); if (hit.length === 1) { hit[0].used = true; out[i] = { name: hit[0].name, status: hit[0].status }; } });
  const flat = (n) => String(n || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); // "Central Express" before "Central Carpet"
  mapLifts.forEach((l, i) => { const hit = flat(l.name) && left.find((x) => !x.used && flat(x.name) === flat(l.name)); if (hit) { hit.used = true; out[i] = { name: hit.name, status: hit.status }; } });
  pass((a, b) => a.join(" ") === b.join(" "));
  pass((a, b) => close1(a.join(""), b.join("")));
  pass((a, b) => a.every((x) => b.includes(x)) || b.every((x) => a.includes(x)));
  return out;
}

// ---------- Lifts and snow ----------
/** Is a resort's own date stamp today, Pacific time? null when it gives no date we can read. */
export function isToday(text, now = new Date()) {
  const t = String(text || ""), p = pacific(now), MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(t), d = m && [+m[2], +m[3], +m[1]];
  if (!d && (m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/.exec(t))) d = [+m[1], +m[2], m[3] && (+m[3] < 100 ? 2000 + +m[3] : +m[3])];
  if (!d && (m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b(?:,? (\d{4})\b)?/i.exec(t))) d = [MON.indexOf(m[1].toLowerCase()) + 1, +m[2], m[3] && +m[3]];
  return d ? d[0] === p.m && d[1] === p.d && (!d[2] || d[2] === p.y) : null; // a year, when given, has to match too
}
const LIFT_DAY = [8 * 60 + 30, 16 * 60];
export function liftState(report, now = new Date()) {
  if (!report) return { kind: "unknown", text: "Lift status unavailable" };
  if (isToday(report.asOf, now) === false) return { kind: "old", text: "Today’s report not posted yet" };
  if (report.liftsTotal == null && report.liftsOpen > 0) return { kind: "open", text: `${report.liftsOpen} lifts open` };
  if (report.posted) return report.posted.status === "Open" ? { kind: "open", text: `Open${report.posted.hours ? ` ${report.posted.hours}` : ""}` } : { kind: "none", text: report.posted.status === "On hold" ? "On hold today" : "Closed today" };
  if (report.liftsTotal == null && report.trailsOpen != null) return report.trailsOpen ? { kind: "trails", text: `${report.trailsOpen} trails open` } : { kind: "none", text: "No trails open" };
  if (report.liftsTotal == null) return { kind: "unknown", text: report.alert ? "Lifts: see resort alert" : "Lift status on resort site" };
  const n = `${report.liftsOpen}/${report.liftsTotal}`;
  const p = pacific(now);
  if (report.mode === "plan") {
    if (!isToday(report.planDate, now)) return { kind: "old", text: "Today’s lift plan not posted" };
    if (!report.liftsOpen) return { kind: "none", text: "No lifts planned today" };
    return { kind: p.min > LIFT_DAY[1] ? "after" : "open", text: `${n} lifts planned today` };
  }
  if (report.liftsOpen) return { kind: "open", text: `${n} lifts open` };
  if (report.trailsOpen === 0) return { kind: "none", text: "No lifts or trails open" };
  if (p.min < LIFT_DAY[0] || p.min >= LIFT_DAY[1]) return { kind: "after", text: "Lifts not running at this hour" };
  return { kind: "none", text: "No lifts open right now" };
}
/** Today's new snow. An older report returns null, because its "24 hours" is over. */
export function newSnow(report, now = new Date()) {
  if (isToday(report?.snowAsOf || report?.asOf, now) === false) return null;
  const v = (report?.snow || []).map((s) => parseFloat(s.h24)).filter(Number.isFinite);
  return v.length ? Math.max(...v) : null;
}
export function baseDepth(report) {
  const v = (report?.snow || []).map((s) => parseFloat(s.base)).filter((n) => n > 0); // 0 means "not reported" for a base area
  return v.length ? { min: Math.min(...v), max: Math.max(...v) } : null;
}

// ---------- Go / Caution / No-Go: worst signal wins ----------
export const STALE_MIN = 90;
export function verdict(m, live, now = new Date()) {
  const d = live?.mountains?.[m.id], pass = d?.pass, nwac = d?.nwac;
  const age = Number.isFinite(Date.parse(live?.generatedAt)) ? (now - Date.parse(live.generatedAt)) / 60000 : null;
  if (m.pass && (!pass || (!pass.one?.text && !pass.two?.text && pass.temperatureF == null))) {
    return { cls: "stale", word: "Check first", line: `The ${m.roads?.name || "WSDOT"} report for ${m.road.label} is missing from the latest update. Check the official report before driving.`, reasons: [], age };
  }
  let sev = 0;
  const reasons = [], who = m.roads?.name || "WSDOT";
  const add = (icon, text, s = 0) => { sev = Math.max(sev, s); reasons.push({ icon, text, sev: s }); };

  const r = worstRestriction(pass);
  if (!m.pass) add("chain", `No WSDOT pass report for ${m.road.label}`, 1); // so it can never say Go
  if (r.level) add("chain", { closed: "Road closed or no travel advised", chains: "Chains required (AWD exempt, must carry)", "chains-all": "Chains required on ALL vehicles", traction: r.short, advised: "Traction tires advised", heavy: "Chains only on vehicles over 10,000 lbs", none: "No traction restrictions" }[r.level], r.sev);

  else if (pass) add("chain", "No restriction posted");
  if (/\bic[ey]\b|compact snow|slipper/i.test(pass?.roadCondition || "") && r.level !== "closed") add("car", "Snow or ice on the road", 1);

  if (m.corridor) {
    const by = (id) => live.travelTimes?.find((t) => t.id === id);
    const delay = (t) => (t?.currentMin != null && t?.averageMin != null ? Math.max(0, t.currentMin - t.averageMin) : null);
    const up = delay(by(m.corridor.upId)), down = delay(by(m.corridor.downId));
    const max = Math.max(up ?? -1, down ?? -1);
    if (max < 0) add("car", "WSDOT pass travel times unavailable");
    else if (max < 5) add("car", `${m.corridor.label} at normal speed`);
    else add("car", `${m.corridor.label} delay: ${[up != null && `up +${up}`, down != null && `down +${down}`].filter(Boolean).join(", ")} min`, max >= 45 ? 2 : max >= 15 ? 1 : 0);
  }
  const lifts = liftState(d.report, now);
  add("lift", lifts.text, lifts.kind === "none" ? 1 : 0);
  const snow = newSnow(d.report, now);
  if (snow > 0) add("snow", `${+snow.toFixed(1)}" new in 24 hours`);
  if (pass?.temperatureF != null) add("temp", `${pass.temperatureF}°F on the road`);
  const pw = d.power, dark = pw?.state === "out";
  if (dark && !m.power?.own) add("bolt", powerLine(pw, live.utilities), pw.customers >= 10 || lifts.kind === "none" ? 1 : 0);
  if (nwac?.level >= 3) add("avy", `Avalanche danger ${nwac.danger} (${nwac.level}/5), backcountry`, nwac.level >= 4 ? 1 : 0);

  const V = [
    { cls: "go", word: "Go", line: `${m.road.label} looks good${lifts.kind === "open" ? " and lifts are running" : ""}. Check the details below before you leave.` },
    { cls: "caution", word: "Caution", line: "Worth the trip if you’re prepared. Check the reasons below before you leave." },
    { cls: "nogo", word: "No-go", line: "Conditions say stay home or wait it out. Check the official road report before driving." },
  ][sev];
  if (!m.pass && sev === 1) V.line = `WSDOT doesn’t report conditions on ${m.road.label}, so check the forecast and alerts below, and carry chains.`;
  if (sev === 1 && lifts.kind === "none") V.line = `${m.short[0].toUpperCase() + m.short.slice(1)} isn’t running lifts right now. Check that it’s open before you drive.`;
  if (sev === 1 && lifts.kind === "none" && dark && !m.power?.own) V.line = `${m.short[0].toUpperCase() + m.short.slice(1)} isn’t running lifts right now, and the power is out there. We can’t confirm that one caused the other, so check with the resort before you drive.`;
  if (age == null || age > STALE_MIN) {
    return { cls: "stale", word: "Check first", line: `The saved conditions are ${age == null ? "missing a time" : `about ${duration(age)} old`}. The last call was ${V.word}. Check the official ${who} report before driving.`, reasons, age };
  }
  return { ...V, reasons, age };
}

// ---------- Drive time ----------
const to5 = (n) => Math.round(n / 5) * 5;
/** Our own allowances, used only where WSDOT doesn't measure travel time. Always labelled as such. */
export const WINTER_ALLOWANCE = { closed: 0, "chains-all": 0.35, chains: 0.25, traction: 0.15 };

export function estimate({ m, live, routeMin, route, cum, alerts, home, ferry, border, detour }) {
  const who = m.roads?.name || "WSDOT", total = cum.at(-1), basis = [], notes = [];
  let lo = 0, hi = 0;
  const pass = live?.mountains?.[m.id]?.pass;
  const dirText = home ? pass?.two?.text ?? pass?.one?.text : pass?.one?.text ?? pass?.two?.text;
  const r = restriction(dirText);
  const chains = /^chains/.test(r.level || "");
  basis.push(`${duration(routeMin)} in normal conditions${ferry ? `, including a sailing of about ${duration(ferry.minutes)} (${ferry.name})` : ""}`);
  if (detour) notes.push(detour);
  if (ferry) { lo += ferry.checkIn; hi += ferry.checkIn + ferry.wait; notes.push(`We add ${duration(ferry.checkIn)} for ferry check-in, and up to ${duration(ferry.wait)} more to wait for a sailing. A reservation takes out most of that wait.`); }
  if (clockDiffers(m.clock)) notes.push(m.clock.note);
  if (border) notes.push("You’ll cross the border. That wait isn’t included, so check it before you leave.");

  const c = m.corridor;
  if (c) {
    const join = nearRoute(c.join.lon, c.join.lat, route, cum), top = nearRoute(c.summit.lon, c.summit.lat, route, cum);
    const on = join.distance <= 1 && top.distance <= 1.5;
    const t = live?.travelTimes?.find((x) => x.id === (home ? c.downId : c.upId));
    if (!on) notes.push(`This route doesn’t use the ${c.label} from ${c.join.name}, so no pass delay is applied.`);
    else if (t?.currentMin == null || t?.averageMin == null) notes.push("WSDOT pass travel times are unavailable, so this is the normal drive time.");
    else {
      const delay = Math.max(0, t.currentMin - t.averageMin);
      if (delay >= 5) {
        const span = Math.abs(top.along - join.along), full = t.miles || 75, share = Math.min(1, span / full);
        lo += delay * share;
        hi += chains ? delay : Math.min(delay, delay * Math.max(share * 2, 0.5));
        basis.push(`WSDOT measures +${delay} min on the ${c.label} (${t.currentMin} vs ${t.averageMin} average)`);
        notes.push(`You drive about ${Math.round(span)} of that corridor’s ${Math.round(full)} miles${chains ? ". With chains required, the upper estimate allows for the full delay" : ""}.`);
      } else basis.push("WSDOT shows no significant pass delay");
    }
    const a = c.approach;
    if (a && nearRoute(a.lon, a.lat, route, cum).distance <= 0.6) {
      const d = Math.max(0, ...a.ids.map((id) => { const x = live?.travelTimes?.find((y) => y.id === id); return x ? (x.currentMin ?? 0) - (x.averageMin ?? 0) : 0; }));
      if (d >= 5) { lo += d; hi += d; basis.push(`+${d} min ${a.name}`); }
    }
  } else {
    const pct = WINTER_ALLOWANCE[r.level] || 0;
    if (pct) { hi += (routeMin - (ferry?.minutes || 0)) * pct; notes.push(`${who} doesn’t measure travel time on ${m.road.label}. With “${r.short.toLowerCase()}” posted, the upper estimate adds ${Math.round(pct * 100)}% as our own allowance.`); }
    else notes.push(`${who} doesn’t measure travel time on ${m.road.label}, so slowdowns there won’t show here.`);
  }
  const incidents = (alerts || []).filter((x) => x.isCrash || x.isClosure || x.roadClosed).length;
  if (incidents) { hi += Math.min(60, 10 * incidents); notes.push(`${incidents} crash or closure alert${incidents === 1 ? "" : "s"} on your route: up to ${Math.min(60, 10 * incidents)} min added to the upper estimate.`); }
  if (r.level === "closed") notes.unshift(`${who} lists ${m.road.label} as closed. This time assumes it reopens.`);

  hi = Math.max(hi, lo);
  if (hi < 3) return { lo: Math.round(routeMin), hi: Math.round(routeMin), basis, notes, total, range: false };
  const L = to5(routeMin + lo);
  return { lo: L, hi: Math.max(to5(routeMin + hi), L + 5), basis, notes, total, range: true };
}

export function suggestArrive(now = new Date()) {
  const { min } = pacific(now);
  if (min < 9 * 60) return { value: "09:00", tomorrow: false };
  const t = (Math.floor(min / 60) + 2) * 60;
  return t >= 23 * 60 ? { value: "09:00", tomorrow: true } : { value: `${String(t / 60).padStart(2, "0")}:00`, tomorrow: false };
}
/** Works back from arrival: arrival minus the cautious drive time minus the gear-up buffer. */
export function leaveBy({ arrive, hi, buffer, tomorrow, now = new Date() }) {
  const [hh, mm] = arrive.split(":").map(Number), p = pacific(now);
  const today = pacificToDate(p.y, p.m, p.d, hh, mm);
  if (today <= now && !tomorrow) return { state: "passed", arrive: today };
  let at = today;
  if (today <= now) { const n = new Date(Date.UTC(p.y, p.m - 1, p.d + 1)); at = pacificToDate(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate(), hh, mm); }
  const leave = new Date(at - (hi + buffer) * 60000);
  return { state: leave <= now ? "late" : "ok", arrive: at, leave, eta: new Date(+now + (hi + buffer) * 60000), day: at === today ? "today" : "tomorrow" };
}

// ---------- My top 4 ----------
/** The visitor's own four, topped up from the usual four when one is missing or no longer on the site. */
export const topFour = (saved, usual, order) => [...new Set([...(Array.isArray(saved) ? saved : []), ...usual, ...order])].filter((id) => order.includes(id)).slice(0, 4);
/** Puts a mountain in a spot. If it already had one, the two trade places. */
export function setSpot(top, spot, id) { const out = [...top], had = top.indexOf(id); if (had >= 0) out[had] = top[spot]; out[spot] = id; return out; }

// ---------- Best mountain for me ----------
/** Drive minutes that stay off closed passes, from one table of times between every point.
 *  minutes[i][j] by point; points: { start, mountain ids, closure ids, detours: { "lat,lon": index } } as row numbers. */
export function openDrive(t, from, to, shut, detours) {
  const uses = (a, b) => shut.some((c) => t[a][c] != null && t[c][b] != null && t[a][c] + t[c][b] - t[a][b] < 1.5); // the quickest way runs through it
  if (t[from][to] == null) return null;
  if (!uses(from, to)) return { min: t[from][to], detour: false };
  let best = null;
  for (const via of detours) {
    const stops = [from, ...via, to]; let sum = 0, ok = true;
    for (let i = 1; i < stops.length && ok; i++) { const leg = t[stops[i - 1]][stops[i]]; if (leg == null || uses(stops[i - 1], stops[i])) ok = false; else sum += leg; }
    if (ok && (best == null || sum < best)) best = sum;
  }
  return best == null ? null : { min: best, detour: true };
}
export const STYLES = {
  balanced: { name: "A bit of everything", snow: 1, road: 1, drive: 1, open: 1 },
  powder: { name: "Fresh snow", snow: 3, road: 0.5, drive: 0.5, open: 0.7 },
  roads: { name: "Easy roads", snow: 0.5, road: 3, drive: 0.7, open: 0.7 },
  close: { name: "A short drive", snow: 0.5, road: 0.8, drive: 3, open: 0.7 },
};
/** Ranks the mountains on today's numbers. Every place says why, and what we couldn't see counts as unknown, not as zero. */
export function rank({ mountains, live, minutes, style = "balanced", maxMin = 180, awd = false, now = new Date() }) {
  const w = STYLES[style] || STYLES.balanced, evening = pacific(now).min >= LIFT_DAY[1];
  const rows = mountains.map((m) => {
    const d = live?.mountains?.[m.id] || {}, r = worstRestriction(d.pass), lifts = liftState(d.report, now), snow = newSnow(d.report, now), t = minutes[m.id], why = [];
    const open = d.report?.liftsTotal ? d.report.liftsOpen / d.report.liftsTotal : d.report?.trailsTotal ? d.report.trailsOpen / d.report.trailsTotal : null;
    const road = !m.pass || !d.pass ? 0.65 : { closed: 0, "chains-all": 0.25, chains: awd ? 0.8 : 0.5, traction: awd ? 0.92 : 0.8, advised: 0.95 }[r.level] ?? 1;
    const dark = d.power?.state === "out" && !m.power?.own && d.power.customers >= 10;
    let out = null;
    if (!t) out = "No drive time found";
    else if (r.level === "closed") out = "Road closed";
    else if (verdict(m, live, now).cls === "nogo") out = "No-go right now";
    else if (lifts.kind === "none") out = dark ? "No lifts, and the power is out" : lifts.text;
    else if (t.min > maxMin) out = `${duration(t.min)} away`;
    if (snow > 0) why.push(`${+snow.toFixed(1)}" new`); else if (snow == null) why.push("new snow not posted");
    if (lifts.kind !== "after" || !evening) why.push(lifts.text.replace("Lift status on resort site", "lifts not posted").replace(/^Open /, "open "));
    if (m.pass && d.pass) why.push({ chains: awd ? "chains required, but not for your AWD" : "chains required unless you have AWD", "chains-all": "chains required on every vehicle", traction: r.short.toLowerCase(), advised: "traction tires advised" }[r.level] || "no road restrictions"); else why.push("no official road report");
    if (dark) why.push("power out at the lifts");
    const parts = { snow: Math.min(1, (snow ?? 2) / 12), road, drive: t ? Math.max(0, 1 - t.min / Math.max(maxMin, t.min)) : 0, open: open ?? 0.5 };
    const total = w.snow + w.road + w.drive + w.open;
    const score = ((w.snow * parts.snow + w.road * parts.road + w.drive * parts.drive + w.open * parts.open) / total) * (dark ? 0.75 : 1) * (lifts.kind === "unknown" || lifts.kind === "old" ? 0.85 : 1);
    return { id: m.id, out, score: Math.round(score * 100), min: t?.min ?? null, detour: Boolean(t?.detour), ferry: Boolean(t?.ferry), why };
  });
  return rows.sort((a, b) => Boolean(a.out) - Boolean(b.out) || (a.out ? (a.min ?? 1e9) - (b.min ?? 1e9) : b.score - a.score || a.min - b.min));
}

// ---------- Phone alerts: only what changed since the last message ----------
export function snapshot(m, live, now = new Date()) {
  const d = live?.mountains?.[m.id] || {}, r = worstRestriction(d.pass), lifts = liftState(d.report, now), snow = newSnow(d.report, now), p = pacific(now);
  return {
    road: d.pass && r.level ? r.level : null,
    lifts: lifts.kind === "open" ? "open" : lifts.kind === "none" ? "none" : null,
    power: !d.power || d.power.state === "unknown" || m.power?.own ? null : d.power.state === "out" && d.power.customers >= 10 ? "out" : "ok",
    snow: snow >= 6 ? `${p.y}-${p.m}-${p.d}` : null,
  };
}
export function changes(m, was, live, now = new Date()) {
  const is = snapshot(m, live, now), d = live?.mountains?.[m.id] || {}, out = [], r = worstRestriction(d.pass);
  const strict = (x) => RANK.indexOf(x);
  if (was?.road && is.road && was.road !== is.road) {
    if (is.road === "closed") out.push({ tag: "no_entry", urgent: true, text: `${m.road.label} is closed or travel isn’t advised.` });
    else if (was.road === "closed") out.push({ tag: "white_check_mark", text: `${m.road.label} is open again: ${r.short}.` });
    else if (strict(is.road) >= 3 || strict(was.road) >= 3) out.push({ tag: strict(is.road) > strict(was.road) ? "chains" : "white_check_mark", text: `${m.road.label}: ${r.short}.` });
  }
  if (was?.power && is.power && was.power !== is.power) out.push(is.power === "out" ? { tag: "zap", urgent: true, text: `${powerLine(d.power, live.utilities)}.` } : { tag: "bulb", text: "The power outage at the lifts is no longer listed." });
  if (was?.lifts && is.lifts && was.lifts !== is.lifts) out.push(is.lifts === "open" ? { tag: "aerial_tramway", text: `Lifts are running: ${liftState(d.report, now).text}.` } : { tag: "octagonal_sign", urgent: true, text: `${liftState(d.report, now).text}.` });
  if (is.snow && was && was.snow !== is.snow) out.push({ tag: "snowflake", text: `${+newSnow(d.report, now).toFixed(1)}" of new snow in 24 hours.` });
  // A value we couldn't read keeps the last known one, so a gap in the data never looks like news.
  return { now: { road: is.road ?? was?.road ?? null, lifts: is.lifts ?? was?.lifts ?? null, power: is.power ?? was?.power ?? null, snow: is.snow ?? was?.snow ?? null }, events: out };
}
