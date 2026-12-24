import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as L from "../logic.js";

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), "utf8"));
const noon = new Date("2026-12-24T20:00:00Z"), six = new Date("2026-12-24T14:00:00Z");
const AWD = "Chains required on all vehicles except all wheel drive, Oversize Vehicles Prohibited.";
const live = (id, d, at = noon) => ({ generatedAt: at.toISOString(), travelTimes: [], mountains: { [id]: d } });
const pass = (one, two = one) => ({ one: { text: one }, two: { text: two }, temperatureF: 20 });

test("chains 'except AWD' is not read as chains on all vehicles", () => {
  assert.equal(L.restriction(AWD).level, "chains");
  assert.equal(L.restriction("Chains required on all vehicles").level, "chains-all");
  assert.equal(L.restriction("No restrictions").level, "none");
  assert.equal(L.restriction("Closed for the season").sev, 2);
});
test("chains on trucks over 10,000 lbs are not read as chains on your car", () => {
  const t = "Traction Tires Required, Chains required on Vehicles over 10,000 gross vehicle weight.  Oversize Vehicles Prohibited.";
  assert.equal(L.restriction(t).level, "traction");
  assert.equal(L.restriction("Chains required on vehicles over 10,000 GVW.").level, "heavy");
  assert.equal(L.restriction("Chains required on all vehicles over 10,000 GVW. Chains required on all vehicles except all wheel drive.").level, "chains");
  assert.equal(L.restriction("Chains required on all vehicles.").level, "chains-all");
});
test("a date stamp from last year is not today", () => {
  const xmas26 = new Date("2026-12-26T20:00:00Z");
  assert.equal(L.isToday("12/26/25", xmas26), false);
  assert.equal(L.isToday("12/26/2026", xmas26), true);
  assert.equal(L.isToday("December 26, 2025 1:17 pm", xmas26), false);
  assert.equal(L.isToday("6:34AM 12/26", xmas26), true);
});
test("B.C. road wording", () => {
  assert.equal(L.restriction("Slushy sections. Winter tires required. Carry chains and use them when the chain-up light is on.").short, "Winter tires required");
  assert.equal(L.restriction("Chain-up required for passenger and commercial vehicles. Travelling without chains is prohibited.").level, "chains-all");
  assert.notEqual(L.restriction("Chain-up in effect for commercial vehicles only. Winter tires required.").level, "chains-all");
  assert.equal(L.restriction("Road closed. Avalanche control. Winter tires required.").level, "closed");
});
test("ice on the road is never a plain Go", async () => {
  const m = await load("../mountains/louploup.json");
  const d = { ...live("louploup", {}), generatedAt: noon.toISOString() };
  d.mountains = { louploup: { pass: { temperatureF: 22, roadCondition: "Compact snow and ice.", one: { text: null }, two: { text: null } }, report: null, nwac: null } };
  assert.equal(L.verdict(m, d, noon).word, "Caution");
});
test("B.C. is an hour ahead in winter only", () => {
  assert.equal(L.clockDiffers({ utcOffset: -7 }, new Date("2026-12-24T20:00:00Z")), true);
  assert.equal(L.clockDiffers({ utcOffset: -7 }, new Date("2027-04-01T20:00:00Z")), false);
  assert.equal(L.clockDiffers(undefined), false);
});
test("ferry trips add the sailing wait and name the border", async () => {
  const m = await load("../mountains/mountwashington.json"), route = [[-122.1, 47.4], [-123.13, 49.01], [-123.89, 49.16], [-125.3, 49.74]];
  const e = L.estimate({ m, live: null, routeMin: 448, route, cum: L.cumulative(route), alerts: [], ferry: { name: "Tsawwassen to Duke Point", minutes: 120, checkIn: 45, wait: 150 }, border: true });
  assert.deepEqual([e.lo, e.hi], [495, 645]);
  assert.match(e.notes.join(" "), /ferry check-in.*border/);
});
test("worst direction wins", () => assert.equal(L.worstRestriction(pass("No restrictions", AWD)).level, "chains"));
test("verdict: go, caution, no-go, stale, missing", async () => {
  const m = await load("../mountains/stevens.json");
  const open = { mode: "live", liftsOpen: 8, liftsTotal: 14, trailsOpen: 30, snow: [{ h24: 4 }] };
  assert.equal(L.verdict(m, live("stevens", { pass: pass("No restrictions"), report: open }), noon).cls, "go");
  assert.equal(L.verdict(m, live("stevens", { pass: pass(AWD), report: open }), noon).cls, "caution");
  assert.equal(L.verdict(m, live("stevens", { pass: pass("Pass closed"), report: open }), noon).cls, "nogo");
  assert.equal(L.verdict(m, live("stevens", { pass: pass("No restrictions"), report: open }, six), noon).cls, "stale");
  assert.equal(L.verdict(m, live("stevens", { pass: null, report: open }), noon).cls, "stale");
  assert.equal(L.verdict(m, null, noon).cls, "stale");
});
test("6 AM: lifts not turning yet is no reason for caution, a closed resort is", async () => {
  const m = await load("../mountains/snoqualmie.json");
  const r = (trailsOpen) => ({ mode: "live", liftsOpen: 0, liftsTotal: 20, trailsOpen, snow: [] });
  assert.equal(L.verdict(m, live("snoqualmie", { pass: pass("No restrictions"), report: r(60) }, six), six).cls, "go");
  assert.equal(L.verdict(m, live("snoqualmie", { pass: pass("No restrictions"), report: r(0) }, six), six).cls, "caution");
});
test("a closed resort is never called worth the trip", async () => {
  const m = await load("../mountains/stevens.json");
  const v = L.verdict(m, live("stevens", { pass: pass(AWD), report: { mode: "live", liftsOpen: 0, liftsTotal: 14, trailsOpen: 0, snow: [] } }), noon);
  assert.match(v.line, /isn’t running lifts/);
});
test("no WSDOT pass report means it never says Go", async () => {
  const m = { ...(await load("../mountains/stevens.json")), pass: null, nwac: null };
  const v = L.verdict(m, live("stevens", { pass: null, nwac: null, report: { mode: "live", liftsOpen: 5, liftsTotal: 6, trailsOpen: 40, snow: [] } }), noon);
  assert.equal(v.cls, "caution"); assert.match(v.line, /doesn’t report conditions/);
});
test("a zero base depth means not reported", () => assert.deepEqual(L.baseDepth({ snow: [{ base: 0 }, { base: 40 }] }), { min: 40, max: 40 }));
test("yesterday's lift plan is never shown as today's", () => {
  const r = { mode: "plan", liftsOpen: 9, liftsTotal: 10, planDate: "December 23, 2026" };
  assert.equal(L.liftState(r, noon).kind, "old");
  assert.equal(L.liftState({ ...r, planDate: "December 24, 2026" }, noon).kind, "open");
});
test("missing numbers stay missing", () => {
  assert.equal(L.newSnow({ snow: [] }), null);
  assert.equal(L.liftState({ mode: "alert", liftsTotal: null, alert: "x" }).kind, "unknown");
});
test("route order, gap and widening", () => {
  const route = [[-122, 47], [-121, 47]], cum = L.cumulative(route);
  const { items } = L.alongRoute([{ lon: -121.2, lat: 47 }, { lon: -121.8, lat: 47.001 }, { lon: -121.5, lat: 48 }], route, cum, [0.35]);
  assert.deepEqual(items.map((i) => i.lon), [-121.8, -121.2]);
  const g = L.cameraGap(items, cum.at(-1), 5);
  assert.ok(g.miles > 25 && !g.last);
});
test("estimate: allowance only where WSDOT doesn't measure", async () => {
  const route = [[-122, 47.8], [-121.09, 47.745]], cum = L.cumulative(route);
  const st = await load("../mountains/stevens.json");
  const e = L.estimate({ m: st, live: live("stevens", { pass: pass(AWD) }), routeMin: 100, route, cum, alerts: [] });
  assert.deepEqual([e.lo, e.hi], [100, 125]);
  assert.match(e.notes.join(), /our own allowance/);
  const sn = await load("../mountains/snoqualmie.json");
  const r2 = [[-122.0326, 47.5301], [-121.7514, 47.4732], [-121.4207, 47.4243]];
  const lv = { ...live("snoqualmie", { pass: pass(AWD) }), travelTimes: [{ id: 114, miles: 75, averageMin: 70, currentMin: 100 }] };
  const f = L.estimate({ m: sn, live: lv, routeMin: 50, route: r2, cum: L.cumulative(r2), alerts: [] });
  assert.ok(f.lo > 50 && f.hi === 80, `${f.lo}-${f.hi}`);
});
test("leave-by across midnight, late and passed", () => {
  const ok = L.leaveBy({ arrive: "09:00", hi: 90, buffer: 20, now: six });
  assert.equal(L.clock(ok.leave), "7:10 AM");
  assert.equal(L.leaveBy({ arrive: "07:00", hi: 90, buffer: 20, now: six }).state, "late");
  assert.equal(L.leaveBy({ arrive: "09:00", hi: 90, buffer: 20, now: noon }).state, "passed");
  const t = L.leaveBy({ arrive: "09:00", hi: 90, buffer: 20, tomorrow: true, now: noon });
  assert.equal(t.day, "tomorrow"); assert.equal(L.stamp(t.leave), "Dec 25, 7:10 AM");
});
test("every mountain file is complete", async () => {
  const idx = await load("../mountains/index.json");
  assert.ok(idx.order.includes(idx.default));
  for (const id of idx.order) {
    const m = await load(`../mountains/${id}.json`);
    assert.equal(m.id, id);
    for (const k of ["name", "resort", "accent", "road", "center", "destinations", "report", "links", "power", "webcams", "chains", "rentals", "parking"]) assert.ok(m[k], `${id}.${k}`);
    assert.ok(m.nws?.grid || m.wx?.elevationM, `${id} needs a forecast source`);
    const [W, S, E, N] = m.roads?.bbox || [-124.8, 45.5, -116.9, 49.1];
    for (const k of ["pass", "nwac"]) assert.ok(k in m, `${id}.${k} must be set, or null where none exists`);
    assert.ok(m.destinations.some((d) => d.id === m.defaultDest), `${id} default destination`);
    for (const p of [...m.destinations, ...m.rentals.shops, ...m.chains.zones]) assert.ok(p.lat > S && p.lat < N && p.lon > W && p.lon < E, `${id} ${p.name} is outside its area`);
    for (const j of m.jumps) assert.ok(j.lat || m.destinations.some((d) => d.id === j.dest), `${id} jump ${j.name}`);
    for (const u of [m.power.utility, ...(m.power.also || [])]) assert.ok(idx.utilities[u], `${id} utility ${u}`);
    assert.ok((await load(`../mountains/trails/${id}.json`)).lifts, `${id} needs a trails file for the 3D view`);
    if (!m.webcams.cams.length) assert.ok(m.webcams.none, `${id} must say why there are no webcams`);
  }
});
