import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as O from "../scripts/sources/outages.mjs";
import { powerAt, powerLine, sinceText, verdict, matchLifts, openDrive, rank, changes, liftState } from "../logic.js";
import { lifts as liftie, parse as alertPage } from "../scripts/adapters/page-alert.mjs";
import { plan } from "../scripts/send-alerts.mjs";
import { encode, parse as trails, query } from "../scripts/build-trails.mjs";
import { fresh, waited, age } from "../scripts/chain.mjs";

const json = async (p) => JSON.parse(await readFile(new URL(`../${p}`, import.meta.url), "utf8"));
const now = new Date("2026-12-24T22:40:00Z"); // 2:40 PM Pacific
const index = await json("mountains/index.json"), M = Object.fromEntries(await Promise.all(index.order.map(async (id) => [id, await json(`mountains/${id}.json`)])));
const lifts = async (id) => (await json(`mountains/trails/${id}.json`)).lifts;
const points = async (id) => [...M[id].destinations.map((d) => [d.lat, d.lon]), ...(await lifts(id)).flatMap((l) => [l.from, l.to])];

// Every shape below was copied from the live feeds on Dec 24, 2026.
const PSE = { PseMap: [{ DataProvider: { PointOfInterest: { Latitude: "47.41042", Longitude: "-121.41813", Title: "Snoqualmie Pass" }, Attributes: [["StartDate", "12/24 08:27 AM"], ["Customers impacted", "921"], ["Status", "Outage reported"], ["Cause", "Under investigation"], ["Est. Restoration time", "12/26 11:59 PM"]].map(([RefName, Value]) => ({ RefName, Value })) },
  Polygon: [[47.3895, -121.3807], [47.39, -121.3962], [47.3947, -121.4738], [47.3948, -121.4739], [47.4442, -121.4227], [47.4444, -121.4216], [47.4079, -121.3709], [47.4046, -121.3708], [47.3895, -121.3807]].map(([a, b]) => ({ Latitude: String(a), Longitude: String(b) })) }] };
const CH0 = { features: [{ attributes: { OutageID: "x", AffectedCustomers: 97, CommunityName: "Stevens Pass", Cause: "Under Investigation", StartTimeFormatted: "Dec 24, 07:08 AM", EndTimeFormatted: "Pending Assessment" }, geometry: { x: -121.08729, y: 47.75116 } }] };
const CH1 = { features: [{ attributes: { OutageID: "x" }, geometry: { rings: [[[-121.1091, 47.7334], [-121.0876, 47.7742], [-121.0655, 47.7689], [-121.087, 47.7281], [-121.1091, 47.7334]]] } }] };
const all = Object.values(M), trim = (o) => O.trim(o, all);

test("PSE: the Snoqualmie Pass outage covers the lifts", async () => {
  const out = trim(O.pse(PSE, now)), p = powerAt(await points("snoqualmie"), out);
  assert.deepEqual([out[0].customers, out[0].since, out[0].eta], [921, "2026-12-24T16:27:00.000Z", "12/26 11:59 PM"]);
  assert.deepEqual([p.state, p.customers, p.outages[0].miles], ["out", 921, 0]);
  assert.equal(powerLine(p, index.utilities), `Power out at the lifts: 921 customers, since ${sinceText(out[0].since)} (PSE)`);
  assert.equal(powerAt(await points("crystal"), out).state, "none");
});
test("Chelan PUD: Stevens Pass, and the call never blames the outage", async () => {
  const out = trim(O.chelan(CH0, CH1, now)), power = powerAt(await points("stevens"), out);
  assert.deepEqual([power.state, power.outages[0].since, out[0].eta], ["out", "2026-12-24T15:08:00.000Z", ""]);
  const live = { generatedAt: now.toISOString(), utilities: index.utilities, mountains: { stevens: { power, pass: { one: { text: "No restrictions" }, temperatureF: 20 }, report: { liftsOpen: 0, liftsTotal: 14, trailsOpen: 0, snow: [] } } } };
  const v = verdict(M.stevens, live, now);
  assert.equal(v.cls, "caution"); assert.match(v.line, /power is out there\. We can’t confirm/); assert.ok(v.reasons.some((r) => r.icon === "bolt" && /97 customers/.test(r.text)));
});
test("co-op map: metres from the map corner become a real position", () => {
  const cfg = { mapSettings: { boundaryExtent: [-13739067, 5842022, -13509881, 5908962] } };
  const [o] = O.coop("lewis", "Lewis County", cfg, { outages: [{ id: "216410", nbrOut: 38, timeOff: 1798139335000, cause: "None Selected", x: 50000, y: 33000 }, { id: "z", nbrOut: 0, x: 1, y: 1 }] }, { outageBoundaries: [{ outageId: "216410", outageGeometry: [[50133, 31541], [49828, 32102], [49906, 34627], [50556, 31866], [50133, 31541]] }] });
  assert.ok(o.lat > 46.4 && o.lat < 46.8 && o.lon > -123.1 && o.lon < -122.8, `${o.lat},${o.lon}`); // Lewis County, by Chehalis
  assert.equal(o.cause, ""); assert.equal(o.ring.length, 5); assert.equal(o.since, new Date(1798139335000).toISOString());
});
test("Pacific Power, BC Hydro and Avista", () => {
  const [p] = O.pacificPower({ outages: [{ longitude: -118.312, latitude: 46.078, etr: "Assessing", custOut: 29, cause: "Damaged Equipment", reported: "05:54 AM on 12/24", zip: "99362" }] }, now);
  assert.deepEqual([p.customers, p.since, p.eta], [29, "2026-12-24T13:54:00.000Z", ""]);
  const [b] = O.bcHydro([{ municipality: "Courtenay", numCustomersOut: 1, latitude: 49.563632, longitude: -124.876554, dateOff: 1798125060000, showEtr: false, polygon: [-124.57, 49.16, -124.58, 49.17] }]);
  assert.deepEqual([b.area, b.customers, b.ring], ["Courtenay", 1, [[49.16, -124.57], [49.17, -124.58]]]);
  const line = [[47.92, -117.1]], [a] = O.avista({ file_data: [{ desc: { cluster: false, cust_a: { val: 4, mask: 5 }, start_time: "2026-12-24T22:02:43Z", etr: null, cause: { "EN-US": "Under Investigation" } }, geom: { p: [encode(line)] } }, { desc: { cluster: true }, geom: { p: ["x"] } }] });
  assert.deepEqual([a.lat, a.lon, a.customers], [47.92, -117.1, 4]);
  assert.equal(O.avista(null).length, 0);
});
test("dates without a year: late December read in January is last year", () => {
  assert.equal(O.when("12/31 11:00 PM", new Date("2027-01-01T18:00:00Z")).slice(0, 4), "2027"); // 11 PM Pacific is already Jan 1 UTC
  assert.equal(O.when("12/20 11:00 AM", new Date("2027-01-02T18:00:00Z")).slice(0, 10), "2026-12-20");
  assert.equal(O.when("Assessing", now), null);
});
test("power: a silent utility is unknown, a far outage is only nearby, generators are left out of the call", async () => {
  const pts = await points("stevens");
  assert.equal(powerAt(pts, [], false).state, "unknown"); assert.equal(powerAt(pts, []).state, "none");
  assert.equal(powerAt(pts, [{ lat: 47.79, lon: -121.03, customers: 5 }]).state, "near");
  const live = { generatedAt: now.toISOString(), mountains: { baker: { power: { state: "out", customers: 50, outages: [{ customers: 50, miles: 0 }] }, pass: { one: { text: "No restrictions" }, temperatureF: 30 }, report: { liftsOpen: 5, liftsTotal: 10, snow: [] } } } };
  assert.ok(!verdict(M.baker, live, now).reasons.some((r) => r.icon === "bolt"));
});

test("Crystal: lifts from Liftie, with credit, unless they're old", () => {
  const d = { timestamp: { lifts: +now - 6e5 }, lifts: { status: { "Mt. Rainier Gondola": "closed", "Chinook Express": "open", "Chair 6": "hold" } } };
  const html = '<h3 class="alert-content">Dec 24 9:30 AM OPS ALERT: Gondola is on wind hold.</h3>';
  const r = alertPage(html, { selector: "alert-content" }, liftie(d, +now));
  assert.deepEqual([r.liftsOpen, r.liftsOnHold, r.liftsTotal, r.credit.url], [1, 1, 3, "https://liftie.info/"]);
  assert.equal(liftState(r, now).text, "1/3 lifts open");
  assert.equal(liftie(d, +now + 4 * 3600e3), null); assert.equal(liftie({}, +now), null);
});
test("map lifts find their live status by name", async () => {
  const st = (names) => names.map((name) => ({ name, status: "Open" }));
  const got = async (id, names) => { const L = await lifts(id); return matchLifts(L, st(names)).map((x, i) => [L[i].name, x?.name]).filter(([, b]) => b); };
  const s = Object.fromEntries(await got("stevens", ["Brooks Express", "Hogsback Express", "Jupiter Express", "Skyline Express", "Daisy", "Double Diamond", "Kehr's", "Seventh Heaven", "Southern Cross", "Tye Mill", "Marmot Carpet", "Rope Tow 1"]));
  assert.equal(Object.keys(s).length, 10); assert.equal(s["7th Heaven"], "Seventh Heaven"); assert.equal(s["Kehr's Chair"], "Kehr's");
  const q = Object.fromEntries(await got("snoqualmie", ["Alpental Magic", "Armstrong Express", "Edelweiss Chair", "Internationale Chair", "Sessel Chair", "St. Bernard Chair", "Dodge Ridge Chair", "Julie's Chair", "Little Thunder Chair", "Pacific Crest Chair", "West Lower Carpet", "West Middle Carpet", "West Upper Carpet", "Wildside Chair", "Central Express", "Central Carpet", "Easy Street Chair", "Gallery Chair", "Holiday Chair", "Reggie's Chair", "Silver Fir Express", "Triple 60 Chair", "East Peak Chair", "Hidden Valley Chair", "Rampart Chair"]));
  assert.equal(q["Saint Bernard"], "St. Bernard Chair"); assert.equal(q["Triple 60"], "Triple 60 Chair"); assert.equal(q["Sahalie Ski Club"], undefined); assert.ok(Object.keys(q).length >= 23, String(Object.keys(q)));
  for (const [a, b] of Object.entries(q)) if (/West|Central/.test(a)) assert.equal(a.split(" ")[0], b.split(" ")[0], `${a} -> ${b}`);
  assert.deepEqual([q["Central Express"], q["Central Carpet"], q["Silver Fir"]], ["Central Express", "Central Carpet", "Silver Fir Express"]);
  const c = Object.fromEntries(await got("crystal", ["Mt. Rainier Gondola", "Chinook Express", "Discovery", "Rainier Express", "Chair 6", "Forest Queen Express", "Green Valley", "Northway", "Quicksilver", "Gold Hills", "Discovery Conveyor"]));
  assert.equal(Object.keys(c).length, 10); assert.equal(c["Chair 6"], "Chair 6"); assert.equal(c["Mt. Rainier Gondola"], "Mt. Rainier Gondola");
  assert.equal(Object.fromEntries(await got("mountwashington", ["Hawk 6 Pack"]))["Hawk Express"], "Hawk 6 Pack");
  assert.equal((await got("baker", ["Chair 1", "Chair 2", "Chair 8", "Heather Meadows handle tow"])).map((x) => x.join("=")).join(), "Chair 2=Chair 2,Chair 1=Chair 1,Chair 8=Chair 8");
  assert.equal((await got("missionridge", ["Chair 1", "Chair 2", "100 LAPS Rope Tow", "Ottoban Carpet"])).length, 4);
  assert.deepEqual((await got("echo", ["Rope Tow #1", "Rope Tow #2", "Poma", "Tubing Hill"])).map((x) => x[0]).sort(), ["Poma Lift", "Rope 1", "Rope 2"]);
});

test("drive times stay off closed passes", () => {
  // start 0, White Pass 1, Cayuse 2, Morton 3 (minutes seen on Dec 24)
  const t = [[0, 138, 96, 111], [138, 0, 42, 77], [96, 42, 0, 119], [111, 77, 119, 0]];
  assert.deepEqual(openDrive(t, 0, 1, [2], [[3]]), { min: 188, detour: true });
  assert.deepEqual(openDrive(t, 0, 1, [], [[3]]), { min: 138, detour: false });
  assert.equal(openDrive(t, 0, 1, [2], []), null);
});
const live24 = () => ({ generatedAt: now.toISOString(), utilities: index.utilities, mountains: {
  baker: { pass: { one: { text: "Chains required on all vehicles except all wheel drive." }, temperatureF: 30 }, report: { mode: "plan", planDate: "December 24, 2026", liftsOpen: 9, liftsTotal: 10, snow: [{ h24: 16 }] } },
  snoqualmie: { power: { state: "out", customers: 921, outages: [{ utility: "pse", customers: 921, miles: 0 }] }, pass: { one: { text: "Chains required on all vehicles except all wheel drive." }, temperatureF: 23 }, report: { liftsOpen: 4, liftsTotal: 25, snow: [{ h24: 12 }] } },
  stevens: { power: { state: "out", customers: 97, outages: [{ utility: "chelan", customers: 97, miles: 0 }] }, pass: { one: { text: "No restrictions" }, temperatureF: 19 }, report: { liftsOpen: 0, liftsTotal: 14, trailsOpen: 0, snow: [{ h24: 4 }] } },
  crystal: { pass: { one: { text: "No restrictions" }, temperatureF: 35 }, report: { liftsOpen: 8, liftsTotal: 11, snow: [] } } } });
test("best mountain: priorities change the order, closed lifts and long drives drop out with a reason", () => {
  const minutes = { baker: { min: 223 }, snoqualmie: { min: 55 }, stevens: { min: 138 }, crystal: { min: 93 } }, mountains = Object.keys(minutes).map((id) => M[id]);
  const go = (o) => rank({ mountains, live: live24(), minutes, now, ...o });
  const far = go({ maxMin: 240, style: "powder" }); assert.equal(far[0].id, "baker");
  assert.equal(go({ maxMin: 240, style: "close" })[0].id, "crystal", "an outage and 4 of 25 lifts should cost Snoqualmie its short drive");
  const s = far.find((x) => x.id === "stevens"); assert.equal(s.out, "No lifts, and the power is out");
  const b = go({ maxMin: 180 }).find((x) => x.id === "baker"); assert.equal(b.out, "3 hr 43 min away");
  assert.ok(far.find((x) => x.id === "crystal").why.includes("new snow not posted"));
  const jam = live24(); jam.travelTimes = [{ id: M.snoqualmie.corridor.upId, averageMin: 75, currentMin: 140 }];
  assert.equal(rank({ mountains, live: jam, minutes, now, maxMin: 240 }).find((x) => x.id === "snoqualmie").out, "No-go right now");
  const chains = (awd) => go({ maxMin: 240, style: "roads", awd }).find((x) => x.id === "baker").score; assert.ok(chains(true) > chains(false));
});

test("top 4: usual four, your own four, swaps, and a mountain that left the site", async () => {
  const { topFour, setSpot } = await import("../logic.js"), four = (s) => topFour(s, index.top, index.order);
  assert.deepEqual(four(null), ["snoqualmie", "crystal", "stevens", "baker"]);
  assert.deepEqual(four(["whitepass", "gone", "whitepass"]), ["whitepass", "snoqualmie", "crystal", "stevens"]);
  assert.deepEqual(setSpot(four(null), 0, "baker"), ["baker", "crystal", "stevens", "snoqualmie"]);
  assert.deepEqual(setSpot(four(null), 3, "echo"), ["snoqualmie", "crystal", "stevens", "echo"]);
});

const cfg = index.alerts, mts = [M.stevens, M.baker];
test("alerts: first look is silent, a change is sent once, nights wait", () => {
  const live = live24(); let r = plan({ mountains: mts, live, state: {}, now, cfg });
  assert.equal(r.send.length, 0); assert.equal(r.next.stevens.power, "out");
  const later = new Date(+now + 3600e3), on = structuredClone(live); on.generatedAt = later.toISOString(); on.mountains.stevens.power = { state: "none", customers: 0, outages: [] }; on.mountains.stevens.report.liftsOpen = 10;
  const sent = plan({ mountains: mts, live: on, state: r.next, now: later, cfg });
  assert.equal(sent.send.length, 1);
  assert.deepEqual([sent.send[0].body.topic, sent.send[0].body.title, sent.send[0].body.click], ["mountain-trip-cameras-stevens", "Stevens Pass", "https://unaventure.github.io/mountain-trip-cameras/?m=stevens"]);
  assert.equal(sent.send[0].body.message, "The power outage at the lifts is no longer listed.\nLifts are running: 10/14 lifts open.");
  const night = new Date("2026-12-25T10:00:00Z"); on.generatedAt = night.toISOString(); on.mountains.stevens.pass.one.text = "Road closed";
  const q = plan({ mountains: mts, live: on, state: r.next, now: night, cfg }); assert.equal(q.send.length, 0); assert.equal(q.next.stevens.road, "none", "the change is kept for the morning");
});
test("alerts: missing data is not news, and old data sends nothing", () => {
  const live = live24(), was = { road: "chains", lifts: "open", power: "ok", snow: "2026-12-24" };
  assert.equal(changes(M.baker, was, { ...live, mountains: { baker: {} } }, now).events.length, 0);
  assert.equal(plan({ mountains: mts, live, state: { baker: { road: "none" } }, now: new Date(+now + 3 * 3600e3), cfg }).send.length, 0);
  assert.match(changes(M.baker, { road: "none", lifts: "open", power: null, snow: null }, live, now).events.map((e) => e.text).join("|"), /SR 542: Chains, AWD exempt\.\|16" of new snow/);
});

test("ski runs from OpenStreetMap", () => {
  const g = (...p) => p.map(([lat, lon]) => ({ lat, lon })), t = trails([{ tags: { aerialway: "chair_lift", name: "Tye Mill" }, geometry: g([47.73, -121.1], [47.735, -121.1], [47.74, -121.1]) }, { tags: { aerialway: "zip_line" }, geometry: g([1, 1], [2, 2]) }, { tags: { "piste:type": "downhill", "piste:difficulty": "advanced" }, geometry: g([47.74, -121.1], [47.737, -121.103], [47.735, -121.1]) }, { tags: { "piste:type": "downhill", area: "yes" }, geometry: g([1, 1], [2, 2]) }]);
  assert.deepEqual([t.lifts.length, t.lifts[0].to, t.runs.length, t.runs[0][0]], [1, [47.74, -121.1], 1, "d"]);
  assert.deepEqual(O.polyline(t.runs[0][1]), [[47.74, -121.1], [47.737, -121.103], [47.735, -121.1]]);
  assert.match(query(M.snoqualmie), /around:6500,47\.4204/);
});
test("refresh chain: extra runs stop, and an unset timer can't loop", () => {
  assert.equal(fresh(3), true); assert.equal(fresh(16), false); assert.equal(fresh(NaN), false);
  assert.equal(waited(1), false); assert.equal(waited(15), true); assert.ok(Number.isNaN(age(null)));
});
